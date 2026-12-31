import { createSSRApp } from "vue";
import App from "./App.vue";
import { boot } from "./platform/boot.js";

// 先装 wx 兼容层，再把上次落盘的文件读回内存（各页面在 onShow 里 await globalThis.__medBoot）
globalThis.__medBoot = boot();

export function createApp() {
	const app = createSSRApp(App);
	return {
		app,
	};
}
