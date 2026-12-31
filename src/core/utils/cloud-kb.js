import __mod0_data_cloud_kb from '../data/cloud-kb.js';
import __mod1_data_qbank from '../data/qbank.js';

// 云端共享教材知识库：小程序端目录与云函数 medImport 的 kbSearch / renderPage 封装。
// 教材正文与检索索引放在云存储 kb/，通过云函数按需检索，不需要用户上传，也不占用本地存储。
const cloudKbData = __mod0_data_cloud_kb;
const qbankData = __mod1_data_qbank;

function books() {
  return (cloudKbData.BOOKS || []).slice();
}

function bankBooks(bank) {
  if (bank === 'qbank') return (qbankData.BOOKS || []).slice();
  return books();
}

function bankBookCount(bank) {
  return bankBooks(bank).length;
}

function getBook(id) {
  const list = cloudKbData.BOOKS || [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

function isCloudDoc(id) {
  return !!getBook(id);
}

function totalChunks() {
  const list = cloudKbData.BOOKS || [];
  let n = 0;
  for (let i = 0; i < list.length; i++) n += list[i].chunkCount || 0;
  return n;
}

// 转换为与本地资料一致的虚拟 doc，供 page-images（原页图）与问答引用展示使用
function asDoc(book) {
  if (!book) return null;
  return {
    id: book.id,
    name: book.name,
    kind: 'txt',
    ext: 'md',
    pageSet: book.pageSet,
    sourcePdf: book.sourcePdf,
    builtin: true,
    cloudKb: true,
    chunkCount: book.chunkCount || 0,
    pageCount: book.pageCount || 0,
  };
}

function getDoc(id) {
  const book = getBook(id);
  return book ? asDoc(book) : null;
}

function addToDocsMap(map) {
  const list = cloudKbData.BOOKS || [];
  for (let i = 0; i < list.length; i++) {
    if (map) map[list[i].id] = asDoc(list[i]);
  }
  return map;
}

function cloudReady() {
  try {
    const app = getApp();
    return !!(typeof wx !== 'undefined' && wx.cloud && typeof wx.cloud.callFunction === 'function' &&
      app && app.globalData && app.globalData.cloudReady);
  } catch (e) {
    return false;
  }
}

function errorText(e) {
  if (!e) return '云端知识库请求失败';
  if (typeof e === 'string') return e;
  return e.errMsg || e.message || '云端知识库请求失败';
}

function callKb(data, timeoutMs) {
  return new Promise(function (resolve, reject) {
    if (!cloudReady()) {
      reject(new Error('云开发未就绪，暂时无法访问云端教材库'));
      return;
    }
    let done = false;
    const timer = setTimeout(function () {
      if (done) return;
      done = true;
      reject(new Error('云端教材库响应超时，请稍后重试'));
    }, timeoutMs || 45000);
    wx.cloud.callFunction({
      name: 'medImport',
      data: data,
      success: function (res) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const r = res && res.result;
        if (r && r.ok) resolve(r);
        else reject(new Error((r && r.error) || '云端知识库请求失败'));
      },
      fail: function (err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(new Error(errorText(err)));
      },
    });
  });
}

// 同一会话内缓存近期相同的云端检索结果（5 分钟 / 最多 24 条），追问或重复提问时免再次等待云函数
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const SEARCH_CACHE_MAX = 24;
let searchCache = {};
let searchCacheKeys = [];
let searchInflight = {};

function searchCacheKey(question, opts) {
  return String(question || '').trim() + '|' + (opts.bookId || '*') + '|' + (opts.topK || 6);
}

function copySearchResult(r, cached) {
  return {
    chunks: (r.chunks || []).slice(),
    totalChunks: r.totalChunks || 0,
    tookMs: r.tookMs || 0,
    cached: !!cached,
  };
}

function clearSearchCache() {
  searchCache = {};
  searchCacheKeys = [];
  searchInflight = {};
}

// 在云端教材中检索相关原文片段；bookId 为空表示全部云端教材
function search(question, opts) {
  const o = opts || {};
  const key = searchCacheKey(question, o);
  const now = Date.now();
  const hit = searchCache[key];
  if (hit) {
    if (now - hit.at <= SEARCH_CACHE_TTL_MS) return Promise.resolve(copySearchResult(hit.result, true));
    delete searchCache[key];
    searchCacheKeys = searchCacheKeys.filter(function (k) { return k !== key; });
  }
  if (searchInflight[key]) return searchInflight[key];
  const data = {
    action: 'kbSearch',
    query: String(question || ''),
    topK: o.topK || 6,
  };
  if (o.bookId) data.bookId = o.bookId;
  const promise = callKb(data, 45000).then(function (r) {
    const result = {
      chunks: r.chunks || [],
      totalChunks: r.totalChunks || 0,
      tookMs: r.tookMs || 0,
    };
    if (!searchCache[key]) searchCacheKeys.push(key);
    searchCache[key] = { at: Date.now(), result: result };
    while (searchCacheKeys.length > SEARCH_CACHE_MAX) {
      const old = searchCacheKeys.shift();
      delete searchCache[old];
    }
    delete searchInflight[key];
    return copySearchResult(result, false);
  }, function (err) {
    delete searchInflight[key];
    throw err;
  });
  searchInflight[key] = promise;
  return promise;
}

// 首引用某页时按需渲染原 PDF 页图到云存储（之后 page-images.resolve 会直接下载缓存）
function ensurePage(bookId, page) {
  const book = getBook(bookId);
  if (!book) return Promise.reject(new Error('云端教材不存在：' + bookId));
  return ensurePageBy(book.id, book.pageSet, page);
}

// 通用按需渲染原页图：云端教材与医学题库各自带 pageSet，云函数统一从 packs/<docId>.pack 取页
function ensurePageBy(docId, pageSet, page) {
  const p = parseInt(page, 10);
  if (!(p > 0)) return Promise.resolve({ ok: true, skipped: true });
  return callKb({
    action: 'renderPage',
    docId: docId,
    pageSet: pageSet,
    page: p,
  }, 60000);
}

// 随机抽取一个云端原文片段；bank: 'textbook'（59 本教材）| 'qbank'（医学题库习题集）
function sample(opts) {
  const o = opts || {};
  const bank = o.bank === 'qbank' ? 'qbank' : 'textbook';
  const data = { action: 'bankSample', bank: bank };
  if (o.bookId) data.bookId = o.bookId;
  return callKb(data, 45000).then(function (r) {
    return {
      bank: r.bank || bank,
      book: r.book || {},
      chunk: r.chunk || {},
      tookMs: r.tookMs || 0,
    };
  });
}

// 从云端预生成题库随机取题；bank: 'textbook' | 'qbank'，exclude 为最近已出过的题 id
function quizFetch(opts) {
  const o = opts || {};
  const bank = o.bank === 'qbank' ? 'qbank' : 'textbook';
  const data = {
    action: 'quizFetch',
    bank: bank,
    count: Math.max(1, Math.min(5, parseInt(o.count, 10) || 5)),
  };
  if (Array.isArray(o.exclude) && o.exclude.length) data.exclude = o.exclude.slice(0, 60);
  if (o.bookId) data.bookId = o.bookId;
  return callKb(data, 20000).then(function (r) {
    return {
      bank: r.bank || bank,
      questions: r.questions || [],
      total: r.total || 0,
      version: r.version || '',
      tookMs: r.tookMs || 0,
    };
  });
}

export default {
  VERSION: cloudKbData.VERSION,
  UPDATED_AT: cloudKbData.UPDATED_AT,
  books: books,
  getBook: getBook,
  bankBooks: bankBooks,
  bankBookCount: bankBookCount,
  isCloudDoc: isCloudDoc,
  totalChunks: totalChunks,
  asDoc: asDoc,
  getDoc: getDoc,
  addToDocsMap: addToDocsMap,
  cloudReady: cloudReady,
  search: search,
  clearSearchCache: clearSearchCache,
  ensurePage: ensurePage,
  ensurePageBy: ensurePageBy,
  sample: sample,
  quizFetch: quizFetch,
};