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
  '临床表现': 1, '诊断': 1, '诊断标准': 1, '鉴别诊断': 1, '诊断与鉴别诊断': 1, '诊断和治疗': 1,
  '治疗': 1, '治疗原则': 1, '治疗方案': 1, '治疗措施': 1, '并发症': 1, '病因': 1, '发病机制': 1,
  '病理生理': 1, '实验室检查': 1, '辅助检查': 1, '预后': 1, '预防': 1, '护理': 1, '处理': 1,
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

// 短词兜底：如「再生」因含停用字「再」被 tokenize 过滤为空，此时保留原始二元词用于召回
function tokenizeFallback(text) {
  const tokens = [];
  const s = normalize(text);
  const cjkRe = /[\u4e00-\u9fff]+/g;
  let m;
  while ((m = cjkRe.exec(s))) {
    const run = m[0];
    if (run.length === 1) tokens.push(run);
    else for (let i = 0; i < run.length - 1; i++) tokens.push(run.slice(i, i + 2));
  }
  const wordRe = /[a-z0-9]+(?:[.+\-][a-z0-9]+)*/g;
  while ((m = wordRe.exec(s))) tokens.push(m[0]);
  return tokens;
}

function countOccurrencesRaw(raw, t) {
  let count = 0;
  let pos = 0;
  while (pos <= raw.length - t.length) {
    const idx = raw.indexOf(t, pos);
    if (idx < 0) break;
    count++;
    pos = idx + t.length;
  }
  return count;
}

function countMap(tokens) {
  const map = {};
  for (let i = 0; i < tokens.length; i++) {
    map[tokens[i]] = (map[tokens[i]] || 0) + 1;
  }
  return map;
}

// 问法虚词 / 设问词：从问句中剥掉后剩下的才是「主关键词」（如「酮症酸中毒的临床表现」→「酮症酸中毒」）
const QUESTION_FILLERS = /(概述|总论|导论|概论|小结|绪论|临床表现|辅助检查|实验室检查|鉴别诊断|诊断标准|诊断|治疗原则|治疗|处理原则|处理|防治|原则|方法|方案|要点|病因|发病机制|病理生理|机制|并发症|预防|预后|检查|表现|标准|分级|分型|分类|分期|指南|用药|护理|禁忌证|适应证|指征|有哪些|是什么|什么是|有什么|怎么样|怎么办|怎么|怎样|如何|为什么|请问|一下|主要|常见|的|了|吗|呢)/g;

function stripFillers(text) {
  return compactText(text).replace(QUESTION_FILLERS, '');
}

// 医学术语词典里的中文词条（≥3 字），用于「章节名与问题部分重叠」时先确认重叠部分确实是医学术语
// （如「糖尿病酮症酸中毒」∩「儿童糖尿病」=「糖尿病」；而「高血压」∩「原发性震颤」只有「原发性」这种修饰词，不算）
let DICT_TERMS = null;
function dictTermSet() {
  if (DICT_TERMS) return DICT_TERMS;
  DICT_TERMS = {};
  const groups = medicalTerms.TERM_GROUPS || [];
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i] || [];
    for (let j = 0; j < g.length; j++) {
      const s = compactText(g[j]);
      if (s.length >= 3 && /[\u4e00-\u9fff]/.test(s)) DICT_TERMS[s] = 1;
    }
  }
  return DICT_TERMS;
}

// 两个（已去虚词的）字符串共享的最长医学术语词条长度
function sharedDictTermLen(a, b) {
  const dict = dictTermSet();
  let best = 0;
  for (let i = 0; i < a.length; i++) {
    const maxLen = Math.min(a.length - i, 12);
    for (let len = maxLen; len >= 3; len--) {
      if (len <= best) break;
      const sub = a.slice(i, i + len);
      if (dict[sub] && b.indexOf(sub) >= 0) { best = len; break; }
    }
  }
  return best;
}

