const tagGroupRules={
 style:[[/漫画|动漫|二次元|赛璐璐|动画/,"动漫漫画"],[/3d|cg|三维|游戏渲染|多边形|体素|ue/i,"三维游戏"],[/摄影|写实|写真|胶片|电影/,"摄影写实"],[/插画|绘本|卡通|矢量|线描/,"卡通插画"],[/油画|水墨|水彩|厚涂|素描|工笔|绘画|版画/,"绘画媒介"],[/玩偶|黏土|羊毛毡|剪纸|木偶/,"手工视觉"],[/故障|拼贴|像素|混合|实验|超现实/,"实验混合"]],
 theme:[[/肖像|头像|半身|全身人物|美人图|人物|群像/,"人物肖像"],[/东方|古风|玄幻|仙侠|修仙|武侠|江湖|国风/,"东方"],[/神话|传说|神祇/,"神话 · 传说设定"],[/科幻|星际|太空|机器人|机甲|未来|朋克|末日/,"科幻"],[/奇幻|魔法|幻想|精灵|童话/,"幻想"],[/校园|都市|日常|职场|生活/,"现实"],[/森林|海洋|山川|花卉|植物|自然|风景|雪山|湖泊/,"自然 · 风景"],[/建筑|室内|城市|宫殿|庭院|城堡/,"建筑 · 空间"],[/产品|静物|珠宝|食物|器物/,"静物 · 物件"],[/动物|宠物|鸟类|生物/,"动物与生物"],[/恐怖|悬疑|惊悚|鬼怪/,"恐怖与悬疑"]],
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

const tagGroupDefaults={style:"艺术风格",theme:"主题类型",form:"造型特征",material:"材料与质感",proportion:"结构比例",mood:"视觉气质",age:"外观阶段",era:"时代背景",gender:"角色设定",clothing:"服装类型",hairstyle:"发型与发色",makeup:"妆容与细节"};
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
 const supplied=String(tag.groupName||tag.group_name||"").trim();
 if(supplied&&!["新增标签","自定义","自定义标签","其他","未分类"].includes(supplied))return supplied;
 for(const [pattern,group] of tagGroupRules[d.id]||[])if(pattern.test(name))return group;
 if(d.groups.length===1)return d.groups[0].name;
 return tagGroupDefaults[d.id]||d.name+"类型";
}
