// data/quiz-bank.js — 本地章节化医学题库（原创编写，依据常见医学教材核心知识点，仅用于学习自测）
// 每道题包含章节、选项、答案与解析；不依赖网络与 AI，可离线刷题。
const CHAPTERS = [
  {
    subjectId: 'physiology',
    subjectName: '生理学',
    chapters: [
      {
        id: 'cell',
        name: '细胞的基本功能',
        questions: [
          { id: 'phys-cell-1', pointTitle: '静息电位', question: '神经细胞静息电位形成的主要离子基础是', options: ['Na+ 内流', 'K+ 外流', 'Ca2+ 内流', 'Cl- 外流'], answerIndex: 1, explanation: '静息时膜主要对 K+ 有通透性，K+ 顺浓度差外流形成外正内负的电位。' },
          { id: 'phys-cell-2', pointTitle: '动作电位', question: '神经纤维动作电位上升支（去极相）主要由哪种离子流动引起', options: ['K+ 外流', 'Na+ 内流', 'Ca2+ 外流', 'Cl- 内流'], answerIndex: 1, explanation: '阈刺激使电压门控 Na+ 通道大量开放，Na+ 快速内流形成去极相。' },
          { id: 'phys-cell-3', pointTitle: '钠泵', question: '钠-钾泵每分解 1 分子 ATP 所转运的离子数目是', options: ['移出 3 个 Na+，移入 2 个 K+', '移出 2 个 Na+，移入 3 个 K+', '移出 3 个 Na+，移入 3 个 K+', '移出 1 个 Na+，移入 1 个 K+'], answerIndex: 0, explanation: '钠-钾泵属于原发性主动转运，每消耗 1 分子 ATP 泵出 3 个 Na+、泵入 2 个 K+。' },
        ],
      },
      {
        id: 'circulation',
        name: '血液循环',
        questions: [
          { id: 'phys-circ-1', pointTitle: '心动周期', question: '正常成人安静状态下，心室舒张期与收缩期的关系是', options: ['收缩期长于舒张期', '舒张期长于收缩期', '两者相等', '随心率增快而舒张期延长'], answerIndex: 1, explanation: '安静心率约 75 次/分时，心动周期约 0.8 s，其中舒张期约 0.5 s，长于收缩期约 0.3 s。' },
          { id: 'phys-circ-2', pointTitle: '心输出量', question: '每搏输出量是指', options: ['一侧心室每分钟射出的血量', '一侧心室每次搏动射出的血量', '左右心室每分钟输出量之和', '心房每次收缩射出的血量'], answerIndex: 1, explanation: '每搏输出量指一次心搏由一侧心室射出的血量，约 70 mL（60–80 mL）。' },
          { id: 'phys-circ-3', pointTitle: '血压', question: '动脉血压形成的最基本因素是', options: ['大动脉弹性储器作用', '心室射血与外周阻力', '心率快慢', '静脉回心血量'], answerIndex: 1, explanation: '足够的血液充盈、心脏射血和外周阻力是形成动脉血压的基本因素，其中射血与外周阻力最关键。' },
        ],
      },
    ],
  },
  {
    subjectId: 'pathology',
    subjectName: '病理学',
    chapters: [
      {
        id: 'injury',
        name: '细胞和组织的适应与损伤',
        questions: [
          { id: 'path-inj-1', pointTitle: '萎缩', question: '下列关于萎缩的叙述，正确的是', options: ['萎缩是指实质细胞体积缩小和数量减少', '萎缩细胞胞质内脂褐素一定消失', '萎缩是不可逆的适应性反应', '萎缩只发生于病理性情况'], answerIndex: 0, explanation: '萎缩是已发育正常的实质细胞、组织或器官体积缩小，可伴细胞数量减少，属于适应性改变。' },
          { id: 'path-inj-2', pointTitle: '凝固性坏死', question: '心肌梗死后最常见的坏死类型是', options: ['液化性坏死', '凝固性坏死', '干酪样坏死', '脂肪坏死'], answerIndex: 1, explanation: '心肌等蛋白质丰富的组织缺血后多发生凝固性坏死。' },
          { id: 'path-inj-3', pointTitle: '细胞水肿', question: '细胞水肿在光镜下最典型的表现是', options: ['细胞核固缩', '胞质内脂滴增多', '胞质疏松、淡染，甚至气球样变', '细胞间质纤维化'], answerIndex: 2, explanation: '细胞水肿时钠水潴留，胞质疏松淡染，重者肿胀呈气球样变。' },
        ],
      },
      {
        id: 'inflammation',
        name: '炎症',
        questions: [
          { id: 'path-inf-1', pointTitle: '急性炎症', question: '急性炎症早期浸润的主要炎细胞是', options: ['淋巴细胞', '中性粒细胞', '浆细胞', '嗜酸性粒细胞'], answerIndex: 1, explanation: '急性炎症早期以中性粒细胞游出和浸润为主；慢性炎症以淋巴、浆、巨噬细胞为主。' },
          { id: 'path-inf-2', pointTitle: '肉芽组织', question: '肉芽组织的主要成分不包括', options: ['新生毛细血管', '成纤维细胞', '炎细胞', '大量成熟胶原纤维束'], answerIndex: 3, explanation: '肉芽组织由新生毛细血管、成纤维细胞和炎细胞构成，后期才逐渐形成大量胶原纤维。' },
          { id: 'path-inf-3', pointTitle: '炎症介质', question: '下列哪项属于炎症的血管活性胺', options: ['组胺', '补体 C3b', '白三烯', '缓激肽'], answerIndex: 0, explanation: '组胺主要储存于肥大细胞和嗜碱性粒细胞颗粒中，是常见的血管活性胺。' },
        ],
      },
    ],
  },
  {
    subjectId: 'pharmacology',
    subjectName: '药理学',
    chapters: [
      {
        id: 'ans',
        name: '传出神经系统药理',
        questions: [
          { id: 'pharm-ans-1', pointTitle: '阿托品', question: '阿托品属于', options: ['M 胆碱受体阻断药', 'N2 胆碱受体阻断药', 'α 受体阻断药', 'β 受体阻断药'], answerIndex: 0, explanation: '阿托品竞争性阻断 M 胆碱受体，可用于解除平滑肌痉挛、抑制腺体分泌及抗缓慢型心律失常等。' },
          { id: 'pharm-ans-2', pointTitle: '新斯的明', question: '新斯的明最主要的药理作用是', options: ['阻断胆碱酯酶活性', '抑制胆碱酯酶活性', '激动 M 受体', '阻断 N 受体'], answerIndex: 1, explanation: '新斯的明可逆性抑制胆碱酯酶，使乙酰胆碱蓄积，增强骨骼肌收缩和胃肠平滑肌兴奋。' },
          { id: 'pharm-ans-3', pointTitle: '肾上腺素', question: '治疗过敏性休克首选药物是', options: ['去甲肾上腺素', '肾上腺素', '多巴胺', '异丙肾上腺素'], answerIndex: 1, explanation: '肾上腺素可激动 α、β 受体，收缩血管、兴奋心脏、舒张支气管并抑制过敏介质释放，是过敏性休克首选。' },
        ],
      },
      {
        id: 'cardio',
        name: '心血管系统药理',
        questions: [
          { id: 'pharm-card-1', pointTitle: '硝酸甘油', question: '硝酸甘油抗心绞痛的主要机制是', options: ['增加心肌耗氧量', '扩张冠状动脉和容量血管，降低心肌耗氧', '抑制血小板聚集', '减慢心率'], answerIndex: 1, explanation: '硝酸甘油释放 NO 松弛血管平滑肌，扩张静脉和冠状动脉，降低前负荷和心肌耗氧。' },
          { id: 'pharm-card-2', pointTitle: 'β 受体阻断药', question: '普萘洛尔禁忌用于', options: ['支气管哮喘', '高血压', '心绞痛', '快速型心律失常'], answerIndex: 0, explanation: '普萘洛尔阻断支气管 β2 受体可诱发或加重支气管痉挛，哮喘患者禁用。' },
          { id: 'pharm-card-3', pointTitle: '利尿药', question: '呋塞米的主要作用部位是', options: ['近曲小管', '髓袢升支粗段', '远曲小管', '集合管'], answerIndex: 1, explanation: '呋塞米抑制髓袢升支粗段 Na+-K+-2Cl- 同向转运体，排钠利尿作用强。' },
        ],
      },
    ],
  },
  {
    subjectId: 'biochemistry',
    subjectName: '生物化学与分子生物学',
    chapters: [
      {
        id: 'enzyme',
        name: '酶与生物氧化',
        questions: [
          { id: 'biochem-en-1', pointTitle: '酶的活性中心', question: '酶的活性中心通常由', options: ['所有氨基酸残基构成', '必需基团组成，包括结合基团和催化基团', '仅由催化基团组成', '辅酶单独构成'], answerIndex: 1, explanation: '活性中心由酶分子上必需基团组成，参与底物结合和催化。' },
          { id: 'biochem-en-2', pointTitle: '酶促反应动力学', question: 'Km 值愈小，表示酶对底物的', options: ['亲和力愈小', '亲和力愈大', '催化效率愈低', '抑制作用愈强'], answerIndex: 1, explanation: '米氏常数 Km 是酶促反应速度达最大速度一半时的底物浓度，Km 越小说明酶与底物亲和力越大。' },
          { id: 'biochem-en-3', pointTitle: '氧化磷酸化', question: '呼吸链电子传递过程中可直接偶联 ATP 生成的部位不包括', options: ['复合体 I', '复合体 III', '复合体 IV', '复合体 II'], answerIndex: 3, explanation: '复合体 II（琥珀酸-Q 还原酶）不跨膜泵出质子，不直接形成质子梯度偶联 ATP 合成。' },
        ],
      },
      {
        id: 'glucose',
        name: '糖代谢',
        questions: [
          { id: 'biochem-glu-1', pointTitle: '糖酵解', question: '糖酵解的关键限速酶是', options: ['己糖激酶', '磷酸果糖激酶-1', '丙酮酸激酶', '乳酸脱氢酶'], answerIndex: 1, explanation: '糖酵解三个关键酶为己糖激酶、磷酸果糖激酶-1 和丙酮酸激酶，其中磷酸果糖激酶-1 最重要。' },
          { id: 'biochem-glu-2', pointTitle: '三羧酸循环', question: '三羧酸循环中草酰乙酸与乙酰 CoA 缩合生成', options: ['柠檬酸', '异柠檬酸', 'α-酮戊二酸', '琥珀酸'], answerIndex: 0, explanation: '柠檬酸合酶催化草酰乙酸与乙酰 CoA 缩合生成柠檬酸，为三羧酸循环的起始步骤。' },
          { id: 'biochem-glu-3', pointTitle: '糖异生', question: '糖异生过程中不存在于糖酵解中的关键酶是', options: ['丙酮酸激酶', '磷酸果糖激酶-1', '葡萄糖-6-磷酸酶', '己糖激酶'], answerIndex: 2, explanation: '葡萄糖-6-磷酸酶是糖异生绕过糖酵解不可逆反应的关键酶之一，不存在于糖酵解途径中。' },
        ],
      },
    ],
  },
  {
    subjectId: 'microbiology',
    subjectName: '医学微生物学',
    chapters: [
      {
        id: 'bacteria',
        name: '细菌学总论',
        questions: [
          { id: 'micro-bac-1', pointTitle: '革兰染色', question: '革兰阳性菌细胞壁的主要化学成分是', options: ['肽聚糖', '脂多糖', '外膜蛋白', '纤维素'], answerIndex: 0, explanation: '革兰阳性菌细胞壁较厚，主要成分为肽聚糖，含磷壁酸；革兰阴性菌含脂多糖外膜。' },
          { id: 'micro-bac-2', pointTitle: '细菌生长曲线', question: '细菌生长曲线中形态与生理特性最典型的阶段是', options: ['迟缓期', '对数期', '稳定期', '衰亡期'], answerIndex: 1, explanation: '对数期细菌生长繁殖最快，形态、染色性和生理特性最典型，常用于研究。' },
          { id: 'micro-bac-3', pointTitle: '外毒素', question: '关于外毒素的叙述，错误的是', options: ['主要由革兰阳性菌产生', '毒性作用强，选择性高', '耐热，甲醛处理后不易脱毒', '抗原性强，可刺激机体产生抗毒素'], answerIndex: 2, explanation: '外毒素多为蛋白质，不耐热，甲醛处理可脱毒成为类毒素。' },
        ],
      },
      {
        id: 'pathogens',
        name: '常见病原菌',
        questions: [
          { id: 'micro-pat-1', pointTitle: '结核分枝杆菌', question: '结核分枝杆菌最重要的致病成分是', options: ['内毒素', '荚膜', '脂质成分（如索状因子、蜡质 D）', '鞭毛'], answerIndex: 2, explanation: '结核分枝杆菌细胞壁脂质含量高，索状因子、蜡质 D 等与致病性和免疫性有关。' },
          { id: 'micro-pat-2', pointTitle: '金黄色葡萄球菌', question: '金黄色葡萄球菌血浆凝固酶试验阳性的意义主要是', options: ['鉴别致病性葡萄球菌', '提示耐甲氧西林', '判断溶血性', '检测肠毒素'], answerIndex: 0, explanation: '血浆凝固酶是鉴定致病性葡萄球菌的重要指标。' },
          { id: 'micro-pat-3', pointTitle: '破伤风梭菌', question: '破伤风的典型临床表现主要由哪种毒素引起', options: ['痉挛毒素', '溶血毒素', '内毒素', '肠毒素'], answerIndex: 0, explanation: '破伤风痉挛毒素阻断抑制性神经递质释放，导致骨骼肌强直性痉挛。' },
        ],
      },
    ],
  },
  {
    subjectId: 'immunology',
    subjectName: '医学免疫学',
    chapters: [
      {
        id: 'organs',
        name: '免疫器官与细胞',
        questions: [
          { id: 'immun-org-1', pointTitle: '中枢免疫器官', question: 'T 淋巴细胞分化成熟的场所是', options: ['骨髓', '胸腺', '脾脏', '淋巴结'], answerIndex: 1, explanation: 'T 细胞在胸腺内经历阳性和阴性选择后成熟；B 细胞主要在骨髓发育成熟。' },
          { id: 'immun-org-2', pointTitle: '抗原提呈细胞', question: '专职抗原提呈细胞不包括', options: ['树突状细胞', '巨噬细胞', 'B 细胞', '中性粒细胞'], answerIndex: 3, explanation: '专职 APC 包括树突状细胞、巨噬细胞和 B 细胞；中性粒细胞属于非专职吞噬细胞。' },
          { id: 'immun-org-3', pointTitle: '抗体', question: '血清中含量最高的免疫球蛋白是', options: ['IgG', 'IgM', 'IgA', 'IgE'], answerIndex: 0, explanation: 'IgG 是血清中含量最高、半衰期最长的免疫球蛋白。' },
        ],
      },
      {
        id: 'antigen',
        name: '抗原与免疫应答',
        questions: [
          { id: 'immun-ant-1', pointTitle: '抗原', question: '决定抗原特异性的结构基础是', options: ['抗原表位', '完全佐剂', '载体', 'MHC 分子'], answerIndex: 0, explanation: '抗原表位（抗原决定簇）是抗原分子中决定免疫应答特异性的特殊化学基团。' },
          { id: 'immun-ant-2', pointTitle: '补体', question: '补体经典激活途径的起始成分是', options: ['C1', 'C3', 'C4', 'C5'], answerIndex: 0, explanation: '经典途径由抗原-抗体复合物激活 C1q 开始；旁路途径从 C3 开始。' },
          { id: 'immun-ant-3', pointTitle: '超敏反应', question: '青霉素过敏性休克属于', options: ['I 型超敏反应', 'II 型超敏反应', 'III 型超敏反应', 'IV 型超敏反应'], answerIndex: 0, explanation: '青霉素半抗原与蛋白结合后诱导 IgE 产生，再次接触引发 I 型（速发型）超敏反应。' },
        ],
      },
    ],
  },
  {
    subjectId: 'diagnostics',
    subjectName: '诊断学',
    chapters: [
      {
        id: 'symptoms',
        name: '常见症状',
        questions: [
          { id: 'diag-sym-1', pointTitle: '发热', question: '稽留热是指体温恒定维持在什么范围，持续数天或数周', options: ['37.3–38℃', '39–40℃以上', '38–39℃', '＞41℃'], answerIndex: 1, explanation: '稽留热体温恒定在 39–40℃以上达数天或数周，24 小时内波动不超过 1℃，常见于大叶性肺炎、伤寒等。' },
          { id: 'diag-sym-2', pointTitle: '水肿', question: '右心衰竭引起的水肿主要属于', options: ['心源性水肿', '肾源性水肿', '肝源性水肿', '营养不良性水肿'], answerIndex: 0, explanation: '右心衰竭体循环淤血导致心源性水肿，常从身体下垂部位开始。' },
          { id: 'diag-sym-3', pointTitle: '咯血', question: '咯血与呕血辨别中，符合咯血特点的是', options: ['血液经呕吐排出', '血中混有食物残渣', '血色鲜红、常混有痰液', '常伴黑便'], answerIndex: 2, explanation: '咯血经咳嗽排出，血色鲜红，常混有痰液或泡沫，pH 呈碱性；呕血多混有食物残渣。' },
        ],
      },
      {
        id: 'exam',
        name: '体格检查与心电图',
        questions: [
          { id: 'diag-exam-1', pointTitle: '心脏杂音', question: '二尖瓣狭窄特征性的杂音是', options: ['心尖部舒张期隆隆样杂音', '心尖部收缩期吹风样杂音', '主动脉瓣区舒张期叹气样杂音', '胸骨左缘连续性机器样杂音'], answerIndex: 0, explanation: '二尖瓣狭窄典型体征为心尖区舒张中晚期低调隆隆样杂音，常伴舒张期震颤。' },
          { id: 'diag-exam-2', pointTitle: '心电图', question: '正常窦性心律的心电图特征是', options: ['P 波为逆行 P 波', '每个 QRS 波前有规律出现的窦性 P 波', 'RR 间期绝对不齐', 'P 波与 QRS 波无固定关系'], answerIndex: 1, explanation: '窦性心律时 P 波在 II 导联直立、aVR 导联倒置，每个 QRS 波前有规律出现的窦性 P 波，PR 间期正常。' },
          { id: 'diag-exam-3', pointTitle: '移动性浊音', question: '腹腔游离液体达到多少时，移动性浊音通常可查出', options: ['约 100 mL', '约 500 mL', '约 1000 mL 以上', '约 50 mL'], answerIndex: 2, explanation: '腹腔游离液体超过约 1000 mL 时可查出移动性浊音。' },
        ],
      },
    ],
  },
  {
    subjectId: 'surgery',
    subjectName: '外科学',
    chapters: [
      {
        id: 'fluid-shock',
        name: '水电解质与休克',
        questions: [
          { id: 'surg-fluid-1', pointTitle: '低钾血症', question: '低钾血症最具特征性的心电图改变是', options: ['T 波高尖', 'U 波增高、ST 段压低、T 波低平', 'QRS 波增宽', 'P 波倒置'], answerIndex: 1, explanation: '低钾血症常见 T 波低平、ST 段压低、QT 延长和 U 波增高。' },
          { id: 'surg-fluid-2', pointTitle: '等渗性缺水', question: '外科患者最常发生的缺水类型是', options: ['低渗性缺水', '等渗性缺水', '高渗性缺水', '水中毒'], answerIndex: 1, explanation: '等渗性缺水又称急性缺水或混合性缺水，是外科患者最常见的水电解质紊乱。' },
          { id: 'surg-fluid-3', pointTitle: '休克', question: '感染性休克最常见的致病菌是', options: ['革兰阴性杆菌', '革兰阳性球菌', '病毒', '真菌'], answerIndex: 0, explanation: '感染性休克多由革兰阴性杆菌引起，内毒素是其重要致病因素。' },
        ],
      },
      {
        id: 'infection',
        name: '外科感染与急腹症',
        questions: [
          { id: 'surg-inf-1', pointTitle: '破伤风', question: '破伤风患者最先出现的肌痉挛部位是', options: ['咀嚼肌', '面部表情肌', '颈项肌', '膈肌'], answerIndex: 0, explanation: '破伤风典型表现为咀嚼肌最先受累，出现张口困难，继而为面肌、颈项肌、背腹肌等。' },
          { id: 'surg-inf-2', pointTitle: '急性阑尾炎', question: '急性阑尾炎最常见的典型体征是', options: ['右下腹麦氏点压痛', '上腹剑突下压痛', '全腹反跳痛', '肠鸣音亢进'], answerIndex: 0, explanation: '转移性右下腹痛伴右下腹麦氏点固定压痛是急性阑尾炎典型表现。' },
          { id: 'surg-inf-3', pointTitle: '气胸', question: '张力性气胸最首要的处理措施是', options: ['立即胸腔穿刺排气', '等待胸部 CT 检查', '口服镇痛药', '半卧位观察'], answerIndex: 0, explanation: '张力性气胸需立即在患侧锁骨中线第 2 肋间穿刺排气减压，随后放置胸腔闭式引流。' },
        ],
      },
    ],
  },
  {
    subjectId: 'obgyn',
    subjectName: '妇产科学',
    chapters: [
      {
        id: 'pregnancy',
        name: '妊娠生理与产前检查',
        questions: [
          { id: 'ob-1', pointTitle: '预产期推算', question: '末次月经为 2026 年 3 月 10 日，按内格勒法则预产期应为', options: ['2026 年 12 月 3 日', '2026 年 12 月 17 日', '2027 年 1 月 3 日', '2026 年 12 月 10 日'], answerIndex: 1, explanation: '内格勒法则：末次月经月份减 3（或加 9），日期加 7。3 月 10 日 → 12 月 17 日。' },
          { id: 'ob-2', pointTitle: '胎盘功能', question: '妊娠期胎盘分泌的维持妊娠最主要的激素是', options: ['人绒毛膜促性腺激素', '孕激素', '雌激素', '催乳素'], answerIndex: 1, explanation: '妊娠黄体及胎盘分泌的孕激素维持蜕膜反应、抑制子宫收缩，是维持妊娠的重要激素。' },
          { id: 'ob-3', pointTitle: '胎心听诊', question: '正常足月胎儿胎心率范围一般为', options: ['80–100 次/分', '110–160 次/分', '160–200 次/分', '100–110 次/分'], answerIndex: 1, explanation: '正常胎心率基线为 110–160 次/分。' },
        ],
      },
      {
        id: 'gyn',
        name: '常见妇科疾病',
        questions: [
          { id: 'ob-4', pointTitle: '异位妊娠', question: '异位妊娠最常见着床部位是', options: ['输卵管壶腹部', '输卵管峡部', '卵巢', '腹腔'], answerIndex: 0, explanation: '异位妊娠中约 95% 为输卵管妊娠，其中壶腹部最常见（约占 78%）。' },
          { id: 'ob-5', pointTitle: '子宫肌瘤', question: '子宫肌瘤最常见的类型是', options: ['肌壁间肌瘤', '浆膜下肌瘤', '黏膜下肌瘤', '阔韧带肌瘤'], answerIndex: 0, explanation: '子宫肌瘤按部位分为肌壁间、浆膜下和黏膜下肌瘤，其中肌壁间肌瘤最常见。' },
          { id: 'ob-6', pointTitle: '宫颈癌筛查', question: '宫颈癌筛查最常用的联合方法是', options: ['宫颈细胞学检查联合高危型 HPV 检测', '盆腔 CT', '血清 CA125', '诊断性刮宫'], answerIndex: 0, explanation: '宫颈细胞学（TCT）联合高危型 HPV 检测是宫颈癌筛查常用方法。' },
        ],
      },
    ],
  },
  {
    subjectId: 'pediatrics',
    subjectName: '儿科学',
    chapters: [
      {
        id: 'growth',
        name: '生长发育与营养',
        questions: [
          { id: 'peds-1', pointTitle: '体重增长', question: '正常足月儿出生体重约 3 kg，生后 3–4 个月时体重约为', options: ['出生体重的 1.5 倍', '出生体重的 2 倍', '出生体重的 3 倍', '出生体重的 4 倍'], answerIndex: 1, explanation: '小儿生后 3–4 个月体重约为出生时的 2 倍，1 岁时约 3 倍。' },
          { id: 'peds-2', pointTitle: '维生素 D 缺乏', question: '婴儿维生素 D 缺乏性佝偻病初期最常见的骨骼改变是', options: ['方颅', '颅骨软化', '鸡胸', 'O 型腿'], answerIndex: 1, explanation: '佝偻病初期（尤其 6 个月内）常见颅骨软化，指压枕骨、顶骨中央有乒乓球样感。' },
          { id: 'peds-3', pointTitle: '母乳喂养', question: '关于母乳喂养，正确的是', options: ['生后尽早开奶，按需哺乳', '必须定时定量喂养', '母乳中免疫球蛋白以 IgM 为主', '4 个月前必须添加辅食'], answerIndex: 0, explanation: '提倡生后尽早开奶、按需哺乳；母乳中免疫球蛋白以分泌型 IgA 为主；一般 6 个月左右开始添加辅食。' },
        ],
      },
      {
        id: 'newborn',
        name: '新生儿疾病',
        questions: [
          { id: 'peds-4', pointTitle: '新生儿黄疸', question: '足月新生儿生理性黄疸一般最迟消退时间为', options: ['生后 3 天', '生后 1 周', '生后 2 周', '生后 1 个月'], answerIndex: 2, explanation: '足月儿生理性黄疸多于生后 2 周内消退，早产儿可延迟至 3–4 周。' },
          { id: 'peds-5', pointTitle: '新生儿窒息', question: '新生儿窒息复苏首要步骤是', options: ['立即胸外按压', '清理呼吸道并保持气道通畅', '给予肾上腺素', '气管插管给药'], answerIndex: 1, explanation: '新生儿复苏遵循 ABCDE 原则，首先快速评估并清理呼吸道、保持气道通畅和有效通气。' },
          { id: 'peds-6', pointTitle: '新生儿败血症', question: '新生儿败血症最常见的感染途径是', options: ['呼吸道', '脐部', '消化道', '泌尿道'], answerIndex: 1, explanation: '新生儿皮肤黏膜屏障薄弱，脐部是细菌入侵的常见门户，脐部感染是常见感染途径。' },
        ],
      },
    ],
  },
  {
    subjectId: 'infectious',
    subjectName: '传染病学',
    chapters: [
      {
        id: 'general',
        name: '传染病总论',
        questions: [
          { id: 'inf-1', pointTitle: '传染病基本特征', question: '传染病与其他疾病的主要区别在于传染病具有', options: ['病原体、传染性、流行病学特征和感染后免疫', '仅由细菌引起', '只通过空气传播', '一定出现后遗症'], answerIndex: 0, explanation: '传染病基本特征包括有病原体、有传染性、有流行病学特征、有感染后免疫。' },
          { id: 'inf-2', pointTitle: '传播途径', question: '乙型肝炎最主要的传播途径不包括', options: ['血液传播', '母婴传播', '性接触传播', '日常共同进餐传播'], answerIndex: 3, explanation: 'HBV 主要经血液、母婴和性接触传播，一般日常接触（共同进餐）不传播。' },
          { id: 'inf-3', pointTitle: '隔离', question: '甲类传染病包括', options: ['鼠疫和霍乱', '艾滋病和乙肝', '流感和水痘', '手足口病和麻疹'], answerIndex: 0, explanation: '我国甲类传染病为鼠疫和霍乱，实行强制管理。' },
        ],
      },
      {
        id: 'hepatitis',
        name: '病毒性肝炎',
        questions: [
          { id: 'inf-4', pointTitle: '乙肝血清学', question: '乙肝五项中提示病毒复制活跃的指标是', options: ['HBsAg', 'HBeAg', '抗-HBs', '抗-HBe'], answerIndex: 1, explanation: 'HBeAg 阳性提示 HBV 复制活跃、传染性较强。' },
          { id: 'inf-5', pointTitle: '丙型肝炎', question: '目前丙型肝炎最主要的治疗目标是', options: ['清除 HCV 病毒（持续病毒学应答）', '仅保肝治疗', '长期使用激素', '手术切除肝脏'], answerIndex: 0, explanation: '直接抗病毒药物（DAA）可使绝大多数患者获得持续病毒学应答，实现临床治愈。' },
          { id: 'inf-6', pointTitle: '传染性非典型肺炎等', question: '麻疹早期最具诊断价值的体征是', options: ['科普利克斑', '肝掌', '蜘蛛痣', '玫瑰疹'], answerIndex: 0, explanation: '麻疹前驱期口腔双侧第二磨牙对面的颊黏膜可见科普利克斑，为早期诊断重要体征。' },
        ],
      },
    ],
  },
];

// 清理空 chapters 字段
CHAPTERS.forEach(function (s) {
  s.chapters = (s.chapters || []).map(function (c) {
    return { id: c.id, name: c.name, questions: c.questions || [] };
  });
});

function getQuestions() {
  const out = [];
  CHAPTERS.forEach(function (s) {
    s.chapters.forEach(function (c) {
      c.questions.forEach(function (q) {
        out.push(Object.assign({}, q, {
          subjectId: s.subjectId,
          subjectName: s.subjectName,
          chapterId: c.id,
          chapterName: c.name,
          source: 'qbank_local',
        }));
      });
    });
  });
  return out;
}

function getChapters() {
  return CHAPTERS.map(function (s) {
    return {
      subjectId: s.subjectId,
      subjectName: s.subjectName,
      total: s.chapters.reduce(function (n, c) { return n + c.questions.length; }, 0),
      chapters: s.chapters.map(function (c) {
        return { id: c.id, name: c.name, count: c.questions.length };
      }),
    };
  });
}

export default {
  CHAPTERS: CHAPTERS,
  getQuestions: getQuestions,
  getChapters: getChapters,
};
