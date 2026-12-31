// 生化实验规范化流程卡片（SOP）：每步含建议计时时长（分钟），可插入每日日程
// 仅作教学与实验准备参考，实际操作以所在实验室 SOP 与指导教师要求为准

const SOP_CATEGORIES = ['全部', '蛋白提取', '蛋白定量', '电泳与免疫', '酶活性', '代谢物测定', '核酸', '微生物染色', '实验准备', '数据分析', '自定义'];

const SOP_TEMPLATES = [
  {
    id: 'sop-bradford',
    title: 'Bradford 法测定蛋白质浓度',
    category: '蛋白定量',
    summary: '考马斯亮蓝 G-250 与蛋白结合后最大吸收峰移至 595 nm，用标准曲线定量。',
    caution: '染液易产生泡沫，加样后轻缓混匀；比色前擦净比色杯外壁，30 min 内完成读数。',
    steps: [
      { name: '配制标准蛋白梯度', detail: '用 BSA 配制 0、200、400、600、800、1000 μg/mL 标准系列，编号。', minutes: 5 },
      { name: '加标准品与待测样本', detail: '各取 20 μL 标准液与待测液分别加入干净试管，设空白管。', minutes: 3 },
      { name: '加入考马斯亮蓝染液', detail: '每管加 1 mL G-250 染液，轻缓涡旋混匀，避免起泡。', minutes: 2 },
      { name: '室温显色静置', detail: '室温避光静置 5 min，使染料与蛋白充分结合。', minutes: 5 },
      { name: '595 nm 比色', detail: '以空白管调零，依次测定各管 A595 并记录。', minutes: 4 },
      { name: '绘制标准曲线并计算', detail: '以浓度为横轴、吸光度为纵轴拟合标准曲线，代入样本 A595 求浓度并乘稀释倍数。', minutes: 5 },
    ],
  },
  {
    id: 'sop-biuret',
    title: '双缩脲法测定血清总蛋白',
    category: '蛋白定量',
    summary: '碱性条件下 Cu²⁺ 与肽键形成紫红色络合物，540 nm 比色定量。',
    caution: '须设置标准管与空白管；高脂血或严重溶血样本应先离心去脂或重新采血。',
    steps: [
      { name: '准备标准管与样本管', detail: '取标准血清与待测血清各 20 μL，另设蒸馏水空白管。', minutes: 5 },
      { name: '加入双缩脲试剂', detail: '各管加入 2 mL 双缩脲试剂，立即混匀。', minutes: 2 },
      { name: '37℃ 水浴显色', detail: '37℃ 水浴孵育 10 min（或室温放置 30 min）。', minutes: 10 },
      { name: '540 nm 比色', detail: '空白调零，测定标准管与样本管吸光度。', minutes: 3 },
      { name: '计算总蛋白浓度', detail: '按 标准浓度 ×（样本 A / 标准 A）计算，必要时乘稀释倍数。', minutes: 5 },
    ],
  },
  {
    id: 'sop-sds-page',
    title: 'SDS-PAGE 聚丙烯酰胺凝胶电泳',
    category: '电泳与免疫',
    summary: 'SDS 使蛋白变性并带上均一负电荷，按分子量大小在凝胶中分离。',
    caution: '丙烯酰胺有神经毒性，配胶戴手套；凝胶聚合时间受温度影响，可按需延长等待。',
    steps: [
      { name: '配制并灌注分离胶', detail: '按目标分子量选浓度（如 12%），灌胶后水封，静置聚合。', minutes: 30 },
      { name: '配制并灌注浓缩胶', detail: '倒去水层，灌入浓缩胶并插入梳子，待聚合后小心拔梳。', minutes: 20 },
      { name: '样本变性处理', detail: '样品加 5× Loading Buffer，95℃ 加热 5 min 后冷却离心。', minutes: 8 },
      { name: '加电泳缓冲液与上样', detail: '装好电泳槽，加 Tris-Glycine 缓冲液，每孔上样 10–20 μg。', minutes: 8 },
      { name: '恒压电泳', detail: '浓缩胶 80 V，进入分离胶后调至 120 V，溴酚蓝接近胶底时停止。', minutes: 50 },
      { name: '染色与脱色', detail: '考马斯亮蓝 R-250 染色后，用脱色液反复脱色至背景清晰。', minutes: 35 },
    ],
  },
  {
    id: 'sop-elisa',
    title: 'ELISA 双抗体夹心法检测抗原',
    category: '电泳与免疫',
    summary: '固相包被一抗捕获抗原，再与酶标二抗形成复合物，TMB 显色后 450 nm 定量。',
    caution: '全程避免孔间交叉污染；洗板要拍干；显色时间严格一致，及时加终止液。',
    steps: [
      { name: '包被一抗', detail: '用包被缓冲液稀释一抗，每孔 100 μL，4℃ 过夜或 37℃ 孵育 2 h。', minutes: 120 },
      { name: '洗板与封闭', detail: 'PBST 洗 3 次，加 5% BSA 或脱脂奶粉 200 μL，37℃ 封闭。', minutes: 65 },
      { name: '加标准品与待测样本', detail: '标准品做梯度稀释，每孔 100 μL，37℃ 孵育使抗原充分结合。', minutes: 60 },
      { name: '洗板', detail: 'PBST 洗 3 次，每次 30 s，拍干孔内残液。', minutes: 6 },
      { name: '加酶标二抗', detail: '按说明书稀释 HRP 标记二抗，每孔 100 μL，37℃ 避光孵育。', minutes: 45 },
      { name: '洗板与 TMB 显色', detail: '洗板 3 次后加 TMB 显色液 100 μL，避光显色至蓝色适中。', minutes: 20 },
      { name: '终止与 450 nm 读板', detail: '加 2 mol/L H₂SO₄ 50 μL 终止，30 min 内用酶标仪 450 nm 读数。', minutes: 8 },
    ],
  },
  {
    id: 'sop-god-pod',
    title: 'GOD-POD 法测定血清葡萄糖',
    category: '代谢物测定',
    summary: '葡萄糖氧化酶生成 H₂O₂，过氧化物酶催化显色，505 nm 比色定量血糖。',
    caution: '样本采集后及时分离血清；试剂避免污染，显色后 30 min 内比色完毕。',
    steps: [
      { name: '准备空白/标准/样本管', detail: '分别加蒸馏水、葡萄糖标准液、待测血清各 10 μL。', minutes: 5 },
      { name: '加酶酚混合试剂', detail: '各管加入 1 mL GOD-POD 酶试剂，轻摇混匀。', minutes: 2 },
      { name: '37℃ 水浴孵育', detail: '37℃ 准确水浴 10 min，使酶促显色反应完全。', minutes: 10 },
      { name: '505 nm 比色', detail: '空白调零，测定标准管与样本管吸光度。', minutes: 3 },
      { name: '计算血糖浓度', detail: '按标准浓度 ×（样本 A / 标准 A）计算，核对质控范围并报告。', minutes: 5 },
    ],
  },
  {
    id: 'sop-cat',
    title: '紫外分光法测定过氧化氢酶活性',
    category: '酶活性',
    summary: 'CAT 分解 H₂O₂ 使 240 nm 吸光度下降，按单位时间下降速率计算酶活力。',
    caution: '组织匀浆全程在冰上操作；H₂O₂ 现配现用，比色杯需石英材质且无划痕。',
    steps: [
      { name: '制备组织匀浆', detail: '取组织加预冷磷酸缓冲液冰上匀浆，离心取上清备用。', minutes: 15 },
      { name: '预热缓冲液与底物', detail: '磷酸缓冲液与 H₂O₂ 底物置 25℃ 平衡温度。', minutes: 5 },
      { name: '240 nm 连续监测', detail: '加入酶液迅速混匀，记录 60 s 内 A240 下降值，做空白对照。', minutes: 5 },
      { name: '蛋白定量与比活力计算', detail: '测匀浆上清蛋白浓度，换算 U/mg prot 并整理原始数据。', minutes: 10 },
    ],
  },
  {
    id: 'sop-dna-extract',
    title: '基因组 DNA 提取与纯度鉴定',
    category: '核酸',
    summary: '裂解细胞后经抽提、沉淀、洗涤再溶解，用 A260/A280 评价纯度。',
    caution: '操作轻柔避免 DNA 断裂；离心前配平；乙醇洗涤后勿过度干燥以免难溶。',
    steps: [
      { name: '样本裂解', detail: '加裂解液与蛋白酶 K，55℃ 孵育至组织完全裂解。', minutes: 15 },
      { name: '酚氯仿抽提与离心', detail: '加等体积酚:氯仿:异戊醇，轻摇乳化后高速离心分层。', minutes: 15 },
      { name: '异丙醇沉淀 DNA', detail: '小心吸取水相，加 0.6 倍体积异丙醇，轻柔颠倒至絮状沉淀析出。', minutes: 10 },
      { name: '乙醇洗涤与晾干', detail: '离心弃上清，用 75% 乙醇洗 2 次，室温晾干至无醇味。', minutes: 10 },
      { name: 'TE 溶解与纯度测定', detail: '加 TE 溶解，测 A260/A280（纯 DNA 约 1.8）并琼脂糖胶检质量。', minutes: 12 },
    ],
  },
  {
    id: 'sop-gram',
    title: '革兰氏染色（规范计时版）',
    category: '微生物染色',
    summary: '结晶紫初染、碘液媒染、乙醇脱色、复红复染，区分革兰阳性菌与阴性菌。',
    caution: '脱色 20–30 s 是最关键步骤，过度或不足均会导致错误判读；涂片不可过厚。',
    steps: [
      { name: '涂片、干燥与固定', detail: '生理盐水调菌涂成薄层，自然干燥后酒精灯外焰快速通过 2–3 次固定。', minutes: 10 },
      { name: '结晶紫初染', detail: '滴加结晶紫覆盖涂面，计时 1 min 后细流水冲洗。', minutes: 1 },
      { name: '卢戈氏碘液媒染', detail: '滴加碘液作用 1 min，水洗。', minutes: 1 },
      { name: '95% 乙醇脱色', detail: '倾斜玻片滴加乙醇脱色 20–30 s，至流出液无紫色立即水洗。', minutes: 0.5 },
      { name: '稀释复红复染', detail: '滴加复红 1 min，水洗后用吸水纸吸干。', minutes: 1 },
      { name: '油镜镜检', detail: '滴香柏油，油镜下观察颜色、形态与排列并判读。', minutes: 10 },
    ],
  },
  {
    id: 'sop-bca', title: 'BCA 蛋白定量（试剂盒核对版）', category: '蛋白定量',
    summary: '核对样品兼容性与试剂盒说明后，设置标准曲线和空白，完成显色读数。',
    caution: '所有数值为排程预估，不是通用试剂配方；孵育温度、时长、样品比例必须按实际试剂盒说明确认。',
    steps: [
      { name: '核对说明书与样品兼容性', detail: '记录试剂盒型号，检查还原剂、螯合剂和缓冲液是否影响测定；录入批准的孵育参数。', minutes: 5 },
      { name: '准备标准与空白', detail: '按说明书线性范围配制标准系列，设置空白与重复孔，记录样品稀释倍数。', minutes: 10 },
      { name: '加样与工作液', detail: '按说明书比例配工作液及加样，轻缓混匀并核对孔位表。', minutes: 5 },
      { name: '显色（须核准时长）', detail: '开始计时前，先把本步骤的预估时间替换为试剂盒规定时间；不因日程紧张而压缩反应。', minutes: 30 },
      { name: '读取与质量核对', detail: '按说明书指定条件读取吸光度，检查空白、标准与重复孔，再计算浓度。', minutes: 10 },
    ],
  },
  {
    id: 'sop-nucleic-qc', title: '核酸浓度与纯度检测', category: '核酸',
    summary: '以匹配缓冲液做空白，记录吸收光谱、浓度和纯度指标，判断是否需进一步复核。',
    caution: '纯度比值只是辅助指标，不能单独证明核酸质量；低浓度或污染样品应配合其他方法。',
    steps: [
      { name: '仪器检查与清洁', detail: '核对仪器说明，清洁测量台并确认校准/质控状态。', minutes: 5 },
      { name: '匹配缓冲液调零', detail: '以与样品相同的溶剂做空白，检查基线，避免不同缓冲液引入偏差。', minutes: 3 },
      { name: '样品测量与重复核对', detail: '按仪器说明取样，记录完整光谱和重复测量结果；不同样品之间清洁台面。', minutes: 10 },
      { name: '记录与判读', detail: '记录浓度、稀释倍数及纯度指标，标注异常，按实验室标准决定是否复核。', minutes: 5 },
    ],
  },
  {
    id: 'sop-buffer-check', title: '缓冲液配制与 pH 核对', category: '实验准备',
    summary: '核对配方、标签、试剂有效期和 pH 测量记录，形成可追溯的准备流程。',
    caution: '不内置通用酸碱用量；配方及安全防护以实验室已批准 SOP 为准。',
    steps: [
      { name: '核对批准配方与用量', detail: '明确目标浓度、总体积、使用温度和 pH，检查试剂标签及有效期。', minutes: 5 },
      { name: '称量与溶解', detail: '按批准配方称量，在规定溶剂中溶解，记录实际称量值。', minutes: 10 },
      { name: 'pH 仪核对与测量', detail: '按仪器说明校准和冲洗电极，在规定温度下测量并记录；必要时按 SOP 调整。', minutes: 10 },
      { name: '定容与标记', detail: '按配方要求定容混匀，标签写明配方、日期、配制人及规定保存条件。', minutes: 5 },
    ],
  },
  {
    id: 'sop-standard-curve', title: '比色实验标准曲线与结果复核', category: '数据分析',
    summary: '整理空白、标准与样品原始读数，核对线性范围，计算并留存可追溯记录。',
    caution: '不把超线性范围的结果强行外推；按质控标准处理异常，保留原始数据。',
    steps: [
      { name: '整理原始记录', detail: '逐管或逐孔核对编号、空白、标准浓度、样品稀释倍数和读数。', minutes: 5 },
      { name: '空白与重复值复核', detail: '依据方法要求扣除空白，检查重复读数及异常，不无理由删点。', minutes: 5 },
      { name: '拟合与线性范围检查', detail: '按方法要求拟合标准曲线，检查拟合残差和样品是否处于有效范围。', minutes: 10 },
      { name: '结果计算与归档', detail: '计算浓度并应用稀释倍数，核对单位、质控和有效数字，归档原始数据与计算过程。', minutes: 5 },
    ],
  },
  {
    id: 'sop-protein-extract-6well',
    title: '6孔板细胞总蛋白提取（BCA法）',
    category: '蛋白提取',
    summary: '6 孔板细胞冰上裂解、超声离心取上清，BCA 法测定蛋白浓度并加入 Loading Buffer 变性保存。',
    caution: '按你提供的实验流程整理，全程尽量冰上操作。原文“14kg”“4n μl”等单位有歧义，已原样保留，执行前务必按离心机和实验室 SOP 核对；超声参数与 BCA 试剂盒操作以实际设备/说明书为准。',
    steps: [
      { name: '弃培养基并清洗', detail: '吸去培养基，每孔加入 1 ml PBS 清洗后弃去；同时打开离心机预冷（4℃）。', minutes: 5 },
      { name: '配制细胞裂解液', detail: '按每孔 100 μl RIPA + 1 μl PI 配制，注意留有冗余（可多配 1–2 孔量），置于冰上。', minutes: 5 },
      { name: '加入裂解液并振荡', detail: '每孔加 60 μl（RIPA+PI）；可先加一半、再补另一半以更充分接触细胞，振荡 30 s。', minutes: 2 },
      { name: '冰上静置裂解', detail: '冰上静置 20 min。', minutes: 20 },
      { name: '刮取并收集细胞', detail: '用细胞刮板或枪头刮下细胞，收集于 1.5 ml EP 管；如需暂存，可按流程先放 -80℃ 保存细胞后再处理。', minutes: 10 },
      { name: '超声破碎', detail: '按实验室超声仪参数进行超声破碎；具体功率、脉冲和时长以设备 SOP 为准。', minutes: 5 },
      { name: '冰上静置', detail: '超声后冰上静置 20 min。', minutes: 20 },
      { name: '低温离心', detail: '4℃、14kg（原文如此，通常理解为 14,000 × g，请核对离心机设置）离心 20 min；离心时预热烘箱，准备新 EP 管、BSA 标准品、BCA 工作液（A:B=50:1，留冗余）和 96 孔板。', minutes: 20 },
      { name: '留取上清并标记', detail: '小心吸取上清至新的预冷 EP 管，避免吸入沉淀；管壁做好标记。', minutes: 5 },
      { name: 'BCA 标准曲线与加样', detail: '按原流程顺序加 ddH2O、样本、BSA、AB 混合液（先加样本再加 BSA）；标准品做梯度；样品取 2 μl + 18 μl ddH2O（稀释 10 倍）；每孔从侧壁加 200 μl AB 混液，避免气泡。', minutes: 10 },
      { name: '37℃ 显色与 562 nm 读数', detail: '37℃ 烘箱 30 min，酶标仪 562 nm 读数；以标准蛋白浓度为 y、吸光度为 x 拟合标准曲线，要求 R² > 0.99；上样浓度 = 测试浓度 × 10 × 0.8（Loading Buffer 稀释），上样量 = 20 / 上样浓度；关机，96 孔板抽屉避光保存。', minutes: 40 },
      { name: '加入 5× Loading Buffer', detail: '取样品至新 EP 管（原文“通常 4n μl”，请按实际浓度和上样量核对）；Loading Buffer 预热；其较黏，枪头不要伸入液面过多，吸后可在瓶口蹭去外壁残留；样品:缓冲液 = 4:1，吹打混匀，短暂涡旋、离心。', minutes: 5 },
      { name: '100℃ 金属浴变性', detail: '100℃ 金属浴 5 min。', minutes: 5 },
      { name: '-80℃ 保存', detail: '冷却后做好标记，于 -80℃ 保存。', minutes: 2 },
    ],
  },
];

