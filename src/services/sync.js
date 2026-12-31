// 账号云同步服务（网页 / 桌面 / 安卓三端通用）
// - 游客模式：不登录，所有数据只在本机（本模块不做事）
// - 正式账号（邮箱验证码）：登录后从 CloudBase PG 表 user_sync（RLS 仅本人可读写）拉取/合并/上传
// 同步内容：资料元数据+文字片段、问答历史、错题/收藏/战绩、每日笔记、反馈记录、非敏感设置。
// 不同步：API Key / 代理口令 / EasyScholar Key（永远只存本机）；资料原文件与页图缓存。
import { getCloudConfig } from '../platform/cloud.js';
import { setStorageChangeHook } from '../platform/storage.js';
import store from '../core/utils/store.js';
import auth from '../platform/auth.js';
import {
  KEYS, SYNCED_KEYS, normalizeTombstones, localKeysOf, detectLocalDeletions,
  normalizeRemoteRecords, mergeAll, deepEqual, sanitizeSettings,
} from './sync-core.js';

const state = {
  loggedIn: false,
  uid: '',
  email: '',
  lastSyncAt: 0,
  syncing: false,
  initialized: false,
  lastError: '',
};
const listeners = new Set();
let suppress = false;
let pushTimer = null;
let syncPromise = null;
let watchTimer = null;
let lastSig = '';

// 本地同步数据轻量签名：用于检测本地写入并自动上传。
// 说明：uni-app H5 编译后 core 层的 wx.*Storage 走 uni 自己的存储（不经过 platform/storage.js 的变更钩子），
// 所以除钩子外再用每 4 秒一次的轻量签名对比兜底（仅登录后运行）。
function computeDataSignature() {
  try {
    const docs = store.getDocs();
    const docSig = docs.map((d) => d.id + ':' + (d.chunkCount || 0) + ':' + (d.status || '')).join(',');
    const arr = (v) => (Array.isArray(v) ? v : []);
    const qa = arr(wx.getStorageSync(KEYS.qa));
    const lastQa = qa.length ? qa[qa.length - 1] : null;
    const wrong = arr(wx.getStorageSync(KEYS.wrong));
    const fav = arr(wx.getStorageSync(KEYS.fav));
    const stats = wx.getStorageSync(KEYS.stats) || {};
    const journalRaw = wx.getStorageSync(KEYS.journal);
    const journal = journalRaw && typeof journalRaw === 'object' && !Array.isArray(journalRaw) ? journalRaw : {};
    const feedback = arr(wx.getStorageSync(KEYS.feedback));
    const lastFb = feedback.length ? feedback[feedback.length - 1] : null;
    const settings = store.getSettings();
    return JSON.stringify({
      d: docSig,
      q: qa.length + '|' + (lastQa ? String(lastQa.id || '') + '|' + String(lastQa.answer || '').length + '|' + (lastQa.createdAt || 0) : ''),
      w: wrong.length + '|' + ((wrong[0] && wrong[0].createdAt) || 0),
      f: fav.length + '|' + ((fav[0] && fav[0].createdAt) || 0),
      s: stats && typeof stats === 'object'
        ? [stats.totalAnswered || 0, stats.totalCorrect || 0, stats.roundsPlayed || 0, stats.bestStreak || 0, (stats.daysPlayed || []).length].join('|')
        : '',
      j: Object.keys(journal).sort().map((k) => k + ':' + String(journal[k] || '').length).join(','),
      fb: feedback.length + '|' + (lastFb ? (lastFb.updatedAt || lastFb.createdAt || 0) : 0),
      st: [settings.provider, settings.model, settings.updatedAt || 0, JSON.stringify(settings.homeModules || {}), JSON.stringify(settings.moduleOrder || [])].join('|'),
    });
  } catch (e) {
    return '';
  }
}

