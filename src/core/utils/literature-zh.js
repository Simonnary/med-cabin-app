import __mod0_medical_terms from './medical-terms.js';

// utils/literature-zh.js：文献速递的中文检索词扩展与离线标题术语释义（不调用 AI）
//
// 1) 中文检索：PubMed 只接受英文/MeSH 等西文检索式，直接把中文拼进
//    `关键词[Title/Abstract]` 基本无法命中。这里复用 medical-terms.js 的医学等价词表，
//    并补充文献检索常见的药物、症状、研究类型、人群词，离线把中文拆成若干术语组，
//    再拼成 `(english term[Title/Abstract] OR ...) AND ...` 的 PubMed 查询。
// 2) 标题术语：lite 版不调用大模型，因此不做整句机器翻译；只从英文标题中识别
//    词表内的规范医学名词，给出「标题术语：冠心病 · 2型糖尿病」式的离线阅读提示，
//    完整自然语言翻译放在独立 APP 或后续合规的翻译服务中。

const medicalTerms = __mod0_medical_terms;

// 补充的医学名词/药物/症状（同时用于中文检索与标题术语提示）
const EXTRA_MEDICAL_GROUPS = [
  ['司美格鲁肽', 'semaglutide'],
  ['利拉鲁肽', 'liraglutide'],
  ['度拉糖肽', 'dulaglutide'],
  ['恩格列净', 'empagliflozin'],
  ['达格列净', 'dapagliflozin'],
  ['卡格列净', 'canagliflozin'],
  ['sglt2抑制剂', 'sglt2 inhibitors', 'sglt2 inhibitor'],
  ['glp-1受体激动剂', 'glp-1 receptor agonists', 'glp-1 receptor agonist'],
  ['紫杉醇', 'paclitaxel'],
  ['顺铂', 'cisplatin'],
  ['奥沙利铂', 'oxaliplatin'],
  ['氟尿嘧啶', 'fluorouracil'],
  ['吉西他滨', 'gemcitabine'],
  ['环磷酰胺', 'cyclophosphamide'],
  ['甲氨蝶呤', 'methotrexate'],
  ['泼尼松', 'prednisone'],
  ['布洛芬', 'ibuprofen'],
  ['对乙酰氨基酚', 'acetaminophen', 'paracetamol'],
  ['阿托伐他汀', 'atorvastatin'],
  ['瑞舒伐他汀', 'rosuvastatin'],
  ['沙库巴曲缬沙坦', 'sacubitril valsartan'],
  ['替格瑞洛', 'ticagrelor'],
  ['利伐沙班', 'rivaroxaban'],
  ['阿哌沙班', 'apixaban'],
  ['达比加群', 'dabigatran'],
  ['心血管', 'cardiovascular'],
  ['冠状动脉', 'coronary artery', 'coronary arteries'],
  ['心肌桥', 'myocardial bridge'],
  ['肥胖', 'obesity'],
  ['痴呆', 'dementia'],
  ['肾病', 'kidney disease', 'renal disease', 'nephropathy'],
  ['肝病', 'liver disease', 'hepatic disease'],
  ['心脏病', 'heart disease', 'cardiac disease'],
  ['糖尿病性肾病', 'diabetic nephropathy', 'diabetic kidney disease'],
  ['高血压肾病', 'hypertensive nephropathy'],
  ['糖尿病足', 'diabetic foot'],
  ['非酒精性脂肪性肝病', 'non-alcoholic fatty liver disease', 'nafld', 'masld', 'metabolic dysfunction-associated steatotic liver disease'],
  ['鼻咽癌', 'nasopharyngeal carcinoma'],
  ['良性前列腺增生', '前列腺增生', 'benign prostatic hyperplasia', 'bph'],
  ['泌尿系结石', '尿路结石', 'urinary calculi', 'urolithiasis'],
  ['肺结节', 'pulmonary nodule', 'lung nodule'],
  ['睡眠呼吸暂停', 'sleep apnea', 'obstructive sleep apnea'],
  ['抑郁症', '抑郁', 'depression', 'depressive disorder'],
  ['焦虑症', '焦虑', 'anxiety', 'anxiety disorder'],
  ['孤独症', '自闭症', 'autism', 'autism spectrum disorder'],
  ['注意缺陷多动障碍', 'adhd', 'attention deficit hyperactivity disorder'],
  ['卒中', '脑卒中', 'stroke'],
  ['动脉粥样硬化', 'atherosclerosis', 'atherosclerotic'],
  ['胰岛素抵抗', 'insulin resistance'],
  ['肠道菌群', 'gut microbiota', 'gut microbiome'],
  ['益生菌', 'probiotics'],
  ['发热', '发烧', 'fever', 'pyrexia'],
  ['咳嗽', 'cough'],
  ['头痛', 'headache'],
  ['胸痛', 'chest pain'],
  ['呼吸困难', 'dyspnea', 'dyspnoea'],
  ['腹痛', 'abdominal pain'],
  ['腹泻', '拉肚子', 'diarrhea', 'diarrhoea'],
  ['水肿', 'edema', 'oedema'],
  ['黄疸', 'jaundice'],
  ['淋巴结肿大', 'lymphadenopathy'],
  ['心肌纤维化', 'myocardial fibrosis'],
  ['肺纤维化', 'pulmonary fibrosis'],

  // 常见肿瘤（补齐教科书常见癌种；注意与基础词表重复的英文名只用于检索别名）
  ['肾癌', '肾细胞癌', '肾肿瘤', 'renal cell carcinoma', 'kidney cancer', 'renal cancer'],
  ['膀胱癌', 'bladder cancer', 'urothelial carcinoma'],
  ['睾丸癌', '睾丸肿瘤', 'testicular cancer', 'testicular tumor'],
  ['阴茎癌', 'penile cancer'],
  ['外阴癌', 'vulvar cancer'],
  ['阴道癌', 'vaginal cancer'],
  ['输卵管癌', 'fallopian tube cancer'],
  ['绒毛膜癌', '绒癌', 'choriocarcinoma'],
  ['肾母细胞瘤', 'wilms tumor', 'nephroblastoma'],
  ['神经母细胞瘤', 'neuroblastoma'],
  ['视网膜母细胞瘤', 'retinoblastoma'],
  ['髓母细胞瘤', 'medulloblastoma'],
  ['胶质母细胞瘤', 'glioblastoma'],
  ['脑胶质瘤', '胶质瘤', 'glioma'],
  ['脑膜瘤', 'meningioma'],
  ['脑瘤', '脑肿瘤', 'brain tumor', 'brain tumour', 'brain cancer'],
  ['听神经瘤', '听神经鞘瘤', 'vestibular schwannoma', 'acoustic neuroma'],
  ['垂体瘤', '垂体腺瘤', 'pituitary adenoma', 'pituitary tumor'],
  ['骨肉瘤', 'osteosarcoma'],
  ['软组织肉瘤', 'soft tissue sarcoma'],
  ['黑色素瘤', 'melanoma'],
  ['皮肤癌', 'skin cancer', 'skin carcinoma'],
  ['胆管癌', 'cholangiocarcinoma', 'bile duct cancer'],
  ['胆囊癌', 'gallbladder cancer', 'gallbladder carcinoma'],
  ['喉癌', 'laryngeal cancer', 'laryngeal carcinoma'],
  ['口腔癌', 'oral cancer', 'oral cavity cancer'],
  ['舌癌', 'tongue cancer'],
  ['胸腺瘤', 'thymoma'],
  ['纵隔肿瘤', 'mediastinal tumor', 'mediastinal mass'],
  ['肾上腺肿瘤', 'adrenal tumor', 'adrenal mass'],
  ['白血病', 'leukemia', 'leukaemia'],
  ['骨髓瘤', '多发性骨髓瘤', 'myeloma', 'multiple myeloma'],
  ['血小板减少', '血小板减少症', 'thrombocytopenia'],
  ['乳腺结节', 'breast nodule'],
  ['乳腺增生', 'breast hyperplasia'],

  // 泌尿与心血管
  ['膀胱炎', 'cystitis'],
  ['前列腺炎', 'prostatitis'],
  ['泌尿系感染', 'urinary tract infection'],
  ['肾结石', 'kidney stone', 'renal calculus', 'nephrolithiasis'],
  ['输尿管结石', 'ureteral calculus', 'ureteral stone'],
  ['肾功能不全', 'renal insufficiency', 'kidney insufficiency'],
  ['肾衰竭', 'renal failure', 'kidney failure'],
  ['急性肾衰竭', 'acute renal failure', 'acute kidney failure'],
  ['慢性肾衰竭', 'chronic renal failure', 'chronic kidney failure'],
  ['心脏骤停', '心搏骤停', 'cardiac arrest'],
  ['先天性心脏病', '先心病', 'congenital heart disease'],
  ['早搏', '期前收缩', 'premature contraction', 'premature beat'],
  ['心肌缺血', 'myocardial ischemia'],
  ['心包积液', 'pericardial effusion'],

  // 呼吸、消化与外科
  ['感冒', '普通感冒', 'common cold'],
  ['流感', '流行性感冒', 'influenza'],
  ['上呼吸道感染', 'upper respiratory tract infection'],
  ['支气管炎', 'bronchitis'],
  ['支气管扩张', '支气管扩张症', 'bronchiectasis'],
  ['肺脓肿', 'lung abscess'],
  ['胃炎', 'gastritis'],
  ['胰腺炎', '急慢性胰腺炎', 'pancreatitis'],
  ['胆囊炎', '急慢性胆囊炎', 'cholecystitis'],
  ['肠易激综合征', 'irritable bowel syndrome', 'ibs'],
  ['便秘', 'constipation'],
  ['痔疮', '痔', 'hemorrhoids', 'hemorrhoid'],
  ['肛裂', 'anal fissure'],
  ['肛瘘', 'anal fistula'],
  ['脂肪肝', '脂肪性肝病', 'fatty liver', 'hepatic steatosis'],
  ['肝衰竭', '肝功能衰竭', 'liver failure', 'hepatic failure'],
  ['血胸', 'hemothorax'],
  ['脓胸', 'empyema'],
  ['肋骨骨折', 'rib fracture'],
  ['颅脑损伤', '创伤性颅脑损伤', 'traumatic brain injury'],
  ['颅内血肿', 'intracranial hematoma'],
  ['腹股沟疝', '腹股沟斜疝', '腹股沟直疝', 'inguinal hernia'],
  ['股疝', 'femoral hernia'],
  ['脾破裂', 'splenic rupture'],

  // 神经、内分泌与风湿免疫
  ['脑膜炎', 'meningitis'],
  ['脑炎', 'encephalitis'],
  ['深静脉血栓', '深静脉血栓形成', 'deep vein thrombosis'],
  ['精神分裂症', 'schizophrenia'],
  ['抽动障碍', '抽动症', 'tic disorder', 'tourette syndrome'],
  ['双相情感障碍', 'bipolar disorder'],
  ['强迫症', 'obsessive-compulsive disorder'],
  ['蛛网膜下腔出血', 'subarachnoid hemorrhage'],
  ['短暂性脑缺血发作', 'transient ischemic attack'],
  ['癫痫', 'epilepsy'],
  ['偏头痛', 'migraine'],
  ['重症肌无力', 'myasthenia gravis'],
  ['吉兰-巴雷综合征', '格林巴利综合征', 'guillain-barre syndrome', 'guillain barre syndrome'],
  ['多发性硬化', 'multiple sclerosis'],
  ['面瘫', '面神经麻痹', 'facial palsy', 'bell palsy'],
  ['失眠', '失眠症', 'insomnia'],
  ['库欣综合征', '皮质醇增多症', 'cushing syndrome'],
  ['原发性醛固酮增多症', 'primary aldosteronism'],
  ['嗜铬细胞瘤', 'pheochromocytoma'],
  ['甲状腺炎', 'thyroiditis'],
  ['甲状腺功能亢进', 'hyperthyroidism'],
  ['甲状腺功能减退', 'hypothyroidism'],
  ['干燥综合征', 'sjogren syndrome'],
  ['硬皮病', '系统性硬化症', 'systemic sclerosis'],
  ['皮肌炎', 'dermatomyositis'],
  ['血管炎', 'vasculitis'],

  // 感染、妇产、儿科与皮肤五官
  ['梅毒', 'syphilis'],
  ['淋病', 'gonorrhea'],
  ['尖锐湿疣', 'condyloma acuminatum'],
  ['生殖器疱疹', 'genital herpes'],
  ['血吸虫病', 'schistosomiasis'],
  ['包虫病', '棘球蚴病', 'echinococcosis'],
  ['囊虫病', '囊尾蚴病', 'cysticercosis'],
  ['蛔虫病', 'ascariasis'],
  ['弓形虫病', 'toxoplasmosis'],
  ['妊娠期高血压', 'hypertensive disorders of pregnancy'],
  ['子痫前期', 'preeclampsia'],
  ['子痫', 'eclampsia'],
  ['流产', 'abortion', 'miscarriage'],
  ['阴道炎', 'vaginitis'],
  ['盆腔炎', '盆腔炎性疾病', 'pelvic inflammatory disease'],
  ['新生儿败血症', 'neonatal sepsis'],
  ['新生儿缺氧缺血性脑病', 'hypoxic-ischemic encephalopathy'],
  ['21三体综合征', '唐氏综合征', 'down syndrome'],
  ['苯丙酮尿症', 'phenylketonuria'],
  ['先天性甲状腺功能减退症', 'congenital hypothyroidism'],
  ['湿疹', 'eczema'],
  ['荨麻疹', 'urticaria'],
  ['银屑病', '牛皮癣', 'psoriasis'],
  ['痤疮', 'acne'],
  ['白癜风', 'vitiligo'],
  ['带状疱疹', 'herpes zoster'],
  ['白内障', 'cataract'],
  ['青光眼', 'glaucoma'],
  ['近视', 'myopia'],
  ['中耳炎', 'otitis media'],
  ['鼻炎', 'rhinitis'],
  ['鼻窦炎', 'sinusitis'],
  ['咽炎', 'pharyngitis'],
  ['扁桃体炎', 'tonsillitis'],
  ['龋齿', 'dental caries'],
  ['牙周炎', 'periodontitis'],
  ['口腔溃疡', '复发性阿弗他溃疡', 'oral ulcer', 'aphthous stomatitis'],
];