// 这些是教学排程模板，并非经过本实验室验证的正式 SOP。
for (let i = 0; i < SOP_TEMPLATES.length; i++) {
  SOP_TEMPLATES[i].timingNote = '步骤时间为教学排程参考；开始计时前按本实验室/试剂盒规定逐项核准，不自动缩放反应时长。';
  SOP_TEMPLATES[i].caution = SOP_TEMPLATES[i].timingNote + ' ' + SOP_TEMPLATES[i].caution;
}

function totalMinutes(tpl) {
  let sum = 0;
  for (let i = 0; i < tpl.steps.length; i++) sum += Number(tpl.steps[i].minutes) || 1;
  return Math.round(sum * 10) / 10;
}

function getTemplate(id) {
  for (let i = 0; i < SOP_TEMPLATES.length; i++) {
    if (SOP_TEMPLATES[i].id === id) return SOP_TEMPLATES[i];
  }
  return null;
}

function formatMinutes(mins) {
  const m = Number(mins) || 0;
  if (m < 1) return Math.round(m * 60) + ' 秒';
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rest = Math.round(m - h * 60);
    return rest ? h + ' 小时 ' + rest + ' 分' : h + ' 小时';
  }
  return Math.round(m * 10) / 10 + ' 分钟';
}

export default {
  SOP_CATEGORIES: SOP_CATEGORIES,
  SOP_TEMPLATES: SOP_TEMPLATES,
  getTemplate: getTemplate,
  totalMinutes: totalMinutes,
  formatMinutes: formatMinutes,
};
