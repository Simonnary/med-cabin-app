// 启动：安装 wx 兼容层（必须在任何 core 模块被调用前执行），再 hydrate 虚拟文件系统。
import { installWxShim } from './wx-shim.js';
import { hydrate } from './fs.js';
import { normalizeAppSettings } from './app-env.js';

let booted = false;

export function boot() {
  if (booted) return Promise.resolve(0);
  booted = true;
  try {
    installWxShim();
  } catch (e) {
    console.error('[boot] installWxShim failed', e);
  }
  try {
    // 把旧版本存下的「成长计划 / 已下线云端代理」设置迁移为 APP 端可用的直连形态并清理旧代理字段
    normalizeAppSettings();
  } catch (e) {
    console.error('[boot] normalizeAppSettings failed', e);
  }
  return hydrate().catch((e) => {
    console.error('[boot] hydrate failed', e);
    return 0;
  });
}

export function ensureBooted() {
  if (globalThis.__medBoot) return globalThis.__medBoot;
  return boot();
}
