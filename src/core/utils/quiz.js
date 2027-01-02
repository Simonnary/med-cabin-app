import __mod0_store from './store.js';
import __mod1_llm from './llm.js';
import __mod2_page_images from './page-images.js';
import __mod3_cloud_kb from './cloud-kb.js';
import __mod4_features from './features.js';
import __mod5_data_quiz_bank from '../data/quiz-bank.js';
import __mod6_data_subjects from '../data/subjects.js';

// utils/quiz.js — 刷题小游戏：出题、判分、错题本、战绩
const store = __mod0_store;
const llm = __mod1_llm;
const pageImages = __mod2_page_images;
const cloudKb = __mod3_cloud_kb;
const features = __mod4_features;
const quizBank = __mod5_data_quiz_bank;
const { SUBJECTS } = __mod6_data_subjects;

const WRONG_KEY = 'med_quiz_wrong_v1';
const FAV_KEY = 'med_quiz_fav_v1';
const STATS_KEY = 'med_quiz_stats_v1';
const ROUND_SIZE = 10;
const QUESTION_TIMEOUT = 30; // 秒

// ---------- 知识点抽取 ----------
function allPoints() {
  const out = [];
  SUBJECTS.forEach(function (s) {
    (s.points || []).forEach(function (p) {
      out.push({ subjectId: s.id, subjectName: s.name, title: p.title, content: p.content });
    });
  });
  return out;
}

function randomPoints(n, subjectId) {
  let pool = allPoints();
  if (subjectId) pool = pool.filter(function (p) { return p.subjectId === subjectId; });
  const shuffled = pool.slice().sort(function () { return Math.random() - 0.5; });
  return shuffled.slice(0, Math.min(n, shuffled.length));
}

// ---------- AI 出题 ----------
function buildPrompt(point) {
  return [
    { role: 'system', content: '你是医学考试出题老师。根据给定的知识点原文，出一道单项选择题（5 个选项 A-E，只有 1 个正确答案）。严格依据原文，不要编造。只输出 JSON，不要多余文字。' },
    { role: 'user', content:
'知识点：' + point.title + '\n原文：' + point.content + '\n\n' +
'请输出如下 JSON（不要 markdown 代码块）：\n' +
'{\n' +
'  "question": "题干（不要带选项）",\n' +
'  "options": ["选项A","选项B","选项C","选项D","选项E"],\n' +
'  "answerIndex": 0-4 的数字（正确选项下标）,\n' +
'  "explanation": "一句话解析，说明为什么选这个"\n' +
'}' }
  ];
}

async function askOne(settings, point) {
  // 无 AI 版（lite）：不做实时 AI 出题，只走云端预生成题库
  if (!features.isOn('quizAi')) throw new Error('当前版本未开放 AI 出题');
  const res = await llm.chat({
    settings: settings,
    messages: buildPrompt(point),
    json: true,
    timeout: 60000,
  });
  const text = String(res.content || '').trim();
  // 去掉可能的 markdown 包裹
  const cleaned = text.replace(/^```(json)?/i, '').replace(/```$/, '').trim();
  const obj = JSON.parse(cleaned);
  if (!obj.question || !Array.isArray(obj.options) || obj.options.length < 4) {
    throw new Error('题目格式不对');
  }
  if (typeof obj.answerIndex !== 'number' || obj.answerIndex < 0 || obj.answerIndex >= obj.options.length) {
    throw new Error('答案下标越界');
  }
  return {
    question: obj.question,
    options: obj.options.slice(0, 5),
    answerIndex: obj.answerIndex,
    explanation: obj.explanation || '',
    subjectId: point.subjectId,
    subjectName: point.subjectName,
    pointTitle: point.title,
    pointContent: point.content,
    source: 'textbook',
  };
}

// ---------- L2：基于资料库片段出题 ----------
function randomChunkFromLib() {
  const docs = store.getDocs();
  const validDocs = docs.filter(function (d) { return d.chunkCount > 0; });
  if (!validDocs.length) return null;
  const doc = validDocs[Math.floor(Math.random() * validDocs.length)];
  const chunks = store.getChunks(doc.id);
  if (!chunks.length) return null;
  const chunk = chunks[Math.floor(Math.random() * chunks.length)];
  return { doc: doc, chunk: chunk };
}

