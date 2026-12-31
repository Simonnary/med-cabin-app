import __mod0_parser from './parser.js';
import __mod1_format from './format.js';
import __mod2_store from './store.js';
import __mod3_cloud_sync from './cloud-sync.js';


// 文献速递 → 个人知识库（个人资料库）。
// 把单篇论文的题录、摘要、期刊指标、AI 中文亮点与合法 OA 链接保存为一条可检索、可问答的资料，
// 按 PMID / DOI 去重；不伪造原文页图，不接入非授权全文来源。

const parser = __mod0_parser;

function cleanText(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function normalizeDoi(value) {
  let s = String(value || '').trim();
  s = s.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi\s*[:：]\s*/i, '');
  s = s.replace(/[.,;，。；]+$/, '').trim();
  return s.toLowerCase();
}

function normalizePmid(value) {
  const s = String(value || '').trim();
  return /^\d{5,12}$/.test(s) ? s : '';
}

function litKeyOf(paper) {
  const p = paper || {};
  const pmid = normalizePmid(p.pmid);
  if (pmid) return 'pmid:' + pmid;
  const doi = normalizeDoi(p.doi);
  if (doi) return 'doi:' + doi;
  return '';
}

function findExistingPaperDoc(docs, paper) {
  const list = Array.isArray(docs) ? docs : [];
  const p = paper || {};
  const pmid = normalizePmid(p.pmid);
  const doi = normalizeDoi(p.doi);
  if (!pmid && !doi) return null;
  for (let i = 0; i < list.length; i++) {
    const d = list[i] || {};
    const meta = d.literature || {};
    const dPmid = normalizePmid(meta.pmid || d.literaturePmid || '');
    const dDoi = normalizeDoi(meta.doi || d.literatureDoi || '');
    const key = String(d.litKey || d.sourceId || '');
    if (pmid && (dPmid === pmid || key === 'pmid:' + pmid)) return d;
    if (doi && (dDoi === doi || key === 'doi:' + doi)) return d;
  }
  return null;
}

function truncate(value, max) {
  const s = String(value || '');
  if (s.length <= max) return s;
  return s.slice(0, max) + '…';
}

function candidateLines(oa) {
  const result = oa && typeof oa === 'object' ? oa : {};
  const list = Array.isArray(result.candidates) ? result.candidates : [];
  const lines = [];
  const seen = {};
  for (let i = 0; i < list.length; i++) {
    const c = list[i] || {};
    const url = cleanText(c.url);
    if (!url || seen[url]) continue;
    seen[url] = true;
    const label = cleanText(c.label) || (c.isPdf ? '开放获取 PDF' : '开放获取页面');
    lines.push('- ' + label + '：' + url);
  }
  return lines;
}

