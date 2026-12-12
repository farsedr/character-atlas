import fs from 'node:fs';import assert from 'node:assert/strict';import {DatabaseSync}from'node:sqlite';import worker from '../dist/server/index.js';
const sql=new DatabaseSync(':memory:');for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+file,'utf8'));
const DB={prepare(q){const stmt=sql.prepare(q);let values=[];return {bind(...v){values=v;return this},async all(){return {results:stmt.all(...values)}},async first(){return stmt.get(...values)||null},run(){return {meta:{changes:Number(stmt.run(...values).changes)}}}}},async batch(items){sql.exec('BEGIN');try{const r=items.map(i=>i.run());sql.exec('COMMIT');return r}catch(e){sql.exec('ROLLBACK');throw e}}};
const blobs=new Map(),BUCKET={async put(k,b){blobs.set(k,new Uint8Array(b))},async get(k){const bytes=blobs.get(k);return bytes?{body:bytes,size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}:null},async delete(k){blobs.delete(k)}};
const env={DB,BUCKET,TEST_OPEN_SIGNUP:true,AI_CONFIG_KEY:Buffer.alloc(32,4).toString('base64')},origin='https://test.local';let cookie='';
async function call(path,body,method=body===undefined?'GET':'POST',as=cookie){return worker.fetch(new Request(origin+path,{method,headers:{origin,cookie:as},...(body===undefined?{}:{body:body instanceof FormData?body:JSON.stringify(body)})}),env,{waitUntil(){}})}
async function ok(path,body,method,as){const r=await call(path,body,method,as);const data=await r.json();assert(r.ok,JSON.stringify({path,status:r.status,data}));return data}
async function register(email){const r=await call('/api/auth/register',{email,name:'测试',password:'isolated-pro-test-password'});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]}
cookie=await register('pro@example.com');const otherCookie=await register('other@example.com');const user=(await ok('/api/auth/me')).user;
const jpg=new Uint8Array([255,216,255,224,0,0]),png=fs.readFileSync('public/icon-192.png');
async function upload(name='主图',parent,mode='custom'){const f=new FormData();f.set('file',new File([png],name+'.png',{type:'image/png'}));f.set('preview',new File([jpg],'preview.jpg',{type:'image/jpeg'}));f.set('name',name);f.set('namingMode',mode);f.set('groupingMode','manual');f.set('projectNames','["测试集"]');f.set('allowDuplicate','1');if(parent)f.set('relatedAssetIdentity',parent.identity);return (await ok('/api/assets',f)).role}
const detail=async r=>(await ok('/api/assets/detail?identity='+r.identity)).role;
let main=await upload(),second=await upload('第二张'),child=await upload('集合',main);