function buildChunkPrompt(doc, chunk) {
  return [
    { role: 'system', content: '你是医学考试出题老师。根据给定的资料库原文片段，出一道单项选择题（5 个选项 A-E，只有 1 个正确答案）。严格依据原文，不要编造。只输出 JSON，不要多余文字。' },
    { role: 'user', content:
'资料：' + doc.name + '\n原文片段：' + (chunk.text || '').slice(0, 800) + '\n\n' +
'请输出如下 JSON（不要 markdown 代码块）：\n' +
'{\n' +
'  "question": "题干（不要带选项）",\n' +
'  "options": ["选项A","选项B","选项C","选项D","选项E"],\n' +
'  "answerIndex": 0-4 的数字（正确选项下标）,\n' +
'  "explanation": "一句话解析，说明为什么选这个"\n' +
'}' }
  ];
}

async function askOneFromLib(settings) {
  // 无 AI 版（lite）：资料库实时出题依赖大模型，此版本不开放
  if (!features.isOn('quizAi')) throw new Error('当前版本未开放 AI 出题');
  const picked = randomChunkFromLib();
  if (!picked) throw new Error('资料库没有可出题的片段');
  const { doc, chunk } = picked;
  const res = await llm.chat({
    settings: settings,
    messages: buildChunkPrompt(doc, chunk),
    json: true,
    timeout: 60000,
  });
  const text = String(res.content || '').trim();
  const cleaned = text.replace(/^```(json)?/i, '').replace(/```$/, '').trim();
  const obj = JSON.parse(cleaned);
  if (!obj.question || !Array.isArray(obj.options) || obj.options.length < 4) {
    throw new Error('题目格式不对');
  }
  if (typeof obj.answerIndex !== 'number' || obj.answerIndex < 0 || obj.answerIndex >= obj.options.length) {
    throw new Error('答案下标越界');
  }
  // 解析页图路径
  let pageImage = '';
  try {
    pageImage = await pageImages.resolve(doc, chunk.page);
  } catch (e) { pageImage = ''; }
  return {
    question: obj.question,
    options: obj.options.slice(0, 5),
    answerIndex: obj.answerIndex,
    explanation: obj.explanation || '',
    subjectId: 'lib',
    subjectName: doc.name,
    pointTitle: doc.name,
    pointContent: (chunk.text || '').slice(0, 300),
    source: 'lib',
    docId: doc.id,
    page: chunk.page,
    pageImage: pageImage,
  };
}

// ---------- L3：基于云端教材 / 医学题库原文片段出题 ----------
const PREBUILT_CACHE_KEY = 'med_quiz_prebuilt_v1';
const PREBUILT_BATCH = 5;
const PREBUILT_MAX = 8;
const PREBUILT_MIN_TRIGGER = 3;
const PREBUILT_RECENT_MAX = 40;
const prefetching = {};

function bankKeyOf(kind) {
  return kind === 'qbank' ? 'qbank' : 'textbook';
}

function readPrebuiltCache() {
  const raw = store.read(PREBUILT_CACHE_KEY, null);
  const out = {
    textbook: { items: [], recent: [] },
    qbank: { items: [], recent: [] },
  };
  if (!raw || typeof raw !== 'object') return out;
  ['textbook', 'qbank'].forEach(function (k) {
    const s = raw[k];
    if (s && typeof s === 'object') {
      out[k].items = Array.isArray(s.items) ? s.items : [];
      out[k].recent = Array.isArray(s.recent) ? s.recent : [];
    }
  });
  return out;
}

function savePrebuiltCache(cache) {
  try { store.write(PREBUILT_CACHE_KEY, cache); } catch (e) { /* 本地缓存失败不影响出题 */ }
}

function normalizePrebuiltQuestion(raw, kind) {
  if (!raw || !raw.question || !Array.isArray(raw.options) || raw.options.length !== 5) return null;
  const ans = parseInt(raw.answerIndex, 10);
  if (!(ans >= 0 && ans < 5)) return null;
  const bookName = raw.bookName || raw.pointTitle || (kind === 'qbank' ? '医学题库' : '云端教材');
  const bookId = raw.bookId || raw.docId || '';
  return {
    id: raw.id || '',
    question: raw.question,
    options: raw.options.slice(0, 5),
    answerIndex: ans,
    explanation: raw.explanation || '',
    subjectId: raw.subjectId || (kind === 'qbank' ? 'qbank_' : 'cloudkb_') + bookId,
    subjectName: raw.subjectName || raw.shortName || bookName,
    pointTitle: raw.pointTitle || bookName,
    chapterName: raw.chapterName || raw.chapter || '',
    bookName: bookName,
    pointContent: raw.pointContent || '',
    source: kind,
    docId: bookId,
    pageSet: raw.pageSet || '',
    page: raw.page || null,
    pageImage: '',
    prebuilt: true,
  };
}

