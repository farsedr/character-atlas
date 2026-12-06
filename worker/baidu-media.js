// File payloads live in the owner's authorized Baidu drive. D1 stores only transfer metadata.
function baiduMedia(env, owner) {
  let authorization;
  const authorize = () => authorization ||= baiduAccess(env, owner);
  const record = key => query(env, "SELECT * FROM atlas_baidu_objects WHERE owner_id=? AND object_key=?", owner, key).first();
  async function api(path, params, body) {
    return baiduAPI(env, owner, path, params, body, await authorize());
  }
  function checkLocation(row, auth) {
    const prefix = baiduSettings(env).folder + "/";
    if (row.baidu_uk !== auth.connection.baidu_uk || !row.remote_path.startsWith(prefix) ||
        !/^atlas-media-[0-9a-f-]{36}-(original|preview|thumb)\.(png|jpg|webp)$/.test(row.remote_path.slice(prefix.length))) {
      throw new HttpError(409, "文件所属网盘或应用目录已变化，请连接原百度网盘");
    }
  }
  const folderApi = "xpan/file";
  async function findPath(row) {
    const name = row.remote_path.split("/").pop();
    const listing = await api(folderApi, {method:"search", dir:baiduSettings(env).folder, key:name, recursion:0, page:1, num:10});
    if (!Array.isArray(listing.list)) throw new HttpError(502, "无法核对百度文件");
    return listing.list.find(file => file.path === row.remote_path) || null;
  }
  async function fileMeta(row, dlink = false) {
    if (!baiduFileId(row.fs_id)) return null;
    try {
      const data = await api("xpan/multimedia", {method:"filemetas", fsids:"[" + row.fs_id + "]", dlink:dlink ? 1 : 0});
      if (!Array.isArray(data.list)) throw new HttpError(502, "百度未返回文件信息");
      return data.list.find(file => String(file.fs_id) === row.fs_id) || null;
    } catch (e) {
      if (e.baiduCode === "31066") return null;
      throw e;
    }
  }
  function verify(row, file) {
    if (!file || file.isdir || file.path !== row.remote_path || Number(file.size) !== row.size ||
        (row.fs_id && String(file.fs_id) !== row.fs_id)) throw new HttpError(409, "百度文件已移动、替换或删除，请检查网盘");
  }
  async function remove(key) {
    const row = await record(key);
    if (!row) return;
    checkLocation(row, await authorize());
    const locate = () => row.fs_id ? fileMeta(row) : findPath(row);
    const file = await locate();
    if (file) {
      verify(row, file);
      if (!row.fs_id && (!/^[0-9a-f]{32}$/i.test(file.md5 || "") || file.md5.toLowerCase() !== row.md5)) {
        throw new HttpError(409, "未能核对未完成的上传，已保留网盘文件");
      }
      const result = await api(folderApi, {method:"filemanager", opera:"delete"}, {async:"0", filelist:JSON.stringify([row.remote_path])});
      if (result.taskid || result.info?.some(info => Number(info.errno || 0)) || await locate()) {
        throw new HttpError(502, "百度尚未完成删除，请重试");
      }
    }
    await query(env, "DELETE FROM atlas_baidu_objects WHERE owner_id=? AND object_key=? AND remote_path=?", owner, key, row.remote_path).run();
  }
  async function put(key, value, options = {}) {
    const auth = await authorize();
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
    const kind = key.startsWith("originals/") ? "original" : key.endsWith(".thumb") ? "thumb" : "preview";
    const mime = options.httpMetadata?.contentType || signature(bytes);
    const ext = {"image/png":"png", "image/jpeg":"jpg", "image/webp":"webp"}[mime];
    if (!ext || !bytes.length || bytes.length > MAX_FILE) throw new HttpError(400, "无效的网盘图片");
    const blocks = [];
    for (let i = 0; i < bytes.length; i += BAIDU_PART) blocks.push(await mediaMD5(bytes.subarray(i, i + BAIDU_PART)));
    const md5 = blocks.length === 1 ? blocks[0] : await mediaMD5(bytes);
    const path = baiduSettings(env).folder + "/atlas-media-" + crypto.randomUUID() + "-" + kind + "." + ext;
    await query(env, `INSERT INTO atlas_baidu_objects(owner_id,object_key,baidu_uk,remote_path,size,mime,md5,created_at)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(owner_id,object_key) DO NOTHING`, owner, key, auth.connection.baidu_uk, path, bytes.length, mime, md5, Date.now()).run();
    const row = await record(key);
    checkLocation(row, auth);
    if (row.md5 !== md5 || row.size !== bytes.length || row.mime !== mime) throw new HttpError(409, "文件标识已用于其他图片");
    if (row.fs_id) { verify(row, await fileMeta(row)); return; }
    // Every logical object gets an unpredictable app-owned name. Retries reuse that exact path.
    let file = row.remote_path === path ? null : await findPath(row);
    if (file && String(file.md5 || "").toLowerCase() !== md5) throw new HttpError(409, "网盘目标文件已变化");
    if (!file) {
      const form = {path:row.remote_path, size:String(bytes.length), isdir:"0", rtype:"0", block_list:JSON.stringify(blocks)};
      const pre = await api(folderApi, {method:"precreate"}, {...form, autoinit:"1"});
      if (pre.return_type === 2) file = await findPath(row);
      else {
        if (typeof pre.uploadid !== "string" || !pre.uploadid) throw new HttpError(502, "百度未返回上传任务");
        const needed = pre.block_list ?? blocks.map((_, i) => i);
        if (!Array.isArray(needed) || needed.some(i => !Number.isInteger(i) || i < 0 || i >= blocks.length)) throw new HttpError(502, "百度返回的分片列表无效");
        for (const i of needed) {
          const url = new URL("https://d.pcs.baidu.com/rest/2.0/pcs/superfile2");
          url.search = new URLSearchParams({method:"upload", type:"tmpfile", access_token:auth.access, path:row.remote_path, uploadid:pre.uploadid, partseq:String(i)});
          const part = new FormData();
          part.set("file", new Blob([bytes.subarray(i * BAIDU_PART, (i + 1) * BAIDU_PART)]), "part");
          const ack = await baiduJSON(url.href, {method:"POST", body:part}, BAIDU_PART_TIMEOUT);
          if (ack.md5?.toLowerCase() !== blocks[i]) throw new HttpError(502, "百度分片校验失败");
        }
        try {
          file = await api(folderApi, {method:"create"}, {...form, uploadid:pre.uploadid});
        } catch (error) {
          // The merge may have committed before its acknowledgement was lost.
          if (error.status !== 502 || error.baiduCode) throw error;
          const existing = await findPath(row).catch(() => null);
          if (!existing || Number(existing.size) !== bytes.length || String(existing.md5 || "").toLowerCase() !== md5) throw error;
          file = existing;
        }
      }
    }
    verify(row, file);
    if (!baiduFileId(file.fs_id)) {
      throw new HttpError(502, "百度文件标识无效");
    }
    row.fs_id = String(file.fs_id);
    verify(row, await fileMeta(row));
    const saved = await query(env, "UPDATE atlas_baidu_objects SET fs_id=? WHERE owner_id=? AND object_key=? AND remote_path=?",
      row.fs_id, owner, key, row.remote_path).run();
    if (!saved.meta.changes) throw new HttpError(409, "网盘上传已取消");
  }
  async function read(key, options, head) {
    const row = await record(key);
    if (!row?.fs_id) return null;
    const auth = await authorize();
    checkLocation(row, auth);
    const file = await fileMeta(row, !head);
    if (!file) return null;
    verify(row, file);
    const meta = {size:row.size, storedMD5:row.md5, httpMetadata:{contentType:row.mime}};
    if (head) return meta;
    const range = options?.range;
    const offset = range?.offset ?? 0, length = Math.min(range?.length ?? row.size, row.size - offset);
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length <= 0) throw new HttpError(416, "网盘文件范围无效");
    const headers = {"User-Agent":"pan.baidu.com"};
    if (range) headers.Range = "bytes=" + offset + "-" + (offset + length - 1);
    let response = await baiduMediaResponse(file.dlink, auth.access, headers);
    if (range && response.status === 200) {
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length !== row.size) throw new HttpError(502, "百度返回的文件大小不匹配");
      response = new Response(bytes.subarray(offset, offset + length));
    } else if (range && (response.status !== 206 || response.headers.get("Content-Range") !== "bytes " + offset + "-" + (offset + length - 1) + "/" + row.size)) {
      await response.body?.cancel(); throw new HttpError(502, "百度返回的文件范围不匹配");
    }
    if (response.headers.has("content-length") && Number(response.headers.get("content-length")) !== length) {
      await response.body?.cancel(); throw new HttpError(502, "百度返回的文件大小不匹配");
    }
    return {...meta, body:response.body, arrayBuffer:() => response.arrayBuffer()};
  }
  async function cleanInterruptedUpload() {
    // A cancelled request can leave its newly created objects between transfer and asset commit.
    const orphan = await query(env, `SELECT m.object_key FROM atlas_baidu_objects m
      WHERE m.owner_id=? AND m.created_at<? AND NOT EXISTS (
        SELECT 1 FROM atlas_assets a WHERE a.owner_id=m.owner_id AND
        (a.original_key=m.object_key OR a.preview_key=m.object_key OR a.preview_key||'.thumb'=m.object_key)
      ) ORDER BY m.created_at LIMIT 1`, owner, Date.now()-86400000).first();
    if (orphan) await remove(orphan.object_key);
  }
  return {authorize, cleanInterruptedUpload, put, get:(key, opts) => read(key, opts, false), head:key => read(key, null, true), delete:remove};
}