// 通用研究与人群词（只用于中文检索词扩展，不用于标题术语提示，避免标题提示过于宽泛）
const GENERAL_GROUPS = [
  ['治疗', 'treatment', 'therapy', 'management'],
  ['诊断', 'diagnosis', 'diagnostic'],
  ['转移性', '转移', 'metastatic'],
  ['晚期', 'advanced'],
  ['早期', 'early'],
  ['原发性', 'primary'],
  ['继发性', 'secondary'],
  ['复发性', '复发', 'recurrent'],
  ['难治性', '难治', 'refractory'],
  ['耐药', '耐药性', 'drug resistance', 'resistant'],
  ['筛查', 'screening'],
  ['预后', 'prognosis'],
  ['机制', 'mechanism', 'mechanisms'],
  ['疗效', 'efficacy', 'effectiveness', 'treatment outcome'],
  ['安全性', 'safety'],
  ['不良反应', 'adverse effects', 'adverse reactions', 'side effects'],
  ['随机对照试验', 'randomized controlled trial', 'randomised controlled trial', 'randomized controlled trials'],
  ['荟萃分析', 'meta-analysis', 'meta analysis'],
  ['系统综述', 'systematic review'],
  ['综述', 'review'],
  ['指南', 'guideline', 'guidelines'],
  ['专家共识', '共识', 'consensus'],
  ['队列研究', 'cohort study'],
  ['病例对照研究', 'case-control study'],
  ['回顾性研究', '回顾性', 'retrospective study', 'retrospective'],
  ['前瞻性研究', '前瞻性', 'prospective study', 'prospective'],
  ['生存分析', 'survival analysis', 'survival'],
  ['死亡率', 'mortality'],
  ['发病率', 'incidence'],
  ['患病率', 'prevalence'],
  ['危险因素', 'risk factors', 'risk factor'],
  ['生物标志物', 'biomarker', 'biomarkers'],
  ['靶点', 'target', 'targets', 'targeting'],
  ['免疫治疗', 'immunotherapy'],
  ['靶向治疗', 'targeted therapy'],
  ['化疗', 'chemotherapy'],
  ['放疗', 'radiotherapy', 'radiation therapy'],
  ['手术', 'surgery', 'surgical'],
  ['康复', 'rehabilitation'],
  ['并发症', 'complications', 'complication'],
  ['儿童', 'children', 'pediatric', 'paediatric', 'child'],
  ['青少年', 'adolescents', 'adolescent'],
  ['老年人', 'elderly', 'older adults', 'aged'],
  ['孕妇', 'pregnant women', 'pregnancy'],
  ['女性', 'women', 'female'],
  ['男性', 'men', 'male'],
  ['新生儿', 'neonates', 'neonatal', 'newborn'],
  ['多中心', 'multicenter', 'multi-center'],
  ['单中心', 'single-center', 'single center'],
  ['双盲', 'double-blind', 'double blind'],
  ['安慰剂', 'placebo'],
  ['剂量', 'dose', 'dosage'],
  ['基因', 'gene', 'genes', 'genetic'],
  ['蛋白', 'protein', 'proteins'],
  ['受体', 'receptor', 'receptors'],
  ['炎症', 'inflammation', 'inflammatory'],
  ['感染', 'infection', 'infections'],
  ['肿瘤', 'cancer', 'tumor', 'tumour', 'neoplasm'],
  ['代谢', 'metabolism', 'metabolic'],
  ['肠道', 'gut', 'intestine', 'intestinal'],
  ['长期', 'long-term'],
];

