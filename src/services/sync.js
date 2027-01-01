// 账号云同步服务（网页 / 桌面 / 安卓三端通用）
// - 游客模式：不登录，所有数据只在本机（本模块不做事）
// - 正式账号（邮箱验证码）：登录后从 CloudBase PG 表 user_sync（RLS 仅本人可读写）拉取/合并/上传
// 同步内容：资料元数据+文字片段、问答历史、错题/收藏/战绩、每日笔记、反馈记录、非敏感设置、实验日程（自建流程卡片/每日日程步骤/日程设置）、学习记录（study_progress：要点收藏/掌握、间隔复习、病例/技能成绩、学习活动与考试目标）。
// API 配置（AI 服务商/模型/API Key/代理口令/EasyScholar Key）单独走「同步密码」端到端加密：
// 本机 AES-256-GCM 加密后以 api_creds 模块上传，云端只存密文；登录且本机已解锁时自动同步，无明文密钥出本机。
// 多端自动拉取：登录后每 45 秒轻量检查 user_sync 的 module/updated_at 签名，并在窗口聚焦 / 页面重新可见 / 网络恢复时
// 立即检查（5 秒节流）；只有云端 updated_at 变化才执行完整拉取合并，并通过 uni 事件通知页面刷新。
import { getCloudConfig } from '../platform/cloud.js';
import { setStorageChangeHook } from '../platform/storage.js';
import store from '../core/utils/store.js';
import journalRank from '../core/utils/journal-rank.js';
import cloudSync from '../core/utils/cloud-sync.js';
import studySync from '../core/utils/study-sync.js';
import auth from '../platform/auth.js';
import {
  KEYS, SYNCED_KEYS, CREDS_MODULE, normalizeTombstones, localKeysOf, detectLocalDeletions,
  normalizeRemoteRecords, mergeAll, deepEqual, sanitizeSettings, generatePairCode,
  collectSecrets, hasSecrets, hashSecrets, canonicalSecrets, isCredBlob, decideCredsAction,
  settingsPatchFromSecrets, remoteMetaSignature,
} from './sync-core.js';
import { createKeyMaterial, encryptCreds, decryptCreds, decryptWithPassphrase } from './cred-crypto.js';

const state = {
  loggedIn: false,
  uid: '',
  email: '',
  lastSyncAt: 0,
  syncing: false,
  initialized: false,
  lastError: '',
  sessionExpired: false,
  lastEmail: '',
  creds: { status: 'off', error: '', updatedAt: 0 },
};
const listeners = new Set();
let suppress = false;
let pushTimer = null;
let syncPromise = null;
let watchTimer = null;
let lastSig = '';
let forceCredsUpload = false;
// 多端自动拉取（轻量轮询 + 聚焦/可见/联网事件触发）
const REMOTE_POLL_MS = 45000;
const REMOTE_EVENT_MIN_GAP_MS = 5000;
let remotePollTimer = null;
let remoteCheckPromise = null;
let lastRemoteCheckAt = 0;
let remoteListenersBound = false;
let remoteSig = '';

// API 加密同步的本机缓存（都不进入同步键、不参与触发上传）：
// - 上次成功同步时的配置哈希 / 时间戳（按账号 UID 隔离）
// - 派生密钥材料（由同步密码 PBKDF2 派生，登录后自动解密/加密不再要求输入密码）
const CREDS_STATE_KEY = 'med_sync_creds_state_v1';
const CREDS_KEY_KEY = 'med_sync_creds_key_v1';
// 上次登录邮箱（仅本机保存，不进入同步模块）：会话过期/退出后预填登录表单
const LAST_EMAIL_KEY = 'med_last_login_email_v1';

function readLastEmail() {
  try { return String(wx.getStorageSync(LAST_EMAIL_KEY) || '').trim(); } catch (e) { return ''; }
}

function saveLastEmail(email) {
  const addr = String(email || '').trim().toLowerCase();
  if (!addr) return;
  state.lastEmail = addr;
  try { wx.setStorageSync(LAST_EMAIL_KEY, addr); } catch (e) { /* ignore */ }
}

