// 问答服务：把小程序 pages/chat/chat.js 的检索 + 大模型问答流程抽成与界面无关的服务，供 APP 问答页调用。
import store from '../core/utils/store.js';
import retriever from '../core/utils/retriever.js';
import qa from '../core/utils/qa.js';
import llm from '../core/utils/llm.js';
import mindmap from '../core/utils/mindmap.js';
import pageImages from '../core/utils/page-images.js';
import cloudKb from '../core/utils/cloud-kb.js';
import format from '../core/utils/format.js';
import feedback from '../core/utils/feedback.js';

export function docsMap() {
  const map = {};
  const docs = store.getDocs();
  for (let i = 0; i < docs.length; i++) map[docs[i].id] = docs[i];
  return cloudKb.addToDocsMap(map);
}

export function getScopeOptions() {
  const options = [{ id: '', name: '全部知识库', desc: '云端教材 + 我的资料库' }];
  const cloudBooks = cloudKb.books() || [];
  for (let i = 0; i < cloudBooks.length; i++) {
    const b = cloudBooks[i];
    options.push({ id: b.id, name: b.name, desc: '云端教材 · 约 ' + (b.chunkCount || 0) + ' 个片段', cloud: true });
  }
  const docs = store.getDocs() || [];
  for (let i = 0; i < docs.length; i++) {
    const d = docs[i];
    options.push({ id: d.id, name: d.name, desc: '我的资料 · ' + (d.chunkCount || 0) + ' 个片段' });
  }
  return options;
}

export function localScopeChunks(scopeDocId) {
  const docs = store.getDocs();
  const nameMap = {};
  for (let i = 0; i < docs.length; i++) nameMap[docs[i].id] = docs[i].name;
  const ids = scopeDocId ? [scopeDocId] : docs.map((d) => d.id);
  const chunks = store.getChunksForDocs(ids);
  return chunks.map((c) => ({
    docId: c.docId,
    docName: nameMap[c.docId] || '未命名资料',
    index: c.index,
    page: c.page || null,
    text: c.text,
    headings: c.headings || undefined,
  }));
}

// APP 端支持两种 AI 配置：
//   1) 用户自备 API Key 直连（火山方舟 / DeepSeek / 智谱）；
//   2) 开启「云端代理」并填写代理口令（settings.cloudProxy && settings.proxyToken），
//      由云函数 medAi 用云端模型代调，口令通过关注作者公众号并发送「小程序API」获取。
export function hasProxyPasscode(settings) {
  return !!(settings && settings.cloudProxy && String(settings.proxyToken || '').trim());
}

export function hasApiKey(settings) {
  if (!settings) return false;
  if (settings.apiKey && String(settings.apiKey).trim()) return true;
  // 游客模式选择智谱免费模型且未填自己的 Key：默认走作者提供的云端免费通道
  if (llm.isGuestFreeActive(settings)) return true;
  return settings.provider !== 'cloudbase' && hasProxyPasscode(settings);
}

// 把大模型调用失败翻译成 APP 用户能照着做的提示
export function friendlyAiError(err) {
  const msg = String((err && err.message) || err || '');
  if (/GUEST_FREE|免费通道/.test(msg)) {
    return msg; // 云端免费通道已返回可照做的中文提示
  }
  if (/代理口令|BAD_PASSCODE|PROXY_DISABLED/.test(msg)) {
    return '云端代理口令不正确或未填写：请到「我的 → 设置 → AI 模型设置 → 云端代理」填写口令（关注公众号并发送「小程序API」可获取口令），或关闭「云端代理」改用自己的 API Key 直连';
  }
  if (/云开发 AI|微信基础库|wx\.cloud\.extend|成长计划/.test(msg)) {
    return '当前端不支持微信「成长计划」免 Key 模型：请到「我的 → 设置 → AI 模型设置」选择火山方舟 / DeepSeek / 智谱，填入自己的 API Key，或开启「云端代理」并填写代理口令';
  }
  if (/填写 API Key|API Key/.test(msg) && /设置|我的/.test(msg)) {
    return '还没有配置大模型：请到「我的 → 设置 → AI 模型设置」填入自己的 API Key，或开启「云端代理」并填写代理口令（关注公众号并发送「小程序API」可获取）';
  }
  if (/云函数/.test(msg)) {
    return '云端代理暂时不可用：请到「我的 → 设置 → AI 模型设置」检查「云端代理」与代理口令（关注公众号并发送「小程序API」可获取），或关闭「云端代理」改用自己的 API Key 直连';
  }
  return msg || '请求失败，请稍后重试';
}