const BASE_GROUPS = (medicalTerms && medicalTerms.TERM_GROUPS) || [];
const ALL_SEARCH_GROUPS = BASE_GROUPS.concat(EXTRA_MEDICAL_GROUPS, GENERAL_GROUPS);
const TITLE_GROUPS = BASE_GROUPS.concat(EXTRA_MEDICAL_GROUPS);

// 中文查询里常见的虚词/检索意图填充词：不参与英文查询，避免把查询收得过窄
const STOP_PHRASES = [
  '研究进展', '最新进展', '新进展', '临床研究', '文献', '文章', '论文', '一下', '新型', '患者', '病人',
  '最新', '进展', '现状', '研究', '相关', '关系', '作用', '影响', '分析', '观察', '探讨', '应用', '评价', '临床',
  '的', '与', '和', '及', '或', '在', '中', '对', '于', '了', '是', '为', '其', '等', '并', '而', '以',
  '所', '被', '把', '将', '从', '到', '跟', '同', '也', '都', '就', '还', '很', '更', '最', '不', '未',
  '可', '能', '需', '要', '请', '帮', '查', '找', '人', '例', '个', '种', '后', '前', '内', '外', '上', '下',
  '有', '无', '性', '型',
].sort(function (a, b) { return b.length - a.length; });