// 云端会话失效（access_token 过期且 refresh_token 失效 / 被其它设备登录顶掉等）：
// 退出登录态、停止轮询、保留本机资料与上次邮箱，发出事件提示页面弹出重新登录提示。
function markSessionExpired(message) {
  if (state.sessionExpired) { notify(); return; }
  state.sessionExpired = true;
  state.loggedIn = false;
  state.uid = '';
  state.email = '';
  state.lastError = message || '登录已过期，请重新登录';
  clearPushTimer();
  try { stopWatcher(); } catch (e) { /* ignore */ }
  try {
    if (typeof uni !== 'undefined' && typeof uni.$emit === 'function') {
      uni.$emit('med-session-expired', { email: state.lastEmail || readLastEmail(), message: state.lastError });
    }
  } catch (e) { /* ignore */ }
  notify();
}

function readCredsState(uid) {
  try {
    const v = wx.getStorageSync(CREDS_STATE_KEY);
    if (v && typeof v === 'object' && v.uid === uid && typeof v.hash === 'string') {
      return { uid: v.uid, updatedAt: Number(v.updatedAt) || 0, hash: v.hash };
    }
  } catch (e) { /* ignore */ }
  return null;
}

function writeCredsState(st) {
  try {
    if (st) wx.setStorageSync(CREDS_STATE_KEY, st);
    else wx.removeStorageSync(CREDS_STATE_KEY);
  } catch (e) { /* ignore */ }
}

function readCredKeyMaterial(uid) {
  try {
    const v = wx.getStorageSync(CREDS_KEY_KEY);
    if (v && typeof v === 'object' && v.uid === uid
      && typeof v.salt === 'string' && v.salt
      && typeof v.key === 'string' && v.key
      && Number(v.iter) >= 10000) {
      return { uid: v.uid, salt: v.salt, iter: Number(v.iter), key: v.key };
    }
  } catch (e) { /* ignore */ }
  return null;
}

function writeCredKeyMaterial(m) {
  try { wx.setStorageSync(CREDS_KEY_KEY, m); } catch (e) { /* ignore */ }
}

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
    const scheduleCustom = arr(wx.getStorageSync(KEYS.scheduleCustom));
    const rawDays = wx.getStorageSync(KEYS.scheduleDays);
    const scheduleDays = rawDays && typeof rawDays === 'object' && !Array.isArray(rawDays) ? rawDays : {};
    const rawSchSet = wx.getStorageSync(KEYS.scheduleSettings);
    const schSet = rawSchSet && typeof rawSchSet === 'object' && !Array.isArray(rawSchSet) ? rawSchSet : {};
    const studySig = studySync.canon(studySync.collectLocal());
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
      sec: hashSecrets(collectSecrets(settings, journalRank.getCustomKey())),
      sc: scheduleCustom.map((t) => [t && t.id, (t && t.updatedAt) || 0, t && t.title, t && Array.isArray(t.steps) ? t.steps.length : 0].join(':')).join(','),
      sd: Object.keys(scheduleDays).sort().map((k) => k + '=' + (Array.isArray(scheduleDays[k]) ? scheduleDays[k].map((it) => [it && it.id, (it && it.updatedAt) || 0, it && it.status, (it && it.usedSec) || 0].join(':')).join(';') : '')).join(','),
      ss: [schSet.remind, schSet.autoNext, schSet.vibrate, schSet.updatedAt || 0].join(':'),
      sp: studySig,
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
  startRemotePullWatcher();
}

function stopWatcher() {
  if (watchTimer) {
    clearInterval(watchTimer);
    watchTimer = null;
  }
  stopRemotePullWatcher();
  lastSig = '';
}

// ---------- 多端自动拉取（远端变更检测 + 页面事件通知） ----------
function onRemoteFocus() { triggerRemoteCheck(); }
function onRemoteVisibility() {
  try {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') triggerRemoteCheck();
  } catch (e) { triggerRemoteCheck(); }
}
function onRemoteOnline() { triggerRemoteCheck(); }

