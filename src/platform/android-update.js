// 安卓端应用内更新（由 MainActivity 注入的 window.medAndroidUpdate 原生桥完成下载与安装）
// 更新清单优先读取 CloudBase 静态托管 updates/desktop/latest.json（androidUrl/androidMirrorUrl/androidSha256/androidSize），
// 读不到时回退 GitHub Releases API；原生端下载 APK 并校验 SHA-256/大小后通过系统安装器覆盖安装。
const CLOUDBASE_MANIFEST_URL = 'https://med-cabin-d4ge2uvfy41e2e806-1584943889.tcloudbaseapp.com/updates/desktop/latest.json';
const GITHUB_LATEST_RELEASE_API = 'https://api.github.com/repos/Simonnary/med-cabin-app/releases/latest';
const CLOUDBASE_ANDROID_BASE = 'https://med-cabin-d4ge2uvfy41e2e806-1584943889.tcloudbaseapp.com/updates/android/';
const GITHUB_RELEASE_DOWNLOAD_BASE = 'https://github.com/Simonnary/med-cabin-app/releases/download/';
const ANDROID_ASSET_PREFIX = 'med-cabin-android-v';

export function getBridge() {
  try {
    if (typeof window !== 'undefined' && window.medAndroidUpdate && typeof window.medAndroidUpdate.downloadAndInstall === 'function') {
      return window.medAndroidUpdate;
    }
  } catch (e) { /* ignore */ }
  return null;
}

export function isAvailable() { return !!getBridge(); }

export function getVersionInfo() {
  const b = getBridge();
  if (!b) return { version: '', versionCode: 0 };
  try {
    return {
      version: String(b.getVersionName ? b.getVersionName() : ''),
      versionCode: Number(b.getVersionCode ? b.getVersionCode() : 0) || 0,
    };
  } catch (e) {
    return { version: '', versionCode: 0 };
  }
}

export function parseVersion(v) {
  const m = String(v == null ? '' : v).trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) throw new Error('版本号格式不正确：' + (pa ? b : a));
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

function normalizeVersion(v) {
  const p = parseVersion(v);
  return p ? p.join('.') : '';
}

function isHttpUrl(u) { return /^https?:\/\//i.test(String(u || '')); }

// CloudBase 静态托管清单默认 Cache-Control: max-age=300，WebView 会缓存旧版本 5 分钟；加时间戳强制取最新清单
export function withCacheBust(url) {
  const s = String(url || '');
  if (!/tcloudbaseapp\.com/i.test(s)) return s;
  return s + (s.indexOf('?') >= 0 ? '&' : '?') + '_t=' + Date.now();
}

// 统一两种更新来源：
// ① CloudBase latest.json：{ version, androidUrl?, androidMirrorUrl?, androidSha256?, androidSize?, notes? }
// ② GitHub Releases API：{ tag_name, assets:[{ name, browser_download_url, size, digest? }], body, html_url }
export function normalizeManifest(raw) {
  let data = raw;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch (e) { throw new Error('更新清单不是合法 JSON'); }
  }
  if (!data || typeof data !== 'object') throw new Error('更新清单格式不正确');
  if (data.tag_name || Array.isArray(data.assets)) {
    const version = normalizeVersion(data.tag_name || data.name);
    if (!version) throw new Error('发布信息缺少版本号');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    let asset = assets.find((a) => a && a.name === ANDROID_ASSET_PREFIX + version + '.apk');
    if (!asset) asset = assets.find((a) => a && typeof a.name === 'string' && a.name.indexOf(ANDROID_ASSET_PREFIX) === 0 && /\.apk$/i.test(a.name));
    if (!asset || !isHttpUrl(asset.browser_download_url)) throw new Error('该版本未提供 Android 安装包');
    let sha256 = '';
    const digest = String(asset.digest || '').toLowerCase();
    if (/^sha256:[0-9a-f]{64}$/.test(digest)) sha256 = digest.slice(7);
    return {
      version: version,
      urls: [asset.browser_download_url],
      sha256: sha256,
      size: Number(asset.size) || 0,
      notes: String(data.body || '').trim(),
      htmlUrl: data.html_url || '',
    };
  }
  const version = normalizeVersion(data.version);
  if (!version) throw new Error('更新清单缺少正确版本号');
  const urls = [];
  const add = (u) => {
    const s = String(u || '');
    if (isHttpUrl(s) && urls.indexOf(s) < 0) urls.push(s);
  };
  add(data.androidUrl);
  add(data.androidMirrorUrl);
  if (!urls.length) {
    add(CLOUDBASE_ANDROID_BASE + 'med-cabin-android-v' + version + '.apk');
    add(GITHUB_RELEASE_DOWNLOAD_BASE + 'v' + version + '/med-cabin-android-v' + version + '.apk');
  }
  if (!urls.length) throw new Error('更新清单缺少 Android 下载地址');
  const sha256 = String(data.androidSha256 || '').toLowerCase();
  return {
    version: version,
    urls: urls,
    sha256: /^[0-9a-f]{64}$/.test(sha256) ? sha256 : '',
    size: Number(data.androidSize) || 0,
    notes: String(data.notes || '').trim(),
    htmlUrl: data.htmlUrl || '',
  };
}

