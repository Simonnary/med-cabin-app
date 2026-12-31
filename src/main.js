import { createSSRApp } from "vue";
import App from "./App.vue";
import { boot } from "./platform/boot.js";
import { initSync } from "./services/sync.js";

// 先装 wx 兼容层，再把上次落盘的文件读回内存（各页面在 onShow 里 await globalThis.__medBoot）
// 随后初始化账号云同步（恢复登录态、注册自动上传钩子；游客模式下不做任何上传）
globalThis.__medBoot = boot().then(() => initSync());

export function createApp() {
	const app = createSSRApp(App);
	return {
		app,
	};
}