// 章节核心词与查询（或其主关键词）的匹配权重；0 表示不匹配
function sectionMatchWeight(core, qv, lv) {
  if (!core || core.length < 2 || !qv) return 0;
  const levelBonus = Math.min(0.18, Math.max(0, lv - 1) * 0.04);
  const at = qv.indexOf(core);
  // 1) 查询就是该章节名，或长章节名（≥4 字）被查询包含：强锚点
  if (at === 0 && qv.length === core.length) {
    return Math.min(1.6, 0.72 + Math.min(0.55, core.length * 0.075) + levelBonus);
  }
  if (at > 0 && core.length >= 4) {
    return Math.min(1.6, 0.72 + Math.min(0.55, core.length * 0.075) + levelBonus);
  }
  // 2) 查询只是以该章节名开头（如「糖尿病酮症酸中毒」之于章节「糖尿病」）：章节比问题更宽泛，降权；
  //    2~3 字短章节名（「中毒」「酸中毒」）不做前缀匹配，避免「酮症酸中毒」误命中「中毒」章节
  if (at === 0 && qv.length > core.length) {
    if (core.length >= 3) return Math.min(1.6, 0.42 + Math.min(0.2, core.length * 0.05) + levelBonus);
    return 0;
  }
  // 3) 章节名包含查询/主关键词（如问「高血压」命中「原发性高血压」；问「酮症酸中毒的临床表现」剥离虚词后
  //    命中「糖尿病酮症酸中毒」），要求查询覆盖章节名的一定比例，避免泛化命中长章节
  if (core.length >= 4 && qv.length >= 2 && core.length <= qv.length * 2.5 && core.indexOf(qv) >= 0) {
    return Math.min(1.6, 0.5 + Math.min(0.35, qv.length * 0.07) + levelBonus);
  }
  // 4) 部分重叠（去掉「的/临床表现/诊断标准」等问法虚词后再比）：章节名与问题共享一个医学术语词条，
  //    且该词条覆盖章节名 60% 以上，如问「糖尿病酮症酸中毒」命中儿科学「儿童糖尿病」（共享「糖尿病」3/5）
  if (core.length >= 4 && qv.length >= 3) {
    const coreKey = stripFillers(core);
    if (coreKey.length >= 4) {
      const qvKey = stripFillers(qv) || qv;
      const l = sharedDictTermLen(coreKey, qvKey);
      if (l >= 3 && l / coreKey.length >= 0.6) {
        return Math.min(1.6, 0.5 + Math.min(0.3, l * 0.06) + levelBonus);
      }
    }
  }
  return 0;
}

