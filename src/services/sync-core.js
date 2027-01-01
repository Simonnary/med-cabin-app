// 账号云同步的纯逻辑（不依赖 CloudBase SDK / 网络，方便离线单测）
// 同步范围：我的资料库（元数据 + 解析文字片段）、问答历史、刷题错题/收藏/战绩、每日笔记、问答反馈、非敏感设置、实验日程三模块、学习记录 study_progress。
// 不同步：API Key、代理口令、EasyScholar Key 等密钥；资料原文件（PDF/图片）与页图缓存。
import fflate from '../core/utils/vendor/fflate.js';
import studySync from '../core/utils/study-sync.js';

export const KEYS = {
  docs: 'med_docs_v1',
  qa: 'med_qa_v1',
  wrong: 'med_quiz_wrong_v1',
  fav: 'med_quiz_fav_v1',
  stats: 'med_quiz_stats_v1',
  journal: 'med_journal_v1',
  feedback: 'med_feedback_v1',
  settings: 'med_settings_v1',
  scheduleCustom: 'med_schedule_custom_v1',
  scheduleDays: 'med_schedule_days_v1',
  scheduleSettings: 'med_schedule_settings_v1',
  tombstones: 'med_sync_tombstones_v1',
  state: 'med_sync_state_v1',
};

// 这些键变化时触发自动上传（墓碑/同步状态键不触发，避免循环）
export const SYNCED_KEYS = [
  KEYS.docs, KEYS.qa, KEYS.wrong, KEYS.fav, KEYS.stats, KEYS.journal, KEYS.feedback, KEYS.settings,
  KEYS.scheduleCustom, KEYS.scheduleDays, KEYS.scheduleSettings,
  ...Object.values(studySync.KEYS),
];

export const LIMITS = { qa: 60, wrong: 200, fav: 300, feedback: 200 };

// 小程序绑定码字符集：去掉 0/O/1/I 等易混淆字符，6 位（约 1.8e9 种组合）
export const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generatePairCode(rand) {
  const f = typeof rand === 'function' ? rand : Math.random;
  let out = '';
  for (let i = 0; i < 6; i++) {
    const r = Number(f());
    const idx = Math.floor((isFinite(r) && r >= 0 ? r : 0) * PAIR_ALPHABET.length) % PAIR_ALPHABET.length;
    out += PAIR_ALPHABET.charAt(idx);
  }
  return out;
}

// ---------- API 配置加密同步（api_creds 模块；云端只存 AES-GCM 密文，明文只在本机） ----------
export const CREDS_MODULE = 'api_creds';
export const CREDS_BLOB_MIN_ITER = 10000;

// 云端 api_creds 模块的数据结构校验（密文字段与 KDF 参数）
export function isCredBlob(b) {
  return !!(b && typeof b === 'object'
    && b.v === 1 && b.alg === 'AES-256-GCM' && b.kdf === 'PBKDF2-SHA256'
    && Number(b.iter) >= CREDS_BLOB_MIN_ITER
    && typeof b.salt === 'string' && b.salt
    && typeof b.iv === 'string' && b.iv
    && typeof b.ct === 'string' && b.ct);
}

// 规范化加密载荷（固定字段、keys 按字母序），保证哈希稳定且不含额外字段
// 说明：cloudProxy / proxyToken 为已下线云端代理的兼容字段，保留在 api_creds 载荷以保证新旧客户端互通；新客户端恒为 false / 空。
export function canonicalSecrets(sec) {
  const s = sec && typeof sec === 'object' ? sec : {};
  const cleanKeys = {};
  const src = s.keys && typeof s.keys === 'object' && !Array.isArray(s.keys) ? s.keys : {};
  Object.keys(src).sort().forEach((k) => {
    const v = String(src[k] || '').trim();
    if (k && v) cleanKeys[String(k).slice(0, 40)] = v.slice(0, 1000);
  });
  const provider = String(s.provider || '').trim().slice(0, 40);
  let apiKey = String(s.apiKey || '').trim().slice(0, 1000);
  if (!apiKey && provider && cleanKeys[provider]) apiKey = cleanKeys[provider];
  if (apiKey && provider) cleanKeys[provider] = apiKey;
  return {
    provider: provider,
    model: String(s.model || '').trim().slice(0, 200),
    baseUrl: String(s.baseUrl || '').trim().slice(0, 500),
    apiKey: apiKey,
    keys: cleanKeys,
    cloudProxy: !!s.cloudProxy,
    proxyToken: String(s.proxyToken || '').trim().slice(0, 1000),
    easyScholarKey: String(s.easyScholarKey || '').trim().slice(0, 200),
  };
}

// 从本机设置 + EasyScholar Key 收集要加密同步的 API 配置（不含 homeModules/moduleOrder 等非敏感项）
export function collectSecrets(settings, esKey) {
  return canonicalSecrets(Object.assign({}, settings || {}, { easyScholarKey: esKey || '' }));
}

