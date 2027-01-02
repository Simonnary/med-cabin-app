// 文献速递服务（与小程序 pages/literature 同一套流程）：
//   PubMed 检索 → 标题中文翻译（AI，带本地缓存）+ 期刊中科院分区/影响因子（EasyScholar 云函数）并行富化
//   → AI 解读 / 开放获取（OA）查询 / 加入个人知识库（OA PDF 转存 → OA 全文 → 题录摘要兜底）
// 页面只负责展示，缓存读写、并发富化、保存流水线都在这里。
import pubmed from '../core/utils/pubmed.js';
import medicalTerms from '../core/utils/medical-terms.js';
import literatureZh from '../core/utils/literature-zh.js';
import literature from '../core/utils/literature.js';
import journalRank from '../core/utils/journal-rank.js';
import literatureOa from '../core/utils/literature-oa.js';
import literatureKb from '../core/utils/literature-kb.js';
import cloudImport from '../core/utils/cloud-import.js';
import pageImages from '../core/utils/page-images.js';
import llm from '../core/utils/llm.js';
import format from '../core/utils/format.js';
import store from '../core/utils/store.js';
import { getStorageSync, setStorageSync } from '../platform/storage.js';
import { friendlyAiError, hasApiKey } from './query.js';

export const TIME_OPTIONS = literature.TIME_OPTIONS;
export const CAS_OPTIONS = literature.CAS_OPTIONS;
export const IF_OPTIONS = literature.IF_OPTIONS;

const CACHE_KEY = 'med_literature_cache_v2';
const ZH_CACHE_KEY = 'med_literature_zh_v1';
export const AUTO_REFRESH_MS = 24 * 3600 * 1000;
const MAX_ZH_CACHE = 300;

export function filterPapers(list, filters) {
  return literature.filterPapers(list, filters);
}

export function hydratePaper(p) {
  return literature.hydratePaper(p);
}

// ---------- 本地缓存（上次检索结果 / 上次关键词与筛选 / 更新时间） ----------

export function loadCache() {
  try {
    const c = getStorageSync(CACHE_KEY);
    if (c && Array.isArray(c.list) && c.list.length) {
      return Object.assign({}, c, { list: c.list.map(literature.hydratePaper) });
    }
  } catch (e) { /* 损坏的缓存直接忽略 */ }
  return null;
}

export function saveCache(snapshot) {
  try {
    setStorageSync(CACHE_KEY, {
      list: snapshot.list || [],
      keyword: String(snapshot.keyword || '').trim(),
      queryNote: String(snapshot.queryNote || '').trim(),
      days: snapshot.days || 30,
      casFilter: snapshot.casFilter || 'all',
      ifMinFilter: snapshot.ifMinFilter || 'all',
      updatedAt: snapshot.updatedAt || '',
      lastFetchedAt: snapshot.lastFetchedAt || Date.now(),
    });
  } catch (e) { /* 写缓存失败不阻塞页面 */ }
}

// 中文标题缓存：{ [pmid]: 中文标题 }，上限 300 条
export function loadZhCache() {
  try {
    const raw = getStorageSync(ZH_CACHE_KEY);
    if (raw && typeof raw === 'object') return Object.assign({}, raw);
  } catch (e) { /* 忽略 */ }
  return {};
}

export function saveZhCache(map) {
  try {
    const keys = Object.keys(map || {});
    while (keys.length > MAX_ZH_CACHE) {
      const oldest = keys.shift();
      delete map[oldest];
    }
    setStorageSync(ZH_CACHE_KEY, map);
  } catch (e) { /* 翻译缓存失败不影响主流程 */ }
}

// 距上次拉取是否已超过 24 小时（或上次指标还没查完）
export function needsAutoRefresh(cache) {
  if (!cache || !cache.keyword) return false;
  const last = Number(cache.lastFetchedAt || 0);
  const hasPendingMetrics = (cache.list || []).some((p) => p.metricsStatus === 'loading');
  return (last > 0 && Date.now() - last >= AUTO_REFRESH_MS) || hasPendingMetrics;
}

export function timeStamp() {
  const d = new Date();
  return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
}

// ---------- 关键词 → PubMed 英文检索式 ----------
// PubMed 不收录中文（Title/Abstract 里的中文会被直接忽略），若把中文原样发过去，
// 检索式只剩日期条件，会返回「近 N 天全部最新文献」——看起来就和输入的关键词完全无关。
// 所以中文关键词必须先转成英文检索词：优先本地医学术语词典，其次用 AI 翻译，都没有则明确提示改用英文关键词。

