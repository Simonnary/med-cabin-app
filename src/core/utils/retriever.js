import __mod0_medical_terms from './medical-terms.js';

// 本地检索：中文二元词 + 英文/数字词，TF-IDF 风格打分，不依赖外部服务
// 医学术语等价扩展只用于召回候选，不参与答案生成；生成与逐字核对仍严格依据原文片段
// 云端教材支持传入 sections 目录章节锚点：先定位章节页码范围，再优先召回/排序章节内的分支原文片段
const medicalTerms = __mod0_medical_terms;
const ALIAS_WEIGHT = 0.55;
const STOP_BIGRAMS = {
  '什么': 1, '怎么': 1, '怎样': 1, '如何': 1, '为什': 1, '请问': 1, '一下': 1, '可以': 1,
  '是否': 1, '的是': 1, '是什': 1, '么是': 1, '哪些': 1, '哪个': 1, '有哪': 1, '有关': 1,
  '关于': 1, '这个': 1, '那个': 1, '以及': 1, '还是': 1, '或者': 1, '我们': 1, '你们': 1,
  '他们': 1, '资料': 1, '原文': 1, '内容': 1, '问题': 1, '解释': 1, '说明': 1, '介绍': 1,
  '告诉': 1, '帮我': 1, '我想': 1, '知道': 1, '一下': 1, '吗': 1, '呢': 1, '的': 1, '了': 1,
};
const STOP_WORDS = { 'the': 1, 'is': 1, 'are': 1, 'of': 1, 'and': 1, 'to': 1, 'in': 1, 'a': 1, 'an': 1, 'what': 1, 'how': 1, 'why': 1 };
// 含这些虚字的二元词通常是跨词边界的噪声（如「学的」「的薛」「程是」），不能作为检索词
const STOP_CHARS = /[的了是吗呢吧啊呀么什怎如何哪这那请我你他们和与或及以在对被把关于也就都而且并但却只又再很更最太]/
const MIN_SCORE = 1.2;
// 「概述」「总论」这类泛化标题不做锚点，避免把整章/整篇都当命中
const GENERIC_CORES = {
  '概述': 1, '总论': 1, '绪论': 1, '概论': 1, '小结': 1, '思考题': 1,
  '临床病例分析': 1, 'summary': 1, '附录': 1, '索引': 1, '参考文献': 1, '推荐阅读': 1,
};

function normalize(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function compactText(text) {
  return normalize(text).replace(/[^\u4e00-\u9fffa-z0-9]/g, '');
}

function tokenize(text) {
  const tokens = [];
  const s = normalize(text);
  const cjkRe = /[\u4e00-\u9fff]+/g;
  let m;
  while ((m = cjkRe.exec(s))) {
    const run = m[0];
    if (run.length === 1) {
      tokens.push(run);
    } else {
      for (let i = 0; i < run.length - 1; i++) {
        const bg = run.slice(i, i + 2);
        if (!STOP_BIGRAMS[bg] && !STOP_CHARS.test(bg)) tokens.push(bg);
      }
    }
  }
  const wordRe = /[a-z0-9]+(?:[.+\-][a-z0-9]+)*/g;
  while ((m = wordRe.exec(s))) {
    const w = m[0];
    if (w.length >= 1 && !STOP_WORDS[w]) tokens.push(w);
  }
  return tokens;
}

function countMap(tokens) {
  const map = {};
  for (let i = 0; i < tokens.length; i++) {
    map[tokens[i]] = (map[tokens[i]] || 0) + 1;
  }
  return map;
}

// 从目录章节中找与查询匹配的锚点：
//  - 查询包含章节核心词（如「高血压的分级」包含「高血压」）→ 强锚点；
//  - 别名扩展后命中（如「慢阻肺」→「慢性阻塞性肺疾病」）→ 同样可命中；
//  - 返回每个锚点的页码范围与权重（更长/更深的章节标题权重略高）
function matchSections(query, sections, aliases) {
  if (!sections || !sections.length) return [];
  const variants = [];
  const seenVariant = {};
  function addVariant(text) {
    const c = compactText(text);
    if (c.length >= 2 && !seenVariant[c]) {
      seenVariant[c] = true;
      variants.push(c);
    }
  }
  addVariant(query);
  for (let i = 0; i < (aliases || []).length; i++) addVariant(aliases[i]);
  if (!variants.length) return [];

  const anchors = [];
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i] || {};
    const core = compactText(sec.core || '');
    if (core.length < 2 || GENERIC_CORES[core]) continue;
    const start = parseInt(sec.startPage, 10) || 0;
    const end = parseInt(sec.endPage, 10) || start;
    if (start < 1 || end < start) continue;
    let weight = 0;
    const lv = Math.max(1, parseInt(sec.level, 10) || 2);
    for (let v = 0; v < variants.length; v++) {
      const qv = variants[v];
      if (qv.indexOf(core) >= 0) {
        const lenBonus = Math.min(0.55, core.length * 0.075);
        const levelBonus = Math.min(0.18, Math.max(0, lv - 1) * 0.04);
        weight = Math.max(weight, 0.72 + lenBonus + levelBonus);
      } else if (core.length >= 4 && qv.length >= 2 && core.indexOf(qv) >= 0 && core.length <= qv.length * 2.5) {
        // 查询比章节标题更短（如问「高血压」命中「原发性高血压」），低权重召回
        weight = Math.max(weight, 0.4 + Math.min(0.2, qv.length * 0.04));
      }
    }
    if (weight > 0) {
      anchors.push({
        section: sec,
        docId: sec.docId || '',
        core: core,
        startPage: start,
        endPage: Math.min(end, 100000),
        weight: Math.min(1.6, weight),
      });
    }
  }
  anchors.sort(function (a, b) {
    if (b.weight !== a.weight) return b.weight - a.weight;
    return b.core.length - a.core.length;
  });
  return anchors.slice(0, 8);
}