function buildPaperText(paper, oa, options) {
  const p = paper || {};
  const o = oa && typeof oa === 'object' ? oa : {};
  const opts = options || {};
  const title = cleanText(p.title);
  const titleZh = cleanText(p.titleZh);
  const displayTitle = titleZh || title || '未命名论文';
  const abstract = cleanText(o.abstract || p.abstract || '');
  const pmid = normalizePmid(p.pmid) || normalizePmid(o.pmid);
  const doi = normalizeDoi(p.doi) || normalizeDoi(o.doi);
  const lines = [];
  lines.push('# ' + displayTitle);
  lines.push('');
  lines.push('## 题录信息');
  if (title) lines.push('- 英文标题：' + title);
  if (titleZh) lines.push('- 中文标题：' + titleZh);
  if (p.journal || o.journal) lines.push('- 期刊：' + cleanText(p.journal || o.journal));
  if (p.pubDate || o.pubYear) lines.push('- 发表日期：' + cleanText(p.pubDate || o.pubYear));
  if (p.authors || o.authors) lines.push('- 作者：' + cleanText(p.authors || o.authors));
  if (pmid) lines.push('- PMID：' + pmid);
  if (doi) lines.push('- DOI：' + doi);
  const oaStatusLabel = cleanText(o.oaStatusLabel || o.oaStatus);
  const casLabel = p.metricsStatus === 'loading' ? '' : cleanText(p.casLabel);
  const ifLabel = p.metricsStatus === 'loading' ? '' : cleanText(p.ifLabel);
  const jcrQuartile = p.metricsStatus === 'loading' ? '' : cleanText(p.jcrQuartile);
  if (p.kinds) lines.push('- 文献类型：' + cleanText(p.kinds));
  if (casLabel) lines.push('- 中科院分区：' + casLabel);
  if (ifLabel) lines.push('- 影响因子：' + ifLabel);
  if (jcrQuartile) lines.push('- JCR 分区：' + jcrQuartile);
  if (oaStatusLabel) lines.push('- 开放获取状态：' + oaStatusLabel);
  if (o.license) lines.push('- 许可协议：' + cleanText(o.license));
  lines.push('');
  lines.push('## 摘要');
  lines.push(abstract || '摘要暂未获取；可通过下方 PubMed 或 DOI 链接查看原文摘要。');
  lines.push('');
  lines.push('## 开放获取全文');
  const cands = candidateLines(o);
  if (cands.length) {
    lines.push.apply(lines, cands);
  } else if (o.isOpenAccess) {
    lines.push('- 开放获取状态已确认，但暂未获取到可复制的 PDF 或开放获取页面链接。');
  } else if (o.summary || o.abstract) {
    lines.push('- 未在 Europe PMC / OpenAlex 找到合法开放获取 PDF 或开放获取页面。');
  } else {
    lines.push('- 暂未查询开放获取全文；可在文献速递中点击「查找 OA 全文」补充。');
  }
  if (opts.pdfFailureNote) {
    lines.push('- 自动转存 OA PDF 未成功：' + truncate(cleanText(opts.pdfFailureNote), 120) +
      (opts.fullText ? '（已保存开放获取全文。）' : '（已保存题录与摘要。）'));
  }
  if (pmid) lines.push('- PubMed 记录：https://pubmed.ncbi.nlm.nih.gov/' + pmid + '/');
  if (doi) lines.push('- DOI 链接：https://doi.org/' + doi);
  if (!o.summary) {
    lines.push('');
    lines.push('（开放获取来源：Europe PMC / OpenAlex；仅记录合法开放获取链接，不提供非授权全文。）');
  }
  const fullText = opts.fullText ? String(opts.fullText).trim() : '';
  if (fullText) {
    lines.push('');
    lines.push('## 开放获取全文');
    lines.push('（来源：' + cleanText(opts.fullTextSource || 'Europe PMC OA XML') + (opts.fullTextPmcid ? '，' + cleanText(opts.fullTextPmcid) : '') + '）');
    lines.push('');
    lines.push(fullText);
  }
  if (p.aiNote) {
    lines.push('');
    lines.push('## AI 中文亮点');
    lines.push(cleanText(p.aiNote));
  }
  return lines.join('\n').trim();
}

function pickOaMeta(oa, paper) {
  const o = oa && typeof oa === 'object' ? oa : {};
  const p = paper || {};
  const cands = Array.isArray(o.candidates) ? o.candidates : [];
  const compact = [];
  for (let i = 0; i < cands.length && compact.length < 5; i++) {
    const c = cands[i] || {};
    if (!c.url) continue;
    compact.push({
      url: String(c.url),
      label: String(c.label || '开放获取链接'),
      isPdf: !!c.isPdf,
      provider: String(c.provider || ''),
      source: String(c.source || ''),
    });
  }
  const firstPdf = cands.filter(function (c) { return c && c.isPdf; })[0] || null;
  const first = cands[0] || null;
  return {
    pmid: normalizePmid(p.pmid) || normalizePmid(o.pmid),
    doi: normalizeDoi(p.doi) || normalizeDoi(o.doi),
    title: cleanText(p.title || o.title),
    titleZh: cleanText(p.titleZh),
    journal: cleanText(p.journal || o.journal),
    pubDate: cleanText(p.pubDate || o.pubYear),
    authors: cleanText(p.authors || o.authors),
    kinds: cleanText(p.kinds),
    casLabel: p.metricsStatus === 'loading' ? '' : cleanText(p.casLabel),
    ifLabel: p.metricsStatus === 'loading' ? '' : cleanText(p.ifLabel),
    jcrQuartile: p.metricsStatus === 'loading' ? '' : cleanText(p.jcrQuartile),
    isOpenAccess: !!o.isOpenAccess,
    oaStatus: cleanText(o.oaStatus),
    oaStatusLabel: cleanText(o.oaStatusLabel),
    oaPdfUrl: cleanText((firstPdf && firstPdf.url) || o.bestPdfUrl || ''),
    oaUrl: cleanText((first && first.url) || o.bestUrl || o.landingUrl || ''),
    oaSource: cleanText((first && first.provider) || (first && first.source) || ''),
    license: cleanText(o.license),
    oaCandidates: compact,
    abstractPreview: truncate(cleanText(o.abstract || p.abstract || ''), 240),
    pdfStored: false,
    pdfSize: 0,
    pdfSourceUrl: '',
    pdfProvider: '',
    pdfLicense: '',
    pdfPageCount: 0,
    fullTextSource: '',
    fullTextChars: 0,
    fullTextPmcid: '',
    fullTextTruncated: false,
    savedAt: Date.now(),
  };
}