// 从目录章节中找与查询匹配的锚点：
//  - 查询或其主关键词包含章节核心词（如「高血压的分级」包含「高血压」）→ 强锚点；
//  - 别名扩展后命中（如「慢阻肺」→「慢性阻塞性肺疾病」「copd」）→ 同样可命中；
//  - 章节名包含查询主关键词（如「酮症酸中毒」命中「糖尿病酮症酸中毒」）→ 中等权重锚点；
//  - 按教材做均衡：同一本书最多先取 1 个最强锚点，保证多本教材都讲同一疾病时不会被一本书的锚点挤出前 8。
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
    if (c.length >= 3) {
      const stripped = stripFillers(c);
      if (stripped.length >= 2 && !seenVariant[stripped]) {
        seenVariant[stripped] = true;
        variants.push(stripped);
      }
    }
  }
  addVariant(query);
  const keyVariant = stripFillers(query);
  if (keyVariant.length >= 2) addVariant(keyVariant);
  // 主关键词若是某医学术语的一部分（如「酮症酸中毒」⊂「糖尿病酮症酸中毒」，覆盖 ≥50%），
  // 把完整术语也作为锚点变体：这样问「酮症酸中毒的临床表现」时，儿科学「儿童糖尿病」、
  // 急诊「糖尿病急症」等章节也能按完整病名命中，而不是只靠词面碰运气
  if (keyVariant.length >= 3) {
    const groups = medicalTerms.TERM_GROUPS || [];
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i] || [];
      for (let j = 0; j < g.length; j++) {
        const t = compactText(g[j]);
        if (t.length >= 4 && /[\u4e00-\u9fff]/.test(t) && t.indexOf(keyVariant) >= 0 && keyVariant.length / t.length >= 0.5) {
          addVariant(t);
        }
      }
    }
  }
  for (let i = 0; i < (aliases || []).length; i++) addVariant(aliases[i]);
  if (!variants.length) return [];

  const anchors = [];
  const qCompact = compactText(query);
  const genericSections = [];
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i] || {};
    const core = compactText(sec.core || '');
    if (core.length < 2) continue;
    const start = parseInt(sec.startPage, 10) || 0;
    const end = parseInt(sec.endPage, 10) || start;
    if (start < 1 || end < start) continue;
    const coreKey = stripFillers(core);
    const isGeneric = !!GENERIC_CORES[core] || coreKey.length < 2;
    if (isGeneric) {
      // 泛化小节（如「临床表现」「概述」）：仅当问题里出现该小节名时记录，供后续在同一本已命中的章节范围内收窄到小节页码
      if (qCompact.indexOf(core) >= 0) {
        genericSections.push({ section: sec, docId: sec.docId || '', core: coreKey || core, startPage: start, endPage: Math.min(end, 100000) });
      }
      continue;
    }
    const lv = Math.max(1, parseInt(sec.level, 10) || 2);
    let weight = 0;
    for (let v = 0; v < variants.length; v++) {
      let w = sectionMatchWeight(core, variants[v], lv);
      if (coreKey !== core) {
        const w2 = sectionMatchWeight(coreKey, variants[v], lv);
        if (w2 > w) w = w2;
      }
      if (w > weight) weight = w;
    }
    if (weight > 0) {
      anchors.push({
        section: sec,
        docId: sec.docId || '',
        core: coreKey,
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
  // 嵌套章节去冗余：若某章/节（如「第八章 糖尿病」p755-778）已经包含一个权重更高的子节锚点
  // （如「第二节 糖尿病酮症酸中毒」p774-776），父级大跨度锚点不再保留，避免整章片段都带锚点加成稀释结果；
  // 同理，查询已精确命中「糖尿病酮症酸中毒」时，同书里名字只是其前缀的泛化章节（「糖尿病」）也不再当锚点
  const kept = [];
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    let contained = false;
    for (let j = 0; j < kept.length; j++) {
      const k = kept[j];
      if (k.docId !== a.docId) continue;
      const inside = k.startPage >= a.startPage && k.endPage <= a.endPage &&
        (k.endPage - k.startPage) < (a.endPage - a.startPage);
      const prefixOfSpecific = k.core.length > a.core.length && k.core.indexOf(a.core) === 0;
      if (inside || prefixOfSpecific) {
        contained = true;
        break;
      }
    }
    if (!contained) kept.push(a);
  }
  // 泛化小节收窄：问题含「临床表现/概述/病因」等小节名，且同书已命中包含它的章级锚点时，
  // 将锚点收窄到该小节页码范围，避免章节内其它页片段挤占「X 的临床表现」类问题的召回
  const refinedChildren = [];
  for (let gi = 0; gi < genericSections.length; gi++) {
    const g = genericSections[gi];
    const parent = kept.find(function (a) {
      return a.docId === g.docId && g.startPage >= a.startPage && g.endPage <= a.endPage &&
        (g.startPage > a.startPage || g.endPage < a.endPage);
    });
    if (!parent) continue;
    if (refinedChildren.some(function (x) { return x.docId === g.docId && x.startPage === g.startPage && x.endPage === g.endPage && x.core === g.core; })) continue;
    refinedChildren.push({
      section: g.section,
      docId: g.docId,
      core: g.core,
      startPage: g.startPage,
      endPage: g.endPage,
      weight: Math.min(1.6, parent.weight + 0.25),
    });
  }
  if (refinedChildren.length) {
    for (let ki = kept.length - 1; ki >= 0; ki--) {
      const a = kept[ki];
      if (refinedChildren.some(function (g) {
        return g.docId === a.docId && g.startPage >= a.startPage && g.endPage <= a.endPage &&
          (g.startPage > a.startPage || g.endPage < a.endPage);
      })) kept.splice(ki, 1);
    }
    for (let gi = 0; gi < refinedChildren.length; gi++) kept.push(refinedChildren[gi]);
  }
  // 按教材轮转挑锚点（每本先取最强 1 个，再补各书第 2 个…），最多 8 个
  const picked = [];
  const byDoc = {};
  const docOrder = [];
  for (let i = 0; i < kept.length; i++) {
    const key = kept[i].docId || ('#' + i);
    if (!byDoc[key]) { byDoc[key] = []; docOrder.push(key); }
    byDoc[key].push(kept[i]);
  }
  let round = 0;
  let progressed = true;
  while (picked.length < 8 && progressed) {
    progressed = false;
    for (let i = 0; i < docOrder.length && picked.length < 8; i++) {
      const list = byDoc[docOrder[i]];
      if (list.length > round) {
        picked.push(list[round]);
        progressed = true;
      }
    }
    round++;
    if (round > 20) break;
  }
  return picked;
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
  let qTokens = tokenize(query);
  if (!qTokens.length && compactText(query).length >= 2) qTokens = tokenizeFallback(query);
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
    for (let k = 0; k < allUnique.length; k++) {
      const t = allUnique[k];
      if (!map[t]) {
        const cnt = countOccurrencesRaw(raw, t);
        if (cnt) map[t] = cnt;
      }
    }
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
    scored.push({ chunk: chunks[i], score: score, anchor: anchor });
  }
  scored.sort(function (a, b) { return b.score - a.score; });
  if (!scored.length) return [];
  // 过滤明显弱相关/低信息量的噪声片段，并按同页最多 2 段、文本前缀去重，提升引用质量；
  // 同时限制同一本教材最多占 ceil(topK/2) 段（topK=6 时最多 3 段），
  // 让多本教材都有的疾病（如内科学和儿科学都讲糖尿病酮症酸中毒）都能进入引用，而不是被一本教材刷屏。
  // 命中目录章节锚点的片段优先入选（章节内的分支原文通常才是问题真正问的「临床表现/诊断/治疗」），
  // 其他章节顺带提及该病的片段只在锚点片段不足时才补位。
  const maxPerDoc = Math.max(2, Math.ceil(topK / 2));
  const picked = [];
  const seenText = {};
  const perPage = {};
  const perDoc = {};
  const deferred = [];
  function acceptable(item) {
    if (isLowQualityChunk(item.chunk.text)) return false;
    const compact = String(item.chunk.text || '').replace(/\s+/g, '');
    const sig = compact.slice(0, 80);
    if (sig && seenText[sig]) return false;
    const pageKey = String(item.chunk.docId || '') + '|' + String(item.chunk.page || item.chunk.index || '');
    if ((perPage[pageKey] || 0) >= 2) return false;
    return true;
  }
  function accept(item) {
    const compact = String(item.chunk.text || '').replace(/\s+/g, '');
    const sig = compact.slice(0, 80);
    const pageKey = String(item.chunk.docId || '') + '|' + String(item.chunk.page || item.chunk.index || '');
    const docKey = String(item.chunk.docId || '');
    if (sig) seenText[sig] = true;
    perPage[pageKey] = (perPage[pageKey] || 0) + 1;
    perDoc[docKey] = (perDoc[docKey] || 0) + 1;
    picked.push(item);
  }
  const anchored = [];
  const others = [];
  for (let i = 0; i < scored.length; i++) {
    if (scored[i].anchor) anchored.push(scored[i]);
    else others.push(scored[i]);
  }
  if (anchored.length) {
    // 锚点片段的基础分约 1.7～3 分（完全无词面命中也有兜底分），这里只剔除分数异常低的片段
    const anchorFloor = 1.5;
    for (let k = 0; k < anchored.length && picked.length < topK; k++) {
      const item = anchored[k];
      if (item.score < anchorFloor) break;
      if (!acceptable(item)) continue;
      const docKey = String(item.chunk.docId || '');
      if ((perDoc[docKey] || 0) >= maxPerDoc) { deferred.push(item); continue; }
      accept(item);
    }
  }
  // 锚点章节内因「同书上限」延后的片段先和其他章节的高相关片段一起按分数补位；
  // 若全部候选仍凑不满 topK（如只有一本书命中），再放开同书上限用延后的锚点片段补足
  const threshold = Math.max(1, scored[0].score * 0.3);
  for (let k = 0; k < others.length && picked.length < topK; k++) {
    const item = others[k];
    if (item.score < threshold) break;
    if (!acceptable(item)) continue;
    accept(item);
  }
  for (let k = 0; k < deferred.length && picked.length < topK; k++) {
    if (!acceptable(deferred[k])) continue;
    accept(deferred[k]);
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
  if (/(中英文名词对照|名词对照索引|英汉.{0,4}索引|汉英.{0,4}索引)/.test(raw)) return true;
  return false;
}

export default {
  tokenize: tokenize,
  rank: rank,
  locOf: locOf,
  matchSections: matchSections,
  isLowQualityChunk: isLowQualityChunk,
};