function startWatcher() {
  if (watchTimer) return;
  lastSig = computeDataSignature();
  watchTimer = setInterval(() => {
    if (!state.loggedIn || suppress || state.syncing) return;
    const sig = computeDataSignature();
    if (sig && sig !== lastSig) {
      lastSig = sig;
      schedulePush();
    }
  }, 4000);
}

function stopWatcher() {
  if (watchTimer) {
    clearInterval(watchTimer);
    watchTimer = null;
  }
  lastSig = '';
}

function notify() {
  const snapshot = getState();
  listeners.forEach((fn) => {
    try { fn(snapshot); } catch (e) { /* ignore */ }
  });
}

export function getState() {
  return {
    loggedIn: state.loggedIn,
    uid: state.uid,
    email: state.email,
    lastSyncAt: state.lastSyncAt,
    syncing: state.syncing,
    lastError: state.lastError,
  };
}

export function onStateChange(fn) {
  if (typeof fn !== 'function') return function () {};
  listeners.add(fn);
  return function () { listeners.delete(fn); };
}

function clearPushTimer() {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
}

function schedulePush() {
  if (!state.loggedIn || suppress) return;
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    syncNow({ reason: 'auto' }).catch(() => { /* 自动同步失败静默，状态里记录 lastError */ });
  }, 2500);
}

// 检测本机是否有 CloudBase SDK 保存的登录会话（SDK 把会话存在 localStorage 的 credentials_<envId> 等键里）。
// 有会话才在启动时按需加载 SDK 并恢复登录态；游客模式不加载 SDK（保持首屏轻量）。
function hasSavedSessionHint() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const envId = getCloudConfig().envId;
    return !!(window.localStorage.getItem('credentials_' + envId) || window.localStorage.getItem('user_info_' + envId));
  } catch (e) {
    return false;
  }
}

export async function initSync() {
  if (state.initialized) return getState();
  state.initialized = true;
  setStorageChangeHook((key) => {
    if (!suppress && SYNCED_KEYS.indexOf(key) >= 0) schedulePush();
  });
  try {
    const saved = wx.getStorageSync(KEYS.state);
    if (saved && typeof saved === 'object' && saved.lastSyncAt) state.lastSyncAt = Number(saved.lastSyncAt) || 0;
  } catch (e) { /* ignore */ }
  if (hasSavedSessionHint()) {
    try {
      const s = await auth.getSessionState();
      state.loggedIn = !!s.loggedIn;
      state.uid = s.uid || '';
      state.email = s.email || '';
    } catch (e) { /* ignore */ }
    notify();
    if (state.loggedIn) {
      startWatcher();
      syncNow({ reason: 'startup' }).catch(() => { /* ignore */ });
    }
  }
  return getState();
}

export async function refreshAuthState() {
  const s = await auth.getSessionState();
  state.loggedIn = !!s.loggedIn;
  state.uid = s.uid || '';
  state.email = s.email || '';
  notify();
  return getState();
}

export async function sendEmailCode(email) {
  return auth.sendEmailCode(email);
}

export async function loginWithCode(code) {
  const who = await auth.verifyEmailCode(code);
  state.loggedIn = true;
  state.uid = who.uid || '';
  state.email = who.email || '';
  startWatcher();
  notify();
  let summary = null;
  let syncError = '';
  try {
    summary = await syncNow({ reason: 'login' });
  } catch (e) {
    syncError = (e && e.message) || '首次同步失败，请稍后点「立即同步」';
    state.lastError = syncError;
    notify();
  }
  return { uid: who.uid, email: who.email, summary: summary, syncError: syncError };
}

export async function logout() {
  clearPushTimer();
  stopWatcher();
  await auth.signOut();
  state.loggedIn = false;
  state.uid = '';
  state.email = '';
  state.lastSyncAt = 0;
  state.lastError = '';
  try { wx.removeStorageSync(KEYS.state); } catch (e) { /* ignore */ }
  notify();
}

