import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const build = process.argv[2] ? pathToFileURL(process.argv[2]) : new URL("../dist/server/index.js", import.meta.url);
const worker = (await import(build.href)).default;
const migrations = new URL("../drizzle/", import.meta.url);
const sql = new DatabaseSync(":memory:");
for (const file of fs.readdirSync(migrations).filter(name => name.endsWith(".sql")).sort()) {
  sql.exec(fs.readFileSync(new URL(file, migrations), "utf8"));
}

// Same in-memory D1 contract as the invitation fixture. No credentials, network, or disk database.
const changes = sql.prepare("SELECT changes() AS n");
const DB = {
  prepare(query) {
    const statement = sql.prepare(query);
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      first(column) {
        const row = statement.get(...values);
        return column ? row?.[column] ?? null : row ?? null;
      },
      all() {
        const results = statement.all(...values);
        return { success: true, results, meta: { changes: changes.get().n } };
      },
      run() { return this.all(); }
    };
  },
  batch(statements) {
    sql.exec("BEGIN");
    try {
      const results = statements.map(s => s.run());
      sql.exec("COMMIT");
      return results;
    } catch (error) {
      sql.exec("ROLLBACK");
      throw error;
    }
  }
};
const env = { DB, AI_CONFIG_KEY: Buffer.alloc(32, 7).toString("base64"), BAIDU_PRIMARY: true };
const origin = "https://sessions.test", account = "owner@example.test";
const password = "fixture-password-1234", replacement = "fixture-new-password-5678";
const browser = { deviceId: crypto.randomUUID(), agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/129.0.0.0 Electron/33.0.0 Safari/537.36" };
const other = { deviceId: crypto.randomUUID(), agent: "Mozilla/5.0 (Linux; Android 14) Chrome/129.0.0.0 Mobile Safari/537.36" };
const invites = "/api/invitations", sessions = "/api/auth/sessions", create = { action: "create" };
const day = 86400000;
async function send(path, client, body, method = body === undefined ? "GET" : "POST") {
  const headers = { origin, cookie: client.cookie || "", "content-type": "application/json",
    "cf-connecting-ip": "192.0.2.10", "user-agent": client.agent };
  const pending = [];
  const response = await worker.fetch(new Request(origin + path, { method, headers, body: JSON.stringify(body) }),
    env, { waitUntil: p => pending.push(p) });
  const data = response.headers.get("content-type")?.includes("application/json") ? await response.json() : await response.text();
  await Promise.all(pending);
  const setCookie = response.headers.get("set-cookie") || "";
  return { path, ok: response.ok, status: response.status, data, setCookie, cookie: setCookie.split(";")[0] };
}
async function ok(promise) {
  const r = await promise;
  assert(r.ok, r.path + " failed with " + r.status + " " + (r.data?.error || ""));
  return r;
}
async function signedIn(client, promise, persistent = false) {
  const { data, cookie, setCookie } = await ok(promise);
  assert(data.user?.id && data.sessionId && cookie.startsWith("__Host-atlas="), "missing session details");
  assert.match(setCookie, /; Secure\b/i);
  assert.match(setCookie, /; HttpOnly\b/i);
  assert.match(setCookie, /; SameSite=(?:Strict|Lax)\b/i);
  if (persistent) assert.match(setCookie, /; Max-Age=1209600\b/i);
  else assert.doesNotMatch(setCookie, /;\s*(?:Max-Age|Expires)=/i);
  const signed = { ...client, cookie, ...data };
  const me = (await ok(send("/api/auth/me", signed))).data;
  assert.equal(me.sessionId, data.sessionId);
  assert.equal(me.user.id, data.user.id);
  return signed;
}
const login = (client, remember) => signedIn(client, send("/api/auth/login", client,
  { email: account, password, deviceId: client.deviceId, remember }), remember);
const list = async client => (await ok(send(sessions, client))).data;
const verify = client => ok(send("/api/auth/verify", client, { password }));
async function protectedAction(promise) {
  const r = await promise;
  assert.equal(r.status, 428, r.path + " should require recent verification");
  assert.equal(r.data.code, "REAUTH_REQUIRED");
}
async function signedOut(client) {
  assert.equal((await send(sessions, client)).status, 401, "closed session still has access");
}

const originalFetch = globalThis.fetch;
globalThis.fetch = async () => assert.fail("unexpected network request from local session fixture");
try {
  env.TEST_OPEN_SIGNUP = true;
  const owner = await signedIn(browser, send("/api/auth/register", browser,
    { email: account, password, deviceId: browser.deviceId }));
  env.TEST_OPEN_SIGNUP = false;
  const now = Date.now();
  sql.prepare("INSERT INTO atlas_access(id,email,user_id,is_owner,issued_at,accepted_at) VALUES('owner',?,?,1,?,?)")
    .run(account, owner.user.id, now, now);
  const a = await login(browser);
  assert.equal(a.newDevice, false, "a known device should not cause a new device alert");
  const b = await login(other, true);
  assert.equal(b.newDevice, true);
  const notice = async client => (await ok(send("/api/auth/security-notice", client))).data.notice;
  assert.match((await notice(a)).device, /Android/);
  assert.equal(await notice(b), null);
  assert.notEqual(a.sessionId, b.sessionId);
  const first = await list(a);
  const current = first.sessions.filter(s => s.current);
  assert.equal(current.length, 1);
  assert.equal(current[0].persistent, false);
  assert.equal(current[0].client, "桌面端");
  assert.equal(current[0].os, "Windows");
  const second = (await list(b)).sessions.find(s => s.current);
  assert.equal(second.persistent, true);
  assert.equal(second.client, "网页端");
  assert.equal(second.os, "Android");
  assert.equal(second.expires_at - Date.parse(second.created_at), 14 * day);
  assert(first.sessions.some(s => s.hash === second.hash && !s.current));
  for (const s of [current[0], second]) {
    for (const field of ["hash", "created_at", "lastSeenAt", "device", "os", "client"]) assert(s[field], "missing " + field);
  }
  assert(first.events.some(e => e.kind === "new_device"), "a second device should trigger a notification");

  // An old queued logout cannot clear the active login after a user switches sessions.
  const stale = await send("/api/auth/logout", b, { sessionId: a.sessionId });
  assert.equal(stale.status, 409);
  assert.equal(stale.setCookie, "");
  assert.equal((await ok(send("/api/auth/me", b))).data.sessionId, b.sessionId);
  await protectedAction(send(invites, a, create));
  await protectedAction(send("/api/library/backup", a));
  await protectedAction(send("/api/assets/purge", a, { items: [] }));
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM atlas_access WHERE is_owner=0").get().n, 0);
  const wrong = await send("/api/auth/verify", a, { password: "fixture-incorrect" });
  assert.equal(wrong.status, 403);
  await protectedAction(send(invites, a, create));
  await verify(a);
  const invitation = (await ok(send(invites, a, create))).data;
  assert(invitation.code);
  await ok(send("/api/library/backup", a));
  await protectedAction(send(invites, b, create));
  const member = await signedIn(other, send("/api/auth/register", other, {
    email: "guest@example.test", password, inviteCode: invitation.code, deviceId: other.deviceId, remember: false
  }));
  assert.equal((await list(member)).events.some(e => e.kind === "invite_create"), false);
  assert.equal((await send(invites, member, create)).status, 403);

  // Expire only the re-verification window, keeping the session itself valid.
  const age = sql.prepare("UPDATE atlas_sessions SET verified_at=? WHERE hash=?");
  assert.equal(age.run(Date.now() - 590000, current[0].hash).changes, 1);
  await ok(send("/api/library/backup?part=header", a));
  assert.equal(age.run(Date.now() - 601000, current[0].hash).changes, 1);
  await protectedAction(send(invites, a, create));
  await protectedAction(send("/api/library/backup?part=header", a));
  await verify(a);
  await ok(send("/api/auth/logout", b, { sessionId: b.sessionId }));
  await signedOut(b);
  const again = await login(other, false);
  assert.equal(again.newDevice, false);
  await ok(send(sessions, a, { hash: "all" }, "DELETE"));
  await signedOut(again);
  await list(member);
  const changed = await ok(send("/api/auth/password", a, { oldPassword: password, password: replacement }, "PUT"));
  await signedOut(a);
  const updated = { ...a, cookie: changed.cookie };
  const { events } = await list(updated);
  for (const kind of ["login", "new_device", "invite_create", "backup_start", "logout", "revoke_sessions", "password"]) {
    assert(events.some(e => e.kind === kind && e.at), "missing security event " + kind);
  }
  const recorded = JSON.stringify([events, sql.prepare("SELECT * FROM atlas_security_events").all()]);
  for (const secret of [account, browser.deviceId, other.deviceId, browser.agent, other.agent, password, replacement, invitation.code,
    member.recoveryCode, owner.recoveryCode, a.cookie.split("=")[1], b.cookie.split("=")[1]]) {
    assert(secret && !recorded.includes(secret), "security logs must not contain secrets");
  }
  const old = Date.now() - 31 * day;
  const shifted = sql.prepare("UPDATE atlas_security_events SET at=? WHERE user_id=? AND kind='invite_create'").run(old, a.user.id);
  assert(shifted.changes > 0);
  const after = (await list(updated)).events;
  assert(!after.some(e => e.kind === "invite_create"), "events older than 30 days must disappear");
  assert(after.some(e => e.kind === "password"), "recent events must remain");
  await ok(send("/api/auth/logout", updated, { sessionId: changed.data.sessionId }));
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM atlas_security_events WHERE user_id=? AND at=?").get(a.user.id, old).n, 0);
  console.log("PASS: session cookies, device details, logout isolation, 10-minute re-verification, session revocation, redacted 30-day events.");
} finally {
  globalThis.fetch = originalFetch;
  sql.close();
}