export function hasSecrets(sec) {
  const c = canonicalSecrets(sec);
  return !!(c.apiKey || c.proxyToken || c.easyScholarKey || Object.keys(c.keys).length);
}

// 稳定的 64 位（两个 32 位混合）哈希，用于判断本机 API 配置相对上次同步是否变化；不可逆
export function hashSecrets(sec) {
  const json = JSON.stringify(canonicalSecrets(sec));
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < json.length; i++) {
    const c = json.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 33) + c) >>> 0;
  }
  return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
}

// 解密得到的远端 API 配置 → 本机 settings 应写入的字段（完全采用远端快照，包含清空已删除的 Key）
export function settingsPatchFromSecrets(secrets, baseSettings, updatedAt) {
  const sec = canonicalSecrets(secrets);
  const cur = baseSettings && typeof baseSettings === 'object' ? baseSettings : {};
  const keys = Object.assign({}, sec.keys);
  const provider = sec.provider || cur.provider || 'ark';
  const apiKey = sec.apiKey || keys[provider] || '';
  if (provider && apiKey) keys[provider] = apiKey;
  return {
    provider: provider,
    model: sec.model || cur.model || '',
    baseUrl: sec.baseUrl || '',
    cloudProxy: !!sec.cloudProxy,
    proxyToken: sec.proxyToken || '',
    keys: keys,
    apiKey: apiKey,
    updatedAt: Number(updatedAt) || 0,
  };
}

// 决定一次同步时 API 加密配置的动作（纯逻辑，加密/解密由调用方执行）
// 返回 { action: 'none'|'upload'|'apply'|'setup'|'locked', status, localUpdatedAt, localChanged, hash, error? }
export function decideCredsAction(input) {
  const o = input || {};
  const localSecrets = canonicalSecrets(o.localSecrets);
  const hasLocal = hasSecrets(localSecrets);
  const credState = o.credState && typeof o.credState === 'object' && typeof o.credState.hash === 'string' ? o.credState : null;
  const remotePresent = !!o.remoteBlob;
  const remote = isCredBlob(o.remoteBlob) ? o.remoteBlob : null;
  const now = Number(o.now) || Date.now();
  const hash = hashSecrets(localSecrets);
  const localChanged = !credState || credState.hash !== hash;
  // 有上次同步记录：哈希变了就是本次新改动（now）；首次（无记录）用本机设置最后修改时间，避免旧游客配置盖掉云端新配置
  let localUpdatedAt = 0;
  if (!localChanged) localUpdatedAt = Number(credState.updatedAt) || 0;
  else if (credState) localUpdatedAt = now;
  else if (hasLocal) localUpdatedAt = Number(o.baselineUpdatedAt) || 0;
  const out = { localUpdatedAt: localUpdatedAt, localChanged: localChanged, hash: hash };
  if (remotePresent && !remote) {
    return Object.assign(out, { action: 'none', status: 'error', error: '云端 API 加密配置格式异常' });
  }
  if (!remote) {
    if (!hasLocal && !(credState && localChanged)) return Object.assign(out, { action: 'none', status: 'off' });
    if (o.forceUpload && o.hasMaterial) return Object.assign(out, { action: 'upload', status: 'ready' });
    if (!o.hasMaterial) return Object.assign(out, { action: 'none', status: 'setup' });
    return Object.assign(out, { action: 'upload', status: 'ready' });
  }
  if (o.forceUpload && o.hasMaterial) return Object.assign(out, { action: 'upload', status: 'ready' });
  if (!o.hasMaterial || !o.materialMatchesRemote) return Object.assign(out, { action: 'none', status: 'locked' });
  const remoteTs = Number(remote.updatedAt) || 0;
  const stateTs = Number(credState && credState.updatedAt) || 0;
  // 本机未改动、云端密文也还是上次同步过的版本 → 不用每次同步都解密
  if (!localChanged && remoteTs <= stateTs) return Object.assign(out, { action: 'none', status: 'ready' });
  if (localChanged && (hasLocal || credState) && localUpdatedAt > remoteTs) {
    return Object.assign(out, { action: 'upload', status: 'ready' });
  }
  return Object.assign(out, { action: 'apply', status: 'ready' });
}

export function emptyTombstones() {
  return { docs: {}, wrong: {}, fav: {}, qaClearedAt: 0, scheduleCustom: {}, scheduleDays: {} };
}

export function normalizeTombstones(t) {
  const src = t && typeof t === 'object' ? t : {};
  return {
    docs: Object.assign({}, src.docs || {}),
    wrong: Object.assign({}, src.wrong || {}),
    fav: Object.assign({}, src.fav || {}),
    qaClearedAt: Number(src.qaClearedAt) || 0,
    scheduleCustom: normalizeScheduleDeleted(src.scheduleCustom),
    scheduleDays: normalizeScheduleDeleted(src.scheduleDays),
  };
}