// ---------- 本地数据 / 云端模块读写 ----------
function readLocalData() {
  const docs = store.getDocs();
  const chunks = {};
  docs.forEach((d) => {
    try { chunks[d.id] = store.getChunks(d.id) || []; } catch (e) { chunks[d.id] = []; }
  });
  const arr = (v) => (Array.isArray(v) ? v : []);
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  return {
    docs: docs,
    chunks: chunks,
    qa: arr(wx.getStorageSync(KEYS.qa)),
    wrong: arr(wx.getStorageSync(KEYS.wrong)),
    fav: arr(wx.getStorageSync(KEYS.fav)),
    stats: obj(wx.getStorageSync(KEYS.stats)),
    journal: obj(wx.getStorageSync(KEYS.journal)),
    feedback: arr(wx.getStorageSync(KEYS.feedback)),
    settings: store.getSettings(),
    tombstones: normalizeTombstones(wx.getStorageSync(KEYS.tombstones)),
  };
}

function applyMerged(result) {
  const merged = result.merged;
  // 资料元数据与片段
  wx.setStorageSync(KEYS.docs, merged.docs);
  (result.chunkWrites || []).forEach((id) => {
    try { store.saveChunks(id, merged.chunks[id] || []); } catch (e) { /* 单个片段文件写入失败不阻塞其它模块 */ }
  });
  (result.removedDocs || []).forEach((id) => {
    try { store.deleteChunks(id); } catch (e) { /* ignore */ }
  });
  // 其余同步模块
  wx.setStorageSync(KEYS.qa, merged.qa);
  wx.setStorageSync(KEYS.wrong, merged.wrong);
  wx.setStorageSync(KEYS.fav, merged.fav);
  wx.setStorageSync(KEYS.stats, merged.stats);
  wx.setStorageSync(KEYS.journal, merged.journal);
  wx.setStorageSync(KEYS.feedback, merged.feedback);
  // 设置：只写非敏感字段，保留本机 apiKey / keys / proxyToken / cloudProxy / baseUrl
  try {
    const curRaw = wx.getStorageSync(KEYS.settings);
    const cur = curRaw && typeof curRaw === 'object' && !Array.isArray(curRaw) ? curRaw : {};
    const clean = sanitizeSettings(merged.settings);
    const next = Object.assign({}, cur, {
      provider: clean.provider || cur.provider || 'ark',
      model: clean.model || cur.model || '',
      homeModules: clean.homeModules || cur.homeModules,
      moduleOrder: clean.moduleOrder || cur.moduleOrder,
      updatedAt: Number(clean.updatedAt) || Number(cur.updatedAt) || 0,
    });
    wx.setStorageSync(KEYS.settings, next);
  } catch (e) { /* ignore */ }
  wx.setStorageSync(KEYS.tombstones, merged.tombstones);
}

