// 资料库服务：文件选择、解析入库（沿用小程序端 parser/chunkPages 流程）、删除
import files from '../core/utils/files.js';
import parser from '../core/utils/parser.js';
import store from '../core/utils/store.js';
import format from '../core/utils/format.js';
import pageImages from '../core/utils/page-images.js';
import llm from '../core/utils/llm.js';
import { writeBytes } from '../platform/fs.js';

const MAX_SIZE = 100 * 1024 * 1024; // 单文件 100MB（仅受浏览器/内存约束）
const MAX_CHUNKS = 4000;
const MAX_OCR_SIZE = 4 * 1024 * 1024;

function mimeOf(ext) {
  const e = String(ext || '').toLowerCase();
  if (e === 'png') return 'image/png';
  if (e === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function readBytesFromPath(path) {
  if (typeof fetch === 'function') {
    return fetch(path).then((r) => r.arrayBuffer()).then((buf) => new Uint8Array(buf));
  }
  return Promise.reject(new Error('当前环境不支持读取所选文件'));
}

// 选择文件（H5 用 uni.chooseFile；App 端待接入原生文件选择）
export function pickFile() {
  return new Promise((resolve, reject) => {
    if (typeof uni.chooseFile === 'function') {
      uni.chooseFile({
        count: 1,
        type: 'all',
        success: (res) => {
          const tf = (res.tempFiles && res.tempFiles[0]) || null;
          if (!tf) { reject(new Error('未选择文件')); return; }
          const name = tf.name || ('资料.' + format.extOf(tf.path || ''));
          const path = tf.path || tf.tempFilePath;
          readBytesFromPath(path).then((bytes) => resolve({ name: name, bytes: bytes, size: bytes.length }), reject);
        },
        fail: (err) => reject(new Error((err && err.errMsg) || '已取消选择')),
      });
      return;
    }
    reject(new Error('当前端暂不支持选择文件（H5 预览版支持，APP 原生文件选择将在下一版本接入）'));
  });
}

export async function importFile(input) {
  const name = input.name || '未命名资料';
  const ext = format.extOf(name);
  const kind = format.kindOf(ext);
  const bytes = input.bytes instanceof Uint8Array ? input.bytes : new Uint8Array(input.bytes || []);
  const size = bytes.length || 0;
  if (!size) throw new Error('文件内容为空');
  if (size > MAX_SIZE) throw new Error('文件超过 100MB，请压缩或拆分后再上传');

  const id = format.uid('doc');
  const tmp = '/med/tmp/upload_' + id + '.' + (ext || 'bin');
  writeBytes(tmp, bytes);
  let dest = '';
  try {
    dest = files.saveToLibrary(tmp, id, ext);
  } finally {
    try { files.removeFile(tmp); } catch (e) { /* ignore */ }
  }

  const doc = {
    id: id, name: name, ext: ext, kind: kind, size: size, path: dest,
    createdAt: Date.now(), status: 'ready', charCount: 0, chunkCount: 0, pageCount: 0, errMsg: '',
  };
  if (kind === 'pdf') {
    doc.pageSet = pageImages.autoSetForPdf(name, size);
    doc.sourcePdf = name;
  }

  if (kind === 'image') {
    doc.status = 'image';
    const settings = store.getSettings();
    if (size > MAX_OCR_SIZE) {
      doc.errMsg = '图片超过 4MB，未自动识别文字，可手动补充';
    } else if (llm.canVision(settings)) {
      try {
        const rawText = await llm.visionOcr({ settings: settings, imagePath: dest, mime: mimeOf(ext) });
        const clean = parser.cleanText(rawText || '');
        if (clean.length >= 5) {
          const chunks = parser.chunkPages([{ page: null, text: clean }]);
          doc.charCount = clean.length;
          doc.chunkCount = chunks.length;
          doc.status = 'ready';
          doc.imageOcr = true;
          store.saveChunks(id, chunks);
        } else {
          doc.errMsg = '未识别到文字，可手动补充';
        }
      } catch (e) {
        doc.errMsg = '自动识别失败：' + ((e && e.message) || '请手动补充文字');
      }
    } else {
      doc.errMsg = '可手动补充图中的文字，便于按关键词检索';
    }
    store.addDoc(doc);
    return doc;
  }

  const parsed = parser.parseBytes(ext, bytes);
  doc.charCount = parsed.charCount || 0;
  doc.pageCount = parsed.pageCount || 0;
  if (parsed.pageSet) doc.pageSet = parsed.pageSet;
  if (parsed.sourcePdf) doc.sourcePdf = parsed.sourcePdf;
  let chunks = parser.chunkPages(parsed.pages || []);
  if (chunks.length > MAX_CHUNKS) {
    chunks = chunks.slice(0, MAX_CHUNKS);
    doc.truncated = true;
    doc.errMsg = '内容较长，仅索引前 ' + MAX_CHUNKS + ' 个片段';
  }
  if (chunks.length > 0) {
    doc.chunkCount = chunks.length;
    doc.status = doc.truncated ? 'partial' : 'ready';
    store.saveChunks(id, chunks);
  } else {
    doc.status = 'empty';
    doc.errMsg = parsed.encrypted ? 'PDF 已加密，无法提取文字' : (kind === 'unknown' ? '暂不支持该文件类型，可上传 PDF / Word(docx) / 文本 / 图片' : '');
  }
  store.addDoc(doc);
  return doc;
}

export function removeDoc(id) {
  store.removeDoc(id);
}

export function usageText() {
  try {
    const u = files.getUsage();
    return '资料 ' + format.formatSize(u.totalBytes);
  } catch (e) {
    return '';
  }
}
