
// 文献速递的纯函数工具：筛选选项、列表筛选、AI 标题翻译解析与指标合并。
// 不依赖 wx API，便于在 Node 流程测试中直接覆盖。

const TIME_OPTIONS = [
  { value: 7, label: '近7天' },
  { value: 30, label: '近30天' },
  { value: 90, label: '近90天' },
  { value: 365, label: '近1年' },
  { value: 1095, label: '近3年' },
];

const CAS_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: '1', label: '1区' },
  { value: '2', label: '2区' },
  { value: '3', label: '3区' },
  { value: '4', label: '4区' },
  { value: 'none', label: '未收录' },
];

const IF_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: '5', label: '≥5' },
  { value: '10', label: '≥10' },
  { value: '20', label: '≥20' },
];

const KIND_OPTIONS = [
  { value: 'all', label: '全部类型' },
  { value: 'review', label: '综述' },
  { value: 'randomized', label: '随机对照' },
  { value: 'clinical', label: '临床试验' },
  { value: 'meta', label: 'Meta 分析' },
  { value: 'guideline', label: '指南/共识' },
  { value: 'case', label: '病例报告' },
];

const KIND_KEYWORDS = {
  review: ['review', 'systematic review'],
  randomized: ['randomized controlled trial', 'randomized', 'randomised'],
  clinical: ['clinical trial', 'clinical study'],
  meta: ['meta-analysis', 'meta analysis'],
  guideline: ['guideline', 'consensus', 'practice guideline'],
  case: ['case reports', 'case report'],
};

function matchKind(kinds, kind) {
  if (!kind || kind === 'all') return true;
  const words = KIND_KEYWORDS[kind];
  if (!words) return true;
  const text = String(kinds || '').toLowerCase();
  for (let i = 0; i < words.length; i++) {
    if (text.indexOf(words[i]) >= 0) return true;
  }
  return false;
}

// 文献速递本地筛选：文章类型（按 PubMed publication type 匹配）与期刊名片段。
function filterLocalPapers(list, filters) {
  const items = Array.isArray(list) ? list : [];
  const f = filters || {};
  const kind = String(f.kind || 'all');
  const journal = String(f.journal || '').trim().toLowerCase();
  return items.filter(function (item) {
    if (!matchKind(item.kinds, kind)) return false;
    if (journal && String(item.journal || '').toLowerCase().indexOf(journal) < 0) return false;
    return true;
  });
}

function normalizeName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

// 根据用户勾选的中科院分区与影响因子下限筛选本地列表。
// 未查询到指标（loading/error）的文献只会在「全部」筛选下显示，避免误判。
function filterPapers(list, filters) {
  const items = Array.isArray(list) ? list : [];
  const f = filters || {};
  const casFilter = String(f.cas === undefined ? 'all' : f.cas);
  const ifMinRaw = String(f.ifMin === undefined ? 'all' : f.ifMin);
  const ifMin = ifMinRaw === 'all' ? null : Number(ifMinRaw);
  return items.filter(function (item) {
    if (casFilter !== 'all') {
      if (item.metricsStatus === 'loading' || item.metricsStatus === 'error') return false;
      if (casFilter === 'none') {
        if (item.cas) return false;
      } else if (Number(item.cas) !== Number(casFilter)) {
        return false;
      }
    }
    if (ifMin !== null) {
      if (item.metricsStatus !== 'ok') return false;
      if (typeof item.impactFactor !== 'number' || !isFinite(item.impactFactor)) return false;
      if (item.impactFactor < ifMin) return false;
    }
    return true;
  });
}

