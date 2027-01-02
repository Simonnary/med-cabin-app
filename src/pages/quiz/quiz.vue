<template>
  <view class="page quiz-page">
    <!-- ============ 主页 ============ -->
    <template v-if="step === 'home'">
      <view class="card">
        <view class="section-title">答题模式</view>
        <view class="seg">
          <view class="seg-item" :class="{ 'seg-item-on': mode === 'practice' }" @click="mode = 'practice'">刷题模式</view>
          <view class="seg-item" :class="{ 'seg-item-on': mode === 'exam' }" @click="mode = 'exam'">考试模式</view>
        </view>
        <view class="muted mode-tip">{{ mode === 'practice' ? '点选项先高亮，点「确认提交」才判分，适合慢慢看解析' : '点选项立即判分，每题 30 秒，限时作答' }}</view>
      </view>

      <view class="card">
        <view class="section-title">出题来源</view>
        <view class="source-grid">
          <view v-for="s in sources" :key="s.id" class="source-item" :class="{ 'source-on': source === s.id }" @click="setSource(s.id)">
            <view class="source-name">{{ s.name }}</view>
            <view class="source-count">{{ s.count }} {{ s.unit }}</view>
          </view>
        </view>
        <view class="chapter-entry" @click="goChapterBank">
          <text class="chapter-entry-icon">📖</text>
          <view class="grow">
            <view class="chapter-entry-title">章节题库</view>
            <view class="muted">{{ chapterSummary }}</view>
          </view>
          <text class="chapter-entry-go">去选择 ›</text>
        </view>
      </view>

      <view class="card">
        <view class="section-title">战绩</view>
        <view class="stat-grid">
          <view class="stat"><view class="stat-num">{{ stats.roundsPlayed || 0 }}</view><view class="muted">已玩局数</view></view>
          <view class="stat"><view class="stat-num">{{ stats.bestStreak || 0 }}</view><view class="muted">最高连击</view></view>
          <view class="stat"><view class="stat-num">{{ (stats.daysPlayed || []).length }}</view><view class="muted">打卡天数</view></view>
          <view class="stat"><view class="stat-num">{{ accuracy }}%</view><view class="muted">总正确率</view></view>
        </view>
      </view>

      <view class="btn btn-primary start-btn" @click="startRound">开始答题（{{ sourceName }} · 10 题）</view>
    </template>

    <!-- ============ 答题中 ============ -->
    <template v-else-if="step === 'playing'">
      <view class="card quiz-head">
        <view class="row between">
          <text class="progress">进度 {{ index + 1 }}/{{ total }}</text>
          <text class="tag" :class="mode === 'exam' ? 'tag-warn' : ''">{{ mode === 'exam' ? '考试模式' : '刷题模式' }}</text>
          <text class="countdown" :class="{ urgent: timeLeft <= 10 }">⏱ {{ timeLeft }}s</text>
          <text class="streak">🔥 {{ streak }}</text>
        </view>
      </view>

      <view v-if="loadingQ" class="card loading-card">
        <view class="loading-row"><view class="dot"></view><text>正在出题…</text></view>
      </view>

      <view v-else-if="question" class="card question-card">
        <view class="q-source">{{ question.subjectName || question.bookName || '' }}<text v-if="question.chapterName"> · {{ question.chapterName }}</text><text v-else-if="question.pointTitle"> · {{ question.pointTitle }}</text></view>
        <view class="q-text">{{ question.question }}</view>

        <view class="options">
          <view
            v-for="(opt, i) in question.options"
            :key="i"
            class="option"
            :class="optionClass(i)"
            @click="chooseOption(i)"
          >
            <text class="opt-letter">{{ letters[i] }}</text>
            <text class="opt-text">{{ opt }}</text>
          </view>
        </view>

        <!-- 刷题模式：确认提交 -->
        <view v-if="!revealed && mode === 'practice'" class="submit-row">
          <view class="btn btn-primary submit-btn" :class="{ 'btn-disabled': selected < 0 }" @click="confirmAnswer">确认提交</view>
        </view>
      </view>

      <!-- 解析区 -->
      <view v-if="revealed && question" class="card explain-card">
        <view class="verdict" :class="chosenIndex === question.answerIndex ? 'ok' : 'wrong'">
          {{ chosenIndex === question.answerIndex ? '✅ 回答正确' : '❌ 回答错误' }}
          <text class="verdict-ans">正确答案：{{ letters[question.answerIndex] }}. {{ question.options[question.answerIndex] }}</text>
        </view>
        <view v-if="question.explanation" class="explain-text">解析：{{ question.explanation }}</view>
        <view v-else-if="question.source === 'qbank'" class="explain-empty">原书未提供解析，正确答案已在上方标出。</view>

        <!-- 原文引用块 -->
        <view v-if="pageImageUrl || question.pointContent" class="quote-block">
          <view class="quote-title">📖 原文引用 {{ pageImageUrl ? '· 原文件直接截图' : '· 知识点原文' }}</view>
          <image v-if="pageImageUrl" :src="pageImageUrl" mode="widthFix" class="quote-img" @click="previewImage" />
          <view v-else class="quote-text">{{ question.pointContent }}</view>
        </view>

        <view class="row actions">
          <view class="btn btn-sm" :class="isFaved ? 'btn-ghost' : ''" @click="toggleFav">{{ isFaved ? '⭐ 已收藏' : '☆ 收藏此题' }}</view>
          <view class="btn btn-primary btn-sm" @click="next">{{ index + 1 >= total ? '查看结果' : '下一题' }}</view>
        </view>
      </view>
    </template>

    <!-- ============ 结算 ============ -->
    <template v-else>
      <view class="card result-card">
        <view class="result-score">{{ percent }}<text class="result-unit">分</text></view>
        <view class="muted">答对 {{ correctCount }} / {{ actualTotal }} 题 · 用时 {{ durationSec }} 秒 · 本局最高连击 {{ bestStreak }}</view>
        <view class="row result-btns">
          <view class="btn btn-primary" @click="startRound">再来一局</view>
          <view class="btn btn-ghost" @click="goHome">返回主页</view>
        </view>
      </view>
      <view v-if="wrongList.length" class="card">
        <view class="section-title">最近错题（{{ wrongCount }} 道）</view>
        <view v-for="(w, wi) in wrongList" :key="wi" class="wrong-item">
          <view class="wrong-q">{{ w.question }}</view>
          <view class="muted">{{ w.subjectName }} · {{ w.chapterName || w.pointTitle }}</view>
        </view>
      </view>
    </template>
  </view>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import quiz from '../../core/utils/quiz.js';