// ---------- base64 / gzip（资料片段体积较大，压缩后再上传） ----------
export function bytesToBase64(u8) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + chunk)));
  }
  return btoa(s);
}

export function base64ToBytes(b64) {
  const bin = atob(String(b64 || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function packChunks(chunks) {
  const arr = Array.isArray(chunks) ? chunks : [];
  const json = JSON.stringify(arr);
  const gz = fflate.gzipSync(fflate.strToU8(json));
  return { gz: 1, b64: bytesToBase64(gz), count: arr.length };
}

export function unpackChunks(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (data.gz === 1 && data.b64) {
    try {
      const arr = JSON.parse(fflate.strFromU8(fflate.gunzipSync(base64ToBytes(data.b64))));
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }
  if (Array.isArray(data.chunks)) return data.chunks;
  return [];
}

// 只保留可同步的非敏感设置项（绝不包含 apiKey / keys / proxyToken / cloudProxy / baseUrl）
export function sanitizeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const home = s.homeModules && typeof s.homeModules === 'object' ? s.homeModules : {};
  const out = {
    provider: String(s.provider || '').slice(0, 40),
    model: String(s.model || '').slice(0, 80),
    updatedAt: Number(s.updatedAt) || 0,
  };
  if (Array.isArray(s.moduleOrder)) {
    out.moduleOrder = s.moduleOrder.filter((x) => typeof x === 'string').slice(0, 8);
  }
  out.homeModules = {
    textbook: home.textbook !== false,
    experiments: home.experiments !== false,
    literature: home.literature !== false,
  };
  return out;
}

// 本地 key 集合（用于对比上次同步结果，推断本地删除）
export function localKeysOf(data) {
  const d = data || {};
  return {
    docs: (d.docs || []).map((x) => x && x.id).filter(Boolean),
    wrong: (d.wrong || []).map((x) => String((x && x.question) || '')).filter(Boolean),
    fav: (d.fav || []).map((x) => String((x && x.question) || '')).filter(Boolean),
    scheduleCustom: currentScheduleCustomIds(d.scheduleCustom),
    scheduleDays: currentScheduleDayItemIds(d.scheduleDays),
  };
}

// 上次同步后本地存在、现在没了的条目 → 记为删除墓碑（时间戳 now）
export function detectLocalDeletions(localKeys, lastKeys, tombstones, now) {
  const t = normalizeTombstones(tombstones);
  const ts = Number(now) || Date.now();
  const cur = localKeys || {};
  const last = lastKeys || {};
  (last.docs || []).forEach((id) => {
    if (id && (cur.docs || []).indexOf(id) < 0) t.docs[id] = Math.max(Number(t.docs[id]) || 0, ts);
  });
  (last.wrong || []).forEach((q) => {
    if (q && (cur.wrong || []).indexOf(q) < 0) t.wrong[q] = Math.max(Number(t.wrong[q]) || 0, ts);
  });
  (last.fav || []).forEach((q) => {
    if (q && (cur.fav || []).indexOf(q) < 0) t.fav[q] = Math.max(Number(t.fav[q]) || 0, ts);
  });
  t.scheduleCustom = detectLocalIdDeletions(last.scheduleCustom, cur.scheduleCustom, t.scheduleCustom, ts);
  t.scheduleDays = detectLocalIdDeletions(last.scheduleDays, cur.scheduleDays, t.scheduleDays, ts);
  return t;
}

function mergeTombstones(a, b) {
  const x = normalizeTombstones(a);
  const y = normalizeTombstones(b);
  const out = emptyTombstones();
  ['docs', 'wrong', 'fav'].forEach((field) => {
    const keys = Object.keys(x[field]).concat(Object.keys(y[field]));
    keys.forEach((k) => {
      out[field][k] = Math.max(Number(x[field][k]) || 0, Number(y[field][k]) || 0);
    });
  });
  out.qaClearedAt = Math.max(x.qaClearedAt || 0, y.qaClearedAt || 0);
  out.scheduleCustom = mergeScheduleDeleted(x.scheduleCustom, y.scheduleCustom);
  out.scheduleDays = mergeScheduleDeleted(x.scheduleDays, y.scheduleDays);
  return out;
}

function mergeDocs(localDocs, remoteDocs, tombstones) {
  const localIds = {};
  const map = {};
  (remoteDocs || []).forEach((d) => { if (d && d.id) map[d.id] = d; });
  (localDocs || []).forEach((d) => { if (d && d.id) { map[d.id] = d; localIds[d.id] = true; } }); // 同 id 本地优先
  const docs = Object.values(map).filter((d) => {
    const del = Number(tombstones.docs[d.id]) || 0;
    return !(del && del >= (Number(d.createdAt) || 0));
  }).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  return { docs, localIds };
}

function mergeQA(localQA, remoteRecord, clearedAt) {
  const remoteItems = (remoteRecord && Array.isArray(remoteRecord.items)) ? remoteRecord.items : [];
  const map = {};
  const keyOf = (q) => (q && q.id ? 'id:' + q.id : 'k:' + (Number(q && q.createdAt) || 0) + '|' + String((q && q.question) || '').slice(0, 80));
  remoteItems.concat(Array.isArray(localQA) ? localQA : []).forEach((q) => {
    if (!q || typeof q !== 'object') return;
    const k = keyOf(q);
    const prev = map[k];
    if (!prev || (Number(q.createdAt) || 0) >= (Number(prev.createdAt) || 0)) map[k] = q;
  });
  const items = Object.values(map)
    .filter((q) => (Number(q.createdAt) || 0) > (Number(clearedAt) || 0))
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  while (items.length > LIMITS.qa) items.shift();
  return items;
}

// 错题 / 收藏：按 question 文本去重；updatedAt 新的覆盖旧的；墓碑大于 createdAt 的丢弃
function mergeQuizItems(localItems, remoteRecord, deletedMap, cap) {
  const remoteItems = (remoteRecord && Array.isArray(remoteRecord.items)) ? remoteRecord.items : [];
  const map = {};
  remoteItems.concat(Array.isArray(localItems) ? localItems : []).forEach((it) => {
    if (!it || typeof it !== 'object') return;
    const k = String(it.question || '');
    if (!k) return;
    const prev = map[k];
    if (!prev || (Number(it.createdAt) || 0) >= (Number(prev.createdAt) || 0)) map[k] = it;
  });
  const items = Object.values(map).filter((it) => {
    const del = Number(deletedMap[String(it.question || '')]) || 0;
    return !(del && del >= (Number(it.createdAt) || 0));
  }).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)).slice(0, cap);
  return items;
}

function mergeStats(a, b) {
  const x = a && typeof a === 'object' ? a : {};
  const y = b && typeof b === 'object' ? b : {};
  const days = Array.from(new Set(
    (Array.isArray(x.daysPlayed) ? x.daysPlayed : []).concat(Array.isArray(y.daysPlayed) ? y.daysPlayed : [])
  )).filter((d) => typeof d === 'string').sort().slice(-365);
  const lastX = String(x.lastPlayDate || '');
  const lastY = String(y.lastPlayDate || '');
  return {
    bestStreak: Math.max(Number(x.bestStreak) || 0, Number(y.bestStreak) || 0),
    totalAnswered: Math.max(Number(x.totalAnswered) || 0, Number(y.totalAnswered) || 0),
    totalCorrect: Math.max(Number(x.totalCorrect) || 0, Number(y.totalCorrect) || 0),
    roundsPlayed: Math.max(Number(x.roundsPlayed) || 0, Number(y.roundsPlayed) || 0),
    daysPlayed: days,
    lastPlayDate: lastX >= lastY ? lastX : lastY,
  };
}

function mergeJournal(a, b) {
  const x = a && typeof a === 'object' ? a : {};
  const y = b && typeof b === 'object' ? b : {};
  const out = {};
  Object.keys(x).forEach((k) => { if (x[k]) out[k] = String(x[k]); });
  Object.keys(y).forEach((k) => {
    const rv = String(y[k] || '');
    if (rv && (!out[k] || rv.length > out[k].length)) out[k] = rv;
  });
  return out;
}

function mergeFeedback(a, b) {
  const map = {};
  (Array.isArray(b) ? b : []).concat(Array.isArray(a) ? a : []).forEach((it) => {
    if (!it || typeof it !== 'object') return;
    const k = String(it.id || ((Number(it.createdAt) || 0) + '|' + String(it.question || '').slice(0, 60)));
    const prev = map[k];
    const tsIt = Number(it.updatedAt || it.createdAt) || 0;
    const tsPrev = prev ? (Number(prev.updatedAt || prev.createdAt) || 0) : -1;
    if (!prev || tsIt >= tsPrev) map[k] = it;
  });
  return Object.values(map).sort((p, q) => (Number(q.updatedAt || q.createdAt) || 0) - (Number(p.updatedAt || p.createdAt) || 0)).slice(0, LIMITS.feedback);
}

function mergeSettings(localClean, remoteClean) {
  const l = sanitizeSettings(localClean);
  const r = sanitizeSettings(remoteClean);
  if ((r.updatedAt || 0) > (l.updatedAt || 0)) return r;
  if ((l.updatedAt || 0) > (r.updatedAt || 0)) return l;
  // 时间相同：本地有 provider 用本地，否则用远端
  return l.provider ? l : r;
}

// ---------- 实验日程：自建流程卡片 / 每日日程 / 日程设置（与小程序 four-sync-core.js、medSync 归一化保持一致） ----------
export const SCHEDULE_LIMITS = { customTemplates: 300, days: 366, dayItems: 200, tombstones: 1000, steps: 50 };
export const SCHEDULE_STATUSES = ['pending', 'running', 'paused', 'done', 'overdue'];

function scheduleStr(v, max) {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function scheduleClamp(v, fallback, min, max) {
  let n = Number(v);
  if (!isFinite(n)) return fallback;
  if (n < min) n = min;
  if (n > max) n = max;
  return n;
}

export function normalizeScheduleDeleted(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  Object.keys(src).forEach((id) => {
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return;
    const ts = Number(src[id]);
    if (!isFinite(ts) || ts <= 0) return;
    out[id] = Math.floor(ts);
  });
  const keys = Object.keys(out).sort((a, b) => (out[b] - out[a]) || (a < b ? -1 : a > b ? 1 : 0)).slice(0, SCHEDULE_LIMITS.tombstones);
  const pruned = {};
  keys.forEach((k) => { pruned[k] = out[k]; });
  return pruned;
}

export function mergeScheduleDeleted(a, b) {
  const out = {};
  const x = normalizeScheduleDeleted(a);
  const y = normalizeScheduleDeleted(b);
  Object.keys(x).concat(Object.keys(y)).forEach((id) => {
    out[id] = Math.max(Number(out[id]) || 0, Number(x[id]) || 0, Number(y[id]) || 0);
  });
  return normalizeScheduleDeleted(out);
}

// 上次同步后本地存在、现在本地没有的自建卡片 / 日程步骤 → 记为删除墓碑
export function detectLocalIdDeletions(lastIds, currentIds, deleted, now) {
  const out = mergeScheduleDeleted(deleted, {});
  const cur = {};
  (Array.isArray(currentIds) ? currentIds : []).forEach((id) => { if (id) cur[id] = true; });
  const ts = Number(now) || Date.now();
  (Array.isArray(lastIds) ? lastIds : []).forEach((id) => {
    if (id && !cur[id]) out[id] = Math.max(Number(out[id]) || 0, ts);
  });
  return normalizeScheduleDeleted(out);
}

export function currentScheduleCustomIds(items) {
  const out = [];
  const src = Array.isArray(items) ? items : (items && Array.isArray(items.items) ? items.items : []);
  src.forEach((it) => {
    if (it && typeof it === 'object' && typeof it.id === 'string' && it.id) out.push(it.id);
  });
  return out;
}

export function currentScheduleDayItemIds(days) {
  const out = [];
  const raw = days && typeof days === 'object' ? days : {};
  const src = raw.days && typeof raw.days === 'object' && !Array.isArray(raw.days) ? raw.days : raw;
  Object.keys(src).sort().forEach((k) => {
    (Array.isArray(src[k]) ? src[k] : []).forEach((it) => {
      if (it && typeof it === 'object' && typeof it.id === 'string' && it.id) out.push(it.id);
    });
  });
  return out;
}

export function normalizeScheduleTemplate(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
  const id = scheduleStr(t.id, 80);
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return null;
  const title = scheduleStr(t.title, 100).trim();
  if (!title) return null;
  const stepsSrc = Array.isArray(t.steps) ? t.steps.slice(0, SCHEDULE_LIMITS.steps) : [];
  const steps = [];
  stepsSrc.forEach((s) => {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return;
    const name = scheduleStr(s.name, 100).trim();
    if (!name) return;
    steps.push({
      name: name,
      detail: scheduleStr(s.detail, 2000),
      minutes: Math.round(scheduleClamp(s.minutes, 1, 0.5, 1440) * 10) / 10,
    });
  });
  if (!steps.length) return null;
  return {
    id: id,
    title: title,
    category: scheduleStr(t.category, 40).trim() || '自定义',
    summary: scheduleStr(t.summary, 500),
    caution: scheduleStr(t.caution, 500),
    steps: steps,
    custom: true,
    updatedAt: Number(t.updatedAt) || 0,
  };
}

// 自建流程卡片模块：{ items: [...], deleted: { [templateId]: ts } }
export function normalizeScheduleCustom(raw) {
  const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const itemsSrc = Array.isArray(rec.items) ? rec.items : (Array.isArray(raw) ? raw : []);
  const deleted = normalizeScheduleDeleted(rec.deleted);
  const map = {};
  itemsSrc.forEach((t) => {
    const item = normalizeScheduleTemplate(t);
    if (!item) return;
    const prev = map[item.id];
    if (!prev || item.updatedAt >= prev.updatedAt) map[item.id] = item;
  });
  const items = Object.keys(map).map((k) => map[k]).filter((it) => {
    const del = Number(deleted[it.id]) || 0;
    return !(del && del >= it.updatedAt);
  }).sort((a, b) => (b.updatedAt - a.updatedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, SCHEDULE_LIMITS.customTemplates);
  return { items: items, deleted: deleted };
}

export function hasScheduleCustomData(raw) {
  const rec = normalizeScheduleCustom(raw);
  return !!(rec.items.length || Object.keys(rec.deleted).length);
}

export function mergeScheduleCustom(localItems, remoteRaw, deletedMap) {
  const remote = normalizeScheduleCustom(remoteRaw);
  const tomb = mergeScheduleDeleted(deletedMap, remote.deleted);
  const map = {};
  remote.items.forEach((t) => { map[t.id] = t; });
  const localArr = Array.isArray(localItems) ? localItems : (localItems && Array.isArray(localItems.items) ? localItems.items : []);
  normalizeScheduleCustom({ items: localArr, deleted: {} }).items.forEach((t) => {
    const prev = map[t.id];
    if (!prev || t.updatedAt >= prev.updatedAt) map[t.id] = t;
  });
  const items = Object.keys(map).map((k) => map[k]).filter((it) => {
    const del = Number(tomb[it.id]) || 0;
    return !(del && del >= it.updatedAt);
  }).sort((a, b) => (b.updatedAt - a.updatedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, SCHEDULE_LIMITS.customTemplates);
  return { items: items, deleted: tomb };
}

export function normalizeScheduleDayItem(it, dayKey) {
  if (!it || typeof it !== 'object' || Array.isArray(it)) return null;
  const id = scheduleStr(it.id, 80);
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return null;
  const stepIndex = Math.floor(scheduleClamp(it.stepIndex, 0, 0, 500));
  const name = scheduleStr(it.name, 120).trim() || ('步骤 ' + (stepIndex + 1));
  const mins = scheduleClamp(it.minutes, 1, 0.5, 1440);
  let status = scheduleStr(it.status, 20);
  if (SCHEDULE_STATUSES.indexOf(status) < 0) status = 'pending';
  return {
    id: id,
    date: dayKey,
    flowKey: scheduleStr(it.flowKey, 80),
    flowId: scheduleStr(it.flowId, 80),
    flowTitle: scheduleStr(it.flowTitle, 120),
    stepIndex: stepIndex,
    name: name,
    detail: scheduleStr(it.detail, 2000),
    minutes: Math.round(mins * 10) / 10,
    seconds: Math.floor(scheduleClamp(it.seconds, Math.round(mins * 60), 0, 86400)),
    startMin: Math.round(scheduleClamp(it.startMin, 0, 0, 1440) * 10) / 10,
    endMin: Math.round(scheduleClamp(it.endMin, 0, 0, 1440) * 10) / 10,
    startClock: scheduleStr(it.startClock, 20),
    endClock: scheduleStr(it.endClock, 20),
    status: status,
    usedSec: Math.floor(scheduleClamp(it.usedSec, 0, 0, 86400)),
    updatedAt: Number(it.updatedAt) || 0,
  };
}

// 每日日程模块：{ days: { 'YYYY-MM-DD': [步骤...] }, deleted: { [itemId]: ts } }
export function normalizeScheduleDays(raw) {
  const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const src = rec.days && typeof rec.days === 'object' && !Array.isArray(rec.days) ? rec.days : {};
  const deleted = normalizeScheduleDeleted(rec.deleted);
  let keys = Object.keys(src).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  if (keys.length > SCHEDULE_LIMITS.days) keys = keys.slice(-SCHEDULE_LIMITS.days);
  const days = {};
  keys.forEach((dayKey) => {
    const arr = Array.isArray(src[dayKey]) ? src[dayKey] : [];
    const map = {};
    arr.forEach((it) => {
      const n = normalizeScheduleDayItem(it, dayKey);
      if (!n) return;
      const del = Number(deleted[n.id]) || 0;
      if (del && del >= n.updatedAt) return;
      const prev = map[n.id];
      if (!prev || n.updatedAt >= prev.updatedAt) map[n.id] = n;
    });
    const list = Object.keys(map).map((k) => map[k]).sort((a, b) => (a.startMin - b.startMin) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, SCHEDULE_LIMITS.dayItems);
    if (list.length) days[dayKey] = list;
  });
  return { days: days, deleted: deleted };
}

export function hasScheduleDaysData(raw) {
  const rec = normalizeScheduleDays(raw);
  return !!(Object.keys(rec.days).length || Object.keys(rec.deleted).length);
}

export function mergeScheduleDays(localDays, remoteRaw, deletedMap) {
  const remote = normalizeScheduleDays(remoteRaw);
  const tomb = mergeScheduleDeleted(deletedMap, remote.deleted);
  const rawLocal = localDays && typeof localDays === 'object' && !Array.isArray(localDays) ? localDays : {};
  const localSrc = rawLocal.days && typeof rawLocal.days === 'object' && !Array.isArray(rawLocal.days) ? rawLocal.days : rawLocal;
  const localRec = normalizeScheduleDays({ days: localSrc, deleted: {} });
  const map = {};
  Object.keys(remote.days).forEach((dk) => {
    remote.days[dk].forEach((it) => { map[it.id] = it; });
  });
  Object.keys(localRec.days).forEach((dk) => {
    localRec.days[dk].forEach((it) => {
      const prev = map[it.id];
      if (!prev || it.updatedAt >= prev.updatedAt) map[it.id] = it;
    });
  });
  const byDay = {};
  Object.keys(map).forEach((id) => {
    const it = map[id];
    const del = Number(tomb[it.id]) || 0;
    if (del && del >= it.updatedAt) return;
    if (!byDay[it.date]) byDay[it.date] = [];
    byDay[it.date].push(it);
  });
  let dayKeys = Object.keys(byDay).sort();
  if (dayKeys.length > SCHEDULE_LIMITS.days) dayKeys = dayKeys.slice(-SCHEDULE_LIMITS.days);
  const days = {};
  dayKeys.forEach((dk) => {
    const list = byDay[dk].sort((a, b) => (a.startMin - b.startMin) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, SCHEDULE_LIMITS.dayItems);
    if (list.length) days[dk] = list;
  });
  return { days: days, deleted: tomb };
}

export function normalizeScheduleSettings(raw) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    remind: s.remind !== false,
    autoNext: s.autoNext !== false,
    vibrate: s.vibrate !== false,
    updatedAt: Number(s.updatedAt) || 0,
  };
}

export function hasScheduleSettingsData(raw) {
  const s = normalizeScheduleSettings(raw);
  return !!(s.updatedAt > 0 || !s.remind || !s.autoNext || !s.vibrate);
}

// 日程设置按 updatedAt 新者优先，相同本地优先
export function mergeScheduleSettings(localRaw, remoteRaw) {
  const l = normalizeScheduleSettings(localRaw);
  if (remoteRaw === null || remoteRaw === undefined) return l;
  const r = normalizeScheduleSettings(remoteRaw);
  return r.updatedAt > l.updatedAt ? r : l;
}

// 远端表记录（module -> data）→ 纯对象（过滤非法）
export function normalizeRemoteRecords(rows) {
  const out = {};
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    if (row && typeof row.module === 'string' && row.module) out[row.module] = row.data;
  });
  return out;
}