function markRecent(slot, id) {
  if (!id) return;
  slot.recent = slot.recent.filter(function (x) { return x !== id; });
  slot.recent.push(id);
  if (slot.recent.length > PREBUILT_RECENT_MAX) slot.recent = slot.recent.slice(-PREBUILT_RECENT_MAX);
}

function stashPrebuilt(kind, questions) {
  if (!questions || !questions.length) return;
  const cache = readPrebuiltCache();
  const key = bankKeyOf(kind);
  const slot = cache[key];
  const seen = {};
  slot.items.forEach(function (q) { if (q && q.id) seen[q.id] = true; });
  questions.forEach(function (q) {
    if (!q || !q.id || seen[q.id]) return;
    if (!normalizePrebuiltQuestion(q, kind)) return;
    seen[q.id] = true;
    slot.items.push(q);
  });
  while (slot.items.length > PREBUILT_MAX) slot.items.shift();
  cache[key] = slot;
  savePrebuiltCache(cache);
}

function takePrebuilt(kind) {
  const cache = readPrebuiltCache();
  const key = bankKeyOf(kind);
  const slot = cache[key];
  while (slot.items.length) {
    const raw = slot.items.shift();
    const q = normalizePrebuiltQuestion(raw, kind);
    if (!q) continue;
    if (q.id) markRecent(slot, q.id);
    cache[key] = slot;
    savePrebuiltCache(cache);
    return q;
  }
  cache[key] = slot;
  return null;
}

function prefetchPrebuilt(kind) {
  const key = bankKeyOf(kind);
  const slot = readPrebuiltCache()[key];
  if (slot.items.length >= PREBUILT_MIN_TRIGGER) return Promise.resolve(slot.items.length);
  if (prefetching[key]) return prefetching[key];
  const exclude = slot.recent.concat(slot.items.map(function (q) { return q.id; })).filter(Boolean).slice(-60);
  const p = cloudKb.quizFetch({ bank: key, count: PREBUILT_BATCH, exclude: exclude }).then(function (res) {
    stashPrebuilt(kind, res.questions || []);
    return readPrebuiltCache()[key].items.length;
  }).catch(function () {
    return slot.items.length;
  });
  prefetching[key] = p;
  p.then(function () { if (prefetching[key] === p) delete prefetching[key]; });
  return p;
}

// 供刷题主页选云端来源时预热本地缓存
function prefetchFromBank(bank) {
  const kind = bank === 'qbank' ? 'qbank' : (bank === 'cloudkb' || bank === 'textbook' ? 'cloudkb' : '');
  if (!kind) return Promise.resolve(0);
  return prefetchPrebuilt(kind);
}

// 原页图先查本地缓存；未缓存时调用 renderPage（云端已有页图会 HEAD 短路），再下载缓存
async function resolveBankPage(q) {
  if (!q || !q.docId || !q.pageSet || !q.page) return '';
  const local = pageImages.localPage(q.pageSet, q.page);
  if (local) return local;
  const vdoc = {
    id: q.docId,
    name: q.bookName || '',
    kind: 'txt',
    ext: 'md',
    pageSet: q.pageSet,
    cloudKb: true,
  };
  try {
    await cloudKb.ensurePageBy(q.docId, q.pageSet, q.page);
  } catch (e) { /* 渲染失败仍尝试下载已有页图 */ }
  let pageImage = '';
  try { pageImage = await pageImages.resolve(vdoc, q.page); } catch (e) { pageImage = ''; }
  return pageImage || '';
}

async function hydrateBankQuestion(q) {
  const out = Object.assign({}, q);
  out.pageImage = await resolveBankPage(out);
  return out;
}

