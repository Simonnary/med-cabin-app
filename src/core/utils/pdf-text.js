import __mod0_vendor_fflate from './vendor/fflate.js';

// 轻量 PDF 文本抽取：支持 FlateDecode 内容流、ToUnicode CMap、对象流（PDF 1.5+）
// 仅用于提取可检索文字；扫描版 / 图片型 PDF 无法提取文字，会返回空文本由上层提示补充。
const fflate = __mod0_vendor_fflate;

function bytesToBin(bytes) {
  let out = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  return out;
}

function binToBytes(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

function hex2(code) {
  return (code < 16 ? '0' : '') + code.toString(16).toUpperCase();
}

function hexToStr(hex) {
  const h = hex.replace(/[^0-9a-fA-F]/g, '');
  let out = '';
  for (let i = 0; i + 4 <= h.length; i += 4) {
    out += String.fromCharCode(parseInt(h.slice(i, i + 4), 16));
  }
  if (h.length % 4 === 2) {
    out += String.fromCharCode(parseInt(h.slice(h.length - 2), 16));
  }
  return out;
}

function latin1(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes.charCodeAt(i);
    if (c === 10 || c === 13 || c === 9) out += ' ';
    else if (c >= 32 && c < 127) out += bytes[i];
    else if (c >= 160) out += String.fromCharCode(c);
  }
  return out;
}

// ---------- 对象与流 ----------
function parseObjects(bin) {
  const objects = {};
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  const streamRe = /\bstream(\r\n|\n|\r)/g;
  let m;
  while ((m = re.exec(bin))) {
    const num = parseInt(m[1], 10);
    const start = m.index + m[0].length;
    const endobjIdx = bin.indexOf('endobj', start);
    if (endobjIdx < 0) break;

    let dictEnd = endobjIdx;
    let streamStart = -1;
    let streamEnd = -1;
    streamRe.lastIndex = start;
    const sm = streamRe.exec(bin);
    if (sm && sm.index < endobjIdx) {
      dictEnd = sm.index;
      streamStart = sm.index + sm[0].length;
      const es = bin.indexOf('endstream', streamStart);
      if (es < 0 || es > endobjIdx + 200) {
        streamStart = -1;
      } else {
        streamEnd = es;
        // 去掉流末尾的换行
        while (streamEnd > streamStart && (bin.charCodeAt(streamEnd - 1) === 10 || bin.charCodeAt(streamEnd - 1) === 13)) {
          streamEnd--;
        }
      }
    }
    objects[num] = {
      num: num,
      dict: bin.slice(start, dictEnd),
      streamStart: streamStart,
      streamEnd: streamEnd,
    };
    re.lastIndex = endobjIdx + 6;
  }
  return objects;
}

function decodeStream(obj, bin) {
  if (!obj || obj.streamStart < 0) return null;
  if (obj._decoded !== undefined) return obj._decoded;
  let filters = [];
  const fm = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(obj.dict);
  if (fm) {
    const raw = fm[1];
    filters = raw.charAt(0) === '['
      ? (raw.match(/\/\w+/g) || []).map(function (x) { return x.slice(1); })
      : [raw.slice(1)];
  }
  const rawBytes = binToBytes(bin.slice(obj.streamStart, obj.streamEnd));
  let data = null;
  if (filters.length === 0) {
    data = rawBytes;
  } else if (filters.length === 1 && (filters[0] === 'FlateDecode' || filters[0] === 'Fl')) {
    try {
      data = fflate.unzlibSync(rawBytes);
    } catch (e) {
      try {
        data = fflate.inflateSync(rawBytes);
      } catch (e2) {
        data = null;
      }
    }
  }
  obj._decoded = data ? bytesToBin(data) : null;
  return obj._decoded;
}

