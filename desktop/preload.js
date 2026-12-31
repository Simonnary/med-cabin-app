// 预加载脚本：只向页面暴露桌面端更新桥（contextIsolation + sandbox 下通过 contextBridge 安全传递）
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('medDesktopUpdate', {
  isDesktop: true,
  getVersion: () => ipcRenderer.invoke('med-update:version'),
  check: () => ipcRenderer.invoke('med-update:check'),
  install: () => ipcRenderer.invoke('med-update:install'),
});
