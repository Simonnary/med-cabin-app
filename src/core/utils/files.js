// 本地文件存取：资料原文件、生成的原文摘录图
function baseDir() {
  return (typeof wx !== 'undefined' && wx.env && wx.env.USER_DATA_PATH) ? wx.env.USER_DATA_PATH : '';
}
function libDir() {
  return baseDir() + '/med_library';
}
function snippetDir() {
  return baseDir() + '/med_snippets';
}
function pageSetsDir() {
  return baseDir() + '/med_pages';
}
function chunkDir() {
  return baseDir() + '/med_data/chunks';
}
function safeSetName(set) {
  return String(set || '').replace(/[^A-Za-z0-9_-]/g, '_');
}
function chunkPath(docId) {
  return chunkDir() + '/' + safeSetName(docId) + '.json';
}
function pageDir(set) {
  return pageSetsDir() + '/' + safeSetName(set);
}
function pagePath(set, page) {
  return pageDir(set) + '/p' + parseInt(page, 10) + '.jpg';
}

function ensureDir(dir) {
  const fs = wx.getFileSystemManager();
  try {
    fs.accessSync(dir);
  } catch (e) {
    try {
      fs.mkdirSync(dir, true);
    } catch (e2) {
      // 目录已存在时忽略
    }
  }
}

function saveToLibrary(tempFilePath, id, ext) {
  const dir = libDir();
  ensureDir(dir);
  const dest = dir + '/' + id + '.' + (ext || 'bin');
  const fs = wx.getFileSystemManager();
  fs.copyFileSync(tempFilePath, dest);
  return dest;
}

function saveSnippet(tempFilePath, name) {
  const dir = snippetDir();
  ensureDir(dir);
  const dest = dir + '/' + name + '.png';
  const fs = wx.getFileSystemManager();
  try {
    fs.accessSync(dest);
    fs.unlinkSync(dest);
  } catch (e) {
    // 文件不存在
  }
  fs.copyFileSync(tempFilePath, dest);
  return dest;
}

// 缓存原文件页图（PDF 原页渲染图）到本地
function savePageImage(tempFilePath, set, page) {
  const dir = pageDir(set);
  ensureDir(dir);
  const dest = pagePath(set, page);
  const fs = wx.getFileSystemManager();
  try {
    fs.accessSync(dest);
    fs.unlinkSync(dest);
  } catch (e) {
    // 文件不存在
  }
  fs.copyFileSync(tempFilePath, dest);
  return dest;
}

function removeFile(path) {
  if (!path) return;
  try {
    wx.getFileSystemManager().unlinkSync(path);
  } catch (e) {
    // 文件已不存在
  }
}

function fileExists(path) {
  if (!path) return false;
  try {
    if (typeof wx === 'undefined' || !wx.getFileSystemManager) return false;
    wx.getFileSystemManager().accessSync(path);
    return true;
  } catch (e) {
    return false;
  }
}

function readText(path) {
  return wx.getFileSystemManager().readFileSync(path, 'utf8');
}

function readBytes(path) {
  const buf = wx.getFileSystemManager().readFileSync(path);
  return new Uint8Array(buf);
}

function removeChunkFile(docId) {
  removeFile(chunkPath(docId));
}

// 片段索引改为本地文件存储（不再占用 10MB 的 wx Storage）
function saveChunkFile(docId, chunks) {
  const dir = chunkDir();
  ensureDir(dir);
  const dest = chunkPath(docId);
  const tmp = dest + '.tmp';
  const text = JSON.stringify(Array.isArray(chunks) ? chunks : []);
  const fs = wx.getFileSystemManager();
  try {
    fs.writeFileSync(tmp, text, 'utf8');
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) { /* 忽略 */ }
    throw e;
  }
  if (typeof fs.renameSync === 'function') {
    try {
      fs.renameSync(tmp, dest);
      return dest;
    } catch (e) {
      // 某些基础库 rename 不能覆盖已有文件，降级为直接写入
    }
  }
  try {
    fs.writeFileSync(dest, text, 'utf8');
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) { /* 忽略 */ }
    throw e;
  }
  try { fs.unlinkSync(tmp); } catch (e) { /* 忽略 */ }
  return dest;
}

// 读取片段文件；不存在或内容损坏返回 null（由调用方回退旧 Storage）
function readChunkFile(docId) {
  const p = chunkPath(docId);
  if (!fileExists(p)) return null;
  try {
    const data = JSON.parse(readText(p));
    return Array.isArray(data) ? data : null;
  } catch (e) {
    return null;
  }
}

function clearChunkDir() {
  const before = dirUsage(chunkDir());
  try {
    wx.getFileSystemManager().rmdirSync(chunkDir(), true);
  } catch (e) {
    // 目录不存在或已清理
  }
  return before;
}

function listOrphanChunkFiles(docs) {
  const valid = {};
  (docs || []).forEach(function (d) {
    if (d && d.id) valid[chunkPath(d.id).split('/').pop()] = true;
  });
  const dir = chunkDir();
  const list = safeListDir(dir);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const name = String(list[i]);
    if (valid[name]) continue;
    const st = safeStat(dir + '/' + name);
    out.push({ name: name, bytes: st ? (Number(st.size) || 0) : 0 });
  }
  return out;
}

