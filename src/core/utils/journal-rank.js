
// 调用云函数 medImport 的 journalRank action，批量查询期刊中科院分区与 JCR 影响因子。
// 用户可在「我的 → 设置 → AI 模型设置 → 文献期刊指标」填写自己的 EasyScholar SecretKey：
// Key 保存在本机存储 med_easyscholar_key_v1（不打印；开启「API 配置加密同步」后仅以 AES-256-GCM 密文随配置上传），
// 查询时随云函数请求经 HTTPS 传给 medImport，优先于服务端共享 Key 使用。

const STORAGE_KEY = 'med_easyscholar_key_v1';
const SECRET_KEY_RE = /^[A-Za-z0-9._-]{8,128}$/;

function cleanNames(journals) {
  const out = [];
  const seen = {};
  const list = Array.isArray(journals) ? journals : [];
  for (let i = 0; i < list.length && out.length < 15; i++) {
    const name = String(list[i] || '').replace(/\s+/g, ' ').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(name);
  }
  return out;
}

function isValidSecretKey(key) {
  return SECRET_KEY_RE.test(String(key || '').trim());
}

function maskKey(key) {
  const k = String(key || '').trim();
  if (!k) return '';
  if (k.length <= 10) return '****';
  return k.slice(0, 3) + '****' + k.slice(-4);
}

function getCustomKey() {
  try {
    return String(wx.getStorageSync(STORAGE_KEY) || '').trim();
  } catch (err) {
    return '';
  }
}

function saveCustomKey(key) {
  const clean = String(key || '').trim();
  if (!clean) {
    const err = new Error('请先填写 EasyScholar SecretKey');
    err.code = 'EASYSCHOLAR_BAD_KEY';
    throw err;
  }
  if (!isValidSecretKey(clean)) {
    const err = new Error('EasyScholar SecretKey 格式不正确，请确认复制完整（不含空格）');
    err.code = 'EASYSCHOLAR_BAD_KEY';
    throw err;
  }
  try {
    wx.setStorageSync(STORAGE_KEY, clean);
  } catch (err) {
    const e = new Error('本地保存失败，请检查小程序存储空间');
    e.code = 'LOCAL_STORAGE_FAILED';
    throw e;
  }
  return clean;
}

function clearCustomKey() {
  try {
    wx.removeStorageSync(STORAGE_KEY);
  } catch (err) { /* 忽略清理失败 */ }
}

function getCustomKeyState() {
  const key = getCustomKey();
  return { hasCustom: !!key, masked: maskKey(key) };
}

function lookupRanks(journals, opts) {
  const names = cleanNames(journals);
  if (!names.length) return Promise.resolve({ ok: true, results: [] });
  const options = opts || {};
  const isTest = !!options.test;
  const explicitKey = options.secretKey !== undefined;
  const customKey = explicitKey ? String(options.secretKey || '').trim() : getCustomKey();
  if (customKey && !isValidSecretKey(customKey)) {
    const err = new Error('EasyScholar SecretKey 格式不正确，请确认复制完整（不含空格）');
    err.code = 'EASYSCHOLAR_BAD_KEY';
    return Promise.reject(err);
  }
  if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') {
    return Promise.reject(new Error('当前环境不支持云函数，无法查询期刊分区与影响因子'));
  }
  const app = typeof getApp === 'function' ? getApp() : null;
  const cloudReady = app && app.globalData ? app.globalData.cloudReady : true;
  if (app && app.globalData && cloudReady === false) {
    return Promise.reject(new Error('云开发尚未初始化，无法查询期刊分区与影响因子'));
  }
  const data = { action: 'journalRank', journals: names };
  if (customKey) data.secretKey = customKey;
  if (isTest) data.test = true;
  return new Promise(function (resolve, reject) {
    wx.cloud.callFunction({
      name: 'medImport',
      data: data,
      success: function (res) {
        const r = res && res.result;
        if (r && r.ok && Array.isArray(r.results)) {
          resolve({
            ok: true,
            results: r.results,
            keySource: r.keySource || (customKey ? 'user' : 'server'),
            test: !!r.test,
          });
        } else {
          const err = new Error((r && r.error) || '期刊分区与影响因子查询失败');
          err.code = r && r.code;
          reject(err);
        }
      },
      fail: function (err) {
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('FunctionName') >= 0 || msg.indexOf('not found') >= 0) {
          reject(new Error('云函数 medImport 尚未部署 journalRank 接口，请先部署云函数'));
        } else if (msg.indexOf('timeout') >= 0) {
          reject(new Error('期刊指标查询超时，请稍后点击「刷新最新」重试'));
        } else {
          reject(new Error('期刊指标查询失败：' + (msg || '请检查网络后重试')));
        }
      },
    });
  });
}

export default {
  STORAGE_KEY: STORAGE_KEY,
  cleanNames: cleanNames,
  isValidSecretKey: isValidSecretKey,
  maskKey: maskKey,
  getCustomKey: getCustomKey,
  saveCustomKey: saveCustomKey,
  clearCustomKey: clearCustomKey,
  getCustomKeyState: getCustomKeyState,
  lookupRanks: lookupRanks,
};