const route=r=>'/api/assets/'+r.id+'?v='+r.identity,ref=r=>({identity:r.identity,revision:r.revision});
assert.equal(child.name,'集合');assert.notEqual(main.name,child.name);
child=(await ok(route(child),{...child,name:'独立子图',analysisLocks:['name']},'PATCH')).role;assert.equal((await detail(child)).name,'独立子图');
const searchUrl=(q,filters={},extra={})=>'/api/library?'+new URLSearchParams({view:'library',extras:'0',q,filters:JSON.stringify(filters),...extra});
const tag={dimension:'style',name:'侧面剪影'};
child=(await ok(route(child),{...child,tags:[tag]},'PATCH')).role;
for(const url of [searchUrl('独立子图'),searchUrl(tag.name),searchUrl('',{style:tag.name})]){
 const found=await ok(url);
 assert.equal(found.pagination.total,1);assert.equal(found.roles[0].identity,main.identity);
 assert.equal(found.roles[0].matchedCount,1);assert.equal(found.roles[0].matchedChild,child.identity);
 assert.equal((await detail({identity:found.roles[0].matchedChild})).name,'独立子图');
 assert.equal((await ok(url,undefined,'GET',otherCookie)).pagination.total,0);
}
assert.equal((await ok(searchUrl(second.name,{style:tag.name}))).pagination.total,0);
assert.equal((await ok(searchUrl('',{},{}))).pagination.total,2);
const updateStyle=async names=>{child=(await ok(route(child),{...child,tags:names.map(name=>({dimension:'style',name}))},'PATCH')).role};
await updateStyle(['半写实','厚涂']);
for(const url of [searchUrl('半写实风'),searchUrl('',{style:'半写实风'}),searchUrl('',{style:'数字厚涂'})]){
 const hits=await ok(url);assert.equal(hits.roles[0].matchedChild,child.identity);
}
assert.equal((await ok(searchUrl('',{style:'写实摄影'}))).pagination.total,0);
await updateStyle(['艺术绘画','水墨']);
assert.equal((await ok(searchUrl('',{style:'动漫漫画'}))).pagination.total,0);
assert.equal((await ok(searchUrl('',{style:'艺术绘画'}))).roles[0].matchedChild,child.identity);
for(const names of [['半写实风','动漫漫画'],['艺术绘画','日系动漫'],['水墨','工笔','油画','水彩']]){
 assert.equal((await call(route(child),{...child,tags:names.map(name=>({dimension:'style',name}))},'PATCH')).status,400);
}
assert.equal((await ok(searchUrl('',{style:'艺术绘画',styleDetail:'水墨'}))).roles[0].matchedChild,child.identity);
assert.equal((await ok(searchUrl('',{style:'艺术绘画',styleDetail:'素描'}))).pagination.total,0);
child=(await ok(route(child),{...child,tags:[...child.tags,{dimension:'theme',name:'仙侠'}]},'PATCH')).role;
for(const filters of [{theme:'东方古风'},{theme:'东方古风',themeDetail:'仙侠',style:'艺术绘画',styleDetail:'水墨'}]){
 const result=await ok(searchUrl('',filters));assert.equal(result.roles[0].matchedChild,child.identity);
 assert.equal((await ok(searchUrl('',filters),undefined,'GET',otherCookie)).pagination.total,0);
}
assert.equal((await ok(searchUrl('',{theme:'科幻未来'}))).pagination.total,0);
assert.equal((await ok(searchUrl('',{theme:'东方古风',themeDetail:'剑仙'}))).pagination.total,0);
child=(await ok(route(child),{...child,tags:[{dimension:'theme',name:'剑仙',groupName:'仙侠 · 角色设定'}]},'PATCH')).role;
assert.equal((await ok(searchUrl('',{theme:'东方古风',themeDetail:'仙侠'}))).roles[0].matchedChild,child.identity);
child=(await ok(route(child),{...child,tags:[{dimension:'theme',name:'古风人像'}]},'PATCH')).role;
for(const filters of [{theme:'东方古风'},{theme:'东方古风',themeDetail:'古风人像'}]){
 assert.equal((await ok(searchUrl('',filters))).roles[0].matchedChild,child.identity);
}
assert.equal((await ok(searchUrl('',{theme:'东方古风',themeDetail:'仙侠'}))).pagination.total,0);
main=(await ok(route(main),{...main,tags:[{dimension:'style',name:'半写实风'}]},'PATCH')).role;
assert.equal((await ok(searchUrl('',{theme:'东方古风',style:'半写实风'}))).pagination.total,0);