function clearOrphanChunkFiles(docs) {
  const orphans = listOrphanChunkFiles(docs);
  let files = 0;
  let bytes = 0;
  for (let i = 0; i < orphans.length; i++) {
    try {
      wx.getFileSystemManager().unlinkSync(chunkDir() + '/' + orphans[i].name);
      files++;
      bytes += orphans[i].bytes || 0;
    } catch (e) {
      // 忽略单个文件删除失败
    }
  }
  return { files: files, bytes: bytes };
}

function safeListDir(dir) {
  try {
    return wx.getFileSystemManager().readdirSync(dir) || [];
  } catch (e) {
    return [];
  }
}

function safeStat(path) {
  try {
    return wx.getFileSystemManager().statSync(path);
  } catch (e) {
    return null;
  }
}

// 统计一个目录下的文件数与总字节数（目录不存在返回 0）
function dirUsage(dir) {
  let bytes = 0;
  let files = 0;
  function walk(d) {
    const list = safeListDir(d);
    for (let i = 0; i < list.length; i++) {
      const p = d + '/' + list[i];
      const st = safeStat(p);
      if (!st) continue;
      if (st.isDirectory && st.isDirectory()) {
        walk(p);
      } else {
        bytes += Number(st.size) || 0;
        files++;
      }
    }
  }
  if (dir) walk(dir);
  return { bytes: bytes, files: files };
}

function getUsage() {
  const lib = dirUsage(libDir());
  const pages = dirUsage(pageSetsDir());
  const snippets = dirUsage(snippetDir());
  const chunks = dirUsage(chunkDir());
  return {
    libraryBytes: lib.bytes,
    libraryFiles: lib.files,
    chunkBytes: chunks.bytes,
    chunkFiles: chunks.files,
    pageCacheBytes: pages.bytes,
    pageCacheFiles: pages.files,
    snippetBytes: snippets.bytes,
    snippetFiles: snippets.files,
    totalBytes: lib.bytes + pages.bytes + snippets.bytes + chunks.bytes,
  };
}

// 清理可再生的原文件页图缓存（之后查看引用会按需从云端重新下载）
function clearPageCache() {
  const before = dirUsage(pageSetsDir());
  try {
    wx.getFileSystemManager().rmdirSync(pageSetsDir(), true);
  } catch (e) {
    // 目录不存在或已被清理
  }
  return before;
}

// 清理已停用的旧版 md 文本摘录缓存（qa_*.png）；保留 mindmap_*.png
function clearLegacyCanvasSnippets() {
  const dir = snippetDir();
  const list = safeListDir(dir);
  let files = 0;
  let bytes = 0;
  for (let i = 0; i < list.length; i++) {
    const name = String(list[i]);
    if (!/^qa_.*\.png$/i.test(name)) continue;
    const p = dir + '/' + name;
    const st = safeStat(p);
    try {
      wx.getFileSystemManager().unlinkSync(p);
      files++;
      bytes += st ? (Number(st.size) || 0) : 0;
    } catch (e) {
      // 忽略单个文件删除失败
    }
  }
  return { files: files, bytes: bytes };
}

// 列出 med_library 中没有对应资料记录的残留原文件
function listOrphanLibraryFiles(docs) {
  const valid = {};
  (docs || []).forEach(function (d) {
    if (d && d.id) valid[String(d.id)] = true;
  });
  const dir = libDir();
  const list = safeListDir(dir);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const name = String(list[i]);
    const dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    if (valid[base]) continue;
    const st = safeStat(dir + '/' + name);
    out.push({ name: name, bytes: st ? (Number(st.size) || 0) : 0 });
  }
  return out;
}

function clearOrphanLibraryFiles(docs) {
  const orphans = listOrphanLibraryFiles(docs);
  let files = 0;
  let bytes = 0;
  for (let i = 0; i < orphans.length; i++) {
    try {
      wx.getFileSystemManager().unlinkSync(libDir() + '/' + orphans[i].name);
      files++;
      bytes += orphans[i].bytes || 0;
    } catch (e) {
      // 忽略单个文件删除失败
    }
  }
  return { files: files, bytes: bytes };
}

export default {
  libDir,
  snippetDir,
  pageSetsDir,
  chunkDir,
  chunkPath,
  pageDir,
  pagePath,
  ensureDir,
  saveToLibrary,
  saveSnippet,
  savePageImage,
  saveChunkFile,
  readChunkFile,
  removeChunkFile,
  clearChunkDir,
  listOrphanChunkFiles,
  clearOrphanChunkFiles,
  removeFile,
  fileExists,
  readText,
  readBytes,
  dirUsage,
  getUsage,
  clearPageCache,
  clearLegacyCanvasSnippets,
  listOrphanLibraryFiles,
  clearOrphanLibraryFiles,
};