// 返回 { ok, answer, citations, parsed, noAnswer, mode, outline, model, engine, error }
export async function askQuestion(opts) {
  const question = String(opts.question || '').trim();
  const scopeDocId = opts.scopeDocId || '';
  const settings = opts.settings || store.getSettings();
  const model = llm.resolveModel(settings);
  const engine = llm.providerLabel(settings);

  const isCloudScope = cloudKb.isCloudDoc(scopeDocId);
  const useCloud = isCloudScope || !scopeDocId;
  const localChunks = isCloudScope ? [] : localScopeChunks(scopeDocId);
  // 只有「指定了我的某份本地资料，但该资料没有可检索文字」才算缺资料；
  // 「全部知识库」在没有本地资料时仍要继续检索云端教材。
  if (scopeDocId && !isCloudScope && !localChunks.length) {
    return { ok: false, needDocs: true, error: '当前范围内还没有可检索的文字。请上传 PDF / Word / 文本资料，或为图片和扫描版 PDF 补充文字。' };
  }

  let cloudRes = { chunks: [], error: '' };
  if (useCloud && cloudKb.cloudReady()) {
    try {
      cloudRes = await cloudKb.search(question, { bookId: isCloudScope ? scopeDocId : '', topK: 6 });
    } catch (err) {
      cloudRes = { chunks: [], error: (err && err.message) || '云端检索失败' };
    }
  } else if (useCloud) {
    cloudRes.error = '云开发未就绪';
  }

  const cloudRanked = (cloudRes.chunks || []).map((c) => ({ chunk: c, score: c.score || 0 }));
  let ranked;
  if (isCloudScope) {
    ranked = cloudRanked;
  } else {
    const localRanked = retriever.rank(question, localChunks, { topK: 6 });
    ranked = scopeDocId ? localRanked : localRanked.concat(cloudRanked).sort((a, b) => b.score - a.score).slice(0, 6);
  }

  if (!ranked.length) {
    if (cloudRes.error && (isCloudScope || !localChunks.length)) {
      return { ok: false, error: '云端教材库检索失败：' + cloudRes.error };
    }
    return {
      ok: true,
      answer: '资料库中未找到与这个问题相关的内容。\n\n可以换一种问法（尽量使用资料里出现的术语），或者先上传 / 补充相关资料。',
      citations: [],
      parsed: true,
      noAnswer: true,
      mode: '',
      outline: null,
      model: model,
      engine: engine,
    };
  }

  const mode = qa.decideMode(question, ranked);
  const catalogChunks = isCloudScope ? ranked.map((r) => r.chunk) : localChunks;
  const catalog = mode === 'outline' ? mindmap.catalogFromChunks(catalogChunks) : [];
  // 读取本机历史反馈中与当前问题相关的纠正记忆，注入系统提示词让 AI 在后续类似问题中自行优化
  let feedbackGuidance = '';
  try { feedbackGuidance = feedback.buildGuidance(question); } catch (e) { feedbackGuidance = ''; }

  let res;
  try {
    res = await llm.chat({
      settings: settings,
      messages: qa.buildMessages(question, ranked, { mode: mode, catalog: catalog, feedbackGuidance: feedbackGuidance }),
      json: true,
      timeout: model === 'deepseek-reasoner' ? 180000 : 90000,
    });
  } catch (e) {
    throw new Error(friendlyAiError(e));
  }

  const parsed = qa.parseAnswer(res.content, ranked, { mode: mode });
  let outline = parsed.outline;
  if (mode === 'outline') {
    const docs = docsMap();
    const scopeDoc = docs[scopeDocId];
    const scopeName = scopeDoc ? scopeDoc.name.replace(/\.[^.]+$/, '') : '资料结构';
    const fullTree = mindmap.buildFromHeadings(catalogChunks, scopeName);
    const fullCount = fullTree ? mindmap.flatten(fullTree).length : 0;
    const modelCount = outline ? mindmap.flatten(outline).length : 0;
    if (fullTree && (modelCount < 6 || modelCount < fullCount * 0.7)) outline = fullTree;
    else if (!outline) outline = mindmap.buildFromHeadings(ranked, scopeName);
  }

  return {
    ok: true,
    answer: parsed.answer,
    citations: parsed.citations || [],
    parsed: parsed.parsed,
    noAnswer: parsed.noAnswer,
    mode: mode,
    outline: outline || null,
    model: model,
    engine: engine,
    feedbackApplied: !!feedbackGuidance,
  };
}

