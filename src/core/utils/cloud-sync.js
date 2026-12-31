// APP 端占位：资料库不上传云端同步（小程序端 utils/cloud-sync.js 依赖 wx.cloud.database）
function ready() { return false; }
function pushDoc() { return Promise.reject(new Error("APP 端未开启云端同步")); }
export default { ready: ready, pushDoc: pushDoc };