const CJK_RE = /[\u3400-\u9fff]/;

export function hasCjk(text) {
  return CJK_RE.test(String(text || ''));
}

function isAsciiTerm(t) {
  return /^[a-z0-9][a-z0-9 .+\-]*$/i.test(t) && /[a-z]/i.test(t);
}

// 从本地医学术语词典（medical-terms TERM_GROUPS）里找中文关键词对应的英文词：
// 取「中文别名在输入中命中最长」的那一组（如「糖尿病酮症酸中毒」优先于「糖尿病」）；
// 有英文全称时保留全称 + 3~5 个字母的常用缩写（丢掉 mi/hf 这类 2 字母歧义缩写）。
export function dictEnglishTerms(keyword) {
  const kw = String(keyword || '').toLowerCase();
  const groups = medicalTerms.TERM_GROUPS || [];
  let best = null;
  let bestLen = 0;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i] || [];
    let matchLen = 0;
    for (let j = 0; j < g.length; j++) {
      const t = String(g[j] || '').toLowerCase();
      if (!CJK_RE.test(t) || t.length < 2) continue;
      if (kw.indexOf(t) >= 0 && t.length > matchLen) matchLen = t.length;
    }
    if (matchLen > bestLen) { bestLen = matchLen; best = g; }
  }
  if (!best) return [];
  const ascii = [];
  for (let i = 0; i < best.length; i++) {
    const t = String(best[i] || '').trim().toLowerCase();
    if (!t || CJK_RE.test(t) || !isAsciiTerm(t) || ascii.indexOf(t) >= 0) continue;
    ascii.push(t);
  }
  const phrases = ascii.filter((t) => /[ .+\-]/.test(t) && t.length >= 6);
  const picked = phrases.slice();
  for (let i = 0; i < ascii.length; i++) {
    const t = ascii[i];
    if (phrases.indexOf(t) >= 0) continue;
    if (!phrases.length || t.length >= 3) picked.push(t);
  }
  return picked.slice(0, 3);
}

// 把英文检索词拼成 PubMed 检索式；单个纯单词不需要引号，多词短语用双引号精确匹配，多个词用 OR 括起来
export function buildEnglishQuery(terms) {
  const list = (terms || []).map((t) => String(t || '').trim()).filter(Boolean).slice(0, 3);
  if (!list.length) return '';
  function one(t) {
    return /^[a-z0-9]+$/i.test(t) ? t + '[Title/Abstract]' : '"' + t + '"[Title/Abstract]';
  }
  if (list.length === 1) return one(list[0]);
  return '(' + list.map(one).join(' OR ') + ')';
}

function parseTermsJson(content) {
  let text = String(content || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let obj = null;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    const s = text.indexOf('{');
    const e2 = text.lastIndexOf('}');
    if (s >= 0 && e2 > s) {
      try { obj = JSON.parse(text.slice(s, e2 + 1)); } catch (e3) { obj = null; }
    }
  }
  let arr = [];
  if (Array.isArray(obj)) arr = obj;
  else if (obj && Array.isArray(obj.terms)) arr = obj.terms;
  else if (obj && Array.isArray(obj.keywords)) arr = obj.keywords;
  const out = [];
  arr.forEach((x) => {
    const t = String(x || '').trim().toLowerCase();
    if (t && !CJK_RE.test(t) && isAsciiTerm(t) && t.length <= 60 && out.indexOf(t) < 0) out.push(t);
  });
  return out.slice(0, 3);
}

export async function translateKeywordWithAi(keyword, settings) {
  const res = await llm.chat({
    settings: settings,
    messages: [
      { role: 'system', content: '你是严谨的医学文献检索助手，只把中文医学关键词翻译成英文 PubMed 检索词，不解释、不扩展无关内容。' },
      { role: 'user', content: '请把下面的中文医学关键词翻译成 1～3 个英文 PubMed 检索词（优先最常用的英文全称，可附通用缩写）。只返回 JSON，格式：{"terms":["英文词1","英文词2"]}。\n关键词：' + keyword },
    ],
    maxTokens: 120,
    temperature: 0,
    timeout: 30000,
    json: true,
  });
  return parseTermsJson(res && res.content);
}