import store from '../../core/utils/store.js';
import cloudKb from '../../core/utils/cloud-kb.js';
import studyActivity from '../../core/utils/study-activity.js';
import sync from '../../services/sync.js';
import { urlOf } from '../../platform/fs.js';

const letters = ['A', 'B', 'C', 'D', 'E'];

const step = ref('home');
const mode = ref('practice');
const source = ref('cloudkb');
const stats = ref({});
const accuracy = ref(0);
const pointCount = ref(0);
const cloudBookCount = ref(0);
const qbankBookCount = ref(0);
const localBankCount = ref(0);
const libDocCount = ref(0);
const wrongCount = ref(0);
const favCount = ref(0);

// chapter bank
const chapterSubjectId = ref('');
const chapterSubjectName = ref('');
const chapterId = ref('');
const chapterName = ref('');
const chapterSummary = computed(() => {
  const outline = quiz.getChapterOutline();
  let chapters = 0;
  outline.forEach((s) => { chapters += (s.chapters || []).length; });
  return '按学科 / ' + chapters + ' 个章节练习 · 共 ' + (localBankCount.value || quiz.getLocalBankCount()) + ' 道原创题';
});

// playing
const index = ref(0);
const total = ref(quiz.ROUND_SIZE);
const question = ref(null);
const loadingQ = ref(false);
const selected = ref(-1);
const chosenIndex = ref(-1);
const revealed = ref(false);
const correctCount = ref(0);
const streak = ref(0);
const bestStreak = ref(0);
const timeLeft = ref(quiz.QUESTION_TIMEOUT);
const pageImageUrl = ref('');
const isFaved = ref(false);
const actualTotal = ref(quiz.ROUND_SIZE);

