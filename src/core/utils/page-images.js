import __mod0_files from './files.js';

// 原文件页图：为问答引用提供「原文件对应页」的直接截图。
// 来源只有两类：
//   1) 用户直接上传的图片资料（doc.kind === 'image'）→ 原图本身；
//   2) 由原始 PDF 预先渲染的整页图（.tools/pdf-pages.py 生成并上传云存储）→ 原 PDF 页面直接截图。
// 注意：这里绝不把转换后的 .md 文本用 Canvas 重绘成「原文截图」。
const files = __mod0_files;

// 当前云开发环境（med-cabin）默认页图根路径。
// 云端 fileID 形如 cloud://<env>.<bucket>/default/pages/<pageSet>/p<N>.jpg。
const DEFAULT_CLOUD_ROOT = 'cloud://med-cabin-d4ge2uvfy41e2e806.6d65-med-cabin-d4ge2uvfy41e2e806-1584943889/default/pages/';

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return ('00000000' + h.toString(16)).slice(-8);
}

// 直接导入的原始 PDF 没有 pageSet 元数据时，用「文件名 + 字节数」生成稳定页图集名。
// 与 .tools/pdf-import.js 的默认页图集算法保持一致，便于导入原 PDF 后直接关联到自动上传的原页图。
function autoSetForPdf(name, size) {
  const base = String(name || '').trim();
  return 'pdf-' + fnv1a(base + '|' + String(size || 0));
}

// 兼容已导入资料：早期通过 pdf-to-md 生成的 .md 没有写入 pageSet 元数据，
// 但文件名可判断归属；后续新增资料优先读取 `<!-- PAGE_IMAGE_SET:key -->` 写入的 doc.pageSet。
function legacySetOf(doc) {
  if (!doc) return '';
  const name = String(doc.name || '');
  // 只对保留原书页码锚点的 .md 分册生效（docx / 普通 txt / 直接上传的 pdf 不猜）
  if (doc.kind !== 'txt' || String(doc.ext || '').toLowerCase() !== 'md') return '';
  if (name.indexOf('内科学') === 0) return 'neike-10e';
  if (name.indexOf('神经系统体格检查评分标准') >= 0) return 'neuro-criteria';
  return '';
}

function pageSetOf(doc) {
  if (!doc) return '';
  if (doc.pageSet) return String(doc.pageSet);
  const legacy = legacySetOf(doc);
  if (legacy) return legacy;
  if (doc.kind === 'pdf' && doc.name) return autoSetForPdf(doc.name, doc.size || 0);
  return '';
}

function normalizeBase(base) {
  const s = String(base || '');
  return s ? (s.charAt(s.length - 1) === '/' ? s : s + '/') : '';
}

// 云存储 fileID 前缀：cloud://<env>.<bucket>/default/pages/<pageSet>/
function cloudBaseOf(doc, set) {
  if (!doc) return '';
  if (doc.pageBase) return normalizeBase(doc.pageBase);
  if (!set) return '';
  const cp = String(doc.cloudPath || '');
  const m = /^(cloud:\/\/[^/]+)\//.exec(cp);
  if (m) return m[1] + '/default/pages/' + set + '/';
  // 新导入 .md / PDF 在首次云同步前没有 cloudPath，优先按当前环境默认页图根路径解析
  return DEFAULT_CLOUD_ROOT + set + '/';
}

function localPage(set, page) {
  if (!set || !page) return '';
  const p = files.pagePath(set, page);
  return files.fileExists(p) ? p : '';
}

const pendingDownloads = {};

// 返回可直接给 <image> 使用的本地路径；没有原文件页图时返回空字符串。
function resolve(doc, page) {
  if (!doc) return Promise.resolve('');
  if (doc.kind === 'image' && doc.path) return Promise.resolve(doc.path);
  const set = pageSetOf(doc);
  const p = parseInt(page, 10);
  if (!set || !(p > 0)) return Promise.resolve('');

  const hit = localPage(set, p);
  if (hit) return Promise.resolve(hit);

  const base = cloudBaseOf(doc, set);
  if (!base || typeof wx === 'undefined' || !wx.cloud || typeof wx.cloud.downloadFile !== 'function') {
    return Promise.resolve('');
  }
  const key = set + ':' + p;
  if (pendingDownloads[key]) return pendingDownloads[key];

  pendingDownloads[key] = new Promise(function (resolveDownload) {
    wx.cloud.downloadFile({
      fileID: base + 'p' + p + '.jpg',
      success: function (res) {
        const tmp = res && res.tempFilePath;
        if (!tmp) { resolveDownload(''); return; }
        try {
          resolveDownload(files.savePageImage(tmp, set, p) || tmp);
        } catch (e) {
          resolveDownload(tmp);
        }
      },
      fail: function () { resolveDownload(''); },
    });
  }).then(function (path) {
    delete pendingDownloads[key];
    return path;
  });
  return pendingDownloads[key];
}

export default {
  DEFAULT_CLOUD_ROOT,
  autoSetForPdf,
  pageSetOf,
  cloudBaseOf,
  localPage,
  resolve,
};