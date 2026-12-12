import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=path=>fs.readFileSync(path,'utf8');
const {taxonomy,tagModelGroups,tagGroup,tagCatalog,galleryDimensions,galleryGroups,galleryCriterion,galleryKeywords,galleryFilterClauses}=
 vm.runInNewContext(read('public/data.js')+'\n'+read('public/tag-groups.js')+
  '\n;({taxonomy:ATLAS.taxonomy,tagModelGroups,tagGroup,tagCatalog,galleryDimensions,galleryGroups,galleryCriterion,galleryKeywords,galleryFilterClauses})');
const models=JSON.parse(read('skills/image-analysis-taxonomy/taxonomy.json')).dimensions;
const dimensions=galleryDimensions(taxonomy);
assert.equal(dimensions.length,7);
for(const spec of dimensions){
 const id=spec.id,terms=tagCatalog(spec);
 const initial=galleryGroups(spec);
 assert.deepEqual(initial,spec.groups,id+' must not advertise unused model-only terms');
 const model=models.find(d=>d.id===({theme:'subject',gender:'gender_presentation',mood:'vibe'}[id]||id));
 const labels=model.tags.map(name=>({name,dimension:id,groupName:'未分类'}));
 const full=galleryGroups(spec,labels);
 const seen=new Set();
 for(const [family,list] of Object.entries(tagModelGroups[id]||{})){
  assert.match(family,/^[\u3400-\u9fff]{4}$/u);
  for(const word of list.split('、')){
   assert(!seen.has(word),id+' duplicated model term '+word);
   seen.add(word);
  }
 }
 for(const g of full){
  assert.match(g.name,/^[\u3400-\u9fff]{4}$/u);
  assert.equal(g.values.length,new Set(g.values).size);
 }
 // Gender is flat, with explicit options rather than nested detail controls.
 if(id==='gender'){
  for(const {name} of labels)assert.equal(tagGroup(taxonomy,{dimension:id,name}),'角色设定');
  continue;
 }
 const parents=new Map(full.map(g=>[g.name,galleryCriterion(taxonomy,id,g.name,labels)]));
 const keywords=new Map(full.map(g=>[g.name,galleryKeywords(taxonomy,g.name).find(c=>c.dim===id)]));
 for(const label of labels){
  const {name}=label,canonical=terms.canonical(name),family=tagGroup(taxonomy,label);
  const matching=full.filter(g=>g.name===canonical||g.values.includes(canonical));
  assert.equal(matching.length,1,id+' missing or ambiguous parent for '+name);
  assert.equal(matching[0].name,family,id+' grouped incorrectly '+name);
  assert(parents.get(family).names.includes(name),id+' parent misses '+name);
  assert(keywords.get(family)?.names.includes(name),id+' parent search misses '+name);
  if(family!==canonical)assert(galleryCriterion(taxonomy,id+'Detail',canonical,labels).names.includes(name));
 }
 assert.deepEqual(galleryGroups(spec),initial,'one account cannot populate another account’s menu');
}

const clothing=dimensions.find(d=>d.id==='clothing'),mood=dimensions.find(d=>d.id==='mood');
const labels=[{dimension:'clothing',name:'耳坠'},{dimension:'clothing',name:'耳环'},
 {dimension:'clothing',name:'西装领',groupName:'日常礼服'},{dimension:'mood',name:'科技感',groupName:'视觉气质'}];
const visible=galleryGroups(clothing,labels).find(g=>g.name==='款式配饰').values;
assert(visible.includes('西装领')&&!visible.includes('耳坠')&&!visible.includes('耳环'));
assert.equal(visible.filter(t=>t==='耳饰').length,1);
assert(galleryGroups(mood,labels).some(g=>g.name==='未来科技'&&g.values.includes('科技感')&&!g.values.includes('数字感')));
assert(!galleryGroups(mood).some(g=>g.name==='未来科技'));
assert(galleryCriterion(taxonomy,'clothing','款式配饰',[]).names.includes('西装领'));
assert(!galleryCriterion(taxonomy,'clothing','日常礼服',labels).names.includes('西装领'));

const group=(parent,...details)=>({parent,details}),auto=(...groups)=>({mode:'auto',groups});
const filters={clothing:auto(group('款式配饰','耳坠','西装领')),
 hairstyle:auto(group('基础发色','黑发','亚麻色'),group('扎发披发','侧边编发')),
 mood:auto(group('未来科技','科技感')),makeup:auto(group('底妆唇色','腮红','红唇'))};
const clauses=galleryFilterClauses(taxonomy,filters,labels);
assert.equal(clauses.length,7);
assert(clauses[0][0].names.includes('耳饰')&&clauses[0][0].names.includes('耳环'));
assert.equal(clauses[2].length,2);
assert.equal(galleryFilterClauses(taxonomy,{clothing:auto(group('日常礼服','西装领'))},labels),null);
assert.equal(galleryFilterClauses(taxonomy,{mood:auto(group('未来科技','数字感'))},labels),null);
console.log('Extended tag groups smoke passed');
