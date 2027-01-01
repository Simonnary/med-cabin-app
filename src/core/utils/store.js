import __mod0_files from './files.js';

// 本地资料库数据层（元数据走 wx 本地存储，片段走本地文件）
const files = __mod0_files;
const DOCS_KEY = 'med_docs_v1';
const CHUNK_PREFIX = 'med_chunks_v1:';
const QA_KEY = 'med_qa_v1';
const SETTINGS_KEY = 'med_settings_v1';
const JOURNAL_KEY = 'med_journal_v1';
const TOMBSTONE_KEY = 'med_sync_tombstones_v1';

const MAX_QA = 60;

// 账号同步用删除墓碑：本机删除的资料/清空问答记录会被记录，避免下次同步被云端旧数据「复活」
function readTombstones() {
  try {
    const v = wx.getStorageSync(TOMBSTONE_KEY);
    if (v && typeof v === 'object') return Object.assign({ docs: {}, wrong: {}, fav: {}, qaClearedAt: 0 }, v);
  } catch (e) { /* ignore */ }
  return { docs: {}, wrong: {}, fav: {}, qaClearedAt: 0 };
}

function writeTombstones(t) {
  try { wx.setStorageSync(TOMBSTONE_KEY, t); } catch (e) { /* ignore */ }
}

function markDocDeleted(id) {
  if (!id) return;
  const t = readTombstones();
  t.docs = t.docs || {};
  t.docs[id] = Date.now();
  writeTombstones(t);
}

function read(key, fallback) {
  try {
    const v = wx.getStorageSync(key);
    if (v === '' || v === undefined || v === null) return fallback;
    return v;
  } catch (e) {
    return fallback;
  }
}

function write(key, value) {
  try {
    wx.setStorageSync(key, value);
    return { ok: true };
  } catch (e) {
    const msg = String((e && (e.errMsg || e.message)) || '');
    if (msg.indexOf('exceed') >= 0 || msg.indexOf('size') >= 0 || msg.indexOf('存储空间不足') >= 0) {
      return { ok: false, error: '本地存储空间不足，请删除部分资料或问答记录后重试' };
    }
    return { ok: false, error: '保存到本地失败，请重试' };
  }
}

// ---------- 资料 ----------
function getDocs() {
  const list = read(DOCS_KEY, []);
  if (!Array.isArray(list)) return [];
  return list.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
}

function getDoc(id) {
  const list = read(DOCS_KEY, []);
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

function addDoc(doc) {
  const list = read(DOCS_KEY, []);
  list.push(doc);
  const res = write(DOCS_KEY, list);
  if (!res.ok) throw new Error(res.error);
  return doc;
}

function updateDoc(id, patch) {
  const list = read(DOCS_KEY, []);
  let found = null;
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) {
      list[i] = Object.assign({}, list[i], patch);
      found = list[i];
      break;
    }
  }
  if (!found) throw new Error('资料不存在或已被删除');
  const res = write(DOCS_KEY, list);
  if (!res.ok) throw new Error(res.error);
  return found;
}

function deleteChunks(docId) {
  files.removeChunkFile(docId);
  try {
    wx.removeStorageSync(CHUNK_PREFIX + docId);
  } catch (e) {
    // 忽略
  }
}

function removeDoc(id) {
  const list = read(DOCS_KEY, []);
  const next = list.filter(function (d) { return d.id !== id; });
  write(DOCS_KEY, next);
  deleteChunks(id);
  markDocDeleted(id);
}

// ---------- 文本块（本地文件 med_data/chunks/<docId>.json） ----------
function makeChunkSaveError(e) {
  const msg = String((e && (e.errMsg || e.message)) || '');
  if (/exceed|size|space|quota|full|limit|存储空间不足/i.test(msg)) {
    const err = new Error('本地存储空间不足，请清理缓存或删除不用的资料后重试');
    err.code = 'LOCAL_STORAGE_FULL';
    return err;
  }
  const err = new Error('保存片段到本地文件失败，请重试');
  err.code = 'LOCAL_FILE_WRITE_FAILED';
  return err;
}