// 学习记录 study_progress 是否需要上传（与小程序端 cloud-sync 规则一致：远端不存在且本机为空时不上传空模块）
export function studyUploadNeeded(mergedStudy, remoteStudy) {
  const mergedCanon = studySync.canon(studySync.normalizeStudyProgress(mergedStudy));
  if (remoteStudy !== undefined && remoteStudy !== null) {
    return studySync.canon(studySync.normalizeStudyProgress(remoteStudy)) !== mergedCanon;
  }
  return !studySync.isEmptyProgress(mergedStudy);
}

// 合并本地数据与云端模块记录：
// local: { docs:[meta], chunks:{[id]:chunks}, qa, wrong, fav, stats, journal, feedback, settings, studyProgress, tombstones }
// remoteRecords: { docs:{docs,deleted}, 'doc:<id>': packed, qa:{items,clearedAt}, quiz_wrong:{items,deleted}, quiz_fav:{items,deleted}, quiz_stats, journal, feedback, settings, study_progress }
// 返回 { merged, records, removedDocModules, removedDocs, chunkWrites }
export function mergeAll(local, remoteRecords, now) {
  const l = local && typeof local === 'object' ? local : {};
  const remote = remoteRecords && typeof remoteRecords === 'object' ? remoteRecords : {};
  const ts = Number(now) || Date.now();

  // 1) 合并墓碑（本地 + 远端各模块里的 deleted / clearedAt）
  const remoteTomb = {
    docs: (remote.docs && remote.docs.deleted) || {},
    wrong: (remote.quiz_wrong && remote.quiz_wrong.deleted) || {},
    fav: (remote.quiz_fav && remote.quiz_fav.deleted) || {},
    qaClearedAt: Number(remote.qa && remote.qa.clearedAt) || 0,
    scheduleCustom: (remote.schedule_custom && remote.schedule_custom.deleted) || {},
    scheduleDays: (remote.schedule_days && remote.schedule_days.deleted) || {},
  };
  const tombstones = mergeTombstones(l.tombstones, remoteTomb);

  // 2) 资料元数据
  const { docs, localIds } = mergeDocs(l.docs, remote.docs && remote.docs.docs, tombstones);
  const mergedIds = {};
  docs.forEach((d) => { mergedIds[d.id] = true; });
  const removedDocs = (l.docs || []).map((d) => d && d.id).filter((id) => id && !mergedIds[id]);

  // 3) 片段：本地有则用本地，否则用远端该 doc 模块（解压）；远端有而本地无时记为待写入
  const localChunks = l.chunks && typeof l.chunks === 'object' ? l.chunks : {};
  const chunks = {};
  const chunkWrites = [];
  docs.forEach((d) => {
    const lc = localChunks[d.id];
    if (Array.isArray(lc) && lc.length) {
      chunks[d.id] = lc;
    } else {
      const rc = unpackChunks(remote['doc:' + d.id]);
      chunks[d.id] = rc;
      if (rc.length) chunkWrites.push(d.id);
    }
  });

  // 4) 其它模块
  const qa = mergeQA(l.qa, remote.qa, tombstones.qaClearedAt);
  const wrong = mergeQuizItems(l.wrong, remote.quiz_wrong, tombstones.wrong, LIMITS.wrong);
  const fav = mergeQuizItems(l.fav, remote.quiz_fav, tombstones.fav, LIMITS.fav);
  const stats = mergeStats(l.stats, remote.quiz_stats);
  const journal = mergeJournal(l.journal, remote.journal);
  const feedback = mergeFeedback(l.feedback, remote.feedback);
  const settings = mergeSettings(l.settings, remote.settings);
  const mergedScheduleCustom = mergeScheduleCustom(l.scheduleCustom, remote.schedule_custom, tombstones.scheduleCustom);
  const mergedScheduleDays = mergeScheduleDays(l.scheduleDays, remote.schedule_days, tombstones.scheduleDays);
  const mergedScheduleSettings = mergeScheduleSettings(l.scheduleSettings, remote.schedule_settings);
  tombstones.scheduleCustom = mergedScheduleCustom.deleted;
  tombstones.scheduleDays = mergedScheduleDays.deleted;
  const studyProgress = studySync.mergeStudyProgress(l.studyProgress || {}, remote.study_progress || {});

  const merged = {
    docs, chunks, qa, wrong, fav, stats, journal, feedback, settings, tombstones,
    scheduleCustom: mergedScheduleCustom.items,
    scheduleDays: mergedScheduleDays.days,
    scheduleSettings: mergedScheduleSettings,
    studyProgress: studyProgress,
  };

  // 5) 规范化上传模块
  const records = {
    docs: { docs: docs, deleted: tombstones.docs },
    qa: { items: qa, clearedAt: tombstones.qaClearedAt },
    quiz_wrong: { items: wrong, deleted: tombstones.wrong },
    quiz_fav: { items: fav, deleted: tombstones.fav },
    quiz_stats: stats,
    journal: journal,
    feedback: feedback,
    settings: settings,
  };
  // 实验日程：没有任何数据（也不存在墓碑）时不上传空模块
  if (hasScheduleCustomData(mergedScheduleCustom)) records.schedule_custom = mergedScheduleCustom;
  if (hasScheduleDaysData(mergedScheduleDays)) records.schedule_days = mergedScheduleDays;
  if (hasScheduleSettingsData(mergedScheduleSettings)) records.schedule_settings = mergedScheduleSettings;
  if (studyUploadNeeded(studyProgress, remote.study_progress)) records.study_progress = studyProgress;
  docs.forEach((d) => {
    if (chunks[d.id] && chunks[d.id].length) records['doc:' + d.id] = packChunks(chunks[d.id]);
  });

  // 6) 远端存在但已删除的资料模块 → 需要删除
  const removedDocModules = [];
  Object.keys(remote).forEach((m) => {
    if (m.indexOf('doc:') === 0 && !mergedIds[m.slice(4)]) removedDocModules.push(m);
  });

  return { merged, records, removedDocModules, removedDocs, chunkWrites };
}