async function askOneFromBank(settings, bank) {
  const kind = bank === 'qbank' ? 'qbank' : 'cloudkb';
  const cloudBank = kind === 'qbank' ? 'qbank' : 'textbook';

  // 1) 本地预生成缓存优先：秒开，不调用 AI
  let q = takePrebuilt(kind);

  // 2) 本地没有时，从云端预生成题库拉一批（剩下的进本地缓存）
  if (!q) {
    try {
      const res = await cloudKb.quizFetch({ bank: cloudBank, count: PREBUILT_BATCH });
      const list = (res.questions || []).map(function (raw) {
        return normalizePrebuiltQuestion(raw, kind);
      }).filter(Boolean);
      if (list.length) {
        q = list.shift();
        if (q.id) {
          const cache = readPrebuiltCache();
          const slot = cache[bankKeyOf(kind)];
          markRecent(slot, q.id);
          cache[bankKeyOf(kind)] = slot;
          savePrebuiltCache(cache);
        }
        stashPrebuilt(kind, list);
      }
    } catch (e) { q = null; }
  }
  if (q) {
    // 后台补货下一题，不阻塞当前作答
    prefetchPrebuilt(kind);
    return await hydrateBankQuestion(q);
  }

  // 3) 预生成题库暂未构建 / 云端不可用：回退实时 AI 出题，保证功能不断
  //    无 AI 版（lite）关闭此兜底：预生成题库不可用时直接提示，不调用大模型
  if (!features.isOn('quizAi')) {
    throw new Error('题库暂时没有新题，请稍后再试（可在「刷新最新」后重试）');
  }
  const sample = await cloudKb.sample({ bank: cloudBank });
  const book = sample.book || {};
  const chunk = sample.chunk || {};
  if (!book.id || !chunk.text) throw new Error('云端原文片段为空，请稍后重试');
  const res = await llm.chat({
    settings: settings,
    messages: buildChunkPrompt({ name: book.name || (kind === 'qbank' ? '医学题库' : '云端教材') }, chunk),
    json: true,
    timeout: 60000,
  });
  const text = String(res.content || '').trim();
  const cleaned = text.replace(/^```(json)?/i, '').replace(/```$/, '').trim();
  const obj = JSON.parse(cleaned);
  if (!obj.question || !Array.isArray(obj.options) || obj.options.length < 4) {
    throw new Error('题目格式不对');
  }
  if (typeof obj.answerIndex !== 'number' || obj.answerIndex < 0 || obj.answerIndex >= obj.options.length) {
    throw new Error('答案下标越界');
  }
  const bookName = book.name || (kind === 'qbank' ? '医学题库' : '云端教材');
  const generated = {
    question: obj.question,
    options: obj.options.slice(0, 5),
    answerIndex: obj.answerIndex,
    explanation: obj.explanation || '',
    subjectId: (kind === 'qbank' ? 'qbank_' : 'cloudkb_') + book.id,
    subjectName: book.shortName || bookName,
    pointTitle: bookName,
    bookName: bookName,
    pointContent: (chunk.text || '').slice(0, 500),
    source: kind,
    docId: book.id,
    pageSet: book.pageSet,
    page: chunk.page || null,
    pageImage: '',
    prebuilt: false,
  };
  generated.pageImage = await resolveBankPage(generated);
  prefetchPrebuilt(kind);
  return generated;
}

// ---------- 错题本 ----------
function getWrong() {
  const list = store.read(WRONG_KEY, []);
  return Array.isArray(list) ? list : [];
}

function addWrong(item) {
  const list = getWrong();
  // 同一题（question 文本相同）不重复入本
  for (let i = 0; i < list.length; i++) {
    if (list[i].question === item.question) {
      list[i].myAnswer = item.myAnswer;
      list[i].createdAt = Date.now();
      store.write(WRONG_KEY, list);
      return list[i];
    }
  }
  item.id = 'w_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  item.createdAt = Date.now();
  item.reviewCount = 0;
  list.unshift(item);
  while (list.length > 200) list.pop();
  store.write(WRONG_KEY, list);
  return item;
}

function removeWrong(id) {
  const list = getWrong().filter(function (w) { return w.id !== id; });
  store.write(WRONG_KEY, list);
}

// 答对后复习次数 +1；连续答对 2 次则移出错题本
function reviewWrongCorrect(id) {
  const list = getWrong();
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) {
      list[i].reviewCount = (list[i].reviewCount || 0) + 1;
      if (list[i].reviewCount >= 2) {
        // 已掌握，移出错题本
        list.splice(i, 1);
        store.write(WRONG_KEY, list);
        return { mastered: true, remaining: list.length };
      }
      store.write(WRONG_KEY, list);
      return { mastered: false, remaining: list.length, reviewCount: list[i].reviewCount };
    }
  }
  return { mastered: false, remaining: list.length };
}

