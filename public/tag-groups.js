const tagGroupRules={

 theme:[[/东方|古风|玄幻|仙侠|修仙|武侠|江湖|国风|宫廷|志怪/,"东方古风"],[/神话|传说|神祇|奇幻|魔法|幻想|童话/,"奇幻神话"],[/科幻|星际|太空|机械|未来|朋克|末日/,"科幻未来"],[/肖像|人物|校园|都市|日常|职场|生活/,"现实人物"],[/自然|风景|花卉|植物|动物|星空/,"自然生灵"],[/建筑|室内|产品|静物|美食|饮品/,"空间静物"]],
 form:[[/人形|人体|类人|真人|拟人/,"角色形态"],[/机器|机甲|载具|机械/,"机械细分"],[/植物|树|藤|花朵/,"非角色主体"],[/兽|龙|鸟|鱼|动物|昆虫/,"动物与生物"],[/光体|能量|流体|烟雾/,"非实体形态"]],
 material:[[/金属|玻璃|金银|黄金|白银|铜|钢|铁|宝石|珠宝|珍珠|水晶|陶瓷|钻石/,"硬质材料"],[/薄纱|丝绸|缎|蕾丝|织|棉|麻|毛呢|羊毛|绒|牛仔/,"织物细分"],[/皮肤|皮革|毛发|鳞片|羽毛|甲壳/,"皮肤与生物"],[/光泽|半透明|透明|高光|哑光|光滑|粗糙|反射|湿润|珠光|虹彩/,"表面质感"],[/全息|能量|发光|冰晶|烟雾/,"幻想质感"]],
 proportion:[[/构图|景别|特写|半身|全身|远景|中景|视角/,"构图与场景"],[/头身|长腿|短肢|大头|局部/,"角色细分"],[/纤细|修长|强壮|丰满|体型|肌肉|娇小|匀称/,"体型特征"],[/比例|写实|理想化|q版|风格化/i,"比例"]],
 mood:[[/清冷|高冷|冷峻|淡漠|冷艳|忧郁|孤寂|安静|沉稳/,"清冷沉静"],[/活泼|可爱|灵动|俏皮|天真|元气|呆萌/,"活泼灵动"],[/威严|肃穆|英气|史诗|勇敢|压迫|洒脱/,"英气威严"],[/神秘|暗黑|诡谲|怪诞|阴森/,"神秘暗黑"],[/梦幻|仙气|浪漫|空灵|神圣|妩媚|复古/,"浪漫梦幻"],[/温柔|优雅|端庄|华贵|高贵|柔美|治愈|宁静|成熟/,"温柔治愈"]],
 age:[[/婴|幼|儿童|少年|青年|成人|成年|中年|老年|高龄|年龄/,"外观阶段"]],
 era:[[/幻想|架空|仙侠|玄幻|朋克|末日|星际/,"幻想背景"],[/当代|现代|未来/,"现代与架空"],[/唐|宋|秦|汉|清|明|魏晋|民国|中国/,"东方历史细分"],[/世纪|希腊|罗马|欧洲|维多利亚|文艺复兴|巴洛克/,"世界历史细分"]],
 gender:[[/女性|男性|性别|中性|性化|双性/,"角色设定"]],
 clothing:[[/幻想|仙侠|修仙|精灵|魔法|神女|铠甲|修士/,"幻想与二次元"],[/古风|东方|汉服|和服|旗袍|传统|襦裙|古装/,"传统与国风"],[/制服|职业|军装|护士|警服/,"制服与职业"],[/街头|机能|朋克|哥特|洛丽塔/,"亚文化与流行"],[/礼服|休闲|日常|泳装|运动|西装|婚纱/,"日常与礼服"],[/露肩|无袖|吊带|抹胸|宽袖|领|开衩|紧身|层叠|修身|透视|廓形|裙|袍|披风|饰|金属链|刺绣/,"款式与配饰"]],
 hairstyle:[[/刘海|中分|偏分|分缝/,"刘海与分缝"],[/马尾|辫|盘|扎发|束发|披|丸子|编发|发髻/,"束发与披发"],[/挑染|渐变|双色|彩虹|粉发|蓝发|紫发|染发/,"彩色与挑染"],[/黑发|白发|金发|棕发|灰发|银发/,"基础发色"],[/卷|直发|蓬松|波浪|湿发|凌乱/,"卷直与质感"],[/长发|短发|及腰|及肩/,"头发长度"]],
 makeup:[[/眼|睫毛|彩绘/,"眼妆与彩绘"],[/底妆|唇|水光肌|珠光肌/,"底妆与唇妆"],[/古风|唐妆|古典|舞台|戏曲/,"古典与舞台"],[/幻想|仙|精灵|未来|赛博|战损/,"幻想妆容"],[/复古|暗黑|时尚|烟熏|哥特|欧美|杂志/,"时尚妆容"],[/自然|清透|素颜|裸妆|日常|韩系|日系/,"日常妆容"]]
 };