function anchorForChunk(chunk, anchors) {
  if (!anchors || !anchors.length) return null;
  const page = parseInt(chunk.page, 10) || 0;
  if (page < 1) return null;
  let best = null;
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (a.docId && chunk.docId && a.docId !== chunk.docId) continue;
    if (page >= a.startPage && page <= a.endPage) {
      if (!best || a.weight > best.weight) best = a;
    }
  }
  return best;
}

// chunks: [{ docId, index, page, text }]
// 返回按相关度排序的 [{ chunk, score }]
// opts.sections 可选：云端教材目录章节 [{ docId, core, level, startPage, endPage }]
function rank(query, chunks, opts) {
  const topK = (opts && opts.topK) || 6;
  const qTokens = tokenize(query);
  if (!qTokens.length || !chunks.length) return [];
  const qSet = {};
  for (let i = 0; i < qTokens.length; i++) qSet[qTokens[i]] = true;
  const qUnique = Object.keys(qSet);

  // 医学术语等价扩展：如「慢阻肺」→「慢性阻塞性肺疾病 / COPD」，仅作低权重召回
  const aliases = medicalTerms.expandQuery(query);
  const aliasSet = {};
  const aliasTokens = [];
  for (let a = 0; a < aliases.length; a++) {
    const ats = tokenize(aliases[a]);
    for (let b = 0; b < ats.length; b++) {
      if (!qSet[ats[b]] && !aliasSet[ats[b]]) {
        aliasSet[ats[b]] = true;
        aliasTokens.push(ats[b]);
      }
    }
  }
  const allUnique = qUnique.concat(aliasTokens);
  const anchors = opts && opts.sections && opts.sections.length
    ? matchSections(query, opts.sections, aliases)
    : [];

  const N = chunks.length;
  const df = {};
  // 59 本教材约 8 万片段：先用字符串包含做廉价预筛，只对可能命中的片段分词并只保留查询词 tf；
  // 命中目录锚点章节页码范围的分支片段即使没有完整短语，也进入候选参与章节内排序。
  const candidates = [];
  for (let i = 0; i < N; i++) {
    const chunk = chunks[i];
    // 云端检索索引会预计算小写检索文本 _lc，避免每次查询对 9 万+片段重复 toLowerCase
    const raw = chunk._lc !== undefined ? chunk._lc : String(chunk.text || '').toLowerCase();
    const anchor = anchors.length ? anchorForChunk(chunk, anchors) : null;
    let maybe = !!anchor;
    if (!maybe) {
      // 多词查询至少命中 2 个不同词元才进入分词打分；单词查询命中原词 1 个或别名 2 个即可
      // 这样可跳过只含「治疗」「诊断」等高频单变量的海量片段，显著减少候选分词耗时。
      const needOrig = qUnique.length === 1;
      let hits = 0;
      let origHits = 0;
      for (let k = 0; k < allUnique.length; k++) {
        if (raw.indexOf(allUnique[k]) >= 0) {
          hits++;
          if (k < qUnique.length) origHits++;
          if (needOrig ? (origHits >= 1 || hits >= 2) : hits >= 2) break;
        }
      }
      maybe = needOrig ? (origHits >= 1 || hits >= 2) : hits >= 2;
    }
    if (!maybe) continue;
    const map = countMap(tokenize(raw));
    const hitMap = {};
    let any = false;
    for (let k = 0; k < allUnique.length; k++) {
      const t = allUnique[k];
      if (map[t]) { hitMap[t] = map[t]; any = true; df[t] = (df[t] || 0) + 1; }
    }
    if (any || anchor) candidates.push({ i: i, map: hitMap, anchor: anchor });
  }

  const idf = {};
  for (let k = 0; k < allUnique.length; k++) {
    const t = allUnique[k];
    const d = df[t] || 0;
    idf[t] = Math.log(1 + (N - d + 0.5) / (d + 0.5));
  }

  const qPhrase = normalize(query).replace(/\s+/g, '');
  const aliasPhrases = [];
  for (let a = 0; a < aliases.length; a++) {
    const p = normalize(aliases[a]).replace(/\s+/g, '');
    if (p.length >= 2) aliasPhrases.push(p);
  }
  const scored = [];
  for (let ci = 0; ci < candidates.length; ci++) {
    const i = candidates[ci].i;
    const map = candidates[ci].map;
    const anchor = candidates[ci].anchor;
    let score = 0;
    let hitCount = 0;
    for (let k = 0; k < qUnique.length; k++) {
      const t = qUnique[k];
      const tf = map[t] || 0;
      if (tf > 0) {
        hitCount++;
        score += idf[t] * (1 + Math.log(1 + tf));
      }
    }
    let aliasHits = 0;
    for (let k = 0; k < aliasTokens.length; k++) {
      const t = aliasTokens[k];
      const tf = map[t] || 0;
      if (tf > 0) {
        aliasHits++;
        score += ALIAS_WEIGHT * idf[t] * (1 + Math.log(1 + tf));
      }
    }
    const textNorm = normalize(chunks[i]._lc !== undefined ? chunks[i]._lc : chunks[i].text).replace(/\s+/g, '');
    const phraseHit = qPhrase.length >= 2 && textNorm.indexOf(qPhrase) >= 0;
    let fullAliasHit = false;
    for (let p = 0; p < aliasPhrases.length; p++) {
      if (textNorm.indexOf(aliasPhrases[p]) >= 0) { fullAliasHit = true; break; }
    }
    // 原词多实词命中（或完整短语命中），或通过等价全称/缩写稳定命中
    const baseOk = hitCount >= (qUnique.length > 1 ? 2 : 1) || phraseHit;
    const aliasOk = aliasHits > 0 && (hitCount >= 1 || aliasHits >= 2 || fullAliasHit);
    const lexOk = baseOk || aliasOk;
    const partialHit = hitCount > 0 || aliasHits > 0;
    if (!anchor && (!lexOk || score <= 0)) continue;
    if (phraseHit) score *= 1.8;
    else if (fullAliasHit) score *= 1.3;
    const lenFactor = Math.pow(1 + (chunks[i].text.length || 0) / 800, 0.3);
    score = score / lenFactor;
    if (anchor) {
      // 目录锚点章节内的分支片段：即使只命中部分查询词也保留；完全无词面命中时给低基线兜底
      if (!lexOk) score = Math.max(score, partialHit ? 1.0 : 0.7);
      score = score * (1 + 0.55 * anchor.weight) + anchor.weight * 1.25;
    } else if (score < MIN_SCORE && !phraseHit && !fullAliasHit) {
      continue;
    }
    if (score <= 0) continue;
    scored.push({ chunk: chunks[i], score: score });
  }
  scored.sort(function (a, b) { return b.score - a.score; });
  if (!scored.length) return [];
  // 过滤明显弱相关/低信息量的噪声片段，并按同页最多 2 段、文本前缀去重，提升引用质量
  const threshold = Math.max(1, scored[0].score * 0.3);
  const picked = [];
  const seenText = {};
  const perPage = {};
  for (let k = 0; k < scored.length && picked.length < topK; k++) {
    const item = scored[k];
    if (item.score < threshold) break;
    if (isLowQualityChunk(item.chunk.text)) continue;
    const compact = String(item.chunk.text || '').replace(/\s+/g, '');
    const sig = compact.slice(0, 80);
    if (sig && seenText[sig]) continue;
    const pageKey = String(item.chunk.docId || '') + '|' + String(item.chunk.page || item.chunk.index || '');
    if ((perPage[pageKey] || 0) >= 2) continue;
    if (sig) seenText[sig] = true;
    perPage[pageKey] = (perPage[pageKey] || 0) + 1;
    picked.push(item);
  }
  return picked;
}

function locOf(chunk) {
  if (chunk.page) return '第 ' + chunk.page + ' 页';
  return '第 ' + ((chunk.index || 0) + 1) + ' 段';
}

// 过滤版权页、索引页、过短页眉等低信息量片段，避免进入最终引用
function isLowQualityChunk(text) {
  const raw = String(text || '').trim();
  if (!raw) return true;
  const compact = raw.replace(/\s+/g, '');
  if (compact.length < 16) return true;
  if (compact.length < 600 && /ISBN\s*978|图书在版编目|CIP\s*数据|版权所有|印张|定价[：:]\s*\d/.test(raw)) return true;
  if (/(中英文名词对照|名词对照索引|英汉.{0,4}索引|汉英.{0,4}索引)/.test(raw) && /([.·…]{4,}|\n\s*\d+\s*\n)/.test(raw)) return true;
  return false;
}

export default {
  tokenize: tokenize,
  rank: rank,
  locOf: locOf,
  matchSections: matchSections,
  isLowQualityChunk: isLowQualityChunk,
};