// 远端 user_sync 元数据轻量签名（只含 module + updated_at，用于轮询判断云端是否有变化，不拉取大字段）
export function remoteMetaSignature(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && typeof r.module === 'string' && r.module)
    .map((r) => r.module + '@' + String(r.updated_at || ''))
    .sort()
    .join('|');
}

export function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  const aArr = Array.isArray(a);
  const bArr = Array.isArray(b);
  if (aArr !== bArr) return false;
  if (aArr) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) {
    const k = ka[i];
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k])) return false;
  }
  return true;
}

export default {
  KEYS,
  SYNCED_KEYS,
  LIMITS,
  PAIR_ALPHABET,
  generatePairCode,
  CREDS_MODULE,
  CREDS_BLOB_MIN_ITER,
  isCredBlob,
  canonicalSecrets,
  collectSecrets,
  hasSecrets,
  hashSecrets,
  settingsPatchFromSecrets,
  decideCredsAction,
  emptyTombstones,
  normalizeTombstones,
  packChunks,
  unpackChunks,
  sanitizeSettings,
  localKeysOf,
  detectLocalDeletions,
  normalizeScheduleDeleted,
  mergeScheduleDeleted,
  detectLocalIdDeletions,
  currentScheduleCustomIds,
  currentScheduleDayItemIds,
  normalizeScheduleTemplate,
  normalizeScheduleCustom,
  hasScheduleCustomData,
  mergeScheduleCustom,
  normalizeScheduleDayItem,
  normalizeScheduleDays,
  hasScheduleDaysData,
  mergeScheduleDays,
  normalizeScheduleSettings,
  hasScheduleSettingsData,
  mergeScheduleSettings,
  studyUploadNeeded,
  normalizeRemoteRecords,
  mergeAll,
  remoteMetaSignature,
  deepEqual,
};
