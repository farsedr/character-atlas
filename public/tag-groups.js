const tagGroupRules={

 theme:[[/东方|古风|玄幻|仙侠|修仙|武侠|江湖|国风|宫廷|志怪/,"东方古风"],[/神话|传说|神祇|奇幻|魔法|幻想|童话/,"奇幻神话"],[/科幻|星际|太空|机械|未来|朋克|末日/,"科幻未来"],[/肖像|人物|校园|都市|日常|职场|生活/,"现实人物"],[/自然|风景|花卉|植物|动物|星空/,"自然生灵"],[/建筑|室内|产品|静物|美食|饮品/,"空间静物"]],
 form:[[/人形|人体|类人|真人|拟人/,"角色形态"],[/机器|机甲|载具|机械/,"机械细分"],[/植物|树|藤|花朵/,"非角色主体"],[/兽|龙|鸟|鱼|动物|昆虫/,"动物与生物"],[/光体|能量|流体|烟雾/,"非实体类"]],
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

const tagGroupDefaults={theme:"主题类型",form:"造型特征",material:"材料质感",proportion:"结构比例",mood:"视觉气质",age:"外观阶段",era:"时代背景",gender:"角色设定",clothing:"服装类型",hairstyle:"发型发色",makeup:"妆容细节"};
// Additional model vocabulary is searchable even for older images with a stale
// group. Only an owner's registered terms enter that owner's filter menu.
const tagModelGroups={
 clothing:{
  "日常礼服":"家居服、睡衣、商务装、正装、礼服、婚礼服、舞台服、户外服、Polo衫、夹克、大衣、羽绒服、皮衣、牛仔外套、棒球夹克、工装夹克、长裤、西裤、牛仔裤、工装裤、运动裤、短裤、热裤、半身裙、百褶裙、包臀裙、A字裙、吊带裙、抹胸裙、鱼尾裙、公主裙、连体裤",
  "传统服饰":"宗教服、仪式服、民族服、历史服、曲裾、直裾、齐胸襦裙、齐腰襦裙、褙子、袄裙、比甲、僧袍、武侠服、宫廷服、帝王服、官服、飞鱼服风、古风礼服、敦煌服饰、长衫、和服、浴衣、狩衣、忍者服、武士服、韩服、韩式宫廷服、希腊长袍、罗马托加、中世纪长袍、骑士装、文艺复兴服饰、巴洛克服饰、洛可可礼服、摄政时期服饰、维多利亚服饰、爱德华时代服饰、宫廷礼服、宫廷、民族",
  "职业制服":"工作服、制服、军装、防护服、军官礼服",
  "幻想服装":"战斗服、铠甲、幻想服、科幻服、仙侠服、东方幻想礼服",
  "潮流穿搭":"哥特礼服、极简、奢华、复古、学院、街头、嘻哈、朋克、哥特、Emo、Grunge、哥特洛丽塔、甜系洛丽塔、古典洛丽塔、Y2K、辣妹、甜酷、机能、工装、军事、户外、Old Money、Quiet Luxury、波西米亚、牛仔西部、未来主义、赛博朋克、蒸汽朋克、废土",
  "款式配饰":"Bodysuit、紧身、修身、合体、宽松、Oversize、茧型、A字型、H型、X型、沙漏型、直筒型、层叠型、不对称型、圆领、V领、方领、一字领、船领、立领、翻领、西装领、娃娃领、深V、交领、短袖、五分袖、七分袖、长袖、灯笼袖、喇叭袖、水袖、紧袖、飘袖、单袖、超短、短款、及膝、中长、长款、拖地、高开衩、前短后长、鱼尾、蓬裙、单肩、露腰、露腹、露腿、透视、刺绣、印花、提花、蕾丝、荷叶边、褶皱、珠片、亮片、水钻、珍珠、宝石、铆钉、金属链、流苏、羽毛、毛边、绑带、束带、胸针、徽章、绳结、中国结、盘扣、王冠、皇冠、冕冠、发冠、钗、发夹、帽子、贝雷帽、礼帽、棒球帽、头盔、额饰、花环、光环、项圈、Choker、胸链、手链、臂环、戒指、腰链、脚链、腰带、护腕、护肩、披肩、围巾、面具、眼镜、墨镜、背包、手提包、腰包、武器挂件"
 },
 mood:{
  "温柔治愈":"柔和、柔美、亲和、温暖、纯净、无害感、邻家感、高贵、华贵、奢华、贵族感、王室感、精致、雍容、成熟、自然、生活感",
  "清冷沉静":"克制、冷淡、孤高、清贵、禁欲、厌世、淡漠、松弛、禅意",
  "活泼灵动":"可爱、萌、元气、少女感、少年感、童趣",
  "英气威严":"庄重、帅气、利落、强势、霸气、凌厉、果断、英勇、战士感、军事、自由、冒险",
  "浪漫梦幻":"古典、灵性、神圣、超凡、朦胧、幻觉感、超现实、不真实感、性感、魅惑、风情、冶艳、野性性感、文艺、诗意、怀旧、复古",
  "神秘暗黑":"幽玄、阴郁、哥特、邪魅、邪恶、危险、阴森、恐怖、诡异、疯狂、病态、末日感",
  "未来科技":"科技感、未来感、赛博感、机械感、人工感、数字感、冷科技、实验感、非人感、工业",
  "职业气质":"专业、商务、学术、职场",
  "潮流个性":"街头、潮流、运动、朋克、叛逆"
 }
};
// Index only the shipped vocabulary. Per-owner labels never enter this cache.
const tagCatalogs=new WeakMap();
function tagKey(name){return name.normalize("NFKC").trim().toLowerCase()}
function tagCatalog(spec){
 let catalog=tagCatalogs.get(spec);
 if(catalog)return catalog;
 const names=new Map(),groups=new Map(),variants=new Map();
 const add=(word,name)=>{
  names.set(tagKey(word),name);
  if(!variants.has(name))variants.set(name,new Set([name]));
  variants.get(name).add(word).add(word.normalize("NFKC"));
 };
 for(const g of spec.groups){
  add(g.name,g.name);
  groups.set(g.name,g.name);
  for(const term of g.values){
   add(term,term);
   if(!groups.has(term))groups.set(term,g.name);
  }
 }
 const canonical=name=>names.get(tagKey(name))||name;
 for(const [alias,name] of Object.entries(spec.groupAliases||{}))add(alias,name);
 for(const [alias,name] of Object.entries(spec.aliases||{}))add(alias,canonical(name));
 const children=new Map(spec.groups.map(g=>[g.name,[...g.values]]));
 for(const [parent,list] of Object.entries(tagModelGroups[spec.id]||{})){
  if(!children.has(parent)){
   add(parent,parent);
   groups.set(parent,parent);
   children.set(parent,[]);
  }
  for(const name of list.split("、")){
   // A model term may have since become a built-in detail or alias.
   if(groups.has(canonical(name)))continue;
   add(name,name);
   groups.set(name,parent);
   children.get(parent).push(name);
  }
 }
 const family=name=>groups.get(canonical(name))||"";
 const spellings=name=>[...(variants.get(name)||[name])];
 const contains=(name,q)=>spellings(name).some(n=>tagKey(n).includes(q));
 const known=[...variants.values()].flatMap(words=>[...words]);
 catalog={canonical,family,spellings,contains,known,children};
 tagCatalogs.set(spec,catalog);
 return catalog;
}
function tagGroup(taxonomy,tag){
 const d=taxonomy.find(d=>d.id===tag.dimension);
 if(!d)return "标签类型";
 const name=String(tag.name||"").normalize("NFKC").trim(),terms=tagCatalog(d);
 const exact=terms.family(name);
 if(exact)return exact;
 const supplied=String(tag.groupName||tag.group_name||"").trim();
 if(supplied&&!["新增标签","自定义","自定义标签","其他","未分类","发型与发色","妆容与细节","材料与质感"].includes(supplied))return terms.canonical(supplied);
 const inferred=tagGroupRules[d.id]?.find(([pattern])=>pattern.test(name))?.[1];
 if(inferred)return terms.canonical(inferred);
 if(d.groups.length===1)return d.groups[0].name;
 return tagGroupDefaults[d.id]||"未分类型";
}

// Main style names and detail names use one vocabulary in the browser and Worker.
function styleCatalog(taxonomy){
 const spec=taxonomy.find(d=>d.id==="style");
 if(!spec)return null;
 let catalog=styleCatalog.cache.get(spec);
 if(catalog)return catalog;
 const families=spec.groups.map(g=>g.name),{canonical,family}=tagCatalog(spec);
 function primary(tags){
  const names=tags.filter(t=>t.dimension==="style").map(t=>canonical(t.name));
  return names.find(n=>families.includes(n))||"";
 }
 function details(tags){
  return [...new Set(tags.filter(t=>t.dimension==="style").map(t=>canonical(t.name)).filter(n=>!families.includes(n)))];
 }
 catalog={spec,families,canonical,family,primary,details};
 styleCatalog.cache.set(spec,catalog);
 return catalog;
}
styleCatalog.cache=new WeakMap();

const traitFilters=["clothing","hairstyle","mood","makeup"];
const nestedFilters=["style","theme",...traitFilters];
function galleryDimensions(taxonomy){
 return ["style","theme","gender",...traitFilters].map(id=>taxonomy.find(d=>d.id===id));
}
function galleryGroups(spec,labels=[]){
 const terms=tagCatalog(spec),groups=new Map(spec.groups.map(g=>[g.name,new Set(g.values)]));
 if(spec.id!=="theme"){
  for(const tag of labels){
   if(tag.dimension!==spec.id)continue;
   const name=terms.canonical(tag.name),family=terms.family(name);
   if(family){
    if(family===name)continue;
    if(!groups.has(family))groups.set(family,new Set());
    groups.get(family).add(name);
    continue;
   }
   const supplied=terms.canonical(tag.groupName||tag.group_name||"");
   const inferred=traitFilters.includes(spec.id)&&tagGroupRules[spec.id].find(([pattern])=>pattern.test(tag.name))?.[1];
   const group=groups.get(supplied)||inferred&&groups.get(terms.canonical(inferred));
   if(group)group.add(tag.name);
  }
 }
 return [...groups].map(([name,values])=>({name,values:[...values]}));
}
// Match both the spelling on the image and the original group of a custom tag.
function galleryCriterion(taxonomy,key,value,labels){
 const detail=key.endsWith("Detail"),dim=detail?key.slice(0,-6):key;
 const spec=taxonomy.find(d=>d.id===dim);
 if(!spec||detail&&!nestedFilters.includes(dim))return null;
 const terms=tagCatalog(spec);
 // Legacy free-text themes are kept verbatim. The picker sends the canonical detail.
 if(dim!=="theme"||!detail)value=terms.canonical(value);
 const parent=!detail&&nestedFilters.includes(dim)&&galleryGroups(spec,labels).find(g=>g.name===value);
 const groupNames=parent?terms.spellings(parent.name):[];
 const children=parent&&new Set([...terms.children.get(parent.name),...parent.values]);
 const names=parent?[...groupNames,...[...children].flatMap(terms.spellings)]:terms.spellings(value);
 return {dim,group:parent?parent.name:null,groupNames,names};
}
// One clause per required feature. The terms within a clause are alternatives.
// An explicit match mode only affects the current dimension.
function galleryChoiceLimit(){return 80}
function galleryChoiceCount(filter){
 return filter?.groups.reduce((sum,g)=>sum+(g.details.length||1),0)||0;
}
function galleryFeature(dim,parent,name){
 if(["style","theme","gender"].includes(dim))return dim;
 if(dim==="mood")return name;
 if(dim==="clothing"&&parent==="款式配饰"){
  if(["长裙","短裙"].includes(name))return "裙长";
  if(["长靴","短靴"].includes(name))return "靴长";
  return name;
 }
 if(dim==="makeup"&&parent==="眼妆彩绘")return name;
 if(dim==="makeup"&&parent==="底妆唇色")return name.endsWith("唇")?"唇色":name;
 if(dim==="hairstyle"&&parent==="刘海分缝")return name==="姬发式"?name:name.endsWith("分")?"分缝":"刘海";
 return parent;
}
function galleryFilterClauses(taxonomy,filters,labels=[]){
 if(!filters||Array.isArray(filters)||typeof filters!=="object"||Object.keys(filters).length>24)return null;
 const maxGalleryChoices=galleryChoiceLimit(),clauses=[],valid=s=>typeof s==="string"&&s.length<=40&&!!s.trim();
 let count=0;
 for(const [dim,filter] of Object.entries(filters)){
  // Old clients send the parent and its Detail key as separate strings.
  if(typeof filter==="string"){
   if(!filter)continue;
   if(!valid(filter))return null;
   const term=galleryCriterion(taxonomy,dim,filter,labels);
   if(!term||++count>maxGalleryChoices)return null;
   clauses.push([term]);
   continue;
  }
  if(!filter||!Array.isArray(filter.groups)||!filter.groups.length||filter.groups.length>maxGalleryChoices||
   !["auto","all","any"].includes(filter.mode)||!(dim==="gender"||nestedFilters.includes(dim)))return null;
  const spec=taxonomy.find(d=>d.id===dim),terms=tagCatalog(spec),seen=new Set(),buckets=new Map();
  const families=new Map(galleryGroups(spec,labels).map(g=>[g.name,new Set(g.values)]));
  for(const item of filter.groups){
   if(!item||!valid(item.parent)||!Array.isArray(item.details))return null;
   const parent=terms.canonical(item.parent),details=item.details;
   count+=details.length||1;
   if(count>maxGalleryChoices||seen.has(parent))return null;
   seen.add(parent);
   if(dim==="gender"){
    if(details.length)return null;
   }else if(!families.has(parent))return null;
   for(const raw of details.length?details:[parent]){
    if(!valid(raw))return null;
    const name=terms.canonical(raw);
    if(details.length&&!families.get(parent).has(name))return null;
    const key=filter.mode==="all"?Symbol():filter.mode==="any"?dim:galleryFeature(dim,parent,name);
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(galleryCriterion(taxonomy,details.length?dim+"Detail":dim,name,labels));
   }
  }
  clauses.push(...buckets.values());
 }
 return clauses;
}
// The text search already covers raw labels. Expand aliases and parent names by dimension.
function galleryKeywords(taxonomy,query){
 const q=tagKey(query),criteria=[];
 if(!q)return criteria;
 for(const spec of taxonomy){
  const terms=tagCatalog(spec),names=[],groupNames=[];
  for(const [parent,children] of terms.children){
   const hit=terms.contains(parent,q);
   if(hit)groupNames.push(...terms.spellings(parent));
   for(const name of children)if(hit||terms.contains(name,q))names.push(...terms.spellings(name));
  }
  if(names.length||groupNames.length)criteria.push({dim:spec.id,names:[...groupNames,...names],groupNames});
 }
 return criteria;
}
