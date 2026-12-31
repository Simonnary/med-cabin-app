// 虚拟文件系统：同步 API（与 wx.getFileSystemManager 同形）+ 内存索引 + IndexedDB 持久化。
// H5 与 App（WebView）环境都没有微信小程序的 FileSystemManager，这里用内存 Map 提供同步语义，
// 写操作异步落盘到 IndexedDB；启动时 hydrate() 把上次的数据读回内存。
// 文件内容一律以 Uint8Array 存储。

const ROOT = '/med';
const mem = new Map(); // path -> Uint8Array
const dirSet = new Set(['/']);
const blobUrls = new Map(); // path -> blob url（H5 展示用）
let dbPromise = null;
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');

function norm(p) {
  let s = String(p == null ? '' : p).replace(/\\/g, '/');
  if (!s.startsWith('/')) s = '/' + s;
  s = s.replace(/\/+/g, '/');
  if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  return s;
}

function toBytes(data, encoding) {
  if (typeof data === 'string') {
    if (encoding === 'base64') {
      const bin = atob(data);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return enc.encode(data);
  }
  if (data instanceof Uint8Array) return new Uint8Array(data);
  if (data instanceof ArrayBuffer) return new Uint8Array(data.slice(0));
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  return enc.encode(String(data));
}

function toBase64(u8) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + chunk)));
  }
  return btoa(s);
}

function parentOf(p) {
  const i = p.lastIndexOf('/');
  return i <= 0 ? '/' : p.slice(0, i);
}

function addParents(p) {
  let cur = parentOf(p);
  while (cur && cur !== '/') {
    if (dirSet.has(cur)) break;
    dirSet.add(cur);
    cur = parentOf(cur);
  }
}

// ---------- IndexedDB 持久化 ----------
function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open('med_cabin_fs', 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains('files')) req.result.createObjectStore('files');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function withStore(mode, fn) {
  return openDb().then((d) => new Promise((resolve) => {
    if (!d) { resolve(); return; }
    try {
      const t = d.transaction('files', mode);
      fn(t.objectStore('files'));
      t.oncomplete = () => resolve();
      t.onerror = () => resolve();
      t.onabort = () => resolve();
    } catch (e) {
      resolve();
    }
  }));
}

function persistPut(path) {
  const data = mem.get(path);
  if (!data) return;
  withStore('readwrite', (st) => { st.put(data, path); });
}

function persistDel(path) {
  withStore('readwrite', (st) => { st.delete(path); });
}

// 启动时把 IndexedDB 里的文件读回内存；可重复调用
export function hydrate() {
  return openDb().then((d) => new Promise((resolve) => {
    if (!d) { resolve(0); return; }
    let n = 0;
    try {
      const t = d.transaction('files', 'readonly');
      const req = t.objectStore('files').openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) { resolve(n); return; }
        const key = norm(cur.key);
        let val = cur.value;
        if (val instanceof ArrayBuffer) val = new Uint8Array(val);
        if (val && val.buffer) {
          mem.set(key, val instanceof Uint8Array ? val : new Uint8Array(val));
          addParents(key);
          n++;
        }
        cur.continue();
      };
      req.onerror = () => resolve(n);
    } catch (e) {
      resolve(n);
    }
  }));
}

export function resetAll() {
  mem.clear();
  dirSet.clear();
  dirSet.add('/');
  blobUrls.clear();
  return withStore('readwrite', (st) => { st.clear(); });
}

// ---------- 与 wx FileSystemManager 同形的同步 API ----------
function isDir(p) {
  if (dirSet.has(p)) return true;
  for (const k of mem.keys()) {
    if (k.startsWith(p + '/')) return true;
  }
  return false;
}

export function accessSync(path) {
  const p = norm(path);
  if (mem.has(p) || isDir(p)) return;
  throw new Error('accessSync:fail no such file or directory: ' + p);
}

export function mkdirSync(path, recursive) {
  const p = norm(path);
  dirSet.add(p);
  if (recursive) addParents(p);
}

export function readFileSync(path, encoding) {
  const p = norm(path);
  const data = mem.get(p);
  if (!data) throw new Error('readFileSync:fail no such file: ' + p);
  if (encoding === 'utf8' || encoding === 'utf-8') return dec.decode(data);
  if (encoding === 'base64') return toBase64(data);
  if (encoding === 'hex') return Array.from(data, (b) => b.toString(16).padStart(2, '0')).join('');
  return new Uint8Array(data);
}

