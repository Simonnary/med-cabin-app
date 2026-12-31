import __mod0_vendor_fflate from './vendor/fflate.js';
import __mod1_pdf_text from './pdf-text.js';
import __mod2_format from './format.js';

// 文档解析：txt / md / docx / pdf → 页面文本 → 可检索文本块
const fflate = __mod0_vendor_fflate;
const pdfText = __mod1_pdf_text;
const format = __mod2_format;

function decodeXmlEntities(s) {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(parseInt(d, 10)); })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function cleanText(text) {
  return String(text || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function parseDocx(bytes) {
  let files;
  try {
    files = fflate.unzipSync(bytes);
  } catch (e) {
    throw new Error('无法读取这个 Word 文件，文件可能已损坏或不是 .docx 格式');
  }
  const entry = files['word/document.xml'];
  if (!entry) throw new Error('这个 Word 文件缺少正文内容，无法解析');
  const xml = fflate.strFromU8(entry);
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>|<\/w:p>|<\/w:tc>|<\/w:tr>/g;
  let out = '';
  let m;
  while ((m = re.exec(xml))) {
    const tok = m[0];
    if (m[1] !== undefined) {
      out += decodeXmlEntities(m[1]);
    } else if (tok === '<w:tab/>') {
      out += ' ';
    } else if (tok === '<w:br/>' || tok === '<w:cr/>') {
      out += '\n';
    } else if (tok === '</w:p>') {
      out += '\n\n';
    } else if (tok === '</w:tc>') {
      out += '  ';
    } else if (tok === '</w:tr>') {
      out += '\n';
    }
  }
  return cleanText(out);
}

function splitLongParagraph(para, maxLen) {
  if (para.length <= maxLen) return [para];
  const pieces = [];
  let rest = para;
  while (rest.length > maxLen) {
    const window = rest.slice(0, maxLen);
    let cut = -1;
    for (let i = window.length - 1; i >= Math.floor(maxLen * 0.5); i--) {
      if ('。！？；.!?;'.indexOf(window.charAt(i)) >= 0) {
        cut = i + 1;
        break;
      }
    }
    if (cut <= 0) {
      for (let i = window.length - 1; i >= Math.floor(maxLen * 0.6); i--) {
        if (window.charAt(i) === '，' || window.charAt(i) === ',' || window.charAt(i) === ' ') {
          cut = i + 1;
          break;
        }
      }
    }
    if (cut <= 0) cut = maxLen;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces.filter(Boolean);
}

// pages: [{ page: number|null, text: string }] → chunks
function chunkPages(pages, opts) {
  const maxLen = (opts && opts.maxLen) || 420;
  const chunks = [];
  let buf = '';
  let bufPage = null;
  let bufHeadings = [];
  // 结构化 Markdown 标题栈：用于还原「大类 > 子项」层级，生成思维导图时零编造
  const headingStack = [];
  let curHeadings = [];

  function flush() {
    const text = buf.trim();
    if (text) {
      const item = { index: chunks.length, page: bufPage, text: text, len: text.length };
      if (bufHeadings.length) item.headings = bufHeadings.slice();
      chunks.push(item);
    }
    buf = '';
    bufPage = null;
    bufHeadings = [];
  }

  for (let i = 0; i < pages.length; i++) {
    const pageNo = pages[i].page || null;
    const paras = String(pages[i].text || '')
      .split(/\n+/)
      .map(function (s) { return s.replace(/[ \t]+/g, ' ').trim(); })
      .filter(Boolean);
    for (let j = 0; j < paras.length; j++) {
      const heading = /^(#{1,4})\s+(.+)$/.exec(paras[j]);
      if (heading) {
        const level = heading[1].length;
        const title = heading[2].trim();
        // 标题切换即切块，保证每个片段只属于一个「大类 > 子项」路径，供思维导图还原
        if (buf) flush();
        if (!buf) bufPage = pageNo;
        headingStack.length = level - 1;
        headingStack[level - 1] = title;
        curHeadings = headingStack.filter(Boolean);
        bufHeadings = curHeadings.slice();
        buf = buf ? buf + '\n' + paras[j] : paras[j];
        continue;
      }
      const pieces = splitLongParagraph(paras[j], maxLen);
      for (let k = 0; k < pieces.length; k++) {
        const piece = pieces[k];
        if (buf && (bufPage !== pageNo || buf.length + 1 + piece.length > maxLen)) {
          flush();
        }
        if (!buf) {
          bufPage = pageNo;
          bufHeadings = curHeadings.slice();
        }
        buf = buf ? buf + '\n' + piece : piece;
      }
    }
  }
  flush();

  // 合并末尾过短的小块
  if (chunks.length >= 2) {
    const last = chunks[chunks.length - 1];
    const prev = chunks[chunks.length - 2];
    if (last.len < 80 && prev.page === last.page && prev.len + last.len + 1 <= maxLen + 80) {
      prev.text = prev.text + '\n' + last.text;
      prev.len = prev.text.length;
      chunks.pop();
    }
  }
  return chunks;
}

// 纯函数：根据扩展名解析字节
function parseBytes(ext, bytes) {
  const kind = format.kindOf(ext);
  if (kind === 'txt') {
    let text = '';
    try {
      text = fflate.strFromU8(bytes);
    } catch (e) {
      text = '';
    }
    if (text.indexOf('\uFFFD') >= 0) {
      // 可能是 GBK 编码，尝试用 TextDecoder 回退
      try {
        if (typeof TextDecoder !== 'undefined') {
          text = new TextDecoder('gbk').decode(bytes);
        }
      } catch (e2) { /* 保留原结果 */ }
    }
    text = cleanText(text);
    // 原文件页图关联：由 .tools/pdf-to-md.js 写入的元数据注释（不会进入检索正文）
    const setMatch = /<!--\s*PAGE_IMAGE_SET:([A-Za-z0-9_-]+)\s*-->/.exec(text);
    const pdfMatch = /<!--\s*SOURCE_PDF:([^\n>]+?)\s*-->/.exec(text);
    const pageSet = setMatch ? setMatch[1] : '';
    const sourcePdf = pdfMatch ? pdfMatch[1] : '';
    if (pageSet || sourcePdf) {
      text = cleanText(text.replace(/<!--\s*(?:PAGE_IMAGE_SET|SOURCE_PDF):[^\n>]*?-->/g, ''));
    }
    // 支持 <!-- PAGE:N --> 页码锚点：把带锚点的 .md / .txt 按原书页码切页
    const anchorRe = /<!--\s*PAGE:(\d+)\s*-->/g;
    if (anchorRe.test(text)) {
      anchorRe.lastIndex = 0;
      const pages = [];
      let cursor = 0;
      let currentPage = null;
      let seenAnchor = false;
      let m;
      while ((m = anchorRe.exec(text))) {
        if (!seenAnchor) {
          // 首个锚点之前的内容是文件标题，不参与检索
          seenAnchor = true;
        } else {
          const seg = cleanText(text.slice(cursor, m.index));
          if (seg) pages.push({ page: currentPage, text: seg });
        }
        currentPage = parseInt(m[1], 10) || null;
        cursor = anchorRe.lastIndex;
      }
      if (seenAnchor && cursor < text.length) {
        const seg = cleanText(text.slice(cursor));
        if (seg) pages.push({ page: currentPage, text: seg });
      }
      let chars = 0;
      for (let i = 0; i < pages.length; i++) chars += pages[i].text.length;
      return { pages: pages, charCount: chars, pageCount: pages.length, kind: kind, pageSet: pageSet, sourcePdf: sourcePdf };
    }
    return { pages: text ? [{ page: null, text: text }] : [], charCount: text.length, pageCount: 0, kind: kind, pageSet: pageSet, sourcePdf: sourcePdf };
  }
  if (kind === 'docx') {
    const text = parseDocx(bytes);
    return { pages: text ? [{ page: null, text: text }] : [], charCount: text.length, pageCount: 0, kind: kind };
  }
  if (kind === 'pdf') {
    const res = pdfText.extractPdfText(bytes);
    const pages = res.pages.map(function (p) { return { page: p.page, text: cleanText(p.text) }; });
    let chars = 0;
    for (let i = 0; i < pages.length; i++) chars += pages[i].text.length;
    return {
      pages: pages,
      charCount: chars,
      pageCount: res.pageCount,
      encrypted: res.encrypted,
      kind: kind,
    };
  }
  if (kind === 'doc') {
    throw new Error('暂不支持旧版 .doc 文件，请用 Word 另存为 .docx 后再上传');
  }
  if (kind === 'image') {
    return { pages: [], charCount: 0, pageCount: 0, kind: kind };
  }
  throw new Error('暂不支持该文件类型，目前支持 PDF、Word(.docx)、TXT/MD 和图片');
}

export default {
  parseBytes: parseBytes,
  chunkPages: chunkPages,
  cleanText: cleanText,
  parseDocx: parseDocx,
};
