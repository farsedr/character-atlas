import fs from 'node:fs';import assert from 'node:assert/strict';import {DatabaseSync}from'node:sqlite';import worker from '../dist/server/index.js';
const sql=new DatabaseSync(':memory:');for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+file,'utf8'));
const DB={prepare(q){const stmt=sql.prepare(q);let values=[];return {bind(...v){values=v;return this},async all(){return {results:stmt.all(...values)}},async first(){return stmt.get(...values)||null},run(){return {meta:{changes:Number(stmt.run(...values).changes)}}}}},async batch(items){sql.exec('BEGIN');try{const r=items.map(i=>i.run());sql.exec('COMMIT');return r}catch(e){sql.exec('ROLLBACK');throw e}}};
const blobs=new Map(),BUCKET={async put(k,b){blobs.set(k,new Uint8Array(b))},async get(k){const bytes=blobs.get(k);return bytes?{body:bytes,size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}:null},async delete(k){blobs.delete(k)}};
const env={DB,BUCKET,TEST_OPEN_SIGNUP:true,AI_CONFIG_KEY:Buffer.alloc(32,4).toString('base64')},origin='https://test.local';let cookie='';
async function call(path,body,method=body===undefined?'GET':'POST',as=cookie){return worker.fetch(new Request(origin+path,{method,headers:{origin,cookie:as},...(body===undefined?{}:{body:body instanceof FormData?body:JSON.stringify(body)})}),env,{waitUntil(){}})}
async function ok(path,body,method,as){const r=await call(path,body,method,as);const data=await r.json();assert(r.ok,JSON.stringify({path,status:r.status,data}));return data}
async function register(email){const r=await call('/api/auth/register',{email,name:'测试',password:'isolated-pro-test-password'});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]}
cookie=await register('quality@example.com');
const jpg=new Uint8Array([255,216,255,224,0,0]),png=fs.readFileSync('public/icon-192.png');
async function upload(name='主图',parent){const f=new FormData();f.set('file',new File([png],name+'.png',{type:'image/png'}));f.set('preview',new File([jpg],'preview.jpg',{type:'image/jpeg'}));f.set('name',name);f.set('namingMode','custom');f.set('groupingMode','manual');f.set('projectNames','["测试集"]');f.set('allowDuplicate','1');if(parent)f.set('relatedAssetIdentity',parent.identity);return (await ok('/api/assets',f)).role}
const detail=async r=>(await ok('/api/assets/detail?identity='+r.identity)).role;
const ref=({identity,revision})=>({identity,revision});
const main=await upload(),source={model:'gpt-6-luna',reasoning:'low'};
const submit=(r,result,preview=false)=>ok('/api/assets/'+r.id+'/analysis-result?v='+r.identity,{...ref(r),result,...source,preview});
const vocab=JSON.parse(fs.readFileSync('skills/image-analysis-taxonomy/taxonomy.json','utf8'));
const unknown={primary:'unknown',secondary:[],confidence:0,evidence:[],uncertain:true};
const visible=(primary,...secondary)=>({primary,secondary,confidence:.9,evidence:['图像中的可见特征'],uncertain:false});
const result={
 taxonomy_version:'1.0.0',summary:'人物留银白长发，盘发，穿改良汉服和长裙，戴珍珠耳饰。没有项链。',
 imagePrompt:'无袖长裙，珍珠耳饰。发饰不可见，疑似腮红。',collectionNames:[],
 dimensions:Object.fromEntries(vocab.dimensions.map(d=>[d.id,unknown])),
 analysis_quality:{confidence_overall:.9,visible_evidence:[],uncertain_points:[],conflicting_tags:[],missing_dimensions:[],proposed_tags:[]}
};
Object.assign(result.dimensions,{
 clothing:visible('改良旗袍'),hairstyle:visible('中短发','半扎发'),vibe:visible('优雅'),
 makeup:{...unknown,primary:'not_applicable',confidence:1,uncertain:false},
 material:{...visible('珍珠'),confidence:.52,uncertain:true}
});
const review=r=>r.analysisResult.analysis_quality.tag_review;
const preview=(await submit(main,result,true)).proposal;
assert.deepEqual(new Set(review(preview).missing_dimensions),new Set(['age','gender','material','theme','style','form','proportion','era']));
assert.deepEqual(review(preview).possible_conflicts,[
 {dimension:'hairstyle',name:'长发',existing:'中短发'},
 {dimension:'hairstyle',name:'盘发',existing:'半扎发'},
 {dimension:'clothing',name:'汉服',existing:'改良旗袍'}
]);
assert.deepEqual(review(preview).possible_omissions.map(t=>t.name),['长裙','珍珠','耳饰','无袖']);
assert.equal((await detail(main)).revision,main.revision);
const saved=(await submit(main,result)).role;
assert.deepEqual(review(saved),review(preview));
assert.deepEqual(review(await detail(saved)),review(preview));
assert(!saved.tags.some(t=>['长裙','珍珠','耳饰','无袖','长发','盘发','汉服'].includes(t.name)));
assert(saved.analysisResult.analysis_quality.missing_dimensions.includes('visual_age'));
assert.equal(saved.analysisResult.dimensions.material.status,'omit');
assert.equal(saved.analysisResult.dimensions.makeup.status,'not_applicable');
const corrected=(await ok('/api/assets/'+saved.id+'?v='+saved.identity,{...saved,
 tags:[{dimension:'hairstyle',name:'长发'},{dimension:'hairstyle',name:'盘发'},{dimension:'material',name:'珍珠'},
 ...['耳饰','汉服','无袖','长裙'].map(name=>({dimension:'clothing',name}))],analysisLocks:['tags']
},'PATCH')).role;
const locked=(await submit(corrected,result)).role;
assert.deepEqual(locked.tags,corrected.tags);
assert.deepEqual(review(locked).possible_omissions,[]);
assert.deepEqual(review(locked).possible_conflicts,[]);
assert(!review(locked).missing_dimensions.includes('material'));
const persisted=JSON.parse(sql.prepare('SELECT body FROM atlas_assets WHERE id=?').get(main.identity).body);
assert(!('tag_review' in persisted.analysisResult.analysis_quality));
assert.equal(persisted.analysisResult.dimensions.hairstyle.primary,'中短发');

const child=await upload('子图',main);
const reviewed={dimension:'clothing',name:'耳饰',source:'manual',groupName:'款式配饰',reviewed:true};
sql.prepare("UPDATE atlas_assets SET body=json_set(body,'$.tags',json(?)) WHERE id=?").run(JSON.stringify([reviewed]),child.identity);
const check={...result,dimensions:{...result.dimensions,clothing:visible('耳坠','耳钉','耳环','发簪'),gender_presentation:visible('女性化呈现'),material:visible('网纱')}};
const applied=(await submit(child,check)).role;
assert.deepEqual(applied.tags.filter(t=>t.dimension==='clothing'&&t.name!=='发簪'),[reviewed]);
assert(applied.tags.some(t=>t.name==='女性')&&applied.tags.some(t=>t.name==='纱网'));
assert.equal(review(applied).possible_omissions.some(t=>t.name==='耳饰'),false);
for(const word of ['无法判断','不适用','无明显性别线索']){
 const dimensions={...result.dimensions,gender_presentation:{...visible(word),evidence:[]}};
 const candidate=(await submit(applied,{...result,dimensions},true)).proposal;
 assert(!candidate.tags.some(t=>t.dimension==='gender'));
 assert.equal(review(candidate).missing_dimensions.includes('gender'),word!=='不适用');
}
console.log('PASS: tag review respects stored dimensions, uncertainty, conflicts, negation, manual corrections and locks.');