// 从错题本随机抽 n 题（可按学科名筛选）
function randomWrong(n, subjectName) {
  let list = getWrong();
  if (subjectName) list = list.filter(function (q) { return q.subjectName === subjectName; });
  if (!list.length) return [];
  const shuffled = list.slice().sort(function () { return Math.random() - 0.5; });
  return shuffled.slice(0, Math.min(n, shuffled.length));
}

// ---------- 收藏夹 ----------
function getFav() {
  const list = store.read(FAV_KEY, []);
  return Array.isArray(list) ? list : [];
}

function isFav(questionText) {
  return getFav().some(function (f) { return f.question === questionText; });
}

function addFav(item) {
  const list = getFav();
  // 同一题不重复入
  for (let i = 0; i < list.length; i++) {
    if (list[i].question === item.question) return list[i];
  }
  item.id = 'f_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  item.createdAt = Date.now();
  list.unshift(item);
  while (list.length > 300) list.pop();
  store.write(FAV_KEY, list);
  return item;
}

function removeFav(questionText) {
  const list = getFav().filter(function (f) { return f.question !== questionText; });
  store.write(FAV_KEY, list);
}

function randomFav(n, subjectName) {
  let list = getFav();
  if (subjectName) list = list.filter(function (q) { return q.subjectName === subjectName; });
  if (!list.length) return [];
  const shuffled = list.slice().sort(function () { return Math.random() - 0.5; });
  return shuffled.slice(0, Math.min(n, shuffled.length));
}

// ---------- 本地章节化题库（原创题目，离线可用） ----------
function getChapterOutline() {
  return quizBank.getChapters();
}

function getLocalBankCount() {
  return quizBank.getQuestions().length;
}

function getChapterQuestions(subjectId, chapterId) {
  return quizBank.getQuestions().filter(function (q) {
    if (subjectId && q.subjectId !== subjectId) return false;
    if (chapterId && q.chapterId !== chapterId) return false;
    return true;
  });
}

function randomChapterQuestions(subjectId, chapterId, n) {
  const pool = getChapterQuestions(subjectId, chapterId);
  const shuffled = pool.slice().sort(function () { return Math.random() - 0.5; });
  return shuffled.slice(0, Math.min(n || pool.length, shuffled.length));
}

// ---------- 战绩 ----------
function getStats() {
  const s = store.read(STATS_KEY, {});
  return Object.assign({
    bestStreak: 0,
    totalAnswered: 0,
    totalCorrect: 0,
    roundsPlayed: 0,
    daysPlayed: [],
    lastPlayDate: '',
  }, s);
}

function recordRound(result) {
  // result: { correct, total, bestStreakInRound, durationSec }
  const s = getStats();
  const today = new Date();
  const key = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  s.totalAnswered += result.total;
  s.totalCorrect += result.correct;
  s.roundsPlayed += 1;
  s.bestStreak = Math.max(s.bestStreak, result.bestStreakInRound || 0);
  if (s.lastPlayDate !== key) {
    if (s.daysPlayed.indexOf(key) < 0) s.daysPlayed.push(key);
    if (s.daysPlayed.length > 365) s.daysPlayed = s.daysPlayed.slice(-365);
    s.lastPlayDate = key;
  }
  store.write(STATS_KEY, s);
  return s;
}

export default {
  ROUND_SIZE: ROUND_SIZE,
  QUESTION_TIMEOUT: QUESTION_TIMEOUT,
  SUBJECTS: SUBJECTS,
  allPoints: allPoints,
  randomPoints: randomPoints,
  askOne: askOne,
  askOneFromLib: askOneFromLib,
  askOneFromBank: askOneFromBank,
  prefetchFromBank: prefetchFromBank,
  getWrong: getWrong,
  addWrong: addWrong,
  removeWrong: removeWrong,
  reviewWrongCorrect: reviewWrongCorrect,
  randomWrong: randomWrong,
  getFav: getFav,
  isFav: isFav,
  addFav: addFav,
  removeFav: removeFav,
  randomFav: randomFav,
  getChapterOutline: getChapterOutline,
  getLocalBankCount: getLocalBankCount,
  getChapterQuestions: getChapterQuestions,
  randomChapterQuestions: randomChapterQuestions,
  getStats: getStats,
  recordRound: recordRound,
};