// ---------- 字典取值 ----------
function findDictValue(dict, key) {
  if (!dict) return null;
  const re = new RegExp('\\/' + key + '(?![A-Za-z0-9])');
  const m = re.exec(dict);
  if (!m) return null;
  let i = m.index + m[0].length;
  while (i < dict.length && /\s/.test(dict.charAt(i))) i++;
  if (dict.substr(i, 2) === '<<') {
    let depth = 0;
    let j = i;
    while (j < dict.length - 1) {
      if (dict.substr(j, 2) === '<<') { depth++; j += 2; }
      else if (dict.substr(j, 2) === '>>') {
        depth--;
        j += 2;
        if (depth === 0) return { type: 'dict', value: dict.slice(i, j) };
      } else j++;
    }
    return null;
  }
  if (dict.charAt(i) === '[') {
    let depth = 0;
    let j = i;
    while (j < dict.length) {
      const ch = dict.charAt(j);
      if (ch === '[') depth++;
      else if (ch === ']') {
        depth--;
        if (depth === 0) return { type: 'array', value: dict.slice(i, j + 1) };
      }
      j++;
    }
    return null;
  }
  const ref = /^(\d+)\s+(\d+)\s+R/.exec(dict.slice(i, i + 32));
  if (ref) return { type: 'ref', value: parseInt(ref[1], 10) };
  const tok = /^(\/[^\s\/<>\[\]()]+|[^\s\/<>\[\]()]+)/.exec(dict.slice(i, i + 128));
  if (tok) return { type: 'token', value: tok[1] };
  return null;
}

function resolveDictValue(val, objects) {
  if (!val) return '';
  if (val.type === 'dict') return val.value;
  if (val.type === 'ref') {
    const o = objects[val.value];
    return o ? o.dict : '';
  }
  return '';
}

// ---------- ToUnicode CMap ----------
function parseCMap(s) {
  const map = {};
  let codeBytes = 0;

  const csRe = /begincodespacerange([\s\S]*?)endcodespacerange/g;
  let cm;
  while ((cm = csRe.exec(s))) {
    const pair = /<([0-9A-Fa-f]+)>/g;
    let pm;
    while ((pm = pair.exec(cm[1]))) {
      if (!codeBytes) codeBytes = Math.ceil(pm[1].length / 2);
    }
  }

  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let m;
  while ((m = bfcharRe.exec(s))) {
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let pm;
    while ((pm = pairRe.exec(m[1]))) {
      map[pm[1].toUpperCase()] = hexToStr(pm[2]);
      if (!codeBytes) codeBytes = Math.ceil(pm[1].length / 2);
    }
  }

  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrangeRe.exec(s))) {
    const entryRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([\s\S]*?)\])/g;
    let em;
    while ((em = entryRe.exec(m[1]))) {
      const lo = parseInt(em[1], 16);
      const hi = parseInt(em[2], 16);
      const width = em[1].length;
      if (!codeBytes) codeBytes = Math.ceil(width / 2);
      if (hi < lo || hi - lo > 65535) continue;
      if (em[3] !== undefined) {
        const base = hexToStr(em[3]);
        if (!base) continue;
        const head = base.slice(0, base.length - 1);
        const lastCode = base.charCodeAt(base.length - 1);
        for (let c = lo; c <= hi; c++) {
          const key = padHex(c, width);
          map[key] = head + String.fromCharCode(lastCode + (c - lo));
        }
      } else if (em[4] !== undefined) {
        const arr = (em[4].match(/<([0-9A-Fa-f]+)>/g) || []);
        for (let k = 0; k < arr.length && lo + k <= hi; k++) {
          const hex = arr[k].slice(1, -1);
          map[padHex(lo + k, width)] = hexToStr(hex);
        }
      }
    }
  }
  return { map: map, codeBytes: codeBytes || 1 };
}

function padHex(n, width) {
  let s = n.toString(16).toUpperCase();
  while (s.length < width) s = '0' + s;
  return s;
}