function getChunks(docId) {
  const list = files.readChunkFile(docId);
  if (list !== null) return list;
  // 兼容旧版本：旧片段可能还在 wx Storage 中，首次读取时懒迁移到文件
  const legacy = read(CHUNK_PREFIX + docId, null);
  if (Array.isArray(legacy)) {
    try {
      files.saveChunkFile(docId, legacy);
      const verify = files.readChunkFile(docId);
      if (verify && verify.length === legacy.length) {
        try { wx.removeStorageSync(CHUNK_PREFIX + docId); } catch (e) { /* 忽略 */ }
      }
    } catch (e) {
      // 文件写入失败时保留 Storage 旧数据，本次仍返回旧片段
    }
    return legacy;
  }
  return [];
}

function saveChunks(docId, chunks) {
  try {
    files.saveChunkFile(docId, chunks);
  } catch (e) {
    throw makeChunkSaveError(e);
  }
  // 新格式已写入文件，清掉可能残留的旧 Storage 键
  try { wx.removeStorageSync(CHUNK_PREFIX + docId); } catch (e) { /* 忽略 */ }
  return chunks.length;
}

// 把旧的 med_chunks_v1:<docId> 全量迁移到本地片段文件，成功后删除旧 Storage 键
function migrateLegacyChunks() {
  const report = { migrated: 0, removed: 0, failed: 0, chunks: 0 };
  const docs = getDocs();
  const valid = {};
  for (let i = 0; i < docs.length; i++) valid[docs[i].id] = true;
  let keys = [];
  try {
    if (wx.getStorageInfoSync) {
      const info = wx.getStorageInfoSync() || {};
      keys = Array.isArray(info.keys) ? info.keys : [];
    }
  } catch (e) {
    keys = [];
  }
  for (let i = 0; i < keys.length; i++) {
    const key = String(keys[i]);
    if (key.indexOf(CHUNK_PREFIX) !== 0) continue;
    const docId = key.slice(CHUNK_PREFIX.length);
    if (!docId || !valid[docId]) continue; // 无主 key 留给清理入口
    const existing = files.readChunkFile(docId);
    if (existing !== null) {
      try {
        wx.removeStorageSync(key);
        report.removed++;
      } catch (e) {
        report.failed++;
      }
      continue;
    }
    const legacy = read(key, null);
    if (!Array.isArray(legacy)) continue;
    try {
      files.saveChunkFile(docId, legacy);
      const verify = files.readChunkFile(docId);
      if (!verify || verify.length !== legacy.length) throw new Error('verify failed');
      wx.removeStorageSync(key);
      report.migrated++;
      report.chunks += legacy.length;
    } catch (e) {
      report.failed++;
    }
  }
  return report;
}

function getChunksForDocs(docIds) {
  const result = [];
  const ids = docIds || getDocs().map(function (d) { return d.id; });
  for (let i = 0; i < ids.length; i++) {
    const chunks = getChunks(ids[i]);
    for (let j = 0; j < chunks.length; j++) {
      result.push(Object.assign({ docId: ids[i] }, chunks[j]));
    }
  }
  return result;
}

// ---------- 问答记录 ----------
function getQA(scopeDocId) {
  const list = read(QA_KEY, []);
  if (!Array.isArray(list)) return [];
  if (scopeDocId) {
    return list.filter(function (q) { return q.scopeDocId === scopeDocId; });
  }
  return list;
}

function addQA(item) {
  const list = read(QA_KEY, []);
  list.push(item);
  while (list.length > MAX_QA) list.shift();
  const res = write(QA_KEY, list);
  if (!res.ok) {
    // 问答记录写满时丢弃最旧的一条再试
    list.shift();
    write(QA_KEY, list);
  }
  return item;
}

function upsertQA(item) {
  const list = read(QA_KEY, []);
  let replaced = false;
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === item.id) {
      list[i] = item;
      replaced = true;
      break;
    }
  }
  if (!replaced) list.push(item);
  while (list.length > MAX_QA) list.shift();
  const res = write(QA_KEY, list);
  if (!res.ok) {
    list.shift();
    write(QA_KEY, list);
  }
  return item;
}