function bindRemotePullEvents() {
  if (remoteListenersBound) return;
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  try {
    window.addEventListener('focus', onRemoteFocus);
    window.addEventListener('online', onRemoteOnline);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onRemoteVisibility);
    }
    remoteListenersBound = true;
  } catch (e) { /* ignore */ }
}

function unbindRemotePullEvents() {
  if (!remoteListenersBound) return;
  try {
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('focus', onRemoteFocus);
      window.removeEventListener('online', onRemoteOnline);
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onRemoteVisibility);
    }
  } catch (e) { /* ignore */ }
  remoteListenersBound = false;
}

function startRemotePullWatcher() {
  if (remotePollTimer) return;
  bindRemotePullEvents();
  remotePollTimer = setInterval(() => {
    if (!state.loggedIn || suppress || state.syncing) return;
    pullRemoteIfChanged().catch(() => { /* 自动拉取失败静默，下次轮询/聚焦重试 */ });
  }, REMOTE_POLL_MS);
}

function stopRemotePullWatcher() {
  if (remotePollTimer) {
    clearInterval(remotePollTimer);
    remotePollTimer = null;
  }
  unbindRemotePullEvents();
  lastRemoteCheckAt = 0;
}

function triggerRemoteCheck(minGapMs) {
  if (!state.loggedIn || suppress || state.syncing) return;
  const gap = typeof minGapMs === 'number' ? minGapMs : REMOTE_EVENT_MIN_GAP_MS;
  if (Date.now() - lastRemoteCheckAt < gap) return;
  pullRemoteIfChanged().catch(() => { /* 静默失败，下次重试 */ });
}

function emitRemoteApplied(payload) {
  try {
    if (typeof uni !== 'undefined' && typeof uni.$emit === 'function') uni.$emit('med-sync-remote-applied', payload);
  } catch (e) { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('med-sync-remote-applied', { detail: payload }));
    }
  } catch (e) { /* ignore */ }
}

// 轻量检查远端 updated_at 签名（只拉 module/updated_at 小字段）：有变化才执行完整同步；
// 本机没有改动时不会产生上传。定时轮询 / 窗口聚焦 / 页面重新可见 / 网络恢复 / App onShow 调用。
export async function pullRemoteIfChanged() {
  if (!state.loggedIn || !state.uid) return { ok: false, skipped: 'not-logged-in' };
  if (syncPromise) return { ok: false, skipped: 'syncing' };
  if (remoteCheckPromise) return remoteCheckPromise;
  remoteCheckPromise = (async () => {
    let token = '';
    try { token = await auth.getAccessToken(); } catch (e) { token = ''; }
    if (!token) {
      markSessionExpired('登录已过期，请重新登录');
      return { ok: false, skipped: 'session-expired' };
    }
    const meta = await fetchRemoteMeta(token, state.uid);
    lastRemoteCheckAt = Date.now();
    const sig = remoteMetaSignature(meta);
    if (sig === remoteSig) return { ok: true, changed: false };
    const summary = await syncNow();
    const payload = {
      at: Date.now(),
      pushed: (summary && summary.pushed) || [],
      removed: (summary && summary.removed) || [],
      counts: (summary && summary.counts) || null,
    };
    emitRemoteApplied(payload);
    return { ok: true, changed: true, summary };
  })();
  try {
    return await remoteCheckPromise;
  } finally {
    remoteCheckPromise = null;
  }
}

