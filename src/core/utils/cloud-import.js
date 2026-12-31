import __mod0_page_images from './page-images.js';

// 大文件云端导入（>100MB PDF）：
//   1) 分片读取（FileSystemManager.openSync/readSync，避免一次性读入内存）→ 每片 ≤ PART_SIZE 写临时文件
//   2) wx.cloud.uploadFile 逐片上传到云存储 default/imports/<jobId>/part-XXXX（单片远低于 20MB 上限）
//   3) 调用 medImport 云函数：merge 合并归档原 PDF → parse 分页返回完整分块（wx.cloud.callFunction 响应上限 1MB）→ render 循环分批生成原页图
//   4) 本地仍保存文字分块（很小）用于离线检索，原 PDF 留在云端（doc.cloudOnly=true），引用时按需云下载原页图
const pageImages = __mod0_page_images;

const FILE_ID_ROOT = String(pageImages.DEFAULT_CLOUD_ROOT || '').replace(/pages\/$/, '');
const PART_SIZE = 8 * 1024 * 1024;
const MAX_CLOUD_SIZE_MB = 200;
const MAX_CLOUD_SIZE = MAX_CLOUD_SIZE_MB * 1024 * 1024;
const MAX_PARTS = 200;
const CALL_TIMEOUT_MS = 75000;
const RENDER_MAX_BATCHES = 200;
const PARSE_MAX_PAGES = 100;

function canCloudCall() {
  const app = getApp();
  return !!(typeof wx !== 'undefined' && wx.cloud && typeof wx.cloud.callFunction === 'function' &&
    app && app.globalData && app.globalData.cloudReady);
}

function canCloudImport() {
  return canCloudCall() && typeof wx.cloud.uploadFile === 'function';
}

function cloudFileId(key) {
  return FILE_ID_ROOT + String(key || '').replace(/^\/+/, '');
}

function makeJobId() {
  const rand = Math.floor(Math.random() * 0xffffffff).toString(36);
  return 'imp_' + Date.now().toString(36) + rand;
}

function errorText(e, fallback) {
  if (!e) return fallback || '云端导入失败';
  if (typeof e === 'string') return e;
  const msg = e.errMsg || e.message || '';
  return msg || fallback || '云端导入失败';
}

// 调用 medImport 云函数；wx.cloud.callFunction 本身没有 timeout 参数，这里用 Promise.race 防前端永久等待
function callImport(data) {
  return new Promise(function (resolve, reject) {
    if (!canCloudCall()) {
      reject(new Error('云开发未就绪，暂时无法使用云端导入'));
      return;
    }
    let done = false;
    const timer = setTimeout(function () {
      if (done) return;
      done = true;
      reject(new Error('云端处理超时，请保持网络畅通后重试'));
    }, CALL_TIMEOUT_MS);
    wx.cloud.callFunction({
      name: 'medImport',
      data: data,
      success: function (res) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const r = res && res.result;
        if (r && r.ok) resolve(r);
        else {
          const err = new Error((r && r.error) || '云端处理失败');
          if (r && r.code) err.code = r.code;
          reject(err);
        }
      },
      fail: function (err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(new Error(errorText(err, '云端调用失败')));
      },
    });
  });
}

function uploadPart(cloudPath, filePath) {
  return new Promise(function (resolve, reject) {
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: filePath,
      success: resolve,
      fail: function (err) { reject(new Error(errorText(err, '分片上传失败'))); },
    });
  });
}

function unlinkQuiet(fs, p) {
  try { fs.unlinkSync(p); } catch (e) { /* 忽略 */ }
}

// 微信 FileSystemManager.closeSync 接收 { fd } 对象（部分环境/旧库兼容数字参数）
function closeFdQuiet(fs, fd) {
  if (fd === null || fd === undefined) return;
  try { fs.closeSync({ fd: fd }); } catch (e) {
    try { fs.closeSync(fd); } catch (e2) { /* 忽略 */ }
  }
}

