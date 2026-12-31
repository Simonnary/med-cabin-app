import __mod0_files from './files.js';

// 思维导图：仅用原文标题层级或模型输出的结构化大纲，不编造医学内容
// buildFromHeadings 从片段 headings 还原「资料主题 > 大类 > 子项」；flatten 供列表渲染；renderImage 生成导图图片

function buildFromHeadings(ranked, rootTitle) {
  const root = { title: String(rootTitle || '资料结构'), depth: 0, children: [] };
  const byKey = {};
  let added = 0;
  for (let i = 0; i < ranked.length; i++) {
    const hs = (ranked[i].chunk && ranked[i].chunk.headings) || [];
    if (!hs.length) continue;
    let parent = root;
    let path = '';
    for (let j = 0; j < hs.length; j++) {
      const title = String(hs[j] || '').replace(/^#+\s*/, '').trim();
      if (!title) continue;
      path += ' > ' + title;
      if (!byKey[path]) {
        if (added >= 45) break;
        const node = { title: title, depth: j + 1, children: [] };
        parent.children.push(node);
        byKey[path] = node;
        added++;
      }
      parent = byKey[path];
    }
  }
  if (!root.children.length) return null;
  return [root];
}

// 从全量片段提取去重后的原文标题目录，供大模型组织完整导图层级
function catalogFromChunks(chunks) {
  const seen = {};
  const lines = [];
  for (let i = 0; i < chunks.length; i++) {
    const hs = (chunks[i] && chunks[i].headings) || [];
    for (let j = 0; j < hs.length; j++) {
      const path = hs.slice(0, j + 1).join(' > ');
      if (seen[path]) continue;
      seen[path] = true;
      lines.push(new Array(j + 1).join('  ') + '- ' + hs[j]);
      if (lines.length >= 60) return lines;
    }
  }
  return lines;
}

function flatten(nodes) {
  const out = [];
  function walk(list, depth) {
    for (let i = 0; i < list.length; i++) {
      const n = list[i] || {};
      out.push({
        title: String(n.title || ''),
        depth: depth,
        key: depth + '-' + out.length,
        hasChildren: !!(n.children && n.children.length),
      });
      if (n.children && n.children.length) walk(n.children, depth + 1);
    }
  }
  walk(nodes || [], 0);
  return out;
}

const COLORS = ['#0E7C66', '#1F8A70', '#2E9B80', '#5BB49C', '#8BCBB8'];

function renderImage(nodes, opts) {
  const rows = flatten(nodes);
  if (!rows.length || typeof wx === 'undefined' || !wx.createOffscreenCanvas) {
    return Promise.resolve('');
  }
  const W = 900;
  const PAD = 30;
  const ROW_H = 52;
  const BOX_H = 38;
  const COL_X = [30, 240, 460, 680];
  const H = Math.max(220, Math.min(3600, PAD * 2 + rows.length * ROW_H));

  let canvas;
  try {
    canvas = wx.createOffscreenCanvas({ type: '2d', width: W, height: H });
  } catch (e) {
    return Promise.resolve('');
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve('');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#0E7C66';
  ctx.fillRect(0, 0, W, 6);

  // 计算每个节点的 x / y 与父节点连线坐标
  const placed = [];
  const parentPos = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const depth = Math.min(3, r.depth);
    const x = COL_X[depth];
    const y = PAD + i * ROW_H + (ROW_H - BOX_H) / 2;
    ctx.font = (depth === 0 ? 'bold 23px sans-serif' : '21px sans-serif');
    const text = r.title.length > 22 ? r.title.slice(0, 21) + '…' : r.title;
    const tw = Math.min(COL_X[Math.min(3, depth + 1)] - x - 34, Math.ceil(ctx.measureText(text).width) + 28);
    placed.push({ x: x, y: y, w: Math.max(90, tw), h: BOX_H, depth: depth, text: text });
    parentPos[depth] = { x: x, y: y + BOX_H / 2, w: Math.max(90, tw) };
  }

  // 连线（按层级缩进连接上一个同级/父级节点）
  ctx.lineWidth = 2;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.depth === 0) continue;
    const cur = placed[i];
    let parent = null;
    for (let j = i - 1; j >= 0; j--) {
      if (rows[j].depth < r.depth) { parent = placed[j]; break; }
    }
    if (!parent) continue;
    ctx.strokeStyle = COLORS[Math.min(4, r.depth)] || '#8BCBB8';
    const x1 = parent.x + parent.w;
    const y1 = parent.y + parent.h / 2;
    const x2 = cur.x;
    const y2 = cur.y + cur.h / 2;
    const mid = x1 + (x2 - x1) * 0.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(mid, y1, mid, y2, x2, y2);
    ctx.stroke();
  }

  // 节点
  for (let i = 0; i < placed.length; i++) {
    const p = placed[i];
    const color = COLORS[Math.min(4, p.depth)] || '#8BCBB8';
    ctx.fillStyle = p.depth === 0 ? '#0E7C66' : '#FFFFFF';
    ctx.strokeStyle = color;
    ctx.lineWidth = p.depth === 0 ? 0 : 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(p.x, p.y, p.w, p.h, 10);
    else ctx.rect(p.x, p.y, p.w, p.h);
    if (p.depth === 0) ctx.fill();
    else { ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = p.depth === 0 ? '#FFFFFF' : '#17211E';
    ctx.font = (p.depth === 0 ? 'bold 23px sans-serif' : '21px sans-serif');
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, p.x + 14, p.y + p.h / 2 + 1);
  }

  return new Promise(function (resolve) {
    wx.canvasToTempFilePath({
      canvas: canvas,
      x: 0,
      y: 0,
      width: W,
      height: H,
      destWidth: W * 2,
      destHeight: H * 2,
      fileType: 'png',
      success: function (res) {
        const p = res && res.tempFilePath;
        if (!p) { resolve(''); return; }
        try {
          const files = __mod0_files;
          resolve(files.saveSnippet(p, (opts && opts.name) || ('mindmap_' + Date.now())) || p);
        } catch (e) { resolve(p); }
      },
      fail: function () { resolve(''); },
    });
  });
}

export default {
  buildFromHeadings: buildFromHeadings,
  catalogFromChunks: catalogFromChunks,
  flatten: flatten,
  renderImage: renderImage,
};