function paperDisplayTitle(paper, oa) {
  const p = paper || {};
  const o = oa && typeof oa === 'object' ? oa : {};
  return cleanText(p.titleZh || p.title || o.titleZh || o.title || '未命名论文');
}

function pdfDisplayName(paper, oa) {
  return '文献｜' + truncate(paperDisplayTitle(paper, oa), 40) + '.pdf';
}

function buildPaperDoc(paper, oa, options) {
  const opts = options || {};
  const p = paper || {};
  const o = oa && typeof oa === 'object' ? oa : {};
  const format = __mod1_format;
  const fullText = opts.fullText ? String(opts.fullText) : '';
  const text = buildPaperText(p, o, {
    pdfFailureNote: opts.pdfFailureNote || '',
    fullText: fullText,
    fullTextSource: opts.fullTextSource || 'Europe PMC OA XML',
    fullTextPmcid: opts.fullTextPmcid || '',
  });
  const chunks = parser.chunkPages([{ page: null, text: text }]);
  const id = opts.id || format.uid('doc');
  const title = cleanText(p.titleZh || p.title || o.title || '未命名论文');
  const meta = pickOaMeta(o, p);
  if (fullText) {
    meta.fullTextSource = cleanText(opts.fullTextSource || 'Europe PMC OA XML');
    meta.fullTextChars = fullText.length;
    meta.fullTextPmcid = cleanText(opts.fullTextPmcid || '');
    meta.fullTextTruncated = !!opts.fullTextTruncated;
  }
  const doc = {
    id: id,
    name: '文献｜' + truncate(title, fullText ? 32 : 46) + (fullText ? '（OA 全文）' : ''),
    ext: 'txt',
    kind: 'txt',
    size: text.length,
    path: '',
    createdAt: opts.now || Date.now(),
    status: chunks.length ? 'ready' : 'empty',
    charCount: text.length,
    chunkCount: chunks.length,
    pageCount: 0,
    errMsg: '',
    sourceType: 'literature',
    litKey: litKeyOf(p) || litKeyOf({ pmid: o.pmid, doi: o.doi }),
    tags: ['文献速递'],
    literature: meta,
  };
  return { doc: doc, chunks: chunks, text: text };
}

async function savePaperToLibrary(paper, oa, options) {
  const store = __mod2_store;
  const cloudSync = __mod3_cloud_sync;
  const existing = findExistingPaperDoc(store.getDocs(), paper);
  if (existing) return { ok: true, existed: true, doc: existing };
  const usage = store.getStorageUsage();
  if (usage.available && usage.currentKB + 64 > usage.limitKB) {
    const err = new Error('本地存储空间不足，请先清理资料后再加入知识库');
    err.code = 'LOCAL_STORAGE_FULL';
    throw err;
  }
  const built = buildPaperDoc(paper, oa, options);
  try {
    if (built.chunks.length) store.saveChunks(built.doc.id, built.chunks);
    store.addDoc(built.doc);
  } catch (e) {
    try { store.deleteChunks(built.doc.id); } catch (e2) { /* 忽略回滚失败 */ }
    const err = new Error((e && e.message) || '保存文献到个人资料库失败');
    err.code = (e && e.code) || 'LIT_KB_SAVE_FAILED';
    throw err;
  }
  await pushDocIfAutoSync(built.doc.id, cloudSync);
  return { ok: true, existed: false, doc: built.doc, chunks: built.chunks.length };
}

async function pushDocIfAutoSync(docId, cloudSync) {
  try {
    let settings = null;
    try {
      const app = typeof getApp === 'function' ? getApp() : null;
      settings = app && typeof app.refreshSettings === 'function' ? app.refreshSettings() : __mod2_store.getSettings();
    } catch (e) {
      settings = __mod2_store.getSettings();
    }
    if (settings && settings.cloudSync && cloudSync && cloudSync.ready() && typeof cloudSync.pushDoc === 'function') {
      cloudSync.pushDoc(docId).catch(function () { /* 自动同步失败可稍后在资料库手动同步 */ });
    }
  } catch (e) { /* 云同步失败不影响已保存到本地的文献 */ }
}

