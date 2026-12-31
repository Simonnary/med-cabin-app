// APP 端（H5 / 桌面 Electron / 安卓 WebView）环境适配：
// 小程序里的「腾讯云 CloudBase（成长计划）」依赖微信基础库 wx.cloud.extend.AI（只有微信小程序里有），
// APP 端不可用；「云端代理 medAi」可通过云开发 HTTP 网关调用，但需要携带代理口令
// （settings.proxyToken，关注公众号并发送「小程序API」获取）。
// APP 端 AI 支持两种用法：用户自备 API Key 直连，或开启云端代理并填写代理口令。
import store from '../core/utils/store.js';

// 仅微信小程序可用的服务商 id
export const WECHAT_ONLY_PROVIDERS = ['cloudbase'];

// 当前环境是否真的具备微信云开发 AI 能力（APP 端恒为 false）
export function hasWechatCloudAI() {
  return typeof wx !== 'undefined' && !!(wx && wx.cloud && wx.cloud.extend && wx.cloud.extend.AI);
}

// APP 端可选的服务商列表（过滤掉仅小程序可用的成长计划）
export function appProviders(all) {
  const list = all || [];
  return list.filter((p) => p && WECHAT_ONLY_PROVIDERS.indexOf(p.id) < 0);
}

// 启动时把旧版本 / 误选的配置改回 APP 端可用的形态：
//   provider=cloudbase → ark（模型换成 doubao-seed-evolving）；用户已填的 Key 原样保留；
//   cloudProxy 只有同时填了代理口令（proxyToken）才保留，旧版不带口令的 cloudProxy 自动关闭。
// 返回是否真的做了迁移。
export function normalizeAppSettings() {
  if (hasWechatCloudAI()) return false;
  try {
    const s = store.getSettings();
    const patch = {};
    if (WECHAT_ONLY_PROVIDERS.indexOf(s.provider) >= 0) {
      patch.provider = 'ark';
      patch.model = 'doubao-seed-evolving';
    }
    if (s.cloudProxy && !String(s.proxyToken || '').trim()) patch.cloudProxy = false;
    if (!Object.keys(patch).length) return false;
    store.saveSettings(patch);
    return true;
  } catch (e) {
    return false;
  }
}

export default { WECHAT_ONLY_PROVIDERS: WECHAT_ONLY_PROVIDERS, hasWechatCloudAI: hasWechatCloudAI, appProviders: appProviders, normalizeAppSettings: normalizeAppSettings };