// 供 App.vue onShow 等前台恢复场景调用（带 2 秒节流，避免启动阶段重复请求）
export function requestRemotePull() {
  triggerRemoteCheck(2000);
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
    sessionExpired: !!state.sessionExpired,
    lastEmail: state.lastEmail || readLastEmail(),
    creds: {
      status: state.creds.status,
      error: state.creds.error || '',
      updatedAt: Number(state.creds.updatedAt) || 0,
    },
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
  state.lastEmail = readLastEmail();
  state.sessionExpired = false;
  setStorageChangeHook((key) => {
    if (!suppress && SYNCED_KEYS.indexOf(key) >= 0) schedulePush();
  });
  try { cloudSync.setAutoSyncHandler(schedulePush); } catch (e) { /* ignore */ }
  try {
    const saved = wx.getStorageSync(KEYS.state);
    if (saved && typeof saved === 'object') {
      if (saved.lastSyncAt) state.lastSyncAt = Number(saved.lastSyncAt) || 0;
      if (typeof saved.remoteSig === 'string') remoteSig = saved.remoteSig;
    }
  } catch (e) { /* ignore */ }
  const hadHint = hasSavedSessionHint();
  if (hadHint) {
    try {
      const s = await auth.getSessionState();
      state.loggedIn = !!s.loggedIn;
      state.uid = s.uid || '';
      state.email = s.email || '';
    } catch (e) { /* ignore */ }
    if (state.loggedIn) {
      state.sessionExpired = false;
      state.lastError = '';
      saveLastEmail(state.email || state.lastEmail);
      notify();
      startWatcher();
      syncNow({ reason: 'startup' }).catch(() => { /* ignore */ });
    } else {
      // 本机存在过登录会话（credentials_/user_info_ 残留）但已无法恢复：提示登录过期，预填上次邮箱
      markSessionExpired('登录已过期，请重新登录');
    }
  }
  return getState();
}

export async function refreshAuthState() {
  state.lastEmail = state.lastEmail || readLastEmail();
  const wasLoggedIn = state.loggedIn;
  const s = await auth.getSessionState();
  state.loggedIn = !!s.loggedIn;
  state.uid = s.uid || '';
  state.email = s.email || '';
  if (state.loggedIn) {
    state.sessionExpired = false;
    state.lastError = '';
    saveLastEmail(state.email || state.lastEmail);
  } else if (wasLoggedIn || state.sessionExpired) {
    markSessionExpired('登录已过期，请重新登录');
    return getState();
  }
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
  state.sessionExpired = false;
  state.lastError = '';
  saveLastEmail(state.email);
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
  state.sessionExpired = false;
  state.creds = { status: 'off', error: '', updatedAt: 0 };
  forceCredsUpload = false;
  remoteSig = '';
  lastRemoteCheckAt = 0;
  try { wx.removeStorageSync(KEYS.state); } catch (e) { /* ignore */ }
  notify();
}

// 本机保存/清除 API 配置后调用：已登录时尽快触发一次自动同步（API 配置以密文上传）
export function requestPush() {
  schedulePush();
}

// 生成一次性 6 位「小程序绑定码」：仅已登录账号可写自己的 sync_pair_codes 行（PG RLS 限制 user_id = auth.uid()）。
// 10 分钟内有效、仅可使用一次；小程序端在资料库输入后由云函数 medSync 兑换为 openid ↔ uid 绑定。
export async function createPairCode() {
  if (!state.loggedIn || !state.uid) {
    const s = await auth.getSessionState();
    state.loggedIn = !!s.loggedIn;
    state.uid = s.uid || '';
    state.email = s.email || '';
    notify();
  }
  if (!state.loggedIn || !state.uid) throw new Error('请先登录邮箱账号，再生成小程序绑定码');
  const token = await auth.getAccessToken();
  if (!token) throw new Error('登录状态已过期，请重新登录');
  const cfg = getCloudConfig();
  const base = cfg.gateway + '/v1/rdb/rest/sync_pair_codes';
  // 先作废该账号此前未使用的旧码，保证同一时间只有一个有效绑定码
  await restRequest('DELETE', base + '?user_id=eq.' + encodeURIComponent(state.uid), token);
  let lastErr = null;
  for (let i = 0; i < 4; i++) {
    const pairCode = generatePairCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    try {
      await restRequest('POST', base, token, {
        code: pairCode,
        user_id: state.uid,
        email: state.email || '',
        expires_at: expiresAt,
      }, { Prefer: 'return=representation' });
      return { code: pairCode, expiresAt: Date.parse(expiresAt) };
    } catch (e) {
      lastErr = e;
      if (e && e.statusCode === 409) continue; // 6 位码碰撞，换一个重试
      throw e;
    }
  }
  throw lastErr || new Error('生成绑定码失败，请稍后重试');
}