function readChunk(fs, fd, position, length) {
  const buf = new ArrayBuffer(length);
  const res = fs.readSync({ fd: fd, arrayBuffer: buf, offset: 0, length: length, position: position });
  let bytesRead = length;
  if (typeof res === 'number') bytesRead = res;
  else if (res && typeof res.bytesRead === 'number') bytesRead = res.bytesRead;
  if (bytesRead < 0) bytesRead = 0;
  if (bytesRead > length) bytesRead = length;
  return bytesRead === length ? buf : buf.slice(0, bytesRead);
}

function tmpPartPath(jobId, index) {
  const base = (wx.env && wx.env.USER_DATA_PATH ? wx.env.USER_DATA_PATH : 'http://usr') + '/med_import_tmp';
  return { dir: base, file: base + '/' + jobId + '_part' + index };
}

function ensureTmpDir(fs, dir) {
  try { fs.accessSync(dir); } catch (e) {
    try { fs.mkdirSync(dir, true); } catch (e2) { /* 已存在 */ }
  }
}

async function cleanupParts(jobId, partCount) {
  try {
    await callImport({ action: 'cleanup', jobId: jobId, partCount: partCount });
  } catch (e) { /* 清理失败不影响主流程 */ }
}

/**
 * 云端导入一个 PDF（默认适用于 >100MB 的大教材）。
 * opts: { path, size, docId, pageSet, jobId?, partSize?, onProgress? }
 * 返回：{ jobId, docId, size, pageCount, charCount, chunks, pageSet, pageBase, cloudPath, failedPages, renderWarning, renderedDone }
 */
async function importPdf(opts) {
  const o = opts || {};
  const filePath = o.path;
  const size = Number(o.size) || 0;
  const docId = String(o.docId || '');
  const pageSet = String(o.pageSet || '');
  if (!filePath) throw new Error('缺少待导入文件');
  if (!docId || !pageSet) throw new Error('缺少资料编号或页图集编号');
  if (!(size > 0 && size <= MAX_CLOUD_SIZE)) {
    throw new Error('云端导入仅支持 ' + MAX_CLOUD_SIZE_MB + 'MB 以内的 PDF（当前 ' + (size ? (size / 1048576).toFixed(1) + 'MB' : '未知大小') + '）');
  }
  const partSize = Math.max(64 * 1024, Number(o.partSize) || PART_SIZE);
  const partCount = Math.ceil(size / partSize);
  if (!(partCount >= 1 && partCount <= MAX_PARTS)) throw new Error('文件过大，分片数量超出上限');
  const jobId = o.jobId || makeJobId();
  const onProgress = typeof o.onProgress === 'function' ? o.onProgress : function () {};

  const fs = wx.getFileSystemManager();
  const tmp = tmpPartPath(jobId, 0);
  ensureTmpDir(fs, tmp.dir);

  // 1) 分片读取 + 上传
  let fd = null;
  let uploaded = 0;
  try {
    // 微信 FileSystemManager.openSync 接收 { filePath, flag } 对象，返回文件描述符（字符串）
    const opened = fs.openSync({ filePath: filePath, flag: 'r' });
    fd = opened && typeof opened === 'object' && opened.fd !== undefined ? opened.fd : opened;
    for (let i = 0; i < partCount; i++) {
      const pos = i * partSize;
      const len = Math.min(partSize, size - pos);
      const chunkBuf = readChunk(fs, fd, pos, len);
      const partFile = tmp.dir + '/' + jobId + '_part' + i;
      fs.writeFileSync(partFile, chunkBuf);
      const key = 'imports/' + jobId + '/part-' + ('0000' + i).slice(-4);
      onProgress({ stage: 'upload', current: i, total: partCount, percent: Math.round(i / partCount * 100) });
      try {
        await uploadPart('default/' + key, partFile);
      } finally {
        unlinkQuiet(fs, partFile);
      }
      uploaded++;
    }
  } catch (e) {
    if (fd !== null) { closeFdQuiet(fs, fd); fd = null; }
    if (uploaded > 0) await cleanupParts(jobId, uploaded);
    throw new Error('分片上传失败：' + errorText(e, '请检查网络后重试'));
  } finally {
    if (fd !== null) { closeFdQuiet(fs, fd); }
  }
  onProgress({ stage: 'upload', current: partCount, total: partCount, percent: 100 });

  // 2) 合并分片并归档原 PDF
  onProgress({ stage: 'merge', current: 0, total: partCount, percent: 0 });
  try {
    await callImport({ action: 'merge', jobId: jobId, docId: docId, size: size, partCount: partCount });
  } catch (e) {
    await cleanupParts(jobId, partCount);
    throw new Error('云端合并原 PDF 失败：' + errorText(e));
  }

  const processed = await parseAndRenderCloudPdf({ docId: docId, pageSet: pageSet, size: size, onProgress: onProgress });
  return {
    jobId: jobId,
    docId: docId,
    size: size,
    pageCount: processed.pageCount,
    charCount: processed.charCount,
    encrypted: processed.encrypted,
    chunks: processed.chunks,
    chunksCount: processed.chunksCount,
    pageSet: processed.pageSet,
    pageBase: processed.pageBase,
    cloudPath: cloudFileId('library/' + docId + '.pdf'),
    partCount: partCount,
    failedPages: processed.failedPages,
    renderedDone: processed.renderedDone,
    renderWarning: processed.renderWarning,
  };
}