// result
const percent = ref(0);
const durationSec = ref(0);
const wrongList = ref([]);

let timerId = null;
let startTime = 0;
let wrongPool = null;
let favPool = null;
let chapterPool = null;

const sources = computed(() => [
  { id: 'cloudkb', name: '云端教材', count: cloudBookCount.value, unit: '本' },
  { id: 'qbank', name: '医学题库', count: qbankBookCount.value, unit: '本' },
  { id: 'textbook', name: '内置课本', count: pointCount.value, unit: '要点' },
  { id: 'lib', name: '我的资料库', count: libDocCount.value, unit: '份' },
  { id: 'wrong', name: '错题复习', count: wrongCount.value, unit: '道' },
  { id: 'fav', name: '我的收藏', count: favCount.value, unit: '道' },
]);

const sourceName = computed(() => {
  const s = sources.value.find((x) => x.id === source.value);
  return s ? s.name : '';
});

function refreshHome() {
  const st = quiz.getStats();
  stats.value = st;
  accuracy.value = st.totalAnswered ? Math.round(st.totalCorrect * 100 / st.totalAnswered) : 0;
  pointCount.value = quiz.allPoints().length;
  cloudBookCount.value = cloudKb.bankBookCount('textbook');
  qbankBookCount.value = cloudKb.bankBookCount('qbank');
  localBankCount.value = quiz.getLocalBankCount();
  libDocCount.value = (store.getDocs() || []).filter((d) => d.chunkCount > 0).length;
  wrongCount.value = quiz.getWrong().length;
  favCount.value = quiz.getFav().length;
}

function setSource(id) {
  source.value = id;
  if (id === 'cloudkb' || id === 'qbank') {
    try { quiz.prefetchFromBank(id === 'qbank' ? 'qbank' : 'textbook'); } catch (e) { /* ignore */ }
  }
}

function goChapterBank() {
  uni.navigateTo({ url: '/pages/quiz-bank/quiz-bank' });
}