// ---------- API 配置加密同步（同步密码端到端加密） ----------
// 把解密得到的远端 API 配置写回本机设置与 EasyScholar Key（保留非敏感设置；完全采用远端快照含清空）
function applyRemoteCreds(secrets, updatedAt) {
  const sec = canonicalSecrets(secrets);
  const cur = store.getSettings();
  const patch = settingsPatchFromSecrets(sec, cur, updatedAt);
  const next = Object.assign({}, cur, patch);
  next.keys = Object.assign({}, patch.keys || {});
  next.apiKey = patch.apiKey || '';
  next.homeModules = Object.assign({}, cur.homeModules || {});
  next.moduleOrder = Array.isArray(cur.moduleOrder) ? cur.moduleOrder.slice() : cur.moduleOrder;
  next.updatedAt = Math.max(Number(cur.updatedAt) || 0, Number(updatedAt) || 0);
  wx.setStorageSync(KEYS.settings, next);
  try {
    if (sec.easyScholarKey && journalRank.isValidSecretKey(sec.easyScholarKey)) {
      journalRank.saveCustomKey(sec.easyScholarKey);
    } else if (!sec.easyScholarKey && journalRank.getCustomKey()) {
      journalRank.clearCustomKey();
    }
  } catch (e) { /* EasyScholar Key 应用失败不影响主配置 */ }
}

// 每次同步时调用：比较本机 API 配置与云端密文，决定无需处理 / 加密上传 / 解密应用 / 等用户设置或解锁
async function reconcileCreds(uid, remoteBlob) {
  const force = forceCredsUpload;
  forceCredsUpload = false;
  try {
    const settings = store.getSettings();
    const localSecrets = collectSecrets(settings, journalRank.getCustomKey());
    const localHash = hashSecrets(localSecrets);
    const credState = readCredsState(uid);
    const mat = readCredKeyMaterial(uid);
    const remote = remoteBlob && isCredBlob(remoteBlob) ? remoteBlob : null;
    const matMatches = !!(mat && remote && mat.salt === remote.salt && Number(mat.iter) === Number(remote.iter));
    const decision = decideCredsAction({
      localSecrets: localSecrets,
      credState: credState,
      remoteBlob: remoteBlob,
      hasMaterial: !!mat,
      materialMatchesRemote: matMatches,
      forceUpload: force,
      baselineUpdatedAt: Number(settings.updatedAt) || 0,
      now: Date.now(),
    });
    if (decision.action === 'upload') {
      const blob = await encryptCreds(canonicalSecrets(localSecrets), mat, decision.localUpdatedAt || Date.now());
      const nextState = { uid: uid, updatedAt: Number(blob.updatedAt) || Date.now(), hash: localHash };
      return { upload: blob, credState: nextState, status: 'ready' };
    }
    if (decision.action === 'apply') {
      let remoteSecrets;
      try {
        remoteSecrets = canonicalSecrets(await decryptCreds(remote, mat));
      } catch (e) {
        return { status: 'locked', error: '本机保存的同步密钥无法解密云端配置，请重新输入同步密码' };
      }
      const remoteHash = hashSecrets(remoteSecrets);
      const remoteTs = Number(remote.updatedAt) || Date.now();
      if (remoteHash === localHash) {
        writeCredsState({ uid: uid, updatedAt: remoteTs, hash: localHash });
        return { status: 'ready', updatedAt: remoteTs };
      }
      applyRemoteCreds(remoteSecrets, remoteTs);
      const appliedHash = hashSecrets(collectSecrets(store.getSettings(), journalRank.getCustomKey()));
      writeCredsState({ uid: uid, updatedAt: remoteTs, hash: appliedHash });
      return { status: 'ready', applied: true, updatedAt: remoteTs };
    }
    return { status: decision.status || 'off', error: decision.error || '', updatedAt: decision.localUpdatedAt || 0 };
  } catch (e) {
    return { status: 'error', error: (e && e.message) || 'API 配置加密同步失败' };
  }
}

