// 启动：安装 wx 兼容层（必须在任何 core 模块被调用前执行），再 hydrate 虚拟文件系统。
import { installWxShim } from './wx-shim.js';
import { hydrate } from './fs.js';

let booted = false;

export function boot() {
  if (booted) return Promise.resolve(0);
  booted = true;
  try {
    installWxShim();
  } catch (e) {
    console.error('[boot] installWxShim failed', e);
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