function authHeaders(token, extra) {
  return Object.assign({ Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, extra || {});
}

function restRequest(method, url, token, body, extraHeaders) {
  return new Promise((resolve, reject) => {
    uni.request({
      url: url,
      method: method,
      timeout: 30000,
      header: authHeaders(token, extraHeaders),
      data: body === undefined ? undefined : body,
      success: (res) => {
        const sc = res.statusCode;
        if (sc >= 200 && sc < 300) { resolve(res.data); return; }
        const d = res.data && typeof res.data === 'object' ? res.data : {};
        const msg = String(d.message || d.error || d.msg || ('HTTP ' + sc));
        const e = new Error((sc === 401 || sc === 403)
          ? '登录状态无效或无权访问（' + sc + '）：' + msg
          : '云端同步失败（' + sc + '）：' + msg);
        e.statusCode = sc;
        reject(e);
      },
      fail: (err) => reject(new Error('网络请求失败：' + ((err && err.errMsg) || '请检查网络'))),
    });
  });
}

async function fetchRemoteRows(token, uid) {
  const cfg = getCloudConfig();
  const url = cfg.gateway + '/v1/rdb/rest/user_sync?select=module,data&user_id=eq.' + encodeURIComponent(uid) + '&order=module.asc';
  const rows = await restRequest('GET', url, token);
  return Array.isArray(rows) ? rows : [];
}

async function upsertModule(token, uid, module, data) {
  const cfg = getCloudConfig();
  const base = cfg.gateway + '/v1/rdb/rest/user_sync';
  const q = 'user_id=eq.' + encodeURIComponent(uid) + '&module=eq.' + encodeURIComponent(module);
  const patched = await restRequest('PATCH', base + '?' + q, token, { data: data }, { Prefer: 'return=representation' });
  if (Array.isArray(patched) && patched.length > 0) return true;
  await restRequest('POST', base, token, { module: module, data: data }, { Prefer: 'return=representation' });
  return true;
}

async function deleteModule(token, uid, module) {
  const cfg = getCloudConfig();
  const url = cfg.gateway + '/v1/rdb/rest/user_sync?user_id=eq.' + encodeURIComponent(uid) + '&module=eq.' + encodeURIComponent(module);
  await restRequest('DELETE', url, token);
}

export function syncNow() {
  if (syncPromise) return syncPromise;
  syncPromise = (async () => {
    state.syncing = true;
    notify();
    try {
      if (!state.loggedIn || !state.uid) {
        const s = await auth.getSessionState();
        state.loggedIn = !!s.loggedIn;
        state.uid = s.uid || '';
        state.email = s.email || '';
      }
      if (!state.loggedIn || !state.uid) throw new Error('请先登录账号');
      const token = await auth.getAccessToken();
      if (!token) throw new Error('登录状态已过期，请重新登录');
      const now = Date.now();
      const local = readLocalData();
      let lastKeys = null;
      try {
        const saved = wx.getStorageSync(KEYS.state);
        if (saved && typeof saved === 'object') lastKeys = saved.lastKeys || null;
      } catch (e) { /* ignore */ }
      if (lastKeys) {
        local.tombstones = detectLocalDeletions(localKeysOf(local), lastKeys, local.tombstones, now);
      }
      const rows = await fetchRemoteRows(token, state.uid);
      const remoteRecords = normalizeRemoteRecords(rows);
      const result = mergeAll(local, remoteRecords, now);
      suppress = true;
      try { applyMerged(result); } finally { suppress = false; }

      const pushed = [];
      const removed = [];
      const merged = result.merged;
      const mods = Object.keys(result.records);
      for (let i = 0; i < mods.length; i++) {
        const mod = mods[i];
        if (!deepEqual(result.records[mod], remoteRecords[mod])) {
          await upsertModule(token, state.uid, mod, result.records[mod]);
          pushed.push(mod);
        }
      }
      for (let i = 0; i < result.removedDocModules.length; i++) {
        await deleteModule(token, state.uid, result.removedDocModules[i]);
        removed.push(result.removedDocModules[i]);
      }

      state.lastSyncAt = now;
      state.lastError = '';
      try {
        wx.setStorageSync(KEYS.state, { lastSyncAt: now, lastKeys: localKeysOf(merged) });
      } catch (e) { /* ignore */ }
      lastSig = computeDataSignature();
      return {
        ok: true,
        at: now,
        pushed: pushed,
        removed: removed,
        counts: {
          docs: merged.docs.length,
          qa: merged.qa.length,
          wrong: merged.wrong.length,
          fav: merged.fav.length,
        },
      };
    } catch (e) {
      state.lastError = (e && e.message) || '同步失败';
      throw e;
    } finally {
      state.syncing = false;
      syncPromise = null;
      notify();
    }
  })();
  return syncPromise;
}

export default {
  getState,
  onStateChange,
  initSync,
  refreshAuthState,
  sendEmailCode,
  loginWithCode,
  logout,
  syncNow,
};