async function ensureLoggedIn() {
  if (!state.loggedIn || !state.uid) {
    const s = await auth.getSessionState();
    state.loggedIn = !!s.loggedIn;
    state.uid = s.uid || '';
    state.email = s.email || '';
    notify();
  }
  if (!state.loggedIn || !state.uid) throw new Error('请先登录邮箱账号');
}

// 输入同步密码解锁云端已加密的 API 配置：解密成功才在本机记住派生密钥，随后自动拉取并应用
export async function unlockCreds(passphrase) {
  const pass = String(passphrase || '');
  if (pass.length < 6) throw new Error('同步密码至少 6 位');
  await ensureLoggedIn();
  const token = await auth.getAccessToken();
  if (!token) throw new Error('登录状态已过期，请重新登录');
  const rows = await fetchRemoteRows(token, state.uid);
  const remote = normalizeRemoteRecords(rows)[CREDS_MODULE];
  if (!remote || !isCredBlob(remote)) throw new Error('云端没有加密 API 配置，请设置同步密码上传本机配置');
  let unlocked;
  try {
    unlocked = await decryptWithPassphrase(remote, pass);
  } catch (e) {
    throw new Error((e && e.message) || '同步密码错误，请重试');
  }
  writeCredKeyMaterial({ uid: state.uid, salt: remote.salt, iter: Number(remote.iter), key: unlocked.material.key });
  if (syncPromise) { try { await syncPromise; } catch (e) { /* ignore */ } }
  await syncNow();
  return getState();
}

// 设置 / 修改 / 重设同步密码：生成新密钥材料（新 salt），强制把本机当前 API 配置加密上传覆盖云端
export async function setupCreds(passphrase, opts) {
  const pass = String(passphrase || '');
  const o = opts || {};
  if (pass.length < 6) throw new Error('同步密码至少 6 位');
  await ensureLoggedIn();
  const localSecrets = collectSecrets(store.getSettings(), journalRank.getCustomKey());
  if (!hasSecrets(localSecrets) && !o.allowEmpty) {
    const token = await auth.getAccessToken();
    if (token) {
      const rows = await fetchRemoteRows(token, state.uid);
      const remote = normalizeRemoteRecords(rows)[CREDS_MODULE];
      if (remote && isCredBlob(remote)) {
        throw new Error('本机尚未配置 API Key，重设同步密码会清空云端已保存的配置；请先在本机填写 API 配置后再试');
      }
    }
  }
  const mat = await createKeyMaterial(pass);
  writeCredKeyMaterial({ uid: state.uid, salt: mat.salt, iter: mat.iter, key: mat.key });
  if (syncPromise) { try { await syncPromise; } catch (e) { /* ignore */ } }
  forceCredsUpload = true;
  await syncNow();
  return getState();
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
    scheduleCustom: arr(wx.getStorageSync(KEYS.scheduleCustom)),
    scheduleDays: obj(wx.getStorageSync(KEYS.scheduleDays)),
    scheduleSettings: obj(wx.getStorageSync(KEYS.scheduleSettings)),
    studyProgress: studySync.collectLocal(),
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
  // 实验日程：只写云端合并结果，不动本机活动计时 med_schedule_timer_v1
  try {
    wx.setStorageSync(KEYS.scheduleCustom, Array.isArray(merged.scheduleCustom) ? merged.scheduleCustom : []);
    wx.setStorageSync(KEYS.scheduleDays, merged.scheduleDays && typeof merged.scheduleDays === 'object' && !Array.isArray(merged.scheduleDays) ? merged.scheduleDays : {});
    wx.setStorageSync(KEYS.scheduleSettings, merged.scheduleSettings && typeof merged.scheduleSettings === 'object' ? merged.scheduleSettings : {});
  } catch (e) { /* ignore */ }
  // 学习记录（study_progress）：只写发生变化的本地区块（与小程序端使用同一组本机键）
  try { studySync.applyLocal(merged.studyProgress || {}); } catch (e) { /* ignore */ }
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
  const url = cfg.gateway + '/v1/rdb/rest/user_sync?select=module,data,updated_at&user_id=eq.' + encodeURIComponent(uid) + '&order=module.asc';
  const rows = await restRequest('GET', url, token);
  return Array.isArray(rows) ? rows : [];
}