function clearQA(scopeDocId) {
  if (!scopeDocId) {
    write(QA_KEY, []);
    const t = readTombstones();
    t.qaClearedAt = Date.now();
    writeTombstones(t);
    return;
  }
  const list = read(QA_KEY, []);
  write(QA_KEY, list.filter(function (q) { return q.scopeDocId !== scopeDocId; }));
}

// ---------- 设置 ----------
// 结构：{ provider, model, baseUrl, apiKey, keys: { zhipu, deepseek, custom } }（cloudProxy / proxyToken 为已下线云端代理的兼容字段，新配置恒为 false / 空）
const DEFAULT_SETTINGS = {
  provider: 'ark',
  model: 'doubao-seed-evolving',
  baseUrl: '',
  apiKey: '',
  cloudProxy: false,
  proxyToken: '',
  cloudSync: false,
  keys: {},
  // 主页「功能模块」卡片哪些显示（默认三项全开）：知识库 / 实验 / 文献速递
  homeModules: { textbook: true, experiments: true, literature: true },
  // tabBar 模块排序（默认：知识库/实验/文献速递）；排第一位 = 启动默认 tab
  moduleOrder: ['textbook', 'experiments', 'literature'],
  updatedAt: 0,
};

function getSettings() {
  const raw = read(SETTINGS_KEY, null);
  if (!raw || typeof raw !== 'object') {
    return Object.assign({}, DEFAULT_SETTINGS, { keys: {} });
  }
  const s = Object.assign({}, DEFAULT_SETTINGS, raw);
  s.keys = Object.assign({}, raw.keys || {});
  s.homeModules = Object.assign({}, DEFAULT_SETTINGS.homeModules, raw.homeModules || {});
  // moduleOrder：旧用户没有该字段则用默认；若存的数组缺项/含非法项，回退默认
  var DEFAULT_ORDER = DEFAULT_SETTINGS.moduleOrder;
  var rawOrder = raw.moduleOrder;
  if (Array.isArray(rawOrder) && rawOrder.length === DEFAULT_ORDER.length && rawOrder.every(function (k) { return DEFAULT_ORDER.indexOf(k) >= 0; })) {
    s.moduleOrder = rawOrder.slice();
  } else {
    s.moduleOrder = DEFAULT_ORDER.slice();
  }
  if (!raw.provider) {
    // 旧版本只支持 DeepSeek：填过 key 的沿用 DeepSeek，否则用免费的智谱默认值
    if (raw.apiKey) {
      s.provider = 'deepseek';
      s.model = raw.model || 'deepseek-chat';
      s.keys.deepseek = raw.apiKey;
    } else {
      s.provider = 'zhipu';
      s.model = 'glm-4.7-flash';
    }
  }
  if (!s.keys[s.provider] && s.apiKey) s.keys[s.provider] = s.apiKey;
  s.apiKey = s.keys[s.provider] || s.apiKey || '';
  return s;
}

function saveSettings(patch) {
  const cur = getSettings();
  const next = Object.assign({}, cur, patch || {});
  next.keys = Object.assign({}, cur.keys || {}, (patch && patch.keys) || {});
  next.homeModules = Object.assign({}, cur.homeModules || {}, (patch && patch.homeModules) || {});
  if (patch && patch.apiKey !== undefined) next.keys[next.provider] = patch.apiKey;
  next.apiKey = next.keys[next.provider] || '';
  next.updatedAt = Date.now();
  const res = write(SETTINGS_KEY, next);
  if (!res.ok) throw new Error(res.error);
  return next;
}

function getStorageUsage() {
  try {
    if (typeof wx === 'undefined' || typeof wx.getStorageInfoSync !== 'function') {
      return { currentKB: 0, limitKB: 10240, percent: 0, keys: 0, available: false };
    }
    const info = wx.getStorageInfoSync() || {};
    const limit = Number(info.limitSize) || 10240;
    const cur = Number(info.currentSize) || 0;
    const pct = limit > 0 ? Math.round((cur / limit) * 1000) / 10 : 0;
    return {
      currentKB: cur,
      limitKB: limit,
      percent: Math.max(0, Math.min(100, pct)),
      keys: Array.isArray(info.keys) ? info.keys.length : 0,
      available: true,
    };
  } catch (e) {
    return { currentKB: 0, limitKB: 10240, percent: 0, keys: 0, available: false };
  }
}

