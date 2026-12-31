// 文献速递服务：PubMed 检索 → 期刊分区/影响因子（EasyScholar 云函数）→ AI 标题中文翻译 → 加入资料库
import pubmed from '../core/utils/pubmed.js';
import literature from '../core/utils/literature.js';
import journalRank from '../core/utils/journal-rank.js';
import literatureOa from '../core/utils/literature-oa.js';
import literatureKb from '../core/utils/literature-kb.js';
import llm from '../core/utils/llm.js';
import store from '../core/utils/store.js';

export const TIME_OPTIONS = literature.TIME_OPTIONS;
export const CAS_OPTIONS = literature.CAS_OPTIONS;
export const IF_OPTIONS = literature.IF_OPTIONS;

export function filterPapers(list, filters) {
  return literature.filterPapers(list, filters);
}

export function hydratePaper(p) {
  return literature.hydratePaper(p);
}

// 1) PubMed 检索（近 N 天）；返回的条目先挂上「查询中」状态
export async function searchPapers(options) {
  const raw = await pubmed.fetchRecent({
    keyword: options.keyword,
    days: options.days || 30,
    retMax: options.retMax || 10,
  });
  return raw.map((p) => {
    const item = Object.assign({}, p, { metricsStatus: 'loading', titleZh: '', abstract: p.abstract || '' });
    return literature.hydratePaper(item);
  });
}

// 2) 查期刊分区 + 影响因子
export async function enrichRanks(papers) {
  const journals = (papers || []).map((p) => p.journal).filter(Boolean);
  if (!journals.length) return papers;
  try {
    const res = await journalRank.lookupRanks(journals);
    return literature.mergeRankResults(papers, res.results || []);
  } catch (e) {
    return papers.map((p) => {
      const next = literature.applyRankToPaper(p, { ok: false, error: (e && e.message) || '期刊指标查询失败' });
      next.metricsError = (e && e.message) || '期刊指标查询失败';
      return next;
    });
  }
}

export function canTranslate(settings) {
  try {
    const provider = llm.getProvider(settings.provider);
    if (provider.noKey) return true;
    if (settings.cloudProxy) return true;
    return !!(settings.apiKey && String(settings.apiKey).trim());
  } catch (e) {
    return false;
  }
}

// 3) AI 标题中文翻译（未配置 AI 时返回原列表，并标记 aiSkipped）
export async function enrichTranslations(papers, settings) {
  const list = papers || [];
  if (!list.length) return list;
  if (!canTranslate(settings)) return list.map((p) => Object.assign({}, p, { zhStatus: 'no_ai' }));
  try {
    const content = literature.buildTranslationPrompt(list);
    const res = await llm.chat({
      settings: settings,
      messages: [{ role: 'user', content: content }],
      json: true,
      temperature: 0.2,
      timeout: 90000,
    });
    const map = literature.parseTranslationResponse(res.content, list);
    return list.map((p) => Object.assign({}, p, { titleZh: map[String(p.pmid)] || p.titleZh || '', zhStatus: 'ok' }));
  } catch (e) {
    return list.map((p) => Object.assign({}, p, { zhStatus: 'error' }));
  }
}

export function lookupOa(paper) {
  return literatureOa.lookupOa(paper);
}

export function findExisting(paper) {
  return literatureKb.findExistingPaperDoc(store.getDocs(), paper);
}

export async function addToLibrary(paper, oa) {
  return literatureKb.savePaperToLibrary(paper, oa || null, {});
}