function decodeOpt(v) {
  const s = String(v || '');
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

function startChapterRound() {
  const pool = quiz.randomChapterQuestions(chapterSubjectId.value, chapterId.value, 50);
  if (!pool.length) {
    uni.showToast({ title: '该章节暂无题目', icon: 'none' });
    step.value = 'home';
    return;
  }
  stopTimer();
  chapterPool = pool;
  index.value = 0;
  total.value = pool.length;
  correctCount.value = 0;
  streak.value = 0;
  bestStreak.value = 0;
  startTime = Date.now();
  step.value = 'playing';
  nextQuestion();
}

function stopTimer() {
  if (timerId) { clearInterval(timerId); timerId = null; }
}

function startTimer() {
  stopTimer();
  timerId = setInterval(() => {
    if (timeLeft.value <= 1) {
      timeLeft.value = 0;
      stopTimer();
      if (!revealed.value) judge(selected.value >= 0 ? selected.value : -2);
    } else {
      timeLeft.value -= 1;
    }
  }, 1000);
}

function optionClass(i) {
  if (!revealed.value) return selected.value === i ? 'option-selected' : '';
  const ans = question.value ? question.value.answerIndex : -1;
  if (i === ans) return 'option-correct';
  if (i === chosenIndex.value) return 'option-wrong';
  return 'option-dim';
}

function chooseOption(i) {
  if (revealed.value || !question.value) return;
  if (mode.value === 'exam') judge(i);
  else selected.value = i;
}

function confirmAnswer() {
  if (revealed.value) return;
  if (selected.value < 0) { uni.showToast({ title: '请先选择一个选项', icon: 'none' }); return; }
  judge(selected.value);
}

function judge(chosen) {
  const q = question.value;
  if (!q || revealed.value) return;
  const isCorrect = chosen === q.answerIndex;
  try { studyActivity.record('quiz', { correct: isCorrect }); } catch (e) { /* ignore */ }
  try { sync.requestPush(); } catch (e) { /* ignore */ }
  streak.value = isCorrect ? streak.value + 1 : 0;
  bestStreak.value = Math.max(bestStreak.value, streak.value);
  if (isCorrect) correctCount.value += 1;
  stopTimer();

  if (source.value === 'wrong') {
    if (isCorrect && q.id) {
      const r = quiz.reviewWrongCorrect(q.id);
      if (r && r.mastered) uni.showToast({ title: '已掌握，移出错题本 🎉', icon: 'none' });
    }
  } else if (!isCorrect && chosen >= 0) {
    quiz.addWrong({
      subjectId: q.subjectId, subjectName: q.subjectName, chapterName: q.chapterName || '', pointTitle: q.pointTitle,
      question: q.question, options: q.options, answerIndex: q.answerIndex, myAnswer: chosen,
      explanation: q.explanation, pointContent: q.pointContent, pageImage: q.pageImage, page: q.page,
      source: q.source, bookName: q.bookName || '', docId: q.docId || '', pageSet: q.pageSet || '',
    });
  }

  chosenIndex.value = chosen;
  selected.value = chosen;
  revealed.value = true;
  pageImageUrl.value = q.pageImage ? (urlOf(q.pageImage) || '') : '';
  wrongCount.value = quiz.getWrong().length;
}

function next() {
  if (index.value + 1 >= total.value) { finishRound(); return; }
  index.value += 1;
  nextQuestion();
}

async function nextQuestion() {
  loadingQ.value = true;
  question.value = null;
  selected.value = -1;
  chosenIndex.value = -1;
  revealed.value = false;
  pageImageUrl.value = '';
  isFaved.value = false;
  timeLeft.value = quiz.QUESTION_TIMEOUT;
  try {
    let q = null;
    const settings = store.getSettings();
    if (source.value === 'chapter') {
      if (!chapterPool || !chapterPool.length) { loadingQ.value = false; uni.showToast({ title: '该章节暂无题目', icon: 'none' }); goHome(); return; }
      if (index.value >= chapterPool.length) { loadingQ.value = false; finishRound(); return; }
      q = chapterPool[index.value];
    } else if (source.value === 'wrong') {
      if (!wrongPool) {
        wrongPool = quiz.randomWrong(total.value);
        if (!wrongPool.length) { stopTimer(); uni.showToast({ title: '错题本已清空 🎉', icon: 'none' }); goHome(); return; }
      }
      if (index.value >= wrongPool.length) { finishRound(); return; }
      q = wrongPool[index.value];
    } else if (source.value === 'fav') {
      if (!favPool) {
        favPool = quiz.randomFav(total.value);
        if (!favPool.length) { stopTimer(); uni.showToast({ title: '收藏夹是空的', icon: 'none' }); goHome(); return; }
      }
      if (index.value >= favPool.length) { finishRound(); return; }
      q = favPool[index.value];
    } else if (source.value === 'cloudkb' || source.value === 'qbank') {
      q = await quiz.askOneFromBank(settings, source.value === 'qbank' ? 'qbank' : 'textbook');
    } else if (source.value === 'lib') {
      q = await quiz.askOneFromLib(settings);
    } else {
      const points = quiz.randomPoints(1, '');
      if (!points.length) { uni.showToast({ title: '该学科没有题目', icon: 'none' }); goHome(); return; }
      q = await quiz.askOne(settings, points[0]);
    }
    loadingQ.value = false;
    question.value = q;
    isFaved.value = quiz.isFav(q.question);
    startTimer();
  } catch (err) {
    stopTimer();
    loadingQ.value = false;
    uni.showToast({ title: '出题失败：' + ((err && err.message) || '网络错误'), icon: 'none', duration: 2500 });
    goHome();
  }
}

function startRound() {
  if (source.value === 'chapter' && chapterId.value) {
    startChapterRound();
    return;
  }
  stopTimer();
  wrongPool = null;
  favPool = null;
  chapterPool = null;
  index.value = 0;
  total.value = quiz.ROUND_SIZE;
  correctCount.value = 0;
  streak.value = 0;
  bestStreak.value = 0;
  startTime = Date.now();
  step.value = 'playing';
  nextQuestion();
}

function finishRound() {
  stopTimer();
  const answered = Math.max(index.value + (revealed.value ? 1 : 0), 1);
  actualTotal.value = answered;
  durationSec.value = Math.round((Date.now() - (startTime || Date.now())) / 1000);
  stats.value = quiz.recordRound({ correct: correctCount.value, total: answered, bestStreakInRound: bestStreak.value, durationSec: durationSec.value });
  try { studyActivity.record('quizRound'); } catch (e) { /* ignore */ }
  try { sync.requestPush(); } catch (e) { /* ignore */ }
  percent.value = Math.round(correctCount.value * 100 / answered);
  wrongList.value = quiz.getWrong().slice(0, 5);
  wrongCount.value = quiz.getWrong().length;
  step.value = 'result';
}

function goHome() {
  stopTimer();
  wrongPool = null;
  favPool = null;
  chapterPool = null;
  question.value = null;
  timeLeft.value = quiz.QUESTION_TIMEOUT;
  if (source.value === 'chapter') {
    source.value = 'cloudkb';
    chapterSubjectId.value = '';
    chapterSubjectName.value = '';
    chapterId.value = '';
    chapterName.value = '';
  }
  step.value = 'home';
  refreshHome();
}

function toggleFav() {
  const q = question.value;
  if (!q) return;
  if (isFaved.value) {
    quiz.removeFav(q.question);
    isFaved.value = false;
    uni.showToast({ title: '已取消收藏', icon: 'none' });
  } else {
    quiz.addFav({
      subjectId: q.subjectId, subjectName: q.subjectName, chapterName: q.chapterName || '', pointTitle: q.pointTitle,
      question: q.question, options: q.options, answerIndex: q.answerIndex, explanation: q.explanation,
      pointContent: q.pointContent, pageImage: q.pageImage, page: q.page, source: q.source,
      bookName: q.bookName || '', docId: q.docId || '', pageSet: q.pageSet || '',
    });
    isFaved.value = true;
    uni.showToast({ title: '已收藏 ⭐', icon: 'none' });
  }
  favCount.value = quiz.getFav().length;
}

function previewImage() {
  if (pageImageUrl.value) uni.previewImage({ urls: [pageImageUrl.value], current: pageImageUrl.value });
}

function onRemoteSyncApplied() {
  if (step.value === 'home') refreshHome();
}

onLoad((options) => {
  const opts = options || {};
  if (opts.source === 'chapter' && opts.chapterId) {
    source.value = 'chapter';
    chapterSubjectId.value = opts.subjectId || '';
    chapterSubjectName.value = decodeOpt(opts.subjectName);
    chapterId.value = opts.chapterId || '';
    chapterName.value = decodeOpt(opts.chapterName);
    startChapterRound();
  }
});

onShow(async () => {
  if (globalThis.__medBoot) { try { await globalThis.__medBoot; } catch (e) { /* ignore */ } }
  if (typeof uni !== 'undefined' && typeof uni.$on === 'function') {
    if (typeof uni.$off === 'function') uni.$off('med-sync-remote-applied', onRemoteSyncApplied);
    uni.$on('med-sync-remote-applied', onRemoteSyncApplied);
  }
  if (step.value === 'home') refreshHome();
});

onUnmounted(() => {
  if (typeof uni !== 'undefined' && typeof uni.$off === 'function') uni.$off('med-sync-remote-applied', onRemoteSyncApplied);
});
</script>

<style scoped>
.mode-tip { margin-top: 12rpx; }
.source-grid { display: flex; flex-wrap: wrap; gap: 16rpx; }
.source-item { width: calc(33.33% - 11rpx); box-sizing: border-box; background: #f5f6fa; border-radius: 18rpx; padding: 18rpx 12rpx; text-align: center; border: 2rpx solid transparent; }
.source-on { background: #eef0ff; border-color: #5b5bd6; }
.source-name { font-size: 26rpx; font-weight: 600; color: #1f2329; }
.source-count { font-size: 22rpx; color: #6b7280; margin-top: 6rpx; }
.chapter-entry { display: flex; align-items: center; gap: 14rpx; margin-top: 18rpx; background: #fafbff; border: 1rpx solid #e8eaf6; border-radius: 18rpx; padding: 18rpx 20rpx; }
.chapter-entry-icon { font-size: 34rpx; }
.chapter-entry-title { font-size: 27rpx; font-weight: 600; color: #1f2329; }
.chapter-entry-go { font-size: 24rpx; font-weight: 600; color: #5b5bd6; flex-shrink: 0; }
.stat-grid { display: flex; }
.stat { flex: 1; text-align: center; }
.stat-num { font-size: 40rpx; font-weight: 700; color: #5b5bd6; }
.start-btn { margin: 10rpx 0 40rpx; padding: 26rpx 0; font-size: 30rpx; border-radius: 24rpx; }
.quiz-head { padding: 18rpx 24rpx; }
.progress { font-size: 28rpx; font-weight: 600; }
.countdown { font-size: 28rpx; color: #168a4e; font-weight: 600; }
.countdown.urgent { color: #d64545; }
.streak { font-size: 28rpx; color: #d97706; font-weight: 600; }
.loading-card { padding: 40rpx; }
.loading-row { display: flex; align-items: center; gap: 12rpx; color: #6b7280; }
.dot { width: 14rpx; height: 14rpx; border-radius: 50%; background: #5b5bd6; animation: pulse 1.1s infinite ease-in-out; }
@keyframes pulse { 0% { opacity: 0.25; } 50% { opacity: 1; } 100% { opacity: 0.25; } }
.q-source { font-size: 24rpx; color: #6b7280; margin-bottom: 10rpx; }
.q-text { font-size: 32rpx; font-weight: 600; line-height: 1.6; margin-bottom: 24rpx; }
.options { display: flex; flex-direction: column; gap: 16rpx; }
.option { display: flex; align-items: flex-start; gap: 16rpx; background: #f5f6fa; border-radius: 18rpx; padding: 20rpx 22rpx; border: 2rpx solid transparent; }
.opt-letter { width: 44rpx; height: 44rpx; line-height: 44rpx; text-align: center; border-radius: 50%; background: #e5e7f5; color: #4b5563; font-weight: 700; font-size: 24rpx; flex-shrink: 0; }
.opt-text { flex: 1; font-size: 28rpx; line-height: 1.5; }
.option-selected { background: #eef0ff; border-color: #5b5bd6; }
.option-selected .opt-letter { background: #5b5bd6; color: #fff; }
.option-correct { background: #e7f7ee; border-color: #168a4e; }
.option-correct .opt-letter { background: #168a4e; color: #fff; }
.option-wrong { background: #fdecec; border-color: #d64545; }
.option-wrong .opt-letter { background: #d64545; color: #fff; }
.option-dim { opacity: 0.55; }
.submit-row { margin-top: 24rpx; }
.submit-btn { width: 100%; padding: 22rpx 0; font-size: 30rpx; border-radius: 20rpx; }
.btn-disabled { opacity: 0.45; }
.verdict { font-size: 30rpx; font-weight: 700; }
.verdict.ok { color: #168a4e; }
.verdict.wrong { color: #d64545; }
.verdict-ans { display: block; font-size: 26rpx; font-weight: 500; color: #1f2329; margin-top: 8rpx; }
.explain-text { margin-top: 14rpx; font-size: 28rpx; line-height: 1.6; }
.explain-empty { margin-top: 14rpx; font-size: 26rpx; line-height: 1.6; color: #8a9491; }
.quote-block { margin-top: 18rpx; background: #fafbff; border: 1rpx solid #e8eaf6; border-radius: 18rpx; padding: 16rpx 18rpx; }
.quote-title { font-size: 24rpx; color: #6b7280; font-weight: 600; margin-bottom: 10rpx; }
.quote-img { width: 100%; border-radius: 12rpx; }
.quote-text { font-size: 26rpx; color: #4b5563; line-height: 1.6; }
.actions { margin-top: 20rpx; gap: 16rpx; }
.result-card { text-align: center; padding: 40rpx 24rpx; }
.result-score { font-size: 88rpx; font-weight: 800; color: #5b5bd6; }
.result-unit { font-size: 30rpx; margin-left: 6rpx; }
.result-btns { justify-content: center; margin-top: 26rpx; gap: 18rpx; }
.wrong-item { padding: 14rpx 0; border-bottom: 1rpx solid #f0f1f5; }
.wrong-q { font-size: 26rpx; }
</style>