// 将一条 EasyScholar 结果合并到文献列表项，并生成页面直接展示的标签。
function applyRankToPaper(paper, rank) {
  const next = Object.assign({}, paper);
  if (!rank) {
    next.metricsStatus = 'missing';
    next.metricsError = '未返回该期刊的指标结果';
    next.cas = 0;
    next.casText = '';
    next.casTop = false;
    next.impactFactor = null;
    next.ifText = '';
    next.jcrQuartile = '';
  } else if (rank.ok && rank.found) {
    next.metricsStatus = 'ok';
    next.metricsError = '';
    next.cas = Number(rank.cas || 0);
    next.casText = rank.casText || '';
    next.casTop = !!rank.casTop;
    next.impactFactor = typeof rank.impactFactor === 'number' ? rank.impactFactor : null;
    next.ifText = rank.ifText || '';
    next.jcrQuartile = rank.jcrQuartile || '';
    next.sciUp = rank.sciUp || '';
    next.sciBase = rank.sciBase || '';
    next.sciUpTop = rank.sciUpTop || '';
    next.sciif5 = rank.sciif5 || '';
  } else if (rank.ok && !rank.found) {
    next.metricsStatus = 'not_found';
    next.metricsError = '';
    next.cas = 0;
    next.casText = '';
    next.casTop = false;
    next.impactFactor = null;
    next.ifText = '';
    next.jcrQuartile = '';
  } else {
    next.metricsStatus = 'error';
    next.metricsError = (rank && rank.error) || '期刊指标查询失败';
    next.cas = 0;
    next.casText = '';
    next.casTop = false;
    next.impactFactor = null;
    next.ifText = '';
    next.jcrQuartile = '';
  }
  next.casLabel = formatCasLabel(next);
  next.ifLabel = formatIfLabel(next);
  return next;
}

function formatCasLabel(item) {
  if (!item || item.metricsStatus === 'loading') return '分区查询中…';
  if (item.metricsStatus === 'error' || item.metricsStatus === 'missing') return '分区暂不可用';
  if (item.metricsStatus === 'not_found' || !item.cas) return '中科院未收录';
  let text = item.casText || (item.cas ? item.cas + '区' : '');
  if (text && text.indexOf('中科院') < 0) text = '中科院 ' + text;
  if (item.casTop) text += ' · Top';
  return text;
}

function formatIfLabel(item) {
  if (!item || item.metricsStatus === 'loading') return 'IF 查询中…';
  if (item.metricsStatus === 'error' || item.metricsStatus === 'missing') return 'IF 暂不可用';
  if (item.metricsStatus === 'not_found' || !item.ifText) return 'IF 暂无';
  return 'IF ' + item.ifText;
}

// 按期刊名把云函数返回的批量结果写回文献列表。
function mergeRankResults(list, results) {
  const items = Array.isArray(list) ? list : [];
  const map = {};
  const arr = Array.isArray(results) ? results : [];
  arr.forEach(function (r) {
    if (r && r.journal) map[normalizeName(r.journal)] = r;
  });
  return items.map(function (p) {
    const key = normalizeName(p.journal || '');
    return applyRankToPaper(p, map[key] || null);
  });
}

function parseJsonLoose(content) {
  let text = String(content || '').trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(text);
  } catch (e) { /* 继续尝试截取 JSON */ }
  const objStart = text.indexOf('{');
  const objEnd = text.lastIndexOf('}');
  if (objStart >= 0 && objEnd > objStart) {
    try { return JSON.parse(text.slice(objStart, objEnd + 1)); } catch (e2) { /* 继续 */ }
  }
  const arrStart = text.indexOf('[');
  const arrEnd = text.lastIndexOf(']');
  if (arrStart >= 0 && arrEnd > arrStart) {
    try { return JSON.parse(text.slice(arrStart, arrEnd + 1)); } catch (e3) { /* 继续 */ }
  }
  throw new Error('AI 返回内容不是有效 JSON');
}

