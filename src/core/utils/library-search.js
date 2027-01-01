// utils/library-search.js — 我的资料库本地全文检索（纯本地、无 AI）
// 规则：空格分隔的多词按 AND 匹配；完整短语命中优先于零散词命中；
// 标题命中单列，片段按相关度排序并附命中上下文高亮片段。

const MAX_LIMIT = 80;

function tokenizeQuery(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const parts = q.split(/[\s,，。；;、/|+()（）【】\[\]"'“”‘’]+/).filter(Boolean);
  const seen = {};
  const out = [];
  parts.forEach(function (t) {
    if (!seen[t]) {
      seen[t] = true;
      out.push(t);
    }
  });
  return out.length ? out : [q];
}

function countOccurrences(text, needle) {
  if (!needle) return 0;
  let count = 0;
  let pos = 0;
  while (pos <= text.length - needle.length) {
    const idx = text.indexOf(needle, pos);
    if (idx < 0) break;
    count++;
    pos = idx + needle.length;
  }
  return count;
}

function locateHit(lower, tokens, phrase) {
  let idx = phrase ? lower.indexOf(phrase) : -1;
  if (idx >= 0) return { idx: idx, len: phrase.length };
  let best = -1;
  let bestLen = 0;
  (tokens || []).forEach(function (t) {
    const i = lower.indexOf(t);
    if (i >= 0 && (best < 0 || i < best || (i === best && t.length > bestLen))) {
      best = i;
      bestLen = t.length;
    }
  });
  return { idx: best, len: bestLen };
}

// 保留原字符长度（空白替换为单个空格），确保截取位置不偏移
function makeSnippet(text, tokens, phrase) {
  const raw = String(text == null ? '' : text).replace(/\s/g, ' ');
  const lower = raw.toLowerCase();
  const loc = locateHit(lower, tokens, phrase);
  if (loc.idx < 0) {
    const cut = raw.slice(0, 96);
    return {
      before: '',
      hit: '',
      after: cut + (raw.length > cut.length ? '…' : ''),
      snippet: cut + (raw.length > cut.length ? '…' : ''),
    };
  }
  const start = Math.max(0, loc.idx - 36);
  const end = Math.min(raw.length, loc.idx + loc.len + 72);
  const before = (start > 0 ? '…' : '') + raw.slice(start, loc.idx);
  const hit = raw.slice(loc.idx, loc.idx + loc.len);
  const after = raw.slice(loc.idx + loc.len, end) + (end < raw.length ? '…' : '');
  return { before: before, hit: hit, after: after, snippet: before + hit + after };
}

/**
 * @param {Array} docs 资料元数据（id/name）
 * @param {Array} chunks 全部片段（docId/text/page/index）
 * @param {string} rawQuery 搜索词
 * @param {Object} opts { limit }
 * @returns {{query:string,tokens:string[],results:Array,total:number,shown:number,docHits:number,chunkHits:number}}
 */
function searchLibrary(docs, chunks, rawQuery, opts) {
  const query = String(rawQuery || '').trim();
  const tokens = tokenizeQuery(query);
  if (!query || !tokens.length) {
    return { query: '', tokens: [], results: [], total: 0, shown: 0, docHits: 0, chunkHits: 0 };
  }
  const phrase = query.toLowerCase().replace(/\s+/g, ' ');
  const limit = Math.max(1, Math.min(MAX_LIMIT, Number(opts && opts.limit) || MAX_LIMIT));
  const docList = Array.isArray(docs) ? docs : [];
  const chunkList = Array.isArray(chunks) ? chunks : [];
  const docMap = {};
  docList.forEach(function (d) {
    if (d && d.id) docMap[d.id] = d;
  });

  const items = [];
  let seq = 0;

  function hasAllTokens(haystack) {
    for (let i = 0; i < tokens.length; i++) {
      if (haystack.indexOf(tokens[i]) < 0) return false;
    }
    return true;
  }

  // 1) 资料标题命中
  docList.forEach(function (d) {
    const name = String((d && d.name) || '');
    const lowerName = name.toLowerCase();
    if (!name || !hasAllTokens(lowerName)) return;
    const sn = makeSnippet(name, tokens, phrase);
    const score = 120 + countOccurrences(lowerName, phrase) * 20;
    items.push({
      type: 'doc',
      key: 'doc:' + (d.id || ('d' + seq)),
      docId: d.id,
      title: name,
      loc: '资料标题命中',
      before: sn.before,
      hit: sn.hit,
      after: sn.after,
      snippet: sn.snippet,
      score: score,
      order: seq++,
    });
  });

  // 2) 片段正文命中（所有词均需出现）
  let chunkHits = 0;
  chunkList.forEach(function (c, i) {
    const text = String((c && c.text) || '');
    if (!text) return;
    const lower = text.toLowerCase();
    if (!hasAllTokens(lower)) return;
    const doc = docMap[c.docId] || {};
    const docName = String(doc.name || '未知资料');
    const lowerTitle = docName.toLowerCase();
    const fullHits = countOccurrences(lower, phrase);
    let tokenHits = 0;
    tokens.forEach(function (t) { tokenHits += countOccurrences(lower, t); });
    const titleHit = lowerTitle && tokens.some(function (t) { return lowerTitle.indexOf(t) >= 0; }) ? 1 : 0;
    const score = fullHits * 20 + tokenHits * 3 + titleHit * 8 + Math.min(4, Math.floor(text.length / 500));
    const sn = makeSnippet(text, tokens, phrase);
    const pageNo = c.page || (c.pageNo || 0);
    const seqNo = typeof c.index === 'number' ? c.index : i;
    chunkHits++;
    items.push({
      type: 'chunk',
      key: 'chunk:' + (c.docId || '') + ':' + seqNo,
      docId: c.docId,
      title: docName,
      loc: pageNo ? ('第 ' + pageNo + ' 页') : ('片段 ' + (seqNo + 1)),
      before: sn.before,
      hit: sn.hit,
      after: sn.after,
      snippet: sn.snippet,
      score: score,
      order: seq++,
    });
  });

  items.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    return a.order - b.order;
  });
  const total = items.length;
  const results = items.slice(0, limit);
  return {
    query: query,
    tokens: tokens,
    results: results,
    total: total,
    shown: results.length,
    docHits: items.filter(function (x) { return x.type === 'doc'; }).length,
    chunkHits: chunkHits,
  };
}

export default {
  MAX_LIMIT: MAX_LIMIT,
  tokenizeQuery: tokenizeQuery,
  countOccurrences: countOccurrences,
  makeSnippet: makeSnippet,
  searchLibrary: searchLibrary,
};