const tagGroupDefaults={theme:"主题类型",form:"造型特征",material:"材料与质感",proportion:"结构比例",mood:"视觉气质",age:"外观阶段",era:"时代背景",gender:"角色设定",clothing:"服装类型",hairstyle:"发型与发色",makeup:"妆容与细节"};
// Only the shipped taxonomy is indexed. User-supplied labels and group names stay request-local.
const tagGroupIndexes=new WeakMap();
function tagGroup(taxonomy,tag){
 let index=tagGroupIndexes.get(taxonomy);
 if(!index){
  index=new Map();
  for(const dimension of taxonomy){
   if(index.has(dimension.id))continue;
   const groups=new Map();
   for(const group of dimension.groups)for(const value of group.values){
    const key=value.normalize("NFKC").toLowerCase();
    if(!groups.has(key))groups.set(key,group.name);
   }
   index.set(dimension.id,{dimension,groups});
  }
  tagGroupIndexes.set(taxonomy,index);
 }
 const entry=index.get(tag.dimension);
 if(!entry)return "标签类型";
 const name=String(tag.name||"").normalize("NFKC").trim(),d=entry.dimension;
 const exact=entry.groups.get(name.toLowerCase());
 if(exact!==undefined)return exact;
 if(d.id==="theme"&&Object.hasOwn(d.aliases,name))return entry.groups.get(d.aliases[name].toLowerCase());
 if(d.id==="style"){
  const styles=styleCatalog(taxonomy);
  return styles.family(name)||String(tag.groupName||tag.group_name||"").trim()||"未分类";
 }
 const supplied=String(tag.groupName||tag.group_name||"").trim();
 if(supplied&&!["新增标签","自定义","自定义标签","其他","未分类"].includes(supplied))return supplied;
 for(const [pattern,group] of tagGroupRules[d.id]||[])if(pattern.test(name))return group;
 if(d.groups.length===1)return d.groups[0].name;
 return tagGroupDefaults[d.id]||d.name+"类型";
}

// Main style names and detail names use one vocabulary in the browser and Worker.
function styleCatalog(taxonomy){
 const spec=taxonomy.find(d=>d.id==="style");
 if(!spec)return null;
 let catalog=styleCatalog.cache.get(spec);
 if(catalog)return catalog;
 const families=spec.groups.map(g=>g.name),exact=new Map(),aliases=new Map();
 for(const g of spec.groups){
  exact.set(g.name,g.name);
  for(const name of g.values){exact.set(name.toLowerCase(),g.name);aliases.set(name.toLowerCase(),name)}
 }
 for(const [alias,name] of Object.entries(spec.aliases||{})){
  aliases.set(alias.toLowerCase(),name);
  exact.set(alias.toLowerCase(),exact.get(name.toLowerCase()));
 }
 const canonical=name=>aliases.get(name.toLowerCase())||name;
 function family(name){
  const key=name.toLowerCase();
  return exact.get(key)||"";
 }
 function primary(tags){
  const names=tags.filter(t=>t.dimension==="style").map(t=>t.name);
  return names.find(n=>families.includes(n))||"";
 }
 function details(tags){
  return [...new Set(tags.filter(t=>t.dimension==="style").map(t=>canonical(t.name)).filter(n=>!families.includes(n)))];
 }
 catalog={spec,families,exact,canonical,family,primary,details};
 styleCatalog.cache.set(spec,catalog);
 return catalog;
}
styleCatalog.cache=new WeakMap();

// A filter group also covers legacy images that only carry a detail tag.
const traitFilters=["clothing","hairstyle","mood","makeup"];
const nestedFilters=["style","theme",...traitFilters];
function galleryDimensions(taxonomy){
 return ["style","theme","gender",...traitFilters].map(id=>taxonomy.find(d=>d.id===id));
}
function galleryGroups(spec,labels){
 const groups=new Map(spec.groups.map(g=>[g.name,new Set(g.values)]));
 if(spec.id!=="theme"){
  for(const tag of labels){
   if(tag.dimension!==spec.id||groups.has(tag.name))continue;
   if(groups.has(tag.groupName))groups.get(tag.groupName).add(tag.name);
   else if(traitFilters.includes(spec.id)){
    // Older libraries used a single group for all hair or makeup tags.
    const inferred=tagGroupRules[spec.id].find(([pattern])=>pattern.test(tag.name))?.[1];
    const group=inferred||"其他";
    if(!groups.has(group))groups.set(group,new Set());
    groups.get(group).add(tag.name);
   }
  }
 }
 return [...groups].map(([name,values])=>({name,values:[...values]}));
}
function galleryCriterion(taxonomy,key,value,labels){
 const detail=key.endsWith("Detail"),dim=detail?key.slice(0,-6):key;
 const spec=taxonomy.find(d=>d.id===dim);
 if(!spec||detail&&!nestedFilters.includes(dim))return null;
 if(dim==="style")value=styleCatalog(taxonomy).canonical(value);
 const group=!detail&&nestedFilters.includes(dim)&&galleryGroups(spec,labels).find(g=>g.name===value);
 const names=new Set(group?[value,...group.values]:[value]);
 for(const [alias,term] of Object.entries(spec.aliases||{}))if(names.has(term))names.add(alias);
 return {dim,group:group?group.name:null,names:[...names]};
}
