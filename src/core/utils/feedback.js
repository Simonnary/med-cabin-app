// 问答反馈与「AI 自我优化」本地记忆：
//   - 对 AI 反馈：👍 有用 / 👎 没帮助（可补充纠正说明）。记录保存在本机，后续遇到相似问题时
//     由 buildGuidance() 生成一段「用户反馈纠正记忆」注入系统提示词，提醒模型参考用户的纠正与易错点。
//   - 对作者反馈：由 services/feedback.js 通过云函数 medImport 的 feedback action 写入云端。
const FEEDBACK_KEY = 'med_feedback_v1';
const MAX_FEEDBACK = 200;

// 中文停用二元词：不参与「相似问题」匹配，避免“什么/怎么”之类造成误召回
const STOP_BIGRAMS = {
  '什么': true, '怎么': true, '如何': true, '哪些': true, '哪个': true, '的是': true, '有哪': true,
  '可以': true, '需要': true, '是否': true, '请问': true, '一下': true, '这个': true, '那个': true,
  '以及': true, '还是': true, '或者': true, '为什么': true, '怎样': true, '吗？': true, '多少': true,
};

function readAll() {
  try {
    const v = wx.getStorageSync(FEEDBACK_KEY);
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}

function writeAll(list) {
  try {
    wx.setStorageSync(FEEDBACK_KEY, list);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: '本地存储空间不足，反馈未保存' };
  }
}

function genId() {
  return 'fb_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function cleanEntry(entry) {
  const e = entry || {};
  return {
    id: e.id || genId(),
    createdAt: e.createdAt || Date.now(),
    updatedAt: e.updatedAt || e.createdAt || Date.now(),
    target: e.target === 'author' ? 'author' : 'ai',
    useful: e.useful === true ? true : (e.useful === false ? false : null),
    qaId: String(e.qaId || '').slice(0, 80),
    question: String(e.question || '').slice(0, 500),
    answer: String(e.answer || '').slice(0, 2000),
    note: String(e.note || '').trim().slice(0, 1000),
    model: String(e.model || '').slice(0, 80),
    engine: String(e.engine || '').slice(0, 80),
    scopeDocId: String(e.scopeDocId || '').slice(0, 80),
    status: String(e.status || 'local').slice(0, 20),
    sentAt: e.sentAt || 0,
  };
}

function listFeedback() {
  return readAll();
}

function getFeedback(id) {
  const list = readAll();
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}

function addFeedback(entry) {
  const item = cleanEntry(entry);
  const list = readAll();
  list.push(item);
  if (list.length > MAX_FEEDBACK) list.splice(0, list.length - MAX_FEEDBACK);
  const res = writeAll(list);
  if (!res.ok) throw new Error(res.error);
  return item;
}

function updateFeedback(id, patch) {
  const list = readAll();
  let found = null;
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) {
      found = cleanEntry(Object.assign({}, list[i], patch || {}, { id: list[i].id, createdAt: list[i].createdAt, updatedAt: Date.now() }));
      list[i] = found;
      break;
    }
  }
  if (!found) return null;
  const res = writeAll(list);
  if (!res.ok) throw new Error(res.error);
  return found;
}

function clearFeedback() {
  writeAll([]);
}

// 把文本切成用于相似度匹配的词元：英文/数字按词，中文按二元滑窗（过滤停用词）
function tokensOf(text) {
  const s = String(text || '').toLowerCase().replace(/\s+/g, '');
  const out = {};
  const ascii = s.match(/[a-z0-9]{2,}/g) || [];
  for (let i = 0; i < ascii.length; i++) out[ascii[i]] = true;
  const cjkRuns = s.match(/[\u4e00-\u9fff]+/g) || [];
  for (let r = 0; r < cjkRuns.length; r++) {
    const run = cjkRuns[r];
    for (let i = 0; i + 1 < run.length; i++) {
      const bg = run.slice(i, i + 2);
      if (!STOP_BIGRAMS[bg]) out[bg] = true;
    }
  }
  return Object.keys(out);
}

function overlapCount(aTokens, bTokens) {
  const set = {};
  for (let i = 0; i < bTokens.length; i++) set[bTokens[i]] = true;
  let n = 0;
  for (let i = 0; i < aTokens.length; i++) if (set[aTokens[i]]) n++;
  return n;
}

// 找出与当前问题相关、且值得注入提示词的历史 AI 反馈（点踩或带纠正说明）
function relevantFeedback(question, limit) {
  const qt = tokensOf(question);
  if (!qt.length) return [];
  const max = limit || 3;
  const need = qt.length >= 4 ? 2 : 1;
  const rows = [];
  const list = readAll();
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.target !== 'ai') continue;
    const isNegative = e.useful === false;
    const hasNote = !!(e.note && e.note.trim());
    if (!isNegative && !hasNote) continue;
    const et = tokensOf(e.question + ' ' + (e.note || ''));
    const score = overlapCount(qt, et);
    if (score >= need) rows.push({ e: e, score: score });
  }
  rows.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    // 有纠正文字的优先；同分时较新的优先
    const an = (a.e.note ? 1 : 0), bn = (b.e.note ? 1 : 0);
    if (bn !== an) return bn - an;
    return (b.e.updatedAt || b.e.createdAt || 0) - (a.e.updatedAt || a.e.createdAt || 0);
  });
  return rows.slice(0, max).map(function (r) { return r.e; });
}

// 生成追加到系统提示词里的「用户反馈纠正记忆」；没有相关反馈时返回空字符串
function buildGuidance(question, opts) {
  const entries = relevantFeedback(question, opts && opts.limit);
  if (!entries.length) return '';
  const lines = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const q = String(e.question || '').trim().slice(0, 80) || '类似问题';
    const parts = ['- 关于「' + q + '」：用户反馈上次回答不够准确或没有解决问题。'];
    if (e.note) parts.push('用户补充/纠正：' + e.note);
    else parts.push('请严格依据资料原文重新核对，分点说明并明确教材之间的差异，不要照搬上次的说法。');
    lines.push(parts.join(' '));
  }
  return lines.join('\n');
}

// 兼容测试/界面：读取某条问答的反馈状态（最新一条 AI 反馈 + 最新一条作者反馈）
function forQa(qaId) {
  const list = readAll().filter(function (x) { return x.qaId === qaId; });
  let ai = null, author = null;
  for (let i = 0; i < list.length; i++) {
    if (list[i].target === 'ai') ai = list[i];
    else if (list[i].target === 'author') author = list[i];
  }
  return { ai: ai, author: author };
}

export default {
  FEEDBACK_KEY: FEEDBACK_KEY,
  listFeedback: listFeedback,
  getFeedback: getFeedback,
  addFeedback: addFeedback,
  updateFeedback: updateFeedback,
  clearFeedback: clearFeedback,
  tokensOf: tokensOf,
  relevantFeedback: relevantFeedback,
  buildGuidance: buildGuidance,
  forQa: forQa,
};