// 构造一篇“已自动转存 OA PDF”的文献资料元数据（原 PDF 在云端，文字分块保存在本地用于离线检索）。
function buildPaperPdfDoc(paper, oa, options) {
  const opts = options || {};
  const p = paper || {};
  const o = oa && typeof oa === 'object' ? oa : {};
  const id = opts.id || __mod1_format.uid('doc');
  const name = pdfDisplayName(p, o);
  const meta = pickOaMeta(o, p);
  const pdfSourceUrl = cleanText(opts.pdfSourceUrl || meta.oaPdfUrl || '');
  meta.pdfStored = true;
  meta.pdfSize = Number(opts.size) || 0;
  meta.pdfSourceUrl = pdfSourceUrl;
  if (pdfSourceUrl) meta.oaPdfUrl = pdfSourceUrl;
  meta.pdfProvider = cleanText(opts.pdfProvider || '');
  meta.pdfLicense = cleanText(opts.pdfLicense || meta.license || '');
  meta.pdfPageCount = Number(opts.pageCount) || 0;
  const errParts = [];
  if (opts.encrypted) errParts.push('PDF 已加密');
  if (opts.renderWarning) errParts.push(cleanText(opts.renderWarning));
  if (opts.errMsg) errParts.push(cleanText(opts.errMsg));
  const doc = {
    id: id,
    name: name,
    ext: 'pdf',
    kind: 'pdf',
    size: Number(opts.size) || 0,
    path: '',
    cloudOnly: true,
    cloudPath: cleanText(opts.cloudPath || ''),
    createdAt: opts.now || Date.now(),
    status: 'ready',
    charCount: Number(opts.charCount) || 0,
    chunkCount: Number(opts.chunkCount || opts.chunksCount) || 0,
    pageCount: Number(opts.pageCount) || 0,
    errMsg: errParts.join('；'),
    pageSet: cleanText(opts.pageSet || ''),
    pageBase: cleanText(opts.pageBase || ''),
    sourcePdf: name,
    cloudImported: true,
    sourceType: 'literature',
    litKey: litKeyOf(p) || litKeyOf({ pmid: o.pmid, doi: o.doi }),
    tags: ['文献速递'],
    literature: meta,
  };
  return { doc: doc };
}

// 保存已转存的 OA PDF 文献（与文本条目共用 PMID/DOI 去重、容量检查、回滚与自动云同步）。
async function savePaperPdfToLibrary(paper, oa, options) {
  const opts = options || {};
  const store = __mod2_store;
  const cloudSync = __mod3_cloud_sync;
  const existing = findExistingPaperDoc(store.getDocs(), paper);
  if (existing) return { ok: true, existed: true, doc: existing };
  const chunks = Array.isArray(opts.chunks) ? opts.chunks : [];
  if (!chunks.length) {
    const err = new Error('PDF 未提取到可检索文字，无法保存为知识库 PDF');
    err.code = 'LIT_PDF_EMPTY';
    throw err;
  }
  const usage = store.getStorageUsage();
  if (usage.available && usage.currentKB + 64 > usage.limitKB) {
    const err = new Error('本地存储空间不足，请先清理资料后再加入知识库');
    err.code = 'LOCAL_STORAGE_FULL';
    throw err;
  }
  const built = buildPaperPdfDoc(paper, oa, opts);
  try {
    store.saveChunks(built.doc.id, chunks);
    store.addDoc(built.doc);
  } catch (e) {
    try { store.deleteChunks(built.doc.id); } catch (e2) { /* 忽略回滚失败 */ }
    const err = new Error((e && e.message) || '保存文献 PDF 到个人资料库失败');
    err.code = (e && e.code) || 'LIT_KB_SAVE_FAILED';
    throw err;
  }
  await pushDocIfAutoSync(built.doc.id, cloudSync);
  return { ok: true, existed: false, doc: built.doc, chunks: chunks.length, kind: 'pdf' };
}

export default {
  normalizeDoi: normalizeDoi,
  normalizePmid: normalizePmid,
  litKeyOf: litKeyOf,
  findExistingPaperDoc: findExistingPaperDoc,
  buildPaperText: buildPaperText,
  buildPaperDoc: buildPaperDoc,
  buildPaperPdfDoc: buildPaperPdfDoc,
  pdfDisplayName: pdfDisplayName,
  savePaperToLibrary: savePaperToLibrary,
  savePaperPdfToLibrary: savePaperPdfToLibrary,
  pickOaMeta: pickOaMeta,
};
