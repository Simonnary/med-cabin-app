// 账号云同步的纯逻辑（不依赖 CloudBase SDK / 网络，方便离线单测）
// 同步范围：我的资料库（元数据 + 解析文字片段）、问答历史、刷题错题/收藏/战绩、每日笔记、问答反馈、非敏感设置。
// 不同步：API Key、代理口令、EasyScholar Key 等密钥；资料原文件（PDF/图片）与页图缓存。
import fflate from '../core/utils/vendor/fflate.js';

export const KEYS = {
  docs: 'med_docs_v1',
  qa: 'med_qa_v1',
  wrong: 'med_quiz_wrong_v1',
  fav: 'med_quiz_fav_v1',
  stats: 'med_quiz_stats_v1',
  journal: 'med_journal_v1',
  feedback: 'med_feedback_v1',
  settings: 'med_settings_v1',
  tombstones: 'med_sync_tombstones_v1',
  state: 'med_sync_state_v1',
};

// 这些键变化时触发自动上传（墓碑/同步状态键不触发，避免循环）
export const SYNCED_KEYS = [
  KEYS.docs, KEYS.qa, KEYS.wrong, KEYS.fav, KEYS.stats, KEYS.journal, KEYS.feedback, KEYS.settings,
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
  return { docs: {}, wrong: {}, fav: {}, qaClearedAt: 0 };
}

export function normalizeTombstones(t) {
  const src = t && typeof t === 'object' ? t : {};
  return {
    docs: Object.assign({}, src.docs || {}),
    wrong: Object.assign({}, src.wrong || {}),
    fav: Object.assign({}, src.fav || {}),
    qaClearedAt: Number(src.qaClearedAt) || 0,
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

// 远端表记录（module -> data）→ 纯对象（过滤非法）
export function normalizeRemoteRecords(rows) {
  const out = {};
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    if (row && typeof row.module === 'string' && row.module) out[row.module] = row.data;
  });
  return out;
}

// 合并本地数据与云端模块记录：
// local: { docs:[meta], chunks:{[id]:chunks}, qa, wrong, fav, stats, journal, feedback, settings, tombstones }
// remoteRecords: { docs:{docs,deleted}, 'doc:<id>': packed, qa:{items,clearedAt}, quiz_wrong:{items,deleted}, quiz_fav:{items,deleted}, quiz_stats, journal, feedback, settings }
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

  const merged = { docs, chunks, qa, wrong, fav, stats, journal, feedback, settings, tombstones };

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
  normalizeRemoteRecords,
  mergeAll,
  deepEqual,
};