const ASCII_STOP = {
  and: true, or: true, not: true, the: true, of: true, in: true, for: true, with: true,
  a: true, an: true, to: true, on: true, by: true, from: true, at: true, as: true, is: true,
};

// 标题术语提示里允许出现的短缩写（查询扩展不主动使用 2-3 字母缩写，避免误召回）
const SHORT_TITLE_TERMS = [
  ['hiv', '艾滋病'], ['pci', '经皮冠状动脉介入治疗'], ['cabg', '冠状动脉旁路移植术'],
  ['mri', '磁共振成像'], ['ecg', '心电图'], ['ekg', '心电图'], ['ckd', '慢性肾脏病'],
  ['aki', '急性肾损伤'], ['dka', '糖尿病酮症酸中毒'], ['hcc', '肝癌'], ['hbv', '乙型病毒性肝炎'],
  ['hcv', '丙型病毒性肝炎'], ['hpv', '人乳头瘤病毒'], ['icu', '重症监护病房'], ['tb', '肺结核'],
  ['mi', '心肌梗死'], ['af', '心房颤动'], ['sglt2', 'sglt2抑制剂'], ['glp-1', 'glp-1受体激动剂'],
];

function hasChinese(text) {
  return /[\u4e00-\u9fff]/.test(String(text || ''));
}