/**
 * 对已在云存储的 library/<docId>.pdf 执行文字解析分页 + 原页图渲染（云函数 parse/render 链路）。
 * opts: { docId, pageSet, size, onProgress? }
 * 返回：{ docId, pageSet, size, pageCount, charCount, encrypted, chunks, chunksCount, pageBase, failedPages, renderedDone, renderWarning }
 */
async function parseAndRenderCloudPdf(opts) {
  const o = opts || {};
  const docId = String(o.docId || '');
  const pageSet = String(o.pageSet || '');
  const size = Number(o.size) || 0;
  const onProgress = typeof o.onProgress === 'function' ? o.onProgress : function () {};
  if (!docId || !pageSet) throw new Error('缺少资料编号或页图集编号');

  // 云端抽取文字并分块（返回完整 chunks，不截断 500 段）
  // wx.cloud.callFunction 响应上限 1MB，大教材 3000+ 片段约 1.2MB+，云函数按字节预算分页返回
  onProgress({ stage: 'parse', current: 0, total: 0, percent: 0 });
  let parsed = null;
  const chunks = [];
  let parseOffset = 0;
  let parsePages = 0;
  try {
    while (parsePages < PARSE_MAX_PAGES) {
      parsePages++;
      const page = await callImport({ action: 'parse', docId: docId, size: size, offset: parseOffset });
      if (!parsed) parsed = page;
      const got = Array.isArray(page.chunks) ? page.chunks : [];
      for (let k = 0; k < got.length; k++) chunks.push(got[k]);
      const done = page.done === undefined ? true : !!page.done;
      if (done) break;
      const nextOffset = Number(page.nextOffset);
      if (!(nextOffset > parseOffset)) throw new Error('云端分页解析未推进');
      parseOffset = nextOffset;
      if (parsePages >= PARSE_MAX_PAGES) throw new Error('云端分页解析超出上限');
    }
  } catch (e) {
    throw new Error('云端解析文字失败：' + errorText(e));
  }
  const pageCount = Number(parsed && parsed.pageCount) || 0;
  const charCount = Number(parsed && parsed.charCount) || 0;

  // 分批渲染原页图（每批云函数最多约 38 秒，客户端循环推进直到 done）
  const failedPages = [];
  let renderWarning = '';
  let renderedDone = chunks.length === 0; // 无文字（扫描版/加密）不生成页图，仍保存空资料
  let next = 1;
  if (chunks.length > 0 && pageCount > 0) {
    let guard = 0;
    while (next <= pageCount && guard < RENDER_MAX_BATCHES) {
      guard++;
      onProgress({ stage: 'render', current: Math.max(0, next - 1), total: pageCount, percent: Math.round(Math.max(0, next - 1) / pageCount * 100) });
      let r = null;
      let lastErr = null;
      for (let attempt = 0; attempt < 3 && !r; attempt++) {
        try {
          r = await callImport({ action: 'render', docId: docId, pageSet: pageSet, start: next, size: size });
        } catch (e) {
          lastErr = e;
          await new Promise(function (resolve) { setTimeout(resolve, 1200 * (attempt + 1)); });
        }
      }
      if (!r) {
        renderWarning = '原页图生成中断（已生成 ' + (next - 1) + '/' + pageCount + ' 页）：' + errorText(lastErr);
        break;
      }
      if (r.failed && r.failed.length) {
        for (let k = 0; k < r.failed.length; k++) failedPages.push(r.failed[k]);
      }
      if (r.done) { next = (Number(r.next) || (pageCount + 1)); renderedDone = true; break; }
      const adv = Number(r.next) || 0;
      if (!(adv > next)) {
        renderWarning = '原页图生成未推进（停在第 ' + next + ' 页）';
        break;
      }
      next = adv;
    }
    if (!renderedDone && !renderWarning) {
      renderWarning = '原页图生成批次超出上限（已生成 ' + (next - 1) + '/' + pageCount + ' 页）';
    }
    if (renderedDone && failedPages.length) {
      renderWarning = '有 ' + failedPages.length + ' 页原页图未能生成';
    }
  }
  onProgress({ stage: 'done', current: pageCount, total: pageCount, percent: 100 });

  return {
    docId: docId,
    pageSet: pageSet,
    size: size,
    pageCount: pageCount,
    charCount: charCount,
    encrypted: !!(parsed && parsed.encrypted),
    chunks: chunks,
    chunksCount: chunks.length,
    pageBase: String(pageImages.DEFAULT_CLOUD_ROOT) + pageSet + '/',
    failedPages: failedPages,
    renderedDone: renderedDone,
    renderWarning: renderWarning,
  };
}