// 估算一批片段写入本地 Storage 的占用（KB，与 getStorageInfoSync 的口径近似）
function estimateStorageKB(value) {
  try {
    const text = JSON.stringify(value == null ? null : value) || '';
    return Math.max(1, Math.ceil(text.length / 1024));
  } catch (e) {
    return 0;
  }
}

function listOrphanChunkKeys() {
  const docs = getDocs();
  const valid = {};
  for (let i = 0; i < docs.length; i++) valid[CHUNK_PREFIX + docs[i].id] = true;
  let keys = [];
  try {
    if (wx.getStorageInfoSync) {
      const info = wx.getStorageInfoSync() || {};
      keys = Array.isArray(info.keys) ? info.keys : [];
    }
  } catch (e) {
    keys = [];
  }
  return keys.filter(function (k) {
    return String(k).indexOf(CHUNK_PREFIX) === 0 && !valid[k];
  });
}

function removeOrphanChunks() {
  const keys = listOrphanChunkKeys();
  for (let i = 0; i < keys.length; i++) {
    try { wx.removeStorageSync(keys[i]); } catch (e) { /* 忽略 */ }
  }
  return keys.length;
}

// ---------- 统计与清理 ----------
function getStats() {
  const docs = getDocs();
  let chunks = 0;
  let chars = 0;
  for (let i = 0; i < docs.length; i++) {
    chunks += docs[i].chunkCount || 0;
    chars += docs[i].charCount || 0;
  }
  return {
    docs: docs.length,
    chunks: chunks,
    chars: chars,
    qa: getQA().length,
  };
}

function clearAll() {
  const docs = getDocs();
  for (let i = 0; i < docs.length; i++) deleteChunks(docs[i].id);
  files.clearChunkDir();
  try { wx.removeStorageSync(DOCS_KEY); } catch (e) { /* 忽略 */ }
  try { wx.removeStorageSync(QA_KEY); } catch (e) { /* 忽略 */ }
  if (docs.length) {
    const t = readTombstones();
    t.docs = t.docs || {};
    const now = Date.now();
    for (let i = 0; i < docs.length; i++) if (docs[i] && docs[i].id) t.docs[docs[i].id] = now;
    writeTombstones(t);
  }
  // 清掉可能残留的无主旧片段 Storage 键
  try {
    const info = wx.getStorageInfoSync ? (wx.getStorageInfoSync() || {}) : {};
    const keys = Array.isArray(info.keys) ? info.keys : [];
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i]).indexOf(CHUNK_PREFIX) === 0) {
        try { wx.removeStorageSync(keys[i]); } catch (e) { /* 忽略 */ }
      }
    }
  } catch (e) { /* 忽略 */ }
}

export default {
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  removeDoc,
  getChunks,
  saveChunks,
  deleteChunks,
  migrateLegacyChunks,
  getChunksForDocs,
  getQA,
  addQA,
  upsertQA,
  clearQA,
  getSettings,
  saveSettings,
  read,
  write,
  // ---------- 每日笔记（journal，按日期 key） ----------
  getJournal(dateKey) {
    const all = read(JOURNAL_KEY, {});
    if (!dateKey) return all;
    return all[dateKey] || '';
  },
  saveJournal(dateKey, text) {
    const all = read(JOURNAL_KEY, {});
    if (text && text.trim()) {
      all[dateKey] = text;
    } else {
      delete all[dateKey];
    }
    const res = write(JOURNAL_KEY, all);
    if (!res.ok) throw new Error(res.error);
    return all[dateKey] || '';
  },
  listJournalDates() {
    const all = read(JOURNAL_KEY, {});
    return Object.keys(all).sort().reverse();
  },
  getStats,
  getStorageUsage,
  estimateStorageKB,
  listOrphanChunkKeys,
  removeOrphanChunks,
  clearAll,
};