export function writeFileSync(path, data, encoding) {
  const p = norm(path);
  const bytes = toBytes(data, encoding);
  mem.set(p, bytes);
  addParents(p);
  blobUrls.forEach((url, k) => {
    if (k === p) { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } blobUrls.delete(k); }
  });
  persistPut(p);
}

export function unlinkSync(path) {
  const p = norm(path);
  if (!mem.has(p)) throw new Error('unlinkSync:fail no such file: ' + p);
  mem.delete(p);
  persistDel(p);
}

export function copyFileSync(src, dest) {
  const s = norm(src);
  const d = norm(dest);
  const data = mem.get(s);
  if (!data) throw new Error('copyFileSync:fail no such file: ' + s);
  mem.set(d, new Uint8Array(data));
  addParents(d);
  persistPut(d);
}

export function renameSync(oldPath, newPath) {
  const a = norm(oldPath);
  const b = norm(newPath);
  const data = mem.get(a);
  if (!data) throw new Error('renameSync:fail no such file: ' + a);
  mem.delete(a);
  persistDel(a);
  mem.set(b, data);
  addParents(b);
  persistPut(b);
}

export function readdirSync(dir) {
  const p = norm(dir);
  const out = new Set();
  mem.forEach((v, k) => {
    if (k.startsWith(p === '/' ? '/' : p + '/')) {
      const rest = k.slice(p === '/' ? 1 : p.length + 1);
      out.add(rest.split('/')[0]);
    }
  });
  dirSet.forEach((d) => {
    if (d !== p && d.startsWith(p === '/' ? '/' : p + '/')) {
      const rest = d.slice(p === '/' ? 1 : p.length + 1);
      out.add(rest.split('/')[0]);
    }
  });
  return Array.from(out);
}

export function statSync(path) {
  const p = norm(path);
  if (mem.has(p)) {
    const size = mem.get(p).length;
    return { size: size, isDirectory: () => false, isFile: () => true };
  }
  if (isDir(p)) {
    return { size: 0, isDirectory: () => true, isFile: () => false };
  }
  throw new Error('statSync:fail no such file or directory: ' + p);
}

export function rmdirSync(path, recursive) {
  const p = norm(path);
  if (!recursive) {
    dirSet.delete(p);
    return;
  }
  const prefix = p + '/';
  Array.from(mem.keys()).forEach((k) => {
    if (k.startsWith(prefix)) { mem.delete(k); persistDel(k); }
  });
  Array.from(dirSet).forEach((d) => {
    if (d === p || d.startsWith(prefix)) dirSet.delete(d);
  });
}

export function saveFileSync() {
  // 兼容占位：虚拟文件系统不需要临时文件落盘
  return '';
}

// ---------- APP 端额外工具 ----------
export function writeBytes(path, bytes) {
  writeFileSync(path, bytes || new Uint8Array(0));
  return norm(path);
}

export function readBytes(path) {
  return readFileSync(path);
}

export function exists(path) {
  try { accessSync(path); return true; } catch (e) { return false; }
}

// 把虚拟路径转成 <image> 可展示的 URL。
// H5 用 Blob URL；其它环境（App WebView 也可用 Blob URL）返回 blob url 或原路径兜底。
export function urlOf(path, mime) {
  const p = norm(path);
  if (!p) return '';
  if (p.startsWith('blob:') || p.startsWith('http://') || p.startsWith('https://') || p.startsWith('data:')) return p;
  if (blobUrls.has(p)) return blobUrls.get(p);
  const data = mem.get(p);
  if (!data) return '';
  if (typeof URL !== 'undefined' && typeof Blob !== 'undefined' && URL.createObjectURL) {
    try {
      const type = mime || guessMime(p);
      const url = URL.createObjectURL(new Blob([data], { type: type }));
      blobUrls.set(p, url);
      return url;
    } catch (e) { /* ignore */ }
  }
  return '';
}

function guessMime(p) {
  const s = String(p).toLowerCase();
  if (s.endsWith('.jpg') || s.endsWith('.jpeg')) return 'image/jpeg';
  if (s.endsWith('.png')) return 'image/png';
  if (s.endsWith('.webp')) return 'image/webp';
  if (s.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

export function usage() {
  let bytes = 0;
  mem.forEach((v) => { bytes += v.length; });
  return { files: mem.size, bytes: bytes };
}

export const FS_ROOT = ROOT;

export const fsManager = {
  accessSync: accessSync,
  mkdirSync: mkdirSync,
  readFileSync: readFileSync,
  writeFileSync: writeFileSync,
  unlinkSync: unlinkSync,
  copyFileSync: copyFileSync,
  renameSync: renameSync,
  readdirSync: readdirSync,
  statSync: statSync,
  rmdirSync: rmdirSync,
};
