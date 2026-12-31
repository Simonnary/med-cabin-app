// 运行时 wx 兼容层：让从 miniprogram/utils 移植过来的核心逻辑（使用 wx.* 调用）在 APP（H5 / uni-app App）里直接运行。
import { fsManager, urlOf, exists, writeBytes } from './fs.js';
import { getStorageSync, setStorageSync, removeStorageSync, getStorageInfoSync } from './storage.js';
import { callFunction, downloadStorageObject, fileIDToKey } from './cloud.js';
import store from '../core/utils/store.js';

// H5 本地开发（localhost）时把已知上游域名改写到 vite devServer 代理，绕开浏览器 CORS。
// 打包后的 APP（native WebView）不受 CORS 限制，直接请求上游。
const PROXY_HOSTS = ['api.deepseek.com', 'ark.cn-beijing.volces.com', 'open.bigmodel.cn', 'eutils.ncbi.nlm.nih.gov', 'med-cabin-d4ge2uvfy41e2e806.api.tcloudbasegateway.com'];

function rewriteDevProxy(url) {
  if (typeof window === 'undefined' || !window.location) return url;
  const host = window.location.hostname;
  if (!(host === 'localhost' || host === '127.0.0.1')) return url;
  for (let i = 0; i < PROXY_HOSTS.length; i++) {
    const h = PROXY_HOSTS[i];
    const prefix = 'https://' + h;
    if (url.indexOf(prefix) === 0) return '/__proxy/' + h + url.slice(prefix.length);
  }
  return url;
}

function wxRequest(opts) {
  const o = opts || {};
  const url = rewriteDevProxy(String(o.url || ''));
  uni.request({
    url: url,
    method: o.method || 'GET',
    header: o.header || {},
    data: o.data,
    dataType: o.dataType || 'json',
    responseType: o.responseType || 'text',
    timeout: o.timeout || 60000,
    success: (res) => {
      if (typeof o.success === 'function') {
        o.success({ statusCode: res.statusCode, data: res.data, header: res.header || {} });
      }
    },
    fail: (err) => {
      if (typeof o.fail === 'function') {
        o.fail({ errMsg: (err && err.errMsg) || 'request:fail' });
      }
    },
    complete: () => {
      if (typeof o.complete === 'function') o.complete();
    },
  });
}

function wxShowToast(opts) {
  const o = opts || {};
  uni.showToast({ title: String(o.title || ''), icon: o.icon === 'none' ? 'none' : 'success', duration: o.duration || 1600 });
}

function wxShowModal(opts) {
  const o = opts || {};
  uni.showModal({
    title: o.title || '',
    content: o.content || '',
    showCancel: o.showCancel !== false,
    confirmText: o.confirmText || '确定',
    cancelText: o.cancelText || '取消',
    success: (res) => {
      if (typeof o.success === 'function') o.success({ confirm: !!res.confirm, cancel: !res.confirm });
    },
    fail: () => {
      if (typeof o.fail === 'function') o.fail({});
    },
  });
}

function wxPreviewImage(opts) {
  const o = opts || {};
  const urls = (o.urls || []).map((u) => urlOf(u) || u).filter(Boolean);
  if (!urls.length) return;
  const current = urlOf(o.current) || (urls[0] || '');
  uni.previewImage({ urls: urls, current: current });
}

function hashName(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return ('00000000' + h.toString(16)).slice(-8);
}

function wxCloudDownloadFile(opts) {
  const o = opts || {};
  const key = fileIDToKey(o.fileID);
  const ext = (/\.([A-Za-z0-9]+)$/.exec(key) || [null, 'bin'])[1];
  const dest = '/med/tmp/cloud_' + hashName(key) + '.' + ext;
  if (exists(dest)) {
    if (typeof o.success === 'function') o.success({ tempFilePath: dest });
    return;
  }
  downloadStorageObject(key).then((bytes) => {
    writeBytes(dest, bytes);
    if (typeof o.success === 'function') o.success({ tempFilePath: dest });
  }).catch((e) => {
    if (typeof o.fail === 'function') o.fail({ errMsg: (e && e.message) || 'downloadFile:fail' });
  });
}

export function installWxShim() {
  if (typeof globalThis === 'undefined') return;
  const g = globalThis;
  if (g.wx && g.wx.__medApp) return;

  const wxShim = {
    __medApp: true,
    env: { USER_DATA_PATH: '/med' },
    getFileSystemManager: () => fsManager,
    getStorageSync: getStorageSync,
    setStorageSync: setStorageSync,
    removeStorageSync: removeStorageSync,
    getStorageInfoSync: getStorageInfoSync,
    request: wxRequest,
    showToast: wxShowToast,
    showModal: wxShowModal,
    showLoading: (o) => uni.showLoading({ title: (o && o.title) || '加载中', mask: !!(o && o.mask) }),
    hideLoading: () => uni.hideLoading(),
    previewImage: wxPreviewImage,
    cloud: {
      callFunction(opts) {
        const o = opts || {};
        callFunction(o.name, o.data || {}, { timeout: o.timeout }).then((r) => {
          if (typeof o.success === 'function') o.success({ result: r });
        }).catch((e) => {
          if (typeof o.fail === 'function') o.fail({ errMsg: (e && e.message) || 'cloud.callFunction:fail' });
        });
      },
      downloadFile: wxCloudDownloadFile,
    },
  };

  g.wx = wxShim;

  // 核心模块（cloud-kb / journal-rank / literature-oa）会读 getApp().globalData.cloudReady 判断云端是否就绪。
  // uni-app H5/App 自带的 getApp() 没有 globalData.cloudReady，这里统一补上，并挂上 getSettings/refreshSettings。
  const fallbackApp = {
    globalData: { cloudReady: true, cloudEnv: '' },
    getSettings() { return store.getSettings(); },
    refreshSettings() { return store.getSettings(); },
  };
  const origGetApp = typeof g.getApp === 'function' ? g.getApp : null;
  g.getApp = function () {
    let app = null;
    if (origGetApp) {
      try { app = origGetApp(); } catch (e) { app = null; }
    }
    if (!app) return fallbackApp;
    try {
      if (!app.globalData) app.globalData = {};
      if (!app.globalData.cloudReady) app.globalData.cloudReady = true;
      if (app.globalData.cloudEnv === undefined) app.globalData.cloudEnv = '';
      if (typeof app.getSettings !== 'function') app.getSettings = () => store.getSettings();
      if (typeof app.refreshSettings !== 'function') app.refreshSettings = () => store.getSettings();
      return app;
    } catch (e) {
      return fallbackApp;
    }
  };
}
