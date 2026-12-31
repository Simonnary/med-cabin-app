// 本地键值存储（同步）：对应小程序的 wx.getStorageSync / setStorageSync。
// H5 与 App WebView 都提供 localStorage；不可用时退化为内存 Map（仅本次会话有效）。

const PREFIX = 'medwx:';
const memory = new Map();
let lsOk = null;
let changeHook = null;

// 账号云同步服务注册的本地写入回调：同步范围内的键变化后触发自动上传（写入合并结果时会临时抑制）
export function setStorageChangeHook(fn) {
  changeHook = typeof fn === 'function' ? fn : null;
}

function fireChange(key) {
  if (!changeHook) return;
  try { changeHook(key); } catch (e) { /* ignore */ }
}

function hasLocalStorage() {
  if (lsOk !== null) return lsOk;
  try {
    const k = PREFIX + '__probe__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    lsOk = true;
  } catch (e) {
    lsOk = false;
  }
  return lsOk;
}

export function getStorageSync(key) {
  const k = PREFIX + key;
  if (hasLocalStorage()) {
    const raw = window.localStorage.getItem(k);
    if (raw === null || raw === undefined) return '';
    try { return JSON.parse(raw); } catch (e) { return raw; }
  }
  return memory.has(k) ? memory.get(k) : '';
}

export function setStorageSync(key, value) {
  const k = PREFIX + key;
  const raw = JSON.stringify(value === undefined ? null : value);
  if (hasLocalStorage()) {
    window.localStorage.setItem(k, raw);
  } else {
    memory.set(k, value);
  }
  fireChange(key);
}

export function removeStorageSync(key) {
  const k = PREFIX + key;
  if (hasLocalStorage()) {
    window.localStorage.removeItem(k);
  } else {
    memory.delete(k);
  }
  fireChange(key);
}

export function getStorageInfoSync() {
  let keys = [];
  let size = 0;
  if (hasLocalStorage()) {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.indexOf(PREFIX) === 0) {
        keys.push(k.slice(PREFIX.length));
        size += (window.localStorage.getItem(k) || '').length;
      }
    }
  } else {
    memory.forEach((v, k) => keys.push(k.slice(PREFIX.length)));
  }
  return { keys: keys, currentSize: Math.ceil(size / 1024), limitSize: 10240 };
}