function cleanZh(value) {
  let s = String(value === undefined || value === null ? '' : value).trim();
  s = s.replace(/^["'“”]+|["'“”]+$/g, '').trim();
  s = s.replace(/^(中文翻译|中文标题|译文)\s*[:：]\s*/, '').trim();
  return s;
}

// 解析 AI 标题翻译结果，兼容 translations 数组、对象映射与直接数组。
function parseTranslationResponse(content, list) {
  const items = Array.isArray(list) ? list : [];
  const pmids = {};
  items.forEach(function (p) { if (p && p.pmid) pmids[String(p.pmid)] = p; });
  let parsed;
  try {
    parsed = parseJsonLoose(content);
  } catch (e) {
    // 最后回退：按「PMID: 译文」逐行解析，尽量保留可用翻译
    const lines = String(content || '').split(/\r?\n/);
    const out = {};
    lines.forEach(function (line) {
      const m = String(line || '').match(/(\d{5,})\s*[:：\-]\s*(.+)$/);
      if (m && pmids[m[1]] && cleanZh(m[2])) out[m[1]] = cleanZh(m[2]);
    });
    if (Object.keys(out).length) return out;
    throw e;
  }
  const entries = [];
  if (Array.isArray(parsed)) {
    entries.push.apply(entries, parsed);
  } else if (parsed && Array.isArray(parsed.translations)) {
    entries.push.apply(entries, parsed.translations);
  } else if (parsed && Array.isArray(parsed.results)) {
    entries.push.apply(entries, parsed.results);
  } else if (parsed && Array.isArray(parsed.items)) {
    entries.push.apply(entries, parsed.items);
  } else if (parsed && typeof parsed === 'object') {
    // 支持 { "12345678": "中文标题" } 或 { "12345678": { zh: "..." } }
    Object.keys(parsed).forEach(function (k) {
      const v = parsed[k];
      if (typeof v === 'string') entries.push({ pmid: k, zh: v });
      else if (v && typeof v === 'object') entries.push(Object.assign({ pmid: k }, v));
    });
  }
  const out = {};
  entries.forEach(function (entry) {
    if (!entry) return;
    const pmid = String(entry.pmid !== undefined ? entry.pmid : (entry.id !== undefined ? entry.id : entry.PMID || ''));
    const zh = cleanZh(entry.zh !== undefined ? entry.zh : (entry.translation !== undefined ? entry.translation : (entry.titleZh !== undefined ? entry.titleZh : (entry.title_zh !== undefined ? entry.title_zh : entry.zhTitle))));
    if (pmid && pmids[pmid] && zh) out[pmid] = zh;
  });
  return out;
}

function buildTranslationPrompt(list) {
  const items = (Array.isArray(list) ? list : []).map(function (p) {
    return { pmid: String(p.pmid || ''), title: String(p.title || '') };
  });
  return '请把下面这组 PubMed 文献的英文标题准确翻译成简体中文。\n' +
    '要求：\n' +
    '1. 只翻译标题，不补充原文没有的信息，不编造结论；\n' +
    '2. 保留疾病名、药物名、基因名、缩写等专业术语的准确性，必要时使用中文通用译名并在括号内保留英文缩写；\n' +
    '3. 译文自然简洁，适合作为文献列表的中文标题；\n' +
    '4. 只返回 JSON，不要 Markdown 代码块或解释，格式为：{"translations":[{"pmid":"PMID","zh":"中文标题"}]}，必须覆盖所有 PMID。\n\n' +
    '文献列表：\n' + JSON.stringify(items);
}

// 加载本地缓存时补齐展示字段（兼容旧缓存或没有指标的数据）。
function hydratePaper(item) {
  const p = Object.assign({}, item || {});
  if (!p.metricsStatus) p.metricsStatus = 'loading';
  if (!p.titleZh) p.titleZh = '';
  if (p.metricsStatus === 'loading') {
    p.casLabel = '分区查询中…';
    p.ifLabel = 'IF 查询中…';
  } else {
    p.casLabel = formatCasLabel(p);
    p.ifLabel = formatIfLabel(p);
  }
  return p;
}

export default {
  TIME_OPTIONS: TIME_OPTIONS,
  CAS_OPTIONS: CAS_OPTIONS,
  IF_OPTIONS: IF_OPTIONS,
  KIND_OPTIONS: KIND_OPTIONS,
  matchKind: matchKind,
  filterLocalPapers: filterLocalPapers,
  filterPapers: filterPapers,
  mergeRankResults: mergeRankResults,
  applyRankToPaper: applyRankToPaper,
  formatCasLabel: formatCasLabel,
  formatIfLabel: formatIfLabel,
  parseTranslationResponse: parseTranslationResponse,
  buildTranslationPrompt: buildTranslationPrompt,
  hydratePaper: hydratePaper,
};
