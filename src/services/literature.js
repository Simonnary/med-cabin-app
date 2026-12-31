// 文献速递服务（与小程序 pages/literature 同一套流程）：
//   PubMed 检索 → 标题中文翻译（AI，带本地缓存）+ 期刊中科院分区/影响因子（EasyScholar 云函数）并行富化
//   → AI 解读 / 开放获取（OA）查询 / 加入个人知识库（OA PDF 转存 → OA 全文 → 题录摘要兜底）
// 页面只负责展示，缓存读写、并发富化、保存流水线都在这里。
import pubmed from '../core/utils/pubmed.js';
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
import { friendlyAiError } from './query.js';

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

// ---------- 检索 + 富化 ----------

// 1) 拉 PubMed 近 N 天文献；命中的中文标题缓存直接带上
export async function searchPapers(options) {
  const o = options || {};
  const raw = await pubmed.fetchRecent({
    keyword: o.keyword,
    days: o.days || 30,
    retMax: o.retMax || 10,
  });
  const zh = loadZhCache();
  return (raw || []).map((p) => literature.hydratePaper(Object.assign({}, p, {
    titleZh: zh[String(p.pmid)] || '',
    metricsStatus: 'loading',
  })));
}

export function canTranslate(settings) {
  return !!(settings && settings.apiKey && String(settings.apiKey).trim());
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