function parseFont(fontObj, objects, bin) {
  const dict = fontObj.dict || '';
  const subtype = (/\/Subtype\s*\/(\w+)/.exec(dict) || [])[1] || '';
  let codeBytes = subtype === 'Type0' ? 2 : 1;
  let map = null;
  const tu = findDictValue(dict, 'ToUnicode');
  if (tu && tu.type === 'ref') {
    const cmapStr = decodeStream(objects[tu.value], bin);
    if (cmapStr) {
      const parsed = parseCMap(cmapStr);
      if (parsed.map && Object.keys(parsed.map).length) {
        map = parsed.map;
        if (parsed.codeBytes) codeBytes = parsed.codeBytes;
      }
    }
  }
  return { subtype: subtype, codeBytes: codeBytes, map: map };
}

function decodeFontBytes(bytes, font) {
  if (!font) return latin1(bytes);
  if (font.map) {
    const step = font.codeBytes === 2 ? 2 : 1;
    let out = '';
    for (let i = 0; i + step <= bytes.length; i += step) {
      let key;
      if (step === 2) key = hex2(bytes.charCodeAt(i)) + hex2(bytes.charCodeAt(i + 1));
      else key = hex2(bytes.charCodeAt(i));
      const hit = font.map[key];
      if (hit !== undefined) {
        out += hit;
      } else if (step === 1) {
        const c = bytes.charCodeAt(i);
        if (c >= 32 && c < 127) out += bytes[i];
      }
    }
    return out;
  }
  if (font.codeBytes === 2) {
    // Identity-H 且缺少 ToUnicode 时，仅尽力还原 ASCII
    let out = '';
    for (let i = 0; i + 2 <= bytes.length; i += 2) {
      const code = bytes.charCodeAt(i) * 256 + bytes.charCodeAt(i + 1);
      if (code >= 32 && code < 127) out += String.fromCharCode(code);
    }
    return out;
  }
  return latin1(bytes);
}