// 把用户输入解析成真正发给 PubMed 的检索式。
// 返回 { query, translated, via: ''|'dict'|'ai'|'ascii', display, terms }
export async function resolveSearchQuery(keyword, settings) {
  const kw = String(keyword || '').trim();
  if (!kw) throw new Error('请输入关键词');
  if (!hasCjk(kw)) return { query: kw, translated: false, via: '', display: kw, terms: [kw] };
  // 中英混输（如「diabetes 糖尿病」）：直接取其中的英文部分
  const asciiPart = kw.replace(/[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/[a-z]{2,}/i.test(asciiPart)) {
    return { query: asciiPart, translated: false, via: 'ascii', display: asciiPart, terms: [asciiPart] };
  }
  // 与小程序文献速递共用离线中文扩展词表（覆盖疾病、药物、症状、研究类型、人群等），
  // 不依赖 AI/API Key；避免网页端默认游客配置下中文检索直接报错。
  const zh = literatureZh.buildExpandedQuery(kw);
  if (zh && zh.ok && zh.core) {
    const matched = zh.matched || [];
    const display = matched.length
      ? matched.map((m) => m.zh + ' → ' + m.en.join(' / ')).join('；')
      : (zh.freeAscii || []).join(' / ');
    const terms = [];
    matched.forEach((m) => (m.en || []).forEach((t) => { if (terms.indexOf(t) < 0) terms.push(t); }));
    (zh.freeAscii || []).forEach((t) => { if (terms.indexOf(t) < 0) terms.push(t); });
    return { query: zh.core, translated: true, via: 'dict', display: display, terms: terms, note: zh.note || '' };
  }
  if (canTranslate(settings)) {
    let aiTerms = [];
    try { aiTerms = await translateKeywordWithAi(kw, settings); } catch (e) { aiTerms = []; }
    if (aiTerms.length) {
      return { query: buildEnglishQuery(aiTerms), translated: true, via: 'ai', display: aiTerms.join(' / '), terms: aiTerms };
    }
  }
  throw new Error('PubMed 不收录中文关键词，且本地医学词表暂未识别「' + kw + '」。请换用常见医学名词（如 冠心病、糖尿病肾病）或英文关键词，或先在「我的 → 设置」配置 AI 模型后重试，让应用自动把中文关键词译成英文再检索');
}

export function queryNoteOf(resolved) {
  if (!resolved || !resolved.translated) return '';
  return '中文关键词已自动转为英文检索词：' + (resolved.display || '') + '（' + (resolved.via === 'ai' ? 'AI 翻译' : '医学词典') + '）';
}

// ---------- 检索 + 富化 ----------

// 1) 拉 PubMed 近 N 天文献；命中的中文标题缓存直接带上。
// 返回 { list, query, translated, via, display, terms }：list 为文献数组，其余为实际使用的检索式信息。
export async function searchPapers(options) {
  const o = options || {};
  const resolved = await resolveSearchQuery(o.keyword, o.settings || store.getSettings());
  const raw = await pubmed.fetchRecent({
    keyword: resolved.query,
    days: o.days || 30,
    retMax: o.retMax || 10,
  });
  const zh = loadZhCache();
  const list = (raw || []).map((p) => literature.hydratePaper(Object.assign({}, p, {
    titleZh: zh[String(p.pmid)] || '',
    metricsStatus: 'loading',
  })));
  return Object.assign({}, resolved, { list: list });
}

export function canTranslate(settings) {
  return hasApiKey(settings);
}

// 2) 并行富化：AI 标题中文翻译 + 期刊指标，谁先回来先通过 onUpdate 推给页面
//    handlers: { onUpdate({list, aiEngine?}) }；返回 { list, translateError, metricsError, metricsAvailable, aiEngine }
export function enrich(list, settings, handlers) {
  const h = handlers || {};
  const onUpdate = typeof h.onUpdate === 'function' ? h.onUpdate : function () {};
  let current = (Array.isArray(list) ? list : []).slice();
  const state = { zhDone: false, metricsDone: false, zhErr: '', metricsErr: '', metricsCode: '', translateEngine: '', finished: false };

  return new Promise(function (resolve) {
    function finish() {
      if (state.finished || !state.zhDone || !state.metricsDone) return;
      state.finished = true;
      resolve({
        list: current,
        translateError: state.zhErr,
        metricsError: state.metricsErr,
        metricsAvailable: state.metricsCode !== 'EASYSCHOLAR_UNCONFIGURED',
        aiEngine: state.translateEngine,
      });
    }

    // ---- 标题中文翻译：批量一次 AI 请求，已翻译过的 PMID 用本地缓存跳过 ----
    const needZh = canTranslate(settings) ? current.filter((p) => !p.titleZh) : [];
    if (!needZh.length) {
      state.zhDone = true;
      finish();
    } else {
      llm.chat({
        settings: settings,
        messages: [
          { role: 'system', content: '你是严谨的医学文献翻译助手，只翻译标题，不补充原文没有的信息。' },
          { role: 'user', content: literature.buildTranslationPrompt(needZh) },
        ],
        maxTokens: 900,
        temperature: 0.1,
        timeout: 60000,
        json: true,
      }).then(function (res) {
        let map = {};
        try {
          map = literature.parseTranslationResponse(res.content, needZh);
        } catch (e) {
          state.zhErr = '中文标题解析失败，可点击「刷新最新」重试';
          state.zhDone = true;
          finish();
          return;
        }
        let missing = 0;
        let changed = false;
        const zhCache = loadZhCache();
        current = current.map(function (p) {
          if (p.titleZh) return p;
          const zh = map[String(p.pmid)] || '';
          if (!zh) { missing++; return p; }
          zhCache[String(p.pmid)] = zh;
          changed = true;
          return Object.assign({}, p, { titleZh: zh });
        });
        if (changed) saveZhCache(zhCache);
        state.translateEngine = res.engine || 'AI';
        state.zhErr = missing ? ('有 ' + missing + ' 篇标题未生成中文翻译，可点击「刷新最新」重试') : '';
        onUpdate({ list: current, aiEngine: state.translateEngine });
        state.zhDone = true;
        finish();
      }).catch(function (err) {
        state.zhErr = '中文标题暂不可用：' + (friendlyAiError(err) || 'AI 调用失败') + '；点击「刷新最新」可重试';
        state.zhDone = true;
        finish();
      });
    }

    // ---- 期刊指标：经云函数 medImport(journalRank) 调 EasyScholar，用户自填 Key 存在本机 ----
    journalRank.lookupRanks(current.map((p) => p.journal)).then(function (res) {
      current = literature.mergeRankResults(current, (res && res.results) || []);
      let firstErr = '';
      let firstCode = '';
      ((res && res.results) || []).forEach(function (r) {
        if (r && r.ok === false && !firstErr) {
          firstErr = r.error || '期刊指标查询失败';
          firstCode = r.code || '';
        }
      });
      state.metricsErr = firstErr;
      state.metricsCode = firstCode;
      onUpdate({ list: current });
      state.metricsDone = true;
      finish();
    }).catch(function (err) {
      const msg = (err && err.message) || '期刊指标查询失败';
      current = current.map((p) => literature.applyRankToPaper(p, { ok: false, error: msg }));
      state.metricsErr = msg;
      state.metricsCode = (err && err.code) || '';
      onUpdate({ list: current });
      state.metricsDone = true;
      finish();
    });
  });
}

// ---------- 单篇 AI 中文亮点解读 ----------

export async function explainPaper(paper, settings) {
  const target = paper || {};
  const prompt = '你是严谨的医学文献解读助手。请用 2-3 句中文概括这篇文献的核心结论与临床/研究意义，只基于给出的题录信息，不编造数据，不夸大疗效。\n\n' +
    '标题：' + target.title + '\n' +
    (target.titleZh ? '中文标题：' + target.titleZh + '\n' : '') +
    '期刊：' + target.journal + '\n' +
    '类型：' + (target.kinds || 'N/A');
  try {
    const res = await llm.chat({
      settings: settings,
      messages: [
        { role: 'system', content: '你是严谨的医学文献解读助手，只基于题录作答，不编造。' },
        { role: 'user', content: prompt },
      ],
      maxTokens: 300,
      temperature: 0.3,
      timeout: 60000,
    });
    return { note: res.content, engine: res.engine || '' };
  } catch (e) {
    throw new Error(friendlyAiError(e) || '解读失败');
  }
}

// ---------- 开放获取（OA）查询 ----------

export function lookupOa(paper) {
  return literatureOa.lookupOa(paper);
}

// ---------- 加入个人知识库 ----------

export function findExisting(paper) {
  return literatureKb.findExistingPaperDoc(store.getDocs(), paper);
}

const shortNote = (s) => {
  const t = String(s || '');
  return t.length > 120 ? t.slice(0, 120) + '…' : t;
};

// 加入个人知识库（与小程序 onAddToKb 同一套降级链路）：
//   1) 优先自动转存合法 OA PDF（文字片段 + 原页图）；
//   2) PDF 不可用时尝试 Europe PMC 开放获取全文 XML（可检索全文文本）；
//   3) 仍失败则回退保存题录 + 摘要 + 指标 + OA 链接。
// opts: { onStage(text) }；返回 { saved, oa, oaUpdated, oaErr, pdfNote, fullTextError, usedFullText }
export async function addPaperToLibrary(paper, opts) {
  const o = opts || {};
  const stage = typeof o.onStage === 'function' ? o.onStage : function () {};
  const target = paper;

  let oa = target.oa && target.oa.ok ? target.oa : null;
  let oaErr = '';
  let oaUpdated = false;
  if (!oa) {
    stage('查询 OA 全文…');
    try {
      oa = await literatureOa.lookupOa(target);
      oaUpdated = true;
    } catch (err) {
      oaErr = (err && err.message) || '开放获取全文查询失败';
    }
  }

  const pdfCandidates = ((oa && Array.isArray(oa.candidates)) ? oa.candidates : []).filter((c) => c && c.isPdf && c.url);
  let savedRes = null;
  let pdfNote = '';
  let fullTextError = '';
  let fullTextMeta = null;
  const pmcid = oa && (oa.pmcid || oa.pmcId) ? String(oa.pmcid || oa.pmcId) : '';

  if (pdfCandidates.length) {
    const docId = format.uid('doc');
    let fetched = null;
    let cleaned = false;
    try {
      stage('获取 OA PDF…');
      fetched = await cloudImport.fetchOaPdf({ docId: docId, pmid: target.pmid, doi: target.doi });
      const pdfName = literatureKb.pdfDisplayName(target, oa);
      const pageSet = pageImages.autoSetForPdf(pdfName, fetched.size || 0);
      stage('解析 PDF 文字…');
      const processed = await cloudImport.parseAndRenderCloudPdf({
        docId: docId,
        pageSet: pageSet,
        size: fetched.size || 0,
        onProgress: function (p) {
          if (!p) return;
          if (p.stage === 'parse') stage('解析 PDF 文字…');
          else if (p.stage === 'render') {
            const cur = Math.min((Number(p.current) || 0) + 1, Number(p.total) || 1);
            stage('生成页图 ' + cur + '/' + (Number(p.total) || 1));
          }
        },
      });
      if (!processed.chunks || !processed.chunks.length) {
        await cloudImport.cleanupOaPdf(docId);
        cleaned = true;
        pdfNote = 'PDF 未提取到可检索文字';
      } else {
        stage('保存到知识库…');
        const cloudPath = cloudImport.cloudFileId('library/' + docId + '.pdf');
        const saveRes = await literatureKb.savePaperPdfToLibrary(target, oa, {
          id: docId,
          pageSet: pageSet,
          size: fetched.size || 0,
          pageCount: processed.pageCount,
          charCount: processed.charCount,
          chunkCount: processed.chunks.length,
          chunks: processed.chunks,
          pageBase: processed.pageBase,
          cloudPath: cloudPath,
          pdfSourceUrl: fetched.sourceUrl || '',
          pdfProvider: fetched.provider || '',
          pdfLicense: fetched.license || '',
          encrypted: processed.encrypted,
          renderWarning: processed.renderWarning || '',
        });
        if (saveRes.existed) {
          await cloudImport.cleanupOaPdf(docId);
          cleaned = true;
        } else {
          savedRes = saveRes;
        }
      }
    } catch (err) {
      if (fetched && !cleaned) await cloudImport.cleanupOaPdf(docId);
      pdfNote = shortNote((err && err.message) || 'OA PDF 自动转存失败');
    }
  }

  if (!savedRes && pmcid) {
    try {
      stage('获取 OA 全文…');
      const ft = await cloudImport.fetchOaFullText({ pmid: target.pmid, doi: target.doi, pmcid: pmcid });
      if (ft && ft.ok && ft.text) {
        fullTextMeta = {
          fullText: ft.text,
          fullTextSource: ft.source || 'Europe PMC OA XML',
          fullTextPmcid: ft.pmcid || pmcid,
          fullTextTruncated: !!ft.truncated,
        };
      } else {
        fullTextError = (ft && ft.error) || '开放获取全文内容为空';
      }
    } catch (err2) {
      fullTextError = (err2 && err2.message) || '开放获取全文获取失败';
    }
  }

  if (!savedRes) {
    stage('保存到知识库…');
    const saveOpts = Object.assign({ pdfFailureNote: pdfNote || (fullTextError ? '未获取开放获取全文：' + fullTextError : '') }, fullTextMeta || {});
    savedRes = await literatureKb.savePaperToLibrary(target, oa || {}, saveOpts);
  }

  return {
    saved: savedRes,
    oa: oa || null,
    oaUpdated: oaUpdated,
    oaErr: oaErr,
    pdfNote: pdfNote,
    fullTextError: fullTextError,
    usedFullText: !!fullTextMeta,
  };
}
