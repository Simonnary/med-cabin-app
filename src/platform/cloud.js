// CloudBase HTTP API 客户端（APP 端不依赖微信登录态 / wx.cloud SDK）
// 文档：https://docs.cloudbase.net/http-api-cloudbase/intro
//   POST {gateway}/v1/functions/{name}         body = 云函数 event，返回云函数结果
//   GET  {gateway}/v1/storages/object/{bucket}/{key}  下载云存储对象（原页图等）
// 二者都需要 Authorization: Bearer <Publishable Key / AccessToken / API Key>。
import { getStorageSync, setStorageSync } from './storage.js';

const CFG_KEY = 'med_app_cloud_v1';
export const DEFAULT_ENV = 'med-cabin-d4ge2uvfy41e2e806';
export const DEFAULT_GATEWAY = 'https://' + DEFAULT_ENV + '.api.tcloudbasegateway.com';
export const DEFAULT_BUCKET = 'default';
// 网页 / APP 端默认的云端接入密钥：CloudBase 的 Publishable Key（匿名角色 anon，设计上允许放进客户端）。
// 构建时通过环境变量 VITE_MED_CLOUDBASE_KEY 注入（写入不提交的 .env.production.local），源码与仓库里不保存密钥；
// 它只够调用网关白名单里的 medImport（只读接口）和读取共享页图，不是管理密钥；用户在「设置 → 云端接入」里填的密钥会覆盖它。
const ENV_KEY = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_MED_CLOUDBASE_KEY) ? String(import.meta.env.VITE_MED_CLOUDBASE_KEY).trim() : "";
export const DEFAULT_PUBLISHABLE_KEY = ENV_KEY;

export function getCloudConfig() {
  let saved = {};
  try {
    const v = getStorageSync(CFG_KEY);
    if (v && typeof v === 'object') saved = v;
  } catch (e) { /* ignore */ }
  return {
    envId: saved.envId || DEFAULT_ENV,
    gateway: String(saved.gateway || '').trim() || ('https://' + (saved.envId || DEFAULT_ENV) + '.api.tcloudbasegateway.com'),
    apiKey: String(saved.apiKey || '').trim() || DEFAULT_PUBLISHABLE_KEY,
  };
}

export function setCloudConfig(patch) {
  const cur = getCloudConfig();
  const next = Object.assign({}, cur, patch || {});
  setStorageSync(CFG_KEY, next);
  return next;
}

export function cloudConfigured() {
  return !!getCloudConfig().apiKey;
}

function gatewayError(statusCode, data) {
  const body = data && typeof data === 'object' ? data : {};
  const code = body.code || body.errorCode || '';
  const msg = body.message || body.errorMsg || body.error || '';
  if (statusCode === 403 || code === 'ACCESS_DENIED') {
    const e = new Error('云端拒绝访问（ACCESS_DENIED）：当前云环境尚未允许匿名用户调用云函数。请检查 CloudBase 网关的匿名访问策略；如为自行构建、未内置密钥的版本，也可在「设置 → 云端接入」填写 AccessToken / API Key。');
    e.code = 'ACCESS_DENIED';
    return e;
  }
  if (statusCode === 401) {
    const e = new Error('云端访问密钥无效或已过期（401）。如为自行构建、未内置密钥的版本，请在「设置 → 云端接入」更新密钥。');
    e.code = 'UNAUTHORIZED';
    return e;
  }
  const e = new Error('云端接口返回 ' + statusCode + (msg ? '：' + msg : (code ? '：' + code : '')));
  e.code = code || String(statusCode);
  return e;
}

function unwrap(data) {
  if (data && typeof data === 'object') {
    if (data.ok !== undefined) return data;
    if (data.result !== undefined) return data.result;
    if (data.data && typeof data.data === 'object' && data.data.ok !== undefined) return data.data;
  }
  return data;
}

export function callFunction(name, event, opts) {
  const cfg = getCloudConfig();
  const o = opts || {};
  const timeout = o.timeout || 60000;
  if (!cfg.apiKey) {
    return Promise.reject(new Error('尚未配置云端访问密钥：当前版本没有内置密钥，请到「设置 → 云端接入」填写 Publishable Key / AccessToken，或在构建时通过 VITE_MED_CLOUDBASE_KEY 注入。'));
  }
  return new Promise((resolve, reject) => {
    uni.request({
      url: cfg.gateway + '/v1/functions/' + name,
      method: 'POST',
      timeout: timeout,
      header: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + cfg.apiKey,
      },
      data: event || {},
      success: (res) => {
        const sc = res.statusCode;
        if (sc >= 200 && sc < 300) {
          resolve(unwrap(res.data));
        } else {
          reject(gatewayError(sc, res.data));
        }
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        reject(new Error('云端请求失败：' + (msg || '请检查网络')));
      },
    });
  });
}

// cloud://<env>.<bucket>/<key> -> <key>
// 小程序端 fileID 常写成 cloud://<env>.<bucket>/default/pages/...（default 是桶名，同时出现在路径头部），
// 而 HTTP 网关下载接口的路径是 /v1/storages/object/{bucket}/{key}，桶名已单独占一段，这里要把开头的 default/ 去掉。
export function fileIDToKey(fileID) {
  const s = String(fileID || '');
  const m = /^cloud:\/\/[^/]+\/(.+)$/.exec(s);
  let key = m ? m[1] : s.replace(/^\/+/, '');
  if (key.indexOf(DEFAULT_BUCKET + '/') === 0) key = key.slice(DEFAULT_BUCKET.length + 1);
  return key;
}

export function storageObjectUrl(key) {
  const cfg = getCloudConfig();
  return cfg.gateway + '/v1/storages/object/' + DEFAULT_BUCKET + '/' + String(key || '').replace(/^\/+/, '');
}

export function downloadStorageObject(key) {
  const cfg = getCloudConfig();
  if (!cfg.apiKey) {
    return Promise.reject(new Error('尚未配置云端访问密钥'));
  }
  return new Promise((resolve, reject) => {
    uni.request({
      url: storageObjectUrl(key),
      method: 'GET',
      timeout: 60000,
      responseType: 'arraybuffer',
      header: { Authorization: 'Bearer ' + cfg.apiKey },
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(new Uint8Array(res.data));
        } else {
          reject(gatewayError(res.statusCode, res.data instanceof ArrayBuffer ? null : res.data));
        }
      },
      fail: (err) => reject(new Error('下载失败：' + ((err && err.errMsg) || '网络错误'))),
    });
  });
}