// ---------- 内容流解析 ----------
function readLiteralString(s, start) {
  // start 指向 '('，返回 { value, next }
  let i = start + 1;
  let depth = 1;
  let out = '';
  while (i < s.length) {
    const ch = s.charAt(i);
    if (ch === '\\') {
      const n = s.charAt(i + 1);
      if (n === 'n') { out += '\n'; i += 2; }
      else if (n === 'r') { out += '\r'; i += 2; }
      else if (n === 't') { out += '\t'; i += 2; }
      else if (n === 'b') { out += '\b'; i += 2; }
      else if (n === 'f') { out += '\f'; i += 2; }
      else if (n === '\r' || n === '\n') {
        i += 2;
        if (n === '\r' && s.charAt(i) === '\n') i++;
      } else if (n >= '0' && n <= '7') {
        let oct = '';
        let j = i + 1;
        while (j < s.length && oct.length < 3 && s.charAt(j) >= '0' && s.charAt(j) <= '7') {
          oct += s.charAt(j);
          j++;
        }
        out += String.fromCharCode(parseInt(oct, 8) & 0xff);
        i = j;
      } else {
        out += n;
        i += 2;
      }
      continue;
    }
    if (ch === '(') {
      depth++;
      out += ch;
      i++;
      continue;
    }
    if (ch === ')') {
      depth--;
      if (depth === 0) return { value: out, next: i + 1 };
      out += ch;
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  return { value: out, next: i };
}

function readHexString(s, start) {
  let i = start + 1;
  let hex = '';
  while (i < s.length && s.charAt(i) !== '>') {
    const ch = s.charAt(i);
    if (/[0-9a-fA-F]/.test(ch)) hex += ch;
    i++;
  }
  if (hex.length % 2 === 1) hex += '0';
  let out = '';
  for (let k = 0; k < hex.length; k += 2) {
    out += String.fromCharCode(parseInt(hex.slice(k, k + 2), 16));
  }
  return { value: out, next: i + 1 };
}

function extractPageText(page, objects, bin) {
  const resDict = resolveDictValue(findDictValue(page.dict, 'Resources'), objects) || page._resDict || '';
  const fontDict = resolveDictValue(findDictValue(resDict, 'Font'), objects);
  const fonts = {};
  if (fontDict) {
    const fre = /\/([^\s\/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g;
    let fm;
    while ((fm = fre.exec(fontDict))) {
      const fo = objects[parseInt(fm[2], 10)];
      if (fo) fonts[fm[1]] = parseFont(fo, objects, bin);
    }
  }

  const contVal = findDictValue(page.dict, 'Contents');
  let content = '';
  if (contVal) {
    if (contVal.type === 'ref') {
      content = decodeStream(objects[contVal.value], bin) || '';
    } else if (contVal.type === 'array') {
      const refs = contVal.value.match(/(\d+)\s+\d+\s+R/g) || [];
      for (let i = 0; i < refs.length; i++) {
        content += (decodeStream(objects[parseInt(refs[i], 10)], bin) || '') + '\n';
      }
    }
  }
  if (!content) return '';

  let out = '';
  let currentFont = null;
  let lastY = null;
  let stack = [];
  let arrayStack = [];
  let i = 0;
  const len = content.length;

  function newline() {
    if (out.length && out.charAt(out.length - 1) !== '\n') out += '\n';
  }
  function space() {
    if (out.length && !/\s/.test(out.charAt(out.length - 1))) out += ' ';
  }
  function show(bytes) {
    const text = decodeFontBytes(bytes, currentFont);
    if (text) out += text;
  }

  function handleOp(op) {
    if (op === 'Tf') {
      const nameTok = stack[stack.length - 2];
      if (nameTok && nameTok.t === 'name') currentFont = fonts[nameTok.v] || null;
    } else if (op === 'Tj') {
      const s0 = stack[stack.length - 1];
      if (s0 && s0.t === 'str') show(s0.v);
    } else if (op === 'TJ') {
      const arr = stack[stack.length - 1];
      if (arr && arr.t === 'arr') {
        let prevText = '';
        for (let k = 0; k < arr.v.length; k++) {
          const item = arr.v[k];
          if (item.t === 'str') {
            const text = decodeFontBytes(item.v, currentFont);
            if (text) {
              out += text;
              prevText = text;
            }
          } else if (item.t === 'num' && item.v <= -180) {
            const lastCh = out.charAt(out.length - 1);
            const nextItem = arr.v[k + 1];
            let nextText = '';
            if (nextItem && nextItem.t === 'str') nextText = decodeFontBytes(nextItem.v, currentFont);
            if (lastCh && /[A-Za-z0-9]/.test(lastCh) && nextText && /^[A-Za-z0-9]/.test(nextText)) {
              space();
            }
          }
        }
      }
    } else if (op === "'") {
      newline();
      const s0 = stack[stack.length - 1];
      if (s0 && s0.t === 'str') show(s0.v);
    } else if (op === '"') {
      newline();
      const s0 = stack[stack.length - 1];
      if (s0 && s0.t === 'str') show(s0.v);
    } else if (op === 'Td' || op === 'TD') {
      const ty = stack[stack.length - 1];
      const tx = stack[stack.length - 2];
      if (ty && ty.t === 'num' && Math.abs(ty.v) > 1.2) newline();
      else if (tx && tx.t === 'num' && tx.v > 0 && ty && ty.t === 'num' && Math.abs(ty.v) <= 1.2 && tx.v > 3) {
        // 同一行内较大的水平位移，视作间隔
        space();
      }
    } else if (op === 'T*') {
      newline();
    } else if (op === 'Tm') {
      const f = stack[stack.length - 1];
      if (f && f.t === 'num') {
        if (lastY !== null && Math.abs(f.v - lastY) > 1.2) newline();
        lastY = f.v;
      }
    } else if (op === 'BT') {
      if (out.length) newline();
      lastY = null;
    } else if (op === 'ET') {
      newline();
    }
  }

  while (i < len) {
    const ch = content.charAt(i);
    if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === '\f' || ch === '\0') {
      i++;
      continue;
    }
    if (ch === '%') {
      while (i < len && content.charAt(i) !== '\n' && content.charAt(i) !== '\r') i++;
      continue;
    }
    if (ch === '(') {
      const r = readLiteralString(content, i);
      const tok = { t: 'str', v: r.value };
      if (arrayStack.length) arrayStack[arrayStack.length - 1].push(tok); else stack.push(tok);
      i = r.next;
      continue;
    }
    if (ch === '<') {
      if (content.charAt(i + 1) === '<') {
        // 内联字典：跳过到匹配的 >>
        let depth = 0;
        let j = i;
        while (j < len - 1) {
          if (content.substr(j, 2) === '<<') { depth++; j += 2; }
          else if (content.substr(j, 2) === '>>') { depth--; j += 2; if (depth === 0) break; }
          else j++;
        }
        i = j;
        continue;
      }
      const r = readHexString(content, i);
      const tok = { t: 'str', v: r.value };
      if (arrayStack.length) arrayStack[arrayStack.length - 1].push(tok); else stack.push(tok);
      i = r.next;
      continue;
    }
    if (ch === '[') {
      arrayStack.push([]);
      i++;
      continue;
    }
    if (ch === ']') {
      const arr = arrayStack.pop() || [];
      const tok = { t: 'arr', v: arr };
      if (arrayStack.length) arrayStack[arrayStack.length - 1].push(tok); else stack.push(tok);
      i++;
      continue;
    }
    if (ch === '/') {
      let j = i + 1;
      let name = '';
      while (j < len && !/[\s\[\]<>()\/%{}]/.test(content.charAt(j))) {
        if (content.charAt(j) === '#' && j + 2 < len) {
          name += String.fromCharCode(parseInt(content.substr(j + 1, 2), 16));
          j += 3;
        } else {
          name += content.charAt(j);
          j++;
        }
      }
      const tok = { t: 'name', v: name };
      if (arrayStack.length) arrayStack[arrayStack.length - 1].push(tok); else stack.push(tok);
      i = j;
      continue;
    }
    if (ch === '{' || ch === '}') {
      i++;
      continue;
    }
    if (ch === '>' || ch === ')') {
      // 孤立的定界符（不属于字符串/数组/字典），跳过，避免主循环不前进
      i++;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '.' || (ch >= '0' && ch <= '9')) {
      let j = i + 1;
      while (j < len && /[0-9.\-+eE]/.test(content.charAt(j))) j++;
      const num = parseFloat(content.slice(i, j));
      if (!isNaN(num)) {
        const tok = { t: 'num', v: num };
        if (arrayStack.length) arrayStack[arrayStack.length - 1].push(tok); else stack.push(tok);
      }
      i = j;
      continue;
    }
    // 操作符或特殊符号
    let j = i;
    let op = '';
    if (ch === "'" || ch === '"') {
      op = ch;
      j = i + 1;
    } else {
      while (j < len && !/[\s\[\]<>()\/%{}]/.test(content.charAt(j))) j++;
      op = content.slice(i, j);
      if (j <= i) {
        // 兜底：任何未识别的定界符都必须推进游标，防止死循环
        i++;
        stack = [];
        arrayStack = [];
        continue;
      }
    }
    i = j;
    if (op === 'BI') {
      // 跳过内联图片：BI ... ID <binary> EI
      const idIdx = content.indexOf('ID', i);
      if (idIdx < 0) break;
      let eiIdx = idIdx + 2;
      let found = -1;
      while (eiIdx < len - 1) {
        const p = content.indexOf('EI', eiIdx);
        if (p < 0) break;
        if (/\s/.test(content.charAt(p - 1)) && (p + 2 >= len || /\s/.test(content.charAt(p + 2)))) {
          found = p + 2;
          break;
        }
        eiIdx = p + 2;
      }
      if (found < 0) break;
      i = found;
      stack = [];
      arrayStack = [];
      continue;
    }
    handleOp(op);
    stack = [];
    arrayStack = [];
  }

  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

// ---------- 页面树 ----------
function collectPages(objects) {
  const pages = [];
  const visited = {};
  let catalog = null;
  const keys = Object.keys(objects);
  for (let i = 0; i < keys.length; i++) {
    const o = objects[keys[i]];
    if (/\/Type\s*\/Catalog/.test(o.dict)) {
      catalog = o;
      break;
    }
  }
  function walk(num, resDict) {
    if (visited[num]) return;
    visited[num] = true;
    const o = objects[num];
    if (!o) return;
    const ownRes = findDictValue(o.dict, 'Resources');
    const nextRes = ownRes ? resolveDictValue(ownRes, objects) : resDict;
    if (/\/Type\s*\/Page(?![s\w])/.test(o.dict)) {
      o._resDict = nextRes || '';
      pages.push(o);
      return;
    }
    const kids = findDictValue(o.dict, 'Kids');
    if (kids && kids.type === 'array') {
      const refs = kids.value.match(/(\d+)\s+\d+\s+R/g) || [];
      for (let i = 0; i < refs.length; i++) walk(parseInt(refs[i], 10), nextRes);
    }
  }
  if (catalog) {
    const p = findDictValue(catalog.dict, 'Pages');
    if (p && p.type === 'ref') walk(p.value, '');
  }
  if (!pages.length) {
    keys.map(function (k) { return parseInt(k, 10); }).sort(function (a, b) { return a - b; }).forEach(function (n) {
      const o = objects[n];
      if (o && /\/Type\s*\/Page(?![s\w])/.test(o.dict)) {
        const ownRes = findDictValue(o.dict, 'Resources');
        o._resDict = ownRes ? resolveDictValue(ownRes, objects) : '';
        pages.push(o);
      }
    });
  }
  return pages;
}

function extractPdfText(bytes) {
  const bin = bytesToBin(bytes);
  const objects = parseObjects(bin);

  // 展开对象流（PDF 1.5+ 压缩对象）
  const nums = Object.keys(objects);
  for (let i = 0; i < nums.length; i++) {
    const o = objects[nums[i]];
    if (!/\/Type\s*\/ObjStm/.test(o.dict)) continue;
    const decoded = decodeStream(o, bin);
    if (!decoded) continue;
    const nMatch = /\/N\s+(\d+)/.exec(o.dict);
    const fMatch = /\/First\s+(\d+)/.exec(o.dict);
    if (!nMatch || !fMatch) continue;
    const n = parseInt(nMatch[1], 10);
    const first = parseInt(fMatch[1], 10);
    const header = decoded.slice(0, first).trim().split(/\s+/).map(function (x) { return parseInt(x, 10); });
    for (let k = 0; k < n && k * 2 + 1 < header.length; k++) {
      const objNum = header[k * 2];
      const off = header[k * 2 + 1];
      const start = first + off;
      const end = k + 1 < n ? first + header[(k + 1) * 2 + 1] : decoded.length;
      if (!objects[objNum]) {
        objects[objNum] = { num: objNum, dict: decoded.slice(start, end), streamStart: -1, streamEnd: -1 };
      }
    }
  }

  const encrypted = /\/Encrypt\b/.test(bin);
  const pages = collectPages(objects);
  const result = [];
  for (let i = 0; i < pages.length; i++) {
    let text = '';
    if (!encrypted) {
      try {
        text = extractPageText(pages[i], objects, bin);
      } catch (e) {
        text = '';
      }
    }
    result.push({ page: i + 1, text: text });
  }
  return { pages: result, encrypted: encrypted, pageCount: pages.length };
}

export default { extractPdfText: extractPdfText };
