// 通用格式化工具
function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}

function formatDate(ts, withTime) {
  const d = new Date(ts || Date.now());
  const date = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  if (!withTime) return date;
  return date + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function formatRelative(ts) {
  const d = new Date(ts || Date.now());
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
  if (sameDay) return '今天 ' + hm;
  const y = new Date(now.getTime() - 86400000);
  if (d.getFullYear() === y.getFullYear() && d.getMonth() === y.getMonth() && d.getDate() === y.getDate()) {
    return '昨天 ' + hm;
  }
  if (d.getFullYear() === now.getFullYear()) return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + hm;
  return formatDate(ts, false);
}

function uid(prefix) {
  const rand = Math.floor(Math.random() * 1e6).toString(36);
  return (prefix || 'id') + '_' + Date.now().toString(36) + rand;
}

function extOf(name) {
  const s = String(name || '').toLowerCase();
  const i = s.lastIndexOf('.');
  return i >= 0 ? s.slice(i + 1) : '';
}

function kindOf(ext) {
  const e = String(ext || '').toLowerCase();
  if (e === 'pdf') return 'pdf';
  if (e === 'docx') return 'docx';
  if (e === 'doc') return 'doc';
  if (e === 'txt' || e === 'md' || e === 'markdown') return 'txt';
  if (e === 'png' || e === 'jpg' || e === 'jpeg' || e === 'webp' || e === 'bmp' || e === 'heic') return 'image';
  return 'unknown';
}

function kindLabel(kind) {
  const map = { pdf: 'PDF', docx: 'Word', doc: 'Word', txt: '文本', image: '图片', unknown: '文件' };
  return map[kind] || '文件';
}

function truncate(str, max) {
  const s = String(str || '');
  if (s.length <= max) return s;
  return s.slice(0, max) + '…';
}

export default {
  pad,
  formatSize,
  formatDate,
  formatRelative,
  uid,
  extOf,
  kindOf,
  kindLabel,
  truncate,
};