async function mediaMD5(bytes) {
  // Workerd implements native MD5 for storage protocols; Node's WebCrypto lacks it.
  try { return Array.from(new Uint8Array(await crypto.subtle.digest("MD5", bytes)), b => b.toString(16).padStart(2,"0")).join(""); }
  catch (error) { if (error.name !== "NotSupportedError") throw error; return baiduMD5(bytes); }
}
async function baiduMediaResponse(dlink, access, headers) {
  function safe(value) {
    let url;
    try { url = new URL(value); } catch { throw new HttpError(502, "百度下载地址无效"); }
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") ||
        !/(^|\.)(pcs\.baidu\.com|baidupcs\.com)$/.test(url.hostname)) throw new HttpError(502, "百度下载地址无效");
    return url;
  }
  let url = safe(dlink);
  url.searchParams.set("access_token", access);
  for (let i = 0; i < 5; i++) {
    let response;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try { response = await fetch(url.href, {headers, cache:"no-store", redirect:"manual", signal:controller.signal}); }
    catch { throw new HttpError(502, "百度网盘下载连接失败"); }
    finally { clearTimeout(timeout); }
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (!location) break;
      url = safe(new URL(location, url).href);
      continue;
    }
    if (response.ok) return response;
    await response.body?.cancel(); break;
  }
  throw new HttpError(502, "百度文件下载失败，请检查授权和下载权限");
}