// Seed old data directly so today's PATCH normalization cannot add missing groups
// or replace an old style alias before the filter runs.
const legacyTags=[
 {dimension:'clothing',name:'耳坠',groupName:'旧分类'},
 {dimension:'style',name:'照片写实'},
 {dimension:'clothing',name:'旗袍',groupName:'传统与国风'},
 {dimension:'clothing',name:'修仙/仙侠服饰',groupName:'幻想与二次元'},
 {dimension:'hairstyle',name:'长发',groupName:'发型与发色'},
 {dimension:'hairstyle',name:'半束发',groupName:'束发与披发'},
 {dimension:'makeup',name:'日常妆',groupName:'妆容与细节'},
 {dimension:'mood',name:'清冷',groupName:'性格表现'}
];
assert.equal(sql.prepare("UPDATE atlas_assets SET body=json_set(body,'$.tags',json(?)) WHERE id=?").run(JSON.stringify(legacyTags),child.identity).changes,1);
const combined={};
for(const [id,parent,detailName,otherDetail,otherParent] of [
 ['style','写实摄影','超写实','人像写真','三维渲染'],
 ['clothing','传统服饰','旗袍','汉服','日常礼服'],
 ['hairstyle','头发长度','长发','短发','基础发色'],
 ['makeup','日常妆容','自然妆','裸妆','奇幻特效'],
 ['mood','清冷沉静','清冷','安静','温柔治愈']
]){
 const primary={[id]:parent},selected={...primary,[id+'Detail']:detailName};
 for(const filter of [primary,selected,{[id]:detailName}]){
  const hits=await ok(searchUrl('',filter));
  assert.equal(hits.pagination.total,1,JSON.stringify(filter));
  assert.equal(hits.roles[0].identity,main.identity);
  assert.equal(hits.roles[0].matchedChild,child.identity);
 }
 for(const filter of [{...primary,[id+'Detail']:otherDetail},{[id]:otherParent}]){
  assert.equal((await ok(searchUrl('',filter))).pagination.total,0,JSON.stringify(filter));
 }
 Object.assign(combined,selected);
}
const matchingChildren=await ok(searchUrl('',combined,{matchParent:main.identity}));
assert.deepEqual(matchingChildren.items.map(item=>item.id),[child.identity]);
assert.equal((await ok(searchUrl('',combined),undefined,'GET',otherCookie)).pagination.total,0);
// The cover and child cannot satisfy a combined request with one condition each.
assert.equal((await ok(searchUrl('',{style:'半写实风',hairstyle:'头发长度',hairstyleDetail:'长发'}))).pagination.total,0);
// Old records must match new filters. Old clients must still find canonical records.
const verifyAliases=async()=>{
 for(const [id,group,term,oldGroup,oldTerm] of [
  ['clothing','款式配饰','耳饰','款式与配饰','耳环'],
  ['clothing','传统服饰','旗袍','传统与国风','旗袍'],
  ['clothing','幻想服装','仙侠服饰','幻想与二次元','修仙/仙侠服饰'],
  ['hairstyle','扎发披发','半扎发','束发与披发','半束发'],
  ['makeup','日常妆容','自然妆','日常妆容','日常妆']
 ]){
  for(const [parent,name] of [[group,term],[oldGroup,oldTerm]]){
   for(const url of [searchUrl('',{[id]:parent}),searchUrl('',{[id]:parent,[id+'Detail']:name}),searchUrl(name)]){
    const hits=await ok(url);
    assert.equal(hits.pagination.total,1,decodeURIComponent(url));
    assert.equal(hits.roles[0].matchedChild,child.identity);
   }
  }
 }
};
await verifyAliases();
child=(await ok(route(child),{...child,tags:[...legacyTags,{dimension:'makeup',name:'自然妆'},{dimension:'clothing',name:'耳环'}]},'PATCH')).role;
assert.deepEqual(child.tags.filter(t=>t.name.startsWith('耳')).map(t=>t.name),['耳饰']);
assert.deepEqual(child.tags.filter(t=>t.dimension==='makeup').map(t=>t.name),['自然妆']);
assert(child.tags.some(t=>t.name==='半扎发'&&t.groupName==='扎发披发'));
assert(child.tags.some(t=>t.name==='仙侠服饰'&&t.groupName==='幻想服装'));
await verifyAliases();
await updateStyle([tag.name]);
const sibling=await upload('独立子图二',main);
// Explicit fixtures distinguish same-image intersections from hits split across a collection.
{
 const before=sql.prepare('SELECT id,body FROM atlas_assets').all();
 const group=(parent,...details)=>({parent,details}),auto=(...groups)=>({mode:'auto',groups});
 const seed=(r,dimensions)=>{
  const tags=Object.entries(dimensions).flatMap(([dimension,names])=>names.map(name=>({dimension,name})));
  assert.equal(sql.prepare("UPDATE atlas_assets SET body=json_set(body,'$.tags',json(?)) WHERE id=?").run(JSON.stringify(tags),r.identity).changes,1);
 };
 seed(main,{style:['半写实风'],hairstyle:['棕发','长发']});
 seed(second,{hairstyle:['黑发','双马尾','短发']});
 seed(child,{style:['写实摄影','超写实'],theme:['仙侠'],gender:['女性'],hairstyle:['黑发','双马尾','长发'],
  clothing:['汉服','长裙','发饰'],mood:['清冷','安静','神秘'],makeup:['中式古风妆','红唇','眼线突出']});
 seed(sibling,{hairstyle:['白发','双马尾','长发'],mood:['清冷']});
 const colors=group('基础发色','黑发','白发'),tail=group('扎发披发','双马尾'),long=group('头发长度','长发');
 const hair=auto(colors,tail,long),filter={hairstyle:hair};
 const found=await ok(searchUrl('',filter));
 assert.equal(found.pagination.total,1);
 assert.equal(found.roles[0].identity,main.identity);
 assert.equal(found.roles[0].matchedCount,2);
 const ids=[child.identity,sibling.identity].sort();
 assert.equal(found.roles[0].matchedChild,ids[0]);
 const matchesFor=async (q,extra={})=>(await ok(searchUrl(q,filter,{matchParent:main.identity,project:'测试集',...extra}))).items.map(r=>r.id);
 assert.deepEqual(await matchesFor(''),ids);
 assert.deepEqual(await matchesFor('',{after:ids[0]}),[ids[1]]);
 assert.deepEqual(await matchesFor('独立子图二'),[sibling.identity]);
 assert.deepEqual(await matchesFor('主图'),[]);
 assert.equal((await ok(searchUrl('',filter),undefined,'GET',otherCookie)).pagination.total,0);
 const total=async filters=>(await ok(searchUrl('',filters))).pagination.total;
 assert.equal(await total({hairstyle:{...hair,mode:'all'}}),0);
 assert.equal(await total({hairstyle:{...hair,mode:'any'}}),2);
 assert.equal(await total({hairstyle:auto(group('基础发色','棕发'),tail)}),0);
 assert.equal(await total({hairstyle:auto(group('基础发色','白发'),group('头发长度','短发'))}),0);
 const page=await ok(searchUrl('',{hairstyle:auto(colors,tail)},{size:1,page:2}));
 assert.equal(page.pagination.total,2);assert.deepEqual(page.roles.map(r=>r.identity),[second.identity]);

 const seven={
  style:auto(group('写实摄影','超写实'),group('艺术绘画')),theme:auto(group('东方古风'),group('科幻未来')),
  gender:auto(group('女性'),group('男性')),hairstyle:hair,
  clothing:auto(group('传统服饰','汉服'),group('款式配饰','长裙','发饰')),
  mood:auto(group('清冷沉静','清冷','安静'),group('神秘暗黑','神秘')),
  makeup:auto(group('古典舞台','中式古风妆'),group('底妆唇色','红唇'),group('眼妆彩绘','眼线突出'))
 };
 const full=await ok(searchUrl('超写实',seven));
 assert.equal(full.pagination.total,1);assert.equal(full.roles[0].matchedCount,1);
 assert.equal(full.roles[0].matchedChild,child.identity);
 assert.equal(await total({...seven,hairstyle:auto(group('基础发色','白发'))}),0);
 assert.equal(await total({...seven,mood:auto(group('清冷沉静','清冷','沉稳'))}),0);
 assert.equal(await total({...seven,clothing:auto(group('款式配饰','长裙','项链'))}),0);
 assert.equal(await total({...seven,style:auto(group('半写实风'))}),0);
 // A legacy image may have only the custom term, with its parent in the owner's registry.
 const custom='旧词库肖像';
 sql.prepare("INSERT INTO atlas_labels (key,dimension,name,source,created_at,owner_id,group_name) VALUES (?,?,?,?,?,?,?)")
  .run('fixture-style','style',custom,'manual',new Date().toISOString(),user.id,'写实摄影');
 seed(child,{style:[custom],hairstyle:['黑发']});
 for(const parent of [group('写实摄影'),group('写实摄影',custom)]){
  const filters={style:auto(parent,group('艺术绘画')),hairstyle:auto(colors)};
  assert.equal((await ok(searchUrl('',filters))).roles[0].matchedChild,child.identity);
 }
 for(const invalid of [{...hair,mode:'bad'},auto(group('基础发色','长发')),auto(group('未知分组')),{mode:'any',groups:[]},auto({parent:'头发长度',details:'长发'})]){
  assert.equal((await call(searchUrl('',{hairstyle:invalid}))).status,400);
 }
 for(const row of before)sql.prepare('UPDATE atlas_assets SET body=? WHERE id=?').run(row.body,row.id);
}
const matches=await ok(searchUrl('独立子图',{}, {matchParent:main.identity}));
assert.deepEqual(matches.items.map(i=>i.id).sort(),[sibling.identity,child.identity].sort());
assert.equal((await ok(searchUrl('独立子图'))).roles[0].matchedCount,2);
assert.equal((await ok('/api/assets/revision?identity='+child.identity)).revision,child.revision);
assert.equal((await ok('/api/assets/revision?identity='+child.identity,undefined,'GET',otherCookie)).revision,null);
const childRevision=child.revision,childImageUrl=child.imageUrl;main=(await ok(route(main),{...main,name:'主图改名'},'PATCH')).role;child=await detail(child);assert.equal(child.revision,childRevision);assert.equal(child.imageUrl,childImageUrl);assert.equal(child.name,'独立子图');assert.deepEqual(child.projectNames,main.projectNames);
const vocab=JSON.parse(fs.readFileSync('skills/image-analysis-taxonomy/taxonomy.json','utf8'));
const result={taxonomy_version:'1.0.0',shortName:'月下倩影',imagePrompt:'人物位于月光下',summary:'独立分析的图片',collectionNames:['其他分类'],dimensions:Object.fromEntries(vocab.dimensions.map(d=>[d.id,{primary:'unknown',secondary:[],confidence:0,evidence:['证据不足'],uncertain:true}])),analysis_quality:{confidence_overall:.7,visible_evidence:[],uncertain_points:[],conflicting_tags:[],missing_dimensions:[],proposed_tags:[]}};
const analyze=async r=>(await ok('/api/assets/'+r.id+'/analysis-result?v='+r.identity,{...ref(r),result,model:'gpt-6-luna',reasoning:'low'})).role;
child=await analyze(child);assert.equal(child.name,'独立子图');
let ai=await upload('待分析子图',main,'ai');ai=await analyze(ai);assert.equal(ai.name,'月下倩影');assert.deepEqual(ai.projectNames,main.projectNames);
const copied=(await ok('/api/assets/copy-to-collection',{mainIdentity:main.identity,mainRevision:main.revision,...ref(second)})).role;assert.equal(copied.name,second.name);
const oldNumber=main.id,oldMainIdentity=main.identity;const promoted=await ok('/api/assets/promote',{mainIdentity:main.identity,mainRevision:main.revision,...ref(ai),deletePrevious:false});assert.equal(promoted.role.name,'月下倩影');assert.equal(promoted.role.id,oldNumber);assert.equal((await detail({identity:oldMainIdentity})).name,'主图改名');assert.equal((await detail(child)).name,'独立子图');
const now=promoted.role;const replace=await ok('/api/assets/promote',{mainIdentity:now.identity,mainRevision:now.revision,...ref(await detail(child)),deletePrevious:true});assert.equal(replace.role.name,'独立子图');assert.equal(replace.role.id,oldNumber);assert.equal((await detail(second)).name,'第二张');
const download=await call(replace.role.downloadUrl);assert(decodeURIComponent(download.headers.get('content-disposition')).includes('独立子图.png'));
sql.close();console.log('PASS: same-image combination filters, aliases, modes and collection pagination; independent child upload/edit/name lock/AI name; parent rename isolation; copy preserves name; promotion and deletion replacement preserve individual names and display number.');
