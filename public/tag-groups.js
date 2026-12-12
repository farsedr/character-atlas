const tagGroupRules={

 theme:[[/东方|古风|玄幻|仙侠|修仙|武侠|江湖|国风|宫廷|志怪/,"东方古风"],[/神话|传说|神祇|奇幻|魔法|幻想|童话/,"奇幻神话"],[/科幻|星际|太空|机械|未来|朋克|末日/,"科幻未来"],[/肖像|人物|校园|都市|日常|职场|生活/,"现实人物"],[/自然|风景|花卉|植物|动物|星空/,"自然生灵"],[/建筑|室内|产品|静物|美食|饮品/,"空间静物"]],
 form:[[/人形|人体|类人|真人|拟人/,"角色形态"],[/机器|机甲|载具|机械/,"机械细分"],[/植物|树|藤|花朵/,"非角色主体"],[/兽|龙|鸟|鱼|动物|昆虫/,"动物与生物"],[/光体|能量|流体|烟雾/,"非实体形态"]],
 material:[[/金属|玻璃|金银|黄金|白银|铜|钢|铁|宝石|珠宝|珍珠|水晶|陶瓷|钻石/,"硬质材料"],[/薄纱|丝绸|缎|蕾丝|织|棉|麻|毛呢|羊毛|绒|牛仔/,"织物细分"],[/皮肤|皮革|毛发|鳞片|羽毛|甲壳/,"皮肤与生物"],[/光泽|半透明|透明|高光|哑光|光滑|粗糙|反射|湿润|珠光|虹彩/,"表面质感"],[/全息|能量|发光|冰晶|烟雾/,"幻想质感"]],
 proportion:[[/构图|景别|特写|半身|全身|远景|中景|视角/,"构图与场景"],[/头身|长腿|短肢|大头|局部/,"角色细分"],[/纤细|修长|强壮|丰满|体型|肌肉|娇小|匀称/,"体型特征"],[/比例|写实|理想化|q版|风格化/i,"比例"]],
 mood:[[/梦幻|神圣|神秘|空灵|朦胧|暗黑|浪漫|氛围|未来|科技|赛博/,"氛围表现"],[/清冷|优雅|端庄|华贵|高贵|柔美|妩媚|英气|成熟|活泼|可爱/,"性格表现"]],
 age:[[/婴|幼|儿童|少年|青年|成人|成年|中年|老年|高龄|年龄/,"外观阶段"]],
 era:[[/幻想|架空|仙侠|玄幻|朋克|末日|星际/,"幻想背景"],[/当代|现代|未来/,"现代与架空"],[/唐|宋|秦|汉|清|明|魏晋|民国|中国/,"东方历史细分"],[/世纪|希腊|罗马|欧洲|维多利亚|文艺复兴|巴洛克/,"世界历史细分"]],
 gender:[[/女性|男性|性别|中性|性化|双性/,"角色设定"]],
 clothing:[[/头饰|额饰|肩饰|首饰|珍珠|宝石|珠片|链|刺绣|提花|装饰/,"装饰与配饰"],[/露肩|无袖|吊带|抹胸|宽袖|领|开衩|紧身|层叠|修身|透视|廓形/,"款式与配饰"],[/幻想|仙侠|修仙|精灵|魔法|神女/,"幻想与二次元"],[/古风|东方|汉服|和服|旗袍|传统/,"传统与国风"],[/制服|职业|军装|护士|警服/,"制服与职业"],[/礼服|休闲|日常|泳装|运动|西装/,"日常与特定场合"]],
 hairstyle:[[/发|刘海|马尾|辫|盘|卷|披/,"发型与发色"]],
 makeup:[[/妆|唇|睫毛|眼影|眼线|底妆|彩绘|水光肌/,"妆容与细节"]]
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

// Include legacy terms without adding them to the dropdowns or rewriting saved tags.
function themeFilterNames(spec,key,value){
 const group=key==="theme"&&spec.groups.find(g=>g.name===value);
 const names=new Set(group?[value,...group.values]:[value]);
 for(const [alias,term] of Object.entries(spec.aliases))if(names.has(term))names.add(alias);
 return [...names];
}