async function fetchRemoteMeta(token, uid) {
  const cfg = getCloudConfig();
  const url = cfg.gateway + '/v1/rdb/rest/user_sync?select=module,updated_at&user_id=eq.' + encodeURIComponent(uid) + '&order=module.asc';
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
      if (!token) {
        markSessionExpired('登录已过期，请重新登录');
        throw new Error('登录已过期，请重新登录');
      }
      const now = Date.now();
      const rows = await fetchRemoteRows(token, state.uid);
      const fetchedRemoteSig = remoteMetaSignature(rows);
      const remoteRecords = normalizeRemoteRecords(rows);

      // 先处理端到端加密的 API 配置：远端更新时先解密写回本机设置，再参与后面的合并与上传
      const credOutcome = await reconcileCreds(state.uid, remoteRecords[CREDS_MODULE]);
      state.creds = {
        status: credOutcome.status || 'off',
        error: credOutcome.error || '',
        updatedAt: (credOutcome.credState && credOutcome.credState.updatedAt) || credOutcome.updatedAt || (state.creds.updatedAt || 0),
      };

      const local = readLocalData();
      let lastKeys = null;
      try {
        const saved = wx.getStorageSync(KEYS.state);
        if (saved && typeof saved === 'object') lastKeys = saved.lastKeys || null;
      } catch (e) { /* ignore */ }
      if (lastKeys) {
        local.tombstones = detectLocalDeletions(localKeysOf(local), lastKeys, local.tombstones, now);
      }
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
      // API 配置密文上传（只有配置有变化或用户主动设置/重设密码时才有 upload）
      if (credOutcome.upload && !deepEqual(credOutcome.upload, remoteRecords[CREDS_MODULE])) {
        await upsertModule(token, state.uid, CREDS_MODULE, credOutcome.upload);
        pushed.push(CREDS_MODULE);
        writeCredsState(credOutcome.credState);
        state.creds = {
          status: 'ready',
          error: '',
          updatedAt: Number(credOutcome.credState && credOutcome.credState.updatedAt) || now,
        };
      } else if (credOutcome.upload && credOutcome.credState) {
        writeCredsState(credOutcome.credState);
      }

      state.lastSyncAt = now;
      state.lastError = '';
      // 更新远端 updated_at 签名（有上传时重新取一次轻量元数据，避免自己写入的更新触发下一次定时拉取）
      let finalRemoteSig = fetchedRemoteSig;
      if (pushed.length || removed.length) {
        try {
          finalRemoteSig = remoteMetaSignature(await fetchRemoteMeta(token, state.uid));
        } catch (e) {
          finalRemoteSig = '';
        }
      }
      remoteSig = finalRemoteSig;
      lastRemoteCheckAt = Date.now();
      try {
        wx.setStorageSync(KEYS.state, { lastSyncAt: now, lastKeys: localKeysOf(merged), remoteSig: remoteSig });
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
          scheduleCustom: (merged.scheduleCustom || []).length,
          scheduleDayItems: Object.keys(merged.scheduleDays || {}).reduce((n, k) => n + ((merged.scheduleDays[k] || []).length), 0),
          study: merged.studyProgress ? studySync.countsOf(merged.studyProgress) : null,
        },
      };
    } catch (e) {
      if (e && (e.statusCode === 401 || /登录状态无效|登录已过期/.test(String(e.message || '')))) {
        markSessionExpired('登录已过期，请重新登录');
      }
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
  pullRemoteIfChanged,
  requestRemotePull,
  requestPush,
  createPairCode,
  setupCreds,
  unlockCreds,
};