function requestJson(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    uni.request({
      url: url,
      method: 'GET',
      timeout: timeoutMs || 12000,
      header: { Accept: 'application/json' },
      success: (res) => {
        const sc = res.statusCode || 0;
        if (sc < 200 || sc >= 300) { reject(new Error('请求失败 HTTP ' + sc)); return; }
        let d = res.data;
        if (typeof d === 'string') {
          try { d = JSON.parse(d); } catch (e) { reject(new Error('更新清单不是合法 JSON')); return; }
        }
        resolve(d);
      },
      fail: (err) => reject(new Error('网络请求失败：' + ((err && err.errMsg) || '请检查网络'))),
    });
  });
}

export async function checkForUpdate(opts) {
  const o = opts || {};
  const current = normalizeVersion(o.currentVersion || getVersionInfo().version);
  if (!current) throw new Error('当前版本号无效');
  const manifestUrls = o.urls ? (Array.isArray(o.urls) ? o.urls : [o.urls]) : [CLOUDBASE_MANIFEST_URL, GITHUB_LATEST_RELEASE_API];
  let lastErr = null;
  for (let i = 0; i < manifestUrls.length; i++) {
    try {
      const raw = await requestJson(withCacheBust(manifestUrls[i]), o.timeoutMs || 12000);
      const m = normalizeManifest(raw);
      return {
        ok: true,
        current: current,
        latest: m.version,
        available: compareVersions(m.version, current) > 0,
        notes: m.notes,
        size: m.size,
        sha256: m.sha256,
        urls: m.urls,
        htmlUrl: m.htmlUrl,
        source: manifestUrls[i],
      };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('检查更新失败');
}

// 调起原生下载并安装；onEvent 接收 start/progress/verifying/installing/need-permission/done/error 事件
export function downloadAndInstall(info, onEvent) {
  const b = getBridge();
  if (!b) return Promise.reject(new Error('当前环境不支持应用内更新'));
  const urls = (info && Array.isArray(info.urls) ? info.urls : []).filter(isHttpUrl);
  if (!urls.length) return Promise.reject(new Error('更新清单缺少下载地址'));
  const ver = normalizeVersion(info.latest) || 'update';
  const fileName = 'med-cabin-android-v' + ver + '.apk';
  return new Promise((resolve, reject) => {
    let settled = false;
    const handler = (evt) => {
      try { if (onEvent) onEvent(evt || {}); } catch (e) { /* ignore */ }
      if (!evt || settled) return;
      if (evt.type === 'done' || evt.type === 'need-permission') {
        settled = true;
        try { window.__medAndroidUpdateEvent = null; } catch (e) { /* ignore */ }
        resolve(evt);
      } else if (evt.type === 'error') {
        settled = true;
        try { window.__medAndroidUpdateEvent = null; } catch (e) { /* ignore */ }
        reject(new Error(evt.message || '更新失败'));
      }
    };
    try { window.__medAndroidUpdateEvent = handler; } catch (e) {
      reject(new Error('当前环境不支持应用内更新'));
      return;
    }
    try {
      b.downloadAndInstall(String(urls[0]), String(urls[1] || ''), String(info.sha256 || ''), String(info.size || 0), fileName);
    } catch (e) {
      try { window.__medAndroidUpdateEvent = null; } catch (e2) { /* ignore */ }
      reject(e);
    }
  });
}

export default {
  CLOUDBASE_MANIFEST_URL,
  GITHUB_LATEST_RELEASE_API,
  isAvailable,
  getBridge,
  getVersionInfo,
  parseVersion,
  compareVersions,
  normalizeManifest,
  withCacheBust,
  checkForUpdate,
  downloadAndInstall,
};