function normalize(text) {
  let s = String(text || '');
  // 全角数字/字母转半角，便于识别「２型糖尿病」等输入
  s = s.replace(/[\uff10-\uff19\uff21-\uff3a\uff41-\uff5a]/g, function (ch) {
    return String.fromCharCode(ch.charCodeAt(0) - 0xfee0);
  });
  s = s.toLowerCase();
  s = s.replace(/[，。；、：？！,.;:?!()（）\[\]【】《》“”"'·/\\|]/g, ' ');
  return s;
}

function firstChinese(group) {
  for (let i = 0; i < group.length; i++) {
    if (hasChinese(group[i])) return String(group[i]);
  }
  return String(group[0] || '');
}

function isEnglishTerm(term) {
  const t = String(term || '').trim();
  if (!t || hasChinese(t)) return false;
  return /^[a-z0-9][a-z0-9 .\-'+öüéè]*$/i.test(t);
}

function englishTermsOf(group) {
  const full = [];
  const all = [];
  for (let i = 0; i < group.length; i++) {
    const t = String(group[i] || '').trim().toLowerCase();
    if (!isEnglishTerm(t)) continue;
    if (all.indexOf(t) < 0) all.push(t);
    // 纯缩写通常 <=3 个字符：查询里优先使用完整英文病名，减少 as/all/oa 等误召回
    if (t.indexOf(' ') >= 0 || t.length >= 4) {
      if (full.indexOf(t) < 0) full.push(t);
    }
  }
  const picked = (full.length ? full : all).filter(function (t) { return t.length >= 2; });
  picked.sort(function (a, b) { return b.length - a.length || (a < b ? -1 : a > b ? 1 : 0); });
  return picked.slice(0, 2);
}

function termClause(term) {
  const t = String(term || '').trim();
  return (t.indexOf(' ') >= 0 ? '"' + t + '"' : t) + '[Title/Abstract]';
}

function groupClause(enTerms) {
  const clauses = enTerms.map(termClause);
  return clauses.length > 1 ? '(' + clauses.join(' OR ') + ')' : (clauses[0] || '');
}

// 中文术语词典：首字符 -> 词条列表（按长度降序，保证「糖尿病肾病」优先于「糖尿病」）
const DICT_BY_FIRST = {};
const EN_TO_GROUP = {};
const EN_CACHE = [];

(function buildDictionaries() {
  const seenTerms = {};
  for (let gi = 0; gi < ALL_SEARCH_GROUPS.length; gi++) {
    const group = ALL_SEARCH_GROUPS[gi];
    for (let ti = 0; ti < group.length; ti++) {
      const rawTerm = String(group[ti] || '').trim();
      if (!rawTerm) continue;
      const norm = normalize(rawTerm).trim();
      if (!norm) continue;
      if (hasChinese(norm)) {
        if (seenTerms[norm]) continue;
        seenTerms[norm] = true;
        const first = norm.charAt(0);
        if (!DICT_BY_FIRST[first]) DICT_BY_FIRST[first] = [];
        DICT_BY_FIRST[first].push({ term: norm, label: rawTerm, gi: gi });
      } else if (EN_TO_GROUP[norm] === undefined) {
        EN_TO_GROUP[norm] = gi;
      }
    }
  }
  Object.keys(DICT_BY_FIRST).forEach(function (first) {
    DICT_BY_FIRST[first].sort(function (a, b) {
      return b.term.length - a.term.length || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0);
    });
  });
})();

function matchDictAt(text, index) {
  const list = DICT_BY_FIRST[text.charAt(index)];
  if (!list) return null;
  for (let i = 0; i < list.length; i++) {
    if (text.substr(index, list[i].term.length) === list[i].term) return list[i];
  }
  return null;
}

function filterStopPhrases(raw) {
  let s = String(raw || '');
  for (let i = 0; i < STOP_PHRASES.length; i++) {
    const stop = STOP_PHRASES[i];
    if (!stop) continue;
    while (s.indexOf(stop) >= 0) s = s.split(stop).join('');
  }
  return s.replace(/\s+/g, '');
}

function englishForGroup(gi) {
  if (!EN_CACHE[gi]) EN_CACHE[gi] = englishTermsOf(ALL_SEARCH_GROUPS[gi]);
  return EN_CACHE[gi];
}

// 解析中文（可混英文）查询，输出匹配到的术语组与 PubMed 核心查询串（不含日期过滤）
function parseChineseQuery(raw) {
  const q = normalize(raw);
  const matched = [];
  const clauses = [];
  const seenGroup = {};
  const seenAscii = {};
  const freeAscii = [];
  const unmatchedRaw = [];

  function addGroup(hit) {
    if (seenGroup[hit.gi]) return;
    const en = englishForGroup(hit.gi);
    if (!en.length) return;
    seenGroup[hit.gi] = true;
    matched.push({ zh: hit.label || firstChinese(ALL_SEARCH_GROUPS[hit.gi]), en: en });
    clauses.push(groupClause(en));
  }

  function flushRaw(buf) {
    if (buf) unmatchedRaw.push(buf);
    return '';
  }

  let i = 0;
  let rawBuf = '';
  while (i < q.length) {
    const hit = matchDictAt(q, i);
    if (hit) {
      rawBuf = flushRaw(rawBuf);
      addGroup(hit);
      i += hit.term.length;
      continue;
    }
    const ch = q.charAt(i);
    if (/[a-z0-9]/.test(ch)) {
      rawBuf = flushRaw(rawBuf);
      let j = i;
      while (j < q.length && /[a-z0-9.\-+]/.test(q.charAt(j))) j++;
      const token = q.slice(i, j).replace(/^[.\-+]+|[.\-+]+$/g, '');
      i = j;
      if (!token || token.length < 2 || /^\d+$/.test(token) || ASCII_STOP[token]) continue;
      if (freeAscii.indexOf(token) >= 0) continue;
      if (EN_TO_GROUP[token] !== undefined) {
        const gi = EN_TO_GROUP[token];
        addGroup({ gi: gi, label: firstChinese(ALL_SEARCH_GROUPS[gi]) });
      } else {
        freeAscii.push(token);
        seenAscii[token] = true;
        clauses.push(termClause(token));
      }
      continue;
    }
    if (/\s/.test(ch)) {
      rawBuf = flushRaw(rawBuf);
      i++;
      continue;
    }
    if (/[\u4e00-\u9fff]/.test(ch)) {
      rawBuf += ch;
      i++;
      continue;
    }
    // 标点或其他符号：忽略
    rawBuf = flushRaw(rawBuf);
    i++;
  }
  rawBuf = flushRaw(rawBuf);

  const unmatched = [];
  for (let k = 0; k < unmatchedRaw.length; k++) {
    const cleaned = filterStopPhrases(unmatchedRaw[k]);
    if (cleaned && unmatched.indexOf(cleaned) < 0) unmatched.push(cleaned);
  }
  return {
    matched: matched,
    clauses: clauses,
    freeAscii: freeAscii,
    unmatched: unmatched,
    core: clauses.join(' AND '),
  };
}

// 生成中文检索结果：供 pubmed.buildQueryInfo 拼接日期过滤并给页面展示说明
function buildExpandedQuery(raw) {
  const parsed = parseChineseQuery(raw);
  const original = String(raw || '').trim();
  if (!parsed.clauses.length) {
    return {
      ok: false,
      matched: [],
      freeAscii: [],
      unmatched: parsed.unmatched,
      core: '',
      note: '',
      error: '暂未识别中文关键词「' + original + '」，请换用常见医学名词（如 冠心病、糖尿病肾病）或输入英文关键词',
    };
  }
  let note = '';
  if (parsed.matched.length) {
    const parts = parsed.matched.map(function (m) {
      return m.zh + ' → ' + m.en.join(' / ');
    });
    note = '中文检索已转为英文关键词：' + parts.join('；');
    if (parsed.unmatched.length) {
      note += '（未识别：' + parsed.unmatched.join('、') + '，已忽略）';
    }
  } else {
    note = '未识别中文部分（' + (parsed.unmatched.join('、') || original) + '），已按英文词检索';
  }
  return {
    ok: true,
    matched: parsed.matched,
    freeAscii: parsed.freeAscii,
    unmatched: parsed.unmatched,
    core: parsed.core,
    note: note,
    error: '',
  };
}

// ---------- 离线标题术语提示 ----------

let TITLE_INDEX = null;

function buildTitleIndex() {
  const list = [];
  const seen = {};
  function add(en, zh) {
    const t = String(en || '').trim().toLowerCase();
    const z = String(zh || '').trim();
    if (!t || !z || seen[t]) return;
    seen[t] = true;
    list.push({ en: t, zh: z });
  }
  for (let gi = 0; gi < TITLE_GROUPS.length; gi++) {
    const group = TITLE_GROUPS[gi];
    const zh = firstChinese(group);
    for (let ti = 0; ti < group.length; ti++) {
      const raw = String(group[ti] || '').trim().toLowerCase();
      if (!isEnglishTerm(raw)) continue;
      if (raw.indexOf(' ') < 0 && raw.length < 4) continue;
      add(raw, zh);
    }
  }
  for (let i = 0; i < SHORT_TITLE_TERMS.length; i++) add(SHORT_TITLE_TERMS[i][0], SHORT_TITLE_TERMS[i][1]);
  list.sort(function (a, b) { return b.en.length - a.en.length; });
  return list;
}

function isAsciiWordChar(ch) {
  return !!ch && /[a-z0-9]/i.test(ch);
}

function annotateTitle(title, maxTerms) {
  const raw = String(title || '').replace(/\s+/g, ' ').trim();
  if (!raw || !/[a-z]/i.test(raw) || hasChinese(raw)) return [];
  if (!TITLE_INDEX) TITLE_INDEX = buildTitleIndex();
  const lower = raw.toLowerCase();
  const limit = maxTerms || 4;
  const candidates = [];
  for (let i = 0; i < TITLE_INDEX.length; i++) {
    const entry = TITLE_INDEX[i];
    const term = entry.en;
    let pos = 0;
    while (pos <= lower.length - term.length) {
      const idx = lower.indexOf(term, pos);
      if (idx < 0) break;
      const before = idx > 0 ? lower.charAt(idx - 1) : '';
      const after = lower.charAt(idx + term.length);
      if (!isAsciiWordChar(before) && !isAsciiWordChar(after)) {
        candidates.push({ start: idx, end: idx + term.length, zh: entry.zh, en: raw.substr(idx, term.length) });
      }
      pos = idx + term.length;
    }
  }
  candidates.sort(function (a, b) {
    return a.start - b.start || (b.end - b.start) - (a.end - a.start);
  });
  const picked = [];
  const seenZh = {};
  let lastEnd = -1;
  for (let i = 0; i < candidates.length && picked.length < limit; i++) {
    const c = candidates[i];
    if (c.start < lastEnd) continue;
    if (seenZh[c.zh]) continue;
    seenZh[c.zh] = true;
    picked.push({ zh: c.zh, en: c.en });
    lastEnd = c.end;
  }
  return picked;
}

function annotateTitleText(title, maxTerms) {
  return annotateTitle(title, maxTerms).map(function (x) { return x.zh; }).join(' · ');
}

export default {
  hasChinese: hasChinese,
  normalize: normalize,
  parseChineseQuery: parseChineseQuery,
  buildExpandedQuery: buildExpandedQuery,
  annotateTitle: annotateTitle,
  annotateTitleText: annotateTitleText,
};