export function decorateCitation(c, docs) {
  const doc = docs[c.docId];
  const isImage = !!(doc && doc.kind === 'image' && doc.path);
  let page = parseInt(c.page, 10) || 0;
  if (!page) {
    const m = /第\s*(\d+)\s*页/.exec(String(c.loc || ''));
    if (m) page = parseInt(m[1], 10) || 0;
  }
  return {
    index: c.index,
    docId: c.docId,
    docName: c.docName || '未命名资料',
    loc: c.loc || '',
    quote: c.quote || '',
    verified: !!c.verified,
    verifyText: c.verified ? '已与原文核对' : '请核对原文',
    page: page,
    isImage: isImage,
    snippetPath: isImage ? doc.path : '',
    snippetTag: isImage ? '原文截图' : '原文件页图',
    snippetState: isImage ? 'ready' : 'idle',
    fallback: !!c.fallback,
    isCloud: !!(doc && doc.cloudKb),
  };
}

// 取引用对应的原文件页图（原 PDF 整页截图 / 上传的原图），返回虚拟文件路径；失败返回 ''
export async function resolveCitationImage(cite) {
  const doc = store.getDoc(cite.docId) || cloudKb.getDoc(cite.docId);
  let page = parseInt(cite.page, 10) || 0;
  if (!page) {
    const m = /第\s*(\d+)\s*页/.exec(String(cite.loc || ''));
    if (m) page = parseInt(m[1], 10) || 0;
  }
  const docForResolve = doc ? Object.assign({ pageSet: '' }, doc) : null;
  if (doc && doc.cloudKb) {
    // 云端教材：book.pageSet 在 book 对象里；asDoc 后可能缺失，补上
    docForResolve.pageSet = doc.pageSet || (cloudKb.getBook(doc.id) || {}).pageSet || '';
    if (page > 0 && !pageImages.localPage(docForResolve.pageSet, page)) {
      try { await cloudKb.ensurePage(doc.id, page); } catch (e) { /* 渲染失败则按缓存探测 */ }
    }
  }
  try {
    return await pageImages.resolve(docForResolve, page);
  } catch (e) {
    return '';
  }
}

export function makeRecord(question, res, scopeDocId, id) {
  return {
    id: id || format.uid('qa'),
    question: question,
    answer: res.answer || '',
    mode: res.mode || '',
    outline: res.outline || null,
    citations: (res.citations || []).map((c) => ({
      index: c.index, docId: c.docId, docName: c.docName, loc: c.loc, quote: c.quote,
      verified: c.verified, similarity: c.similarity, chunkIndex: c.chunkIndex, page: c.page,
      fallback: !!c.fallback,
    })),
    scopeDocId: scopeDocId || '',
    model: res.model || '',
    engine: res.engine || '',
    parsed: res.parsed !== false,
    noAnswer: !!res.noAnswer,
    createdAt: Date.now(),
  };
}
