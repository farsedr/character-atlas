async function promoteCollectionMain(request,env,owner){
 const b=await request.json();if(typeof b.mainIdentity!=="string"||typeof b.identity!=="string"||!Number.isInteger(b.mainRevision)||!Number.isInteger(b.revision)||typeof b.deletePrevious!=="boolean")throw new HttpError(400,"主素材切换参数无效");
 const main=await query(env,"SELECT * FROM atlas_assets WHERE id=? AND owner_id=? AND deleted_at IS NULL",b.mainIdentity,owner).first(),next=await query(env,"SELECT * FROM atlas_assets WHERE id=? AND owner_id=? AND deleted_at IS NULL",b.identity,owner).first();
 if(!main||!next)throw new HttpError(404,"素材不存在");const previous=JSON.parse(main.body),chosen=JSON.parse(next.body);
 if(main.revision!==b.mainRevision||next.revision!==b.revision)throw new HttpError(409,"素材已变化，请刷新后重试");
 if(previous.relatedAssetIdentity||previous.uploadDraft||!main.display_number||chosen.relatedAssetIdentity!==main.id||chosen.uploadDraft||chosen.cancelPending)throw new HttpError(400,"请选择此集合中已保存的图片作为主素材");
 const newBody={...chosen,projectName:previous.projectName,projectId:previous.projectId,projectNames:previous.projectNames,projectIds:previous.projectIds};delete newBody.relatedAssetIdentity;delete newBody.deletedWithMain;
 const oldBody={...previous,relatedAssetIdentity:next.id};delete oldBody.deletedWithMain;
 const guard="SELECT CASE WHEN EXISTS(SELECT 1 FROM atlas_assets WHERE id=? AND owner_id=? AND revision=? AND deleted_at IS NULL AND display_number=? AND COALESCE(json_extract(body,'$.relatedAssetIdentity'),'')='') AND EXISTS(SELECT 1 FROM atlas_assets WHERE id=? AND owner_id=? AND revision=? AND deleted_at IS NULL AND json_extract(body,'$.relatedAssetIdentity')=? AND COALESCE(json_extract(body,'$.uploadDraft'),0)=0) THEN 1 ELSE json('invalid') END";
 try{await getDb(env).batch([
  query(env,guard,main.id,owner,main.revision,main.display_number,next.id,owner,next.revision,main.id),
  query(env,"UPDATE atlas_assets SET body=?,display_number=NULL,deleted_at=?,revision=revision+1 WHERE id=? AND owner_id=?",JSON.stringify(oldBody),b.deletePrevious?new Date().toISOString():null,main.id,owner),
  query(env,"UPDATE atlas_assets SET body=json_set(body,'$.relatedAssetIdentity',?),revision=revision+1 WHERE owner_id=? AND json_extract(body,'$.relatedAssetIdentity')=? AND id<>?",next.id,owner,main.id,next.id),
  query(env,"UPDATE atlas_assets SET body=?,display_number=?,revision=revision+1 WHERE id=? AND owner_id=?",JSON.stringify(newBody),main.display_number,next.id,owner)
 ])}catch{throw new HttpError(409,"集合已变化，请刷新后重试")}
 return assetDetail(env,owner,next.id);
}
// Omit model evidence and prompts before sending rows from the database to the Worker.
const briefAssetColumns="id,owner_id,display_number,deleted_at,original_key,preview_key,mime,filename,size,revision,created_at,json_remove(body,'$.analysisResult','$.generationPrompt') AS body";
function briefRole(row){const role=bodyRole(row);delete role.analysisResult;delete role.generationPrompt;return role}
async function pagedLibrary(env,owner,url){
 const size=Number(url.searchParams.get("size")||100),requested=Number(url.searchParams.get("page")||1),view=url.searchParams.get("view")||"all";
 if(!Number.isInteger(size)||size<1||size>100||!Number.isInteger(requested)||requested<1)throw new HttpError(400,"页码或每页数量无效");
 const extras=url.searchParams.get("extras")!=="0";
 const where=["owner_id=?","deleted_at IS NULL","COALESCE(json_extract(body,'$.uploadDraft'),0)=0","COALESCE(json_extract(body,'$.relatedAssetIdentity'),'')=''"],args=[owner];
 const search=(url.searchParams.get("q")||"").slice(0,200),projectName=url.searchParams.get("project");
 if(projectName){where.push("(json_extract(body,'$.projectName')=? OR EXISTS(SELECT 1 FROM json_each(body,'$.projectNames') WHERE value=?))");args.push(projectName,projectName)}
 const match=[],matchArgs=[],termSets=[];
 if(search){match.push("(lower(json_extract(body,'$.name')||' '||filename||' '||COALESCE(json_extract(body,'$.description'),'')||' '||COALESCE(json_extract(body,'$.generationPrompt'),'')||' '||COALESCE(json_extract(body,'$.projectNames'),'')||' '||COALESCE((SELECT group_concat(json_extract(value,'$.name'),' ') FROM json_each(body,'$.tags')),'')||' '||COALESCE(CASE WHEN display_number IS NOT NULL THEN printf('CHAR-%05d',display_number) END,'')) LIKE ? ESCAPE '\\')");matchArgs.push("%"+search.toLowerCase().replace(/[\\%_]/g,"\\$&")+"%")}
 // Bind all term sets once, so many simultaneous conditions do not exhaust D1
 // parameters. Only array indices generated here become part of the SQL.
 function termList(values){
  const index=termSets.push([...new Set(values)])-1;
  return "(SELECT value FROM filter_terms, json_each(terms,'$["+index+"]'))";
 }
 // Alternatives use dimension-qualified terms so aliases cannot cross categories.
 function tagMatch(criteria){
  const keys=field=>criteria.flatMap(c=>c[field].map(name=>c.dim+":"+name));
  const names=keys("names"),groups=keys("groupNames");
  const dim="json_extract(t.value,'$.dimension')||':'||";
  let condition=dim+"json_extract(t.value,'$.name') IN "+termList(names);
  if(groups.length){
   // A shipped alias can have moved groups. Only custom tags need the stored group.
   const dims=new Set(criteria.filter(c=>c.groupNames.length).map(c=>c.dim));
   const known=[...dims].flatMap(id=>tagTerms.get(id).known.map(name=>id+":"+name));
   condition+=" OR ("+dim+"COALESCE(json_extract(t.value,'$.groupName'),json_extract(t.value,'$.group_name')) IN "+termList(groups)+" AND "+dim+"json_extract(t.value,'$.name') NOT IN "+termList(known)+")";
  }
  return "EXISTS(SELECT 1 FROM json_each(body,'$.tags') t WHERE "+condition+")";
 }
 const keywords=galleryKeywords(SEED.taxonomy,search);
 if(keywords.length)match[0]="("+match[0]+" OR "+tagMatch(keywords)+")";
 let filters;try{filters=JSON.parse(url.searchParams.get("filters")||"{}")}catch{throw new HttpError(400,"筛选条件无效")}
 if(!filters||Array.isArray(filters)||typeof filters!=="object"||Object.keys(filters).length>24)throw new HttpError(400,"筛选条件无效");
 const labels=["style",...traitFilters].some(key=>filters[key])?await registry(env,owner):undefined;
 const clauses=galleryFilterClauses(SEED.taxonomy,filters,labels||[]);
 if(!clauses)throw new HttpError(400,"筛选条件无效");
 for(const alternatives of clauses)match.push(tagMatch(alternatives));
 // Match all criteria on one image, then paginate by its visible collection cover.
 let prefix="",matchColumns="",bindings=args;
 if(match.length){
  prefix=`WITH filter_terms AS (SELECT ? AS terms), hits AS (
   SELECT id, json_extract(body,'$.name') AS name, nullif(json_extract(body,'$.relatedAssetIdentity'),'') AS parent
   FROM atlas_assets WHERE owner_id=? AND deleted_at IS NULL
    AND COALESCE(json_extract(body,'$.uploadDraft'),0)=0 AND COALESCE(json_extract(body,'$.cancelPending'),0)=0
    AND ${match.join(" AND ")}
  ), matched AS (
   SELECT COALESCE(parent,id) AS cover, COUNT(parent) AS children, MIN(CASE WHEN parent IS NOT NULL THEN id END) AS firstChild
   FROM hits GROUP BY COALESCE(parent,id)
  ) `;
  where.push("id IN (SELECT cover FROM matched)");
  matchColumns=", (SELECT children FROM matched WHERE cover=atlas_assets.id) AS matchCount, (SELECT firstChild FROM matched WHERE cover=atlas_assets.id) AS matchChild";
  matchArgs.unshift(JSON.stringify(termSets),owner);
  bindings=[...matchArgs,...args];
 }
 const matchParent=url.searchParams.get("matchParent");
 if(matchParent){
  if(!prefix||view!=="library")throw new HttpError(400,"请选择搜索结果中的集合");
  const cursor=url.searchParams.get("after")||"";
  const found=(await query(env,prefix+"SELECT id,name FROM hits WHERE parent=? AND id>? AND parent IN (SELECT id FROM atlas_assets WHERE "+where.join(" AND ")+") ORDER BY id LIMIT 25",
   ...matchArgs,matchParent,cursor,...args).all()).results;
  return json({items:found.slice(0,24),next:found.length>24?found[23].id:null});
 }
 const clause=where.join(" AND "),total=(await query(env,prefix+"SELECT COUNT(*) n FROM atlas_assets WHERE "+clause,...bindings).first()).n,pages=Math.max(1,Math.ceil(total/size)),page=Math.min(requested,pages),sort={id:"display_number,id",name:"json_extract(body,'$.name') COLLATE NOCASE,id",new:"created_at DESC,id",recent:"created_at DESC,id"}[url.searchParams.get("sort")||"id"];
 if(!sort)throw new HttpError(400,"排序方式无效");
 const rows=view==="library"||view==="all"?(await query(env,prefix+"SELECT "+(view==="all"?"*":briefAssetColumns)+matchColumns+" FROM atlas_assets WHERE "+clause+" ORDER BY "+sort+" LIMIT ? OFFSET ?",...bindings,size,(page-1)*size).all()).results:[];
 const draftResult=extras?await draftPage(env,owner):null;
 const recycleWhere="COALESCE(json_extract(body,'$.backupPending'),'')='' AND owner_id=? AND deleted_at IS NOT NULL AND COALESCE(json_extract(body,'$.cancelPending'),0)=0";
 const recycleTotal=view==="recycle"||view==="all"?(await query(env,"SELECT COUNT(*) n FROM atlas_assets WHERE "+recycleWhere,owner).first()).n:0;
 const recyclePages=Math.max(1,Math.ceil(recycleTotal/size)),recyclePage=Math.min(requested,recyclePages);
 const recycle=view==="recycle"||view==="all"?(await query(env,"SELECT "+briefAssetColumns+" FROM atlas_assets WHERE "+recycleWhere+" ORDER BY created_at DESC,id LIMIT ? OFFSET ?",owner,size,(recyclePage-1)*size).all()).results:[];
 const collections=view==="all"?(await query(env,"SELECT * FROM atlas_assets WHERE owner_id=? AND deleted_at IS NULL AND COALESCE(json_extract(body,'$.uploadDraft'),0)=0 AND COALESCE(json_extract(body,'$.relatedAssetIdentity'),'')<>'' LIMIT 100",owner).all()).results:[];
 let supplemental={};if(extras){const ps=(await query(env,"SELECT p.*,(SELECT COUNT(*) FROM atlas_assets a WHERE a.owner_id=p.owner_id AND a.deleted_at IS NULL AND COALESCE(json_extract(a.body,'$.uploadDraft'),0)=0 AND COALESCE(json_extract(a.body,'$.relatedAssetIdentity'),'')='' AND (json_extract(a.body,'$.projectName')=p.name OR EXISTS(SELECT 1 FROM json_each(a.body,'$.projectNames') WHERE value=p.name))) assetCount FROM atlas_projects p WHERE p.owner_id=? ORDER BY p.created_at",owner).all()).results,cfg=await modelConfig(env,owner),pending=await query(env,"SELECT EXISTS(SELECT 1 FROM atlas_assets WHERE owner_id IS NULL) n").first();
 supplemental={drafts:draftResult.drafts,draftCursor:draftResult.nextCursor,labels:labels??await registry(env,owner),projects:ps.map(p=>({...p,isSystem:SYSTEM_COLLECTIONS.includes(p.name)})),analysisEnabled:!!env.AI_CONFIG_KEY&&!!cfg,modelConfig:publicConfig(cfg),migrationPending:!!pending.n};}
 return json({roles:rows.map(row=>({...((view==="all"?bodyRole:briefRole)(row)),...(row.matchChild?{matchedChild:row.matchChild,matchedCount:row.matchCount}:{})})),collections:collections.map(bodyRole),recycle:recycle.map(briefRole),pagination:view==="recycle"?{page:recyclePage,size,total:recycleTotal,pages:recyclePages}:{page,size,total,pages},...supplemental});
}
async function assetDetail(env,owner,identity,cursor=""){
 if(typeof cursor!=="string"||cursor.length>100)throw new HttpError(400,"游标无效");
 const row=await query(env,"SELECT * FROM atlas_assets WHERE id=? AND owner_id=? AND COALESCE(json_extract(body,'$.cancelPending'),0)=0",identity,owner).first();if(!row)throw new HttpError(404,"素材不存在");
 const role=bodyRole(row),anchor=role.relatedAssetIdentity||role.identity;
 const childWhere="owner_id=? AND deleted_at IS NULL AND COALESCE(json_extract(body,'$.cancelPending'),0)=0 AND json_extract(body,'$.relatedAssetIdentity')=?";
 const mainRow=await query(env,"SELECT "+briefAssetColumns+" FROM atlas_assets WHERE owner_id=? AND id=? AND deleted_at IS NULL",owner,anchor).first();
 const children=(await query(env,"SELECT "+briefAssetColumns+" FROM atlas_assets WHERE "+childWhere+" AND id>? ORDER BY id LIMIT 25",owner,anchor,cursor).all()).results;
 const hasMore=children.length>24,visible=children.slice(0,24),relatives=[...(mainRow?[bodyRole(mainRow)]:[]),...visible.map(briefRole)],main=mainRow?bodyRole(mainRow):null;
 const total=(await query(env,"SELECT COUNT(*) n FROM atlas_assets WHERE "+childWhere,owner,anchor).first()).n+(mainRow?1:0);
 if(role.relatedAssetIdentity&&main)Object.assign(role,{projectNames:main.projectNames,projectIds:main.projectIds,projectName:main.projectName,projectId:main.projectId});
 return json({role,relatives,collectionPage:{anchor,total,nextCursor:hasMore?visible.at(-1).id:null,cursor}});
}
async function uploadState(request,env,owner){const b=await request.json();if(!Array.isArray(b.identities)||b.identities.length>1000||b.identities.some(id=>typeof id!=="string"))throw new HttpError(400,"素材标识无效");const rows=[];for(let i=0;i<b.identities.length;i+=80){const ids=b.identities.slice(i,i+80);rows.push(...(await query(env,"SELECT * FROM atlas_assets WHERE owner_id=? AND (deleted_at IS NULL OR json_extract(body,'$.cancelPending')=1) AND id IN ("+ids.map(()=>"?").join(",")+")",owner,...ids).all()).results)}return json({taskAssets:rows.map(bodyRole)})}
async function manageProject(request,env,owner){
 const b=await request.json();if(typeof b.identity!=="string"||!["rename","merge","delete"].includes(b.action))throw new HttpError(400,"灵感集操作无效");
 const source=await query(env,"SELECT * FROM atlas_projects WHERE id=? AND owner_id=?",b.identity,owner).first();if(!source)throw new HttpError(404,"灵感集不存在");if(SYSTEM_COLLECTIONS.includes(source.name))throw new HttpError(400,"系统灵感集长期保留，不能改名、合并或删除");
 const rows=(await query(env,"SELECT * FROM atlas_assets WHERE owner_id=? AND (json_extract(body,'$.projectName')=? OR EXISTS(SELECT 1 FROM json_each(body,'$.projectNames') WHERE value=?))",owner,source.name,source.name).all()).results;
 if(b.action==="delete"){if(rows.length)throw new HttpError(409,"灵感集仍有关联素材或草稿，请先移出或合并");await query(env,"DELETE FROM atlas_projects WHERE id=? AND owner_id=? AND NOT EXISTS(SELECT 1 FROM atlas_assets WHERE owner_id=? AND (json_extract(body,'$.projectName')=? OR EXISTS(SELECT 1 FROM json_each(body,'$.projectNames') WHERE value=?)))",source.id,owner,owner,source.name,source.name).run();return json({ok:true})}
 let target;
 if(b.action==="merge"){target=await query(env,"SELECT * FROM atlas_projects WHERE id=? AND owner_id=?",b.target,owner).first();if(!target||target.id===source.id)throw new HttpError(400,"请选择另一个灵感集")}
 else{const name=clean(b.name);if(normalize(name)===normalize(source.name)&&name===source.name)return json({ok:true});if(await query(env,"SELECT id FROM atlas_projects WHERE owner_id=? AND name_key=? AND id<>?",owner,owner+"|"+normalize(name),source.id).first())throw new HttpError(409,"名称已存在，请使用合并");target={...source,name,name_key:owner+"|"+normalize(name)}}
 const projects=(await query(env,"SELECT * FROM atlas_projects WHERE owner_id=?",owner).all()).results.filter(p=>p.id!==source.id).concat(target),statements=[query(env,"SELECT CASE WHEN (SELECT COUNT(*) FROM atlas_assets WHERE owner_id=? AND (json_extract(body,'$.projectName')=? OR EXISTS(SELECT 1 FROM json_each(body,'$.projectNames') WHERE value=?)))=? AND EXISTS(SELECT 1 FROM atlas_projects WHERE id=? AND owner_id=? AND name=?) THEN 1 ELSE json('invalid') END",owner,source.name,source.name,rows.length,source.id,owner,source.name)];
 for(const row of rows)statements.push(query(env,"SELECT CASE WHEN EXISTS(SELECT 1 FROM atlas_assets WHERE id=? AND owner_id=? AND revision=?) THEN 1 ELSE json('invalid') END",row.id,owner,row.revision));
 if(b.action==="merge")statements.push(query(env,"SELECT CASE WHEN EXISTS(SELECT 1 FROM atlas_projects WHERE id=? AND owner_id=? AND name=?) THEN 1 ELSE json('invalid') END",target.id,owner,target.name));
 for(const row of rows){const role=JSON.parse(row.body),names=[...new Set((role.projectNames||[role.projectName]).map(n=>n===source.name?target.name:n))],ids=names.map(n=>projects.find(p=>p.name===n)?.id||"");statements.push(query(env,"UPDATE atlas_assets SET body=?,revision=revision+1 WHERE id=? AND owner_id=? AND revision=?",JSON.stringify({...role,projectNames:names,projectIds:ids,projectName:names[0],projectId:ids[0]}),row.id,owner,row.revision))}
 if(b.action==="rename")statements.push(query(env,"UPDATE atlas_projects SET name=?,name_key=? WHERE id=? AND owner_id=?",target.name,target.name_key,source.id,owner));else statements.push(query(env,"DELETE FROM atlas_projects WHERE id=? AND owner_id=?",source.id,owner));
 // Abort the transaction if any asset changed, so project names and memberships stay together.
 try{await getDb(env).batch(statements)}catch{throw new HttpError(409,"素材或灵感集已变化，请刷新重试")}
 return json({ok:true});
}
async function contentDuplicates(env,owner,bytes,mime){
 const contentHash=encode64(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)));
 const legacy=(await query(env,"SELECT * FROM atlas_assets WHERE owner_id=? AND deleted_at IS NULL AND size=? AND mime=? AND json_extract(body,'$.contentHash') IS NULL",owner,bytes.byteLength,mime).all()).results;
 for(const row of legacy){const object=await bucket(env).get(row.original_key);if(!object)continue;const value=encode64(new Uint8Array(await crypto.subtle.digest("SHA-256",await object.arrayBuffer())));await query(env,"UPDATE atlas_assets SET body=json_set(body,'$.contentHash',?) WHERE id=? AND owner_id=? AND json_extract(body,'$.contentHash') IS NULL",value,row.id,owner).run()}
 const duplicate=await query(env,"SELECT * FROM atlas_assets WHERE owner_id=? AND deleted_at IS NULL AND json_extract(body,'$.contentHash')=? AND COALESCE(json_extract(body,'$.cancelPending'),0)=0 ORDER BY created_at LIMIT 1",owner,contentHash).first();return {contentHash,duplicate:duplicate?bodyRole(duplicate):null};
}

async function draftPage(env,owner,cursor="",batch=""){
 if(cursor.length>100||batch.length>200)throw new HttpError(400,"草稿分页参数无效");
 const rows=(await query(env,"SELECT * FROM atlas_assets WHERE owner_id=? AND (deleted_at IS NULL OR json_extract(body,'$.cancelPending')=1) AND json_extract(body,'$.uploadDraft')=1 AND COALESCE(json_extract(body,'$.backupPending'),'')='' AND id>?"+(batch?" AND json_extract(body,'$.uploadBatch')=?":"")+" ORDER BY id LIMIT 101",owner,cursor,...(batch?[batch]:[])).all()).results;
 return {drafts:rows.slice(0,100).map(bodyRole),nextCursor:rows.length>100?rows[99].id:null};
}
