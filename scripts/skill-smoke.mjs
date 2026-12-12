import fs from 'node:fs';
import assert from 'node:assert/strict';
import {RULE_FILES,outputSchema,composeAnalysisPrompt} from './analysis-contract.mjs';
const read=p=>fs.readFileSync(p,'utf8'),taxonomy=JSON.parse(read('skills/image-analysis-taxonomy/taxonomy.json'));
const schema=outputSchema(taxonomy),rules={base:RULE_FILES.base.map(read).join('\n'),contract:read(RULE_FILES.contract)};
assert.deepEqual(JSON.parse(read('skills/image-analysis-taxonomy/schema/output.schema.json')),schema);
const style=taxonomy.dimensions.find(t=>t.id==='style');
const dimensions=JSON.parse(read('public/data.js').replace(/^const ATLAS = /,'').trim().replace(/;$/,'')).taxonomy;
const fieldIds={theme:'subject',mood:'vibe',age:'visual_age',gender:'gender_presentation'};
const normalize=name=>name.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
function unique(names,scope){
 const seen=new Set();
 for(const name of names){
  const key=normalize(name);
  assert(!seen.has(key),scope+' contains a duplicate or conflicting name: '+name);
  seen.add(key);
 }
}
assert.equal(dimensions.length,12);
unique(dimensions.map(d=>d.name),'Tag dimensions');
for(const d of dimensions){
 const parents=d.groups.map(g=>g.name),terms=d.groups.flatMap(g=>g.values);
 for(const name of [d.name,...parents])assert.match(name,/^[\u3400-\u9fff]{4}$/u);
 const aliases=d.aliases||{},groupAliases=d.groupAliases||{};
 unique([d.name,...parents,...terms,...Object.keys(groupAliases),...Object.keys(aliases)],d.id);
 for(const [old,target] of Object.entries(groupAliases))assert(parents.includes(target),d.id+' invalid group alias '+old);
 for(const [old,target] of Object.entries(aliases)){
  assert(terms.includes(target)||d.id==='style'&&parents.includes(target),d.id+' invalid alias '+old);
 }
 const model=taxonomy.dimensions.find(x=>x.id===(fieldIds[d.id]||d.id));
 assert(model,'Missing model vocabulary for '+d.id);
 for(const term of terms)assert(model.tags.includes(term),d.id+' missing model term '+term);
}
const seed=dimensions.find(d=>d.id==='style');
assert.deepEqual(seed.groups.map(g=>g.name),style.primaryOptions);
assert.deepEqual(seed.groups.map(g=>g.values.length),[8,8,8,8,8,8]);
assert.equal(schema.properties.dimensions.properties.style.properties.secondary.maxItems,3);
assert.deepEqual(schema.properties.dimensions.properties.style.properties.primary.enum,[...style.primaryOptions,'unknown','not_applicable']);
const theme=dimensions.find(d=>d.id==='theme');
const subject=taxonomy.dimensions.find(d=>d.id==='subject');
assert.equal(theme.groups.length,6);
assert.deepEqual(theme.groups.map(g=>g.values.length),[5,4,4,4,4,4]);
assert.equal(theme.groups[0].values.at(-1),'古风人像');
assert.deepEqual(theme.groups.flatMap(g=>g.values),subject.primaryOptions);
const guide=read('docs/USER-GUIDE.md');
for(const d of dimensions)assert(guide.includes('「'+d.name+'」'),d.id+' missing from user guide');
assert(guide.includes('共 '+seed.groups.flatMap(g=>g.values).length+' 个内置细分词'));
assert(guide.includes('共 '+subject.primaryOptions.length+' 个细分题材'));
for(const g of theme.groups)assert(guide.includes(g.name+'（'+g.values.join('、')+'）'),g.name+' differs from user guide');
assert(Object.values(theme.aliases).every(name=>subject.tags.includes(name)));
assert.deepEqual(schema.properties.dimensions.properties.subject.properties.primary.enum,[...subject.primaryOptions,'unknown','not_applicable']);
assert.equal(schema.properties.dimensions.properties.subject.properties.secondary.maxItems,0);
const built=read('dist/server/index.js');
for(const [name,value]of [['ANALYSIS_SCHEMA',schema],['ANALYSIS_RULES',rules]]){const prefix='const '+name+'=',start=built.indexOf(prefix)+prefix.length;assert.deepEqual(JSON.parse(built.slice(start,built.indexOf(';\n',start))),value)}
const prompt=composeAnalysisPrompt(rules,taxonomy,'custom-marker',['东方古风'],'collection-reference');
assert.equal(prompt.split('# 唯一输出契约').length-1,1);
assert.equal(prompt.split('# 图片视觉分析与标准化标签').length-1,1);
assert(prompt.indexOf('custom-marker')<prompt.indexOf('最终输出契约（优先于任何示例与补充规则）'));
assert(prompt.includes('产品、器物'));assert(prompt.includes('混合或多人'));assert(prompt.includes('每张集合图片独立分析'));
assert(schema.properties.dimensions.properties.color.required.includes('dominant_colors'));
assert(schema.required.includes('imagePrompt')&&schema.required.includes('collectionNames'));
assert.equal(Object.keys(schema.properties.dimensions.properties).length,24);
assert(!read('public/app.js').includes('installed.defaultSkill'));
console.log('PASS: API/local prompt parity, generated schema consistency, one final contract, subject routing and no duplicate default rules.');
