// APP 端占位：资料库不上传云端同步（小程序端 utils/cloud-sync.js 依赖 wx.cloud.database）
// requestAutoSync 供移植的 core 模块（study-activity.record / setGoals 等）本地写入后通知 APP 同步服务自动上传
let autoSyncHandler = null;
function ready() { return false; }
function pushDoc() { return Promise.reject(new Error("APP 端未开启云端同步")); }
function setAutoSyncHandler(fn) { autoSyncHandler = typeof fn === 'function' ? fn : null; }
function requestAutoSync() {
  if (!autoSyncHandler) return;
  try { autoSyncHandler(); } catch (e) { /* ignore */ }
}
export default { ready: ready, pushDoc: pushDoc, setAutoSyncHandler: setAutoSyncHandler, requestAutoSync: requestAutoSync };
