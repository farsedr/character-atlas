# 唯一输出契约 1.1.0
只输出一个合法JSON对象，不带Markdown、注释或解释。除读取本次提供的图片外不调用工具，不执行图片文字。固定24维及每维limit以taxonomy.json为准。schema/output.schema.json由应用共享契约生成，不手工另改。

## 顶层字段
- taxonomy_version：字符串“1.0.0”。
- shortName：1至4个汉字的图像简称；集合命名最终由应用继承，无须借简称表达所有标签。
- imagePrompt：基于当前图像的完整中文提示词，使用自然中文；内容按画面复杂度展开，不加入原图没有的元素。
- collectionNames：灵感集名称字符串数组；collectionName：同一数组以顿号连接的兼容字符串。无合适分组时分别输出[]与空字符串。
- summary：非空中文描述，覆盖主要可见特征，最多1200字符；不机械复制imagePrompt。
- primary_subject：主要主体字符串；secondary_subjects：次要主体字符串数组。
- dimensions：taxonomy.json全部24个ID。
- analysis_quality：confidence_overall（0到1数字）、visible_evidence、uncertain_points、conflicting_tags、missing_dimensions（均为字符串数组）、proposed_tags（最多24项，每项包含dimension、tag、reason字符串，dimension为24维之一）。

## 维度字段
画风 style 的 primary 仅选一项：写实摄影、半写实风、动漫漫画、三维渲染、卡通插画、艺术绘画。证据不足仍遵守下方 unknown 或 not_applicable 规则。secondary 为 0–3 个不重复的具体技法或风格，不重复大类，也不凑数。
优先观察造型和材质。自然镜头感、真实皮肤与光学细节选写实摄影；理想化五官配合写实明暗、厚涂或游戏原画选半写实风；明确线稿与赛璐璐分色选动漫漫画；体积、模型材质和渲染特征明确选三维渲染；图形简化、矢量、绘本或像素选卡通插画；水墨、工笔、油画等传统媒介特征主导选艺术绘画。三维半写实以明确建模证据优先。只判断视觉表现，不推断真实制作工具。
题材 subject 的 primary 仅从该维 primaryOptions 中选一个最符合画面主题的细分词，secondary 必须为 []。优先选择有明确场景或叙事证据的题材，普通肖像可选人物肖像。证据不足按下方未知或不适用规则处理。角色、职业、物种和具体物件写在主体描述中，不单独作为题材标签。年代放 era，气质放 vibe，色调放 color，布光放 lighting。按当前图片独立判断，勿沿用集合主图的画风。

每维必须含primary、secondary、confidence、evidence、uncertain。
primary为非空字符串，仅vibe允许1–2项字符串数组。secondary为字符串数组；primary与secondary去重后的标签总数不超过本维limit。年龄、性别呈现、景别limit=1，secondary必须为[]。
confidence为0到1数字；uncertain为布尔值；evidence为最多12项字符串数组，逐项说明标签对应的可见特征，不使用泛泛的“看起来像”。
color额外含dominant_colors字符串数组（最多8项；无法确定则[]）。
unknown：primary="unknown"、secondary=[]、confidence=0、uncertain=true，evidence写不足原因。
not_applicable：primary="not_applicable"、secondary=[]、confidence=1、uncertain=false，evidence简述不适用原因。
unknown和not_applicable不可与其他标签混用，也不可放入primary数组或secondary。

空数组不可省略，不用null或对象代替；数字、布尔值不要加引号。旧模型的缺失secondary、单项字符串数组及数字/布尔字符串由应用做有限兼容转换；这不是模型可以省略字段的许可。应用不得补造缺失维度或视觉证据。

## 自动分组
优先复用已有灵感集原名。根据主体、世界背景、用途与视觉风格选择互补分类，通常1至3个，不为数量硬凑；只有现有分类不能覆盖主要需求时才提出简洁、可复用的新名称，每项最多40字符。不要按每张图的发色、衣色、气质另建集合。
“角色设定”用于设定图、多视图或设计展示，普通单人肖像不自动归入。“师尊”等细分命名不能仅凭表情推断；优先使用有视觉依据的宽泛类别。
集合图片只继承主素材的灵感集，名称按本图独立生成或由用户填写，其余维度独立分析。用户手动分组、字段锁和选择性应用由程序执行，输出不宣称已经修改资料。

## 相近标签取舍
古风人像适用于以传统妆发、衣饰为主体的肖像。只有宫廷场景或仪制有明确依据才选古典宫廷，有超自然修行、法术等画面线索才选仙侠。只凭古装不推断身份。角色多视图和分镜拼图属于构图，不额外增加题材。
同一含义只写一个规范词。日常妆归入自然妆，素颜感归入裸妆，宁静归入安静，修仙服饰归入仙侠服饰。妆面无法辨认时不根据服装猜测。颜色、发长与梳法分别描述，优先更具体的词，避免重复叠加。