/**
 * 文献速递：调用云函数下载合法 OA PDF 并归档到云存储 library/<docId>.pdf。
 * opts: { docId, pmid?, doi?, onProgress? }
 * 返回：{ ok, action, docId, size, title, provider, source, sourceUrl, license, oaStatus, attemptCount }
 */
async function fetchOaPdf(opts) {
  const o = opts || {};
  const docId = String(o.docId || '');
  const pmid = String(o.pmid || '').trim();
  const doi = String(o.doi || '').trim();
  if (!docId) throw new Error('缺少资料编号');
  if (!pmid && !doi) throw new Error('缺少 PMID 或 DOI，无法获取开放获取 PDF');
  const onProgress = typeof o.onProgress === 'function' ? o.onProgress : function () {};
  onProgress({ stage: 'oa_download', current: 0, total: 0, percent: 0 });
  return await callImport({ action: 'oaFetchPdf', docId: docId, pmid: pmid, doi: doi });
}

// 文献速递：获取 Europe PMC 开放获取全文 XML（PDF 直连不可达时的合法 OA 全文回退）
async function fetchOaFullText(opts) {
  const o = opts || {};
  const pmid = String(o.pmid || '').trim();
  const doi = String(o.doi || '').trim();
  const pmcid = String(o.pmcid || '').trim();
  if (!pmid && !doi && !pmcid) throw new Error('缺少 PMID、DOI 或 PMCID，无法获取开放获取全文');
  return await callImport({ action: 'oaFullText', pmid: pmid, doi: doi, pmcid: pmcid });
}

// 文献 PDF 解析/保存失败时清理云端原 PDF（best-effort）
async function cleanupOaPdf(docId) {
  const id = String(docId || '');
  if (!id) return;
  try {
    await callImport({ action: 'oaCleanup', docId: id });
  } catch (e) { /* 清理失败不影响主流程 */ }
}

export default {
  PART_SIZE: PART_SIZE,
  MAX_CLOUD_SIZE_MB: MAX_CLOUD_SIZE_MB,
  MAX_CLOUD_SIZE: MAX_CLOUD_SIZE,
  canCloudCall: canCloudCall,
  canCloudImport: canCloudImport,
  cloudFileId: cloudFileId,
  makeJobId: makeJobId,
  callImport: callImport,
  importPdf: importPdf,
  parseAndRenderCloudPdf: parseAndRenderCloudPdf,
  fetchOaPdf: fetchOaPdf,
  fetchOaFullText: fetchOaFullText,
  cleanupOaPdf: cleanupOaPdf,
};