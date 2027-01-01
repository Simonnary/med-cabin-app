<template>
  <view class="page search-page">
    <view class="search-box">
      <text class="search-icon">⌕</text>
      <input
        class="search-input"
        v-model="keyword"
        placeholder="搜索要点、病例、实验、技能或资料，如 休克、肺炎、PCR"
        confirm-type="search"
        @confirm="onConfirm"
      />
      <text v-if="keyword" class="search-clear" @click="clearSearch">×</text>
    </view>

    <view v-if="!keywordText && history.length" class="history-row">
      <text class="history-label">最近搜索</text>
      <view class="history-chips">
        <view v-for="h in history" :key="h" class="history-chip" @click="useHistory(h)">{{ h }}</view>
      </view>
      <text class="history-clear" @click="clearHistory">清除</text>
    </view>

    <view v-if="!keywordText" class="card tip-card">
      <view class="tip-title">全局搜索</view>
      <view class="muted">一次搜索核心学科要点、临床思维病例、生物实验、技能自测与我的资料库；输入多个词用空格分隔，需同时命中。</view>
    </view>

    <block v-else>
      <view v-if="!result.total" class="card empty">
        <view class="empty-title">没有找到相关内容</view>
        <view class="empty-desc">换个更简短的关键词试试，或检查我的资料库是否已导入对应资料。</view>
      </view>

      <view v-else class="result-summary muted">「{{ result.query }}」共找到 {{ result.total }} 条结果</view>

      <view v-if="result.points.length" class="section">
        <view class="section-head">
          <text class="section-name">核心要点</text>
          <text class="section-count">{{ result.points.length }} 条</text>
        </view>
        <view
          v-for="(item, pi) in result.points"
          :key="'p-' + item.subjectId + '-' + item.no"
          class="card res-card"
          @click="toggle('point-' + pi)"
        >
          <view class="res-top">
            <view class="res-dot" :style="{ background: item.color }"></view>
            <text class="res-subject">{{ item.subjectName }}</text>
            <text class="res-meta">要点 {{ item.no }} · {{ item.title }}</text>
          </view>
          <view class="res-title">{{ item.title }}</view>
          <view class="res-snippet">{{ item.snippet }}</view>
          <view v-if="expandedKey === 'point-' + pi" class="detail">
            <view class="detail-label">要点原文</view>
            <view class="detail-text">{{ pointFull(item) }}</view>
          </view>
          <text class="res-arrow">{{ expandedKey === 'point-' + pi ? '收起 ⌃' : '展开 ⌄' }}</text>
        </view>
      </view>

      <view v-if="result.cases.length" class="section">
        <view class="section-head">
          <text class="section-name">临床思维病例</text>
          <text class="section-count">{{ result.cases.length }} 条</text>
        </view>
        <view
          v-for="(item, ci) in result.cases"
          :key="'c-' + item.id"
          class="card res-card"
          @click="toggle('case-' + ci)"
        >
          <view class="res-top">
            <view class="res-dot" style="background: #2f6fd6"></view>
            <text class="res-subject">{{ item.category }}</text>
          </view>
          <view class="res-title">{{ item.title }}</view>
          <view class="res-snippet">{{ item.summary }}</view>
          <view v-if="expandedKey === 'case-' + ci && caseOf(item)" class="detail">
            <view class="detail-label">{{ item.title }} · 病例资料</view>
            <view class="detail-text">
              <view class="detail-line"><text class="detail-k">病史：</text>{{ caseOf(item).patient }}</view>
              <view class="detail-line"><text class="detail-k">查体：</text>{{ caseOf(item).exam }}</view>
              <view class="detail-line"><text class="detail-k">辅助检查：</text>{{ caseOf(item).labs }}</view>
              <view v-if="caseOf(item).tags && caseOf(item).tags.length" class="tag-row">
                <text v-for="t in caseOf(item).tags" :key="t" class="tag">{{ t }}</text>
              </view>
            </view>
          </view>
          <text class="res-arrow">{{ expandedKey === 'case-' + ci ? '收起 ⌃' : '展开 ⌄' }}</text>
        </view>
      </view>

      <view v-if="result.experiments.length" class="section">
        <view class="section-head">
          <text class="section-name">生物实验</text>
          <text class="section-count">{{ result.experiments.length }} 条</text>
        </view>
        <view
          v-for="item in result.experiments"
          :key="'e-' + item.id"
          class="card res-card"
          @click="goExperiment(item)"
        >
          <view class="res-top">
            <view class="res-dot" style="background: #0e7c66"></view>
            <text class="res-subject">{{ item.category }}</text>
          </view>
          <view class="res-title">{{ item.title }}</view>
          <view class="res-snippet">{{ item.summary }}</view>
          <text class="res-arrow">查看实验详情 ›</text>
        </view>
      </view>

      <view v-if="result.skills.length" class="section">
        <view class="section-head">
          <text class="section-name">技能自测</text>
          <text class="section-count">{{ result.skills.length }} 条</text>
        </view>
        <view
          v-for="(item, si) in result.skills"
          :key="'s-' + item.id"
          class="card res-card"
          @click="toggle('skill-' + si)"
        >
          <view class="res-top">
            <view class="res-dot" style="background: #d99a2b"></view>
            <text class="res-subject">{{ item.category }}</text>
            <text v-if="skillOf(item)" class="res-meta">{{ skillOf(item).time }} · {{ skillTotal(item) }} 分</text>
          </view>
          <view class="res-title">{{ item.title }}</view>
          <view class="res-snippet">{{ item.summary }}</view>
          <view v-if="expandedKey === 'skill-' + si && skillOf(item)" class="detail">
            <view class="detail-label">评分清单</view>
            <view v-for="(it, ii) in skillOf(item).items" :key="it.id || ii" class="detail-line">
              <text class="detail-k">{{ ii + 1 }}. {{ it.text }}（{{ it.points }} 分）</text>
              <view v-if="it.tip" class="detail-tip">提示：{{ it.tip }}</view>
            </view>
            <view v-if="skillOf(item).pitfalls && skillOf(item).pitfalls.length" class="detail-label pitfall-title">常见失分点</view>
            <view v-for="(pf, pfi) in skillOf(item).pitfalls" :key="pfi" class="detail-line">· {{ pf }}</view>
          </view>
          <text class="res-arrow">{{ expandedKey === 'skill-' + si ? '收起 ⌃' : '展开 ⌄' }}</text>
        </view>
      </view>

      <view v-if="result.docs.length" class="section">
        <view class="section-head">
          <text class="section-name">我的资料库</text>
          <text class="section-count">{{ result.docs.length }} 条</text>
        </view>
        <view
          v-for="item in result.docs"
          :key="'d-' + item.id + '-' + item.page"
          class="card res-card"
          @click="openDoc(item)"
        >
          <view class="res-top">
            <view class="res-dot" style="background: #7c5cfc"></view>
            <text class="res-subject">{{ item.name }}</text>
            <text v-if="item.page" class="res-meta">{{ item.page }}</text>
          </view>
          <view class="res-snippet doc-snippet">{{ item.snippet }}</view>
          <text class="res-arrow">查看并提问 ›</text>
        </view>
      </view>
    </block>
  </view>
</template>

<script setup>
import { ref, computed, watch, onUnmounted } from 'vue';
import store from '../../core/utils/store.js';
import globalSearch from '../../core/utils/global-search.js';
import subjectsData from '../../core/data/subjects.js';
import casesData from '../../core/data/cases.js';
import skillsData from '../../core/data/skills.js';

const HISTORY_KEY = 'med_subject_search_history_v1';
const MAX_HISTORY = 8;

function emptyResult() {
  return { query: '', total: 0, points: [], cases: [], experiments: [], skills: [], docs: [] };
}

const keyword = ref('');
const keywordText = computed(() => String(keyword.value || '').trim());
const result = ref(emptyResult());
const expandedKey = ref('');
const history = ref([]);

const pointMap = {};
(subjectsData.SUBJECTS || []).forEach((s) => {
  (s.points || []).forEach((p) => {
    pointMap[String(s.id || '') + '::' + String(p.title || '')] = String(p.content || '');
  });
});

let searchTimer = null;

function loadHistory() {
  const raw = store.read(HISTORY_KEY, []);
  history.value = Array.isArray(raw)
    ? raw.filter((x) => typeof x === 'string' && x).slice(0, MAX_HISTORY)
    : [];
}

function addHistory(raw) {
  const kw = String(raw || '').trim();
  if (!kw) return;
  const lower = kw.toLowerCase();
  const list = [kw].concat(history.value.filter((x) => String(x).toLowerCase() !== lower)).slice(0, MAX_HISTORY);
  history.value = list;
  try { store.write(HISTORY_KEY, list); } catch (e) { /* 历史记录失败不阻塞搜索 */ }
}

function clearHistory() {
  history.value = [];
  try { store.write(HISTORY_KEY, []); } catch (e) { /* ignore */ }
  uni.showToast({ title: '已清除搜索历史', icon: 'none' });
}

function runSearch(raw) {
  const q = String(raw || '').trim();
  expandedKey.value = '';
  if (!q) {
    result.value = emptyResult();
    return;
  }
  try {
    result.value = globalSearch.searchAll(q);
  } catch (e) {
    result.value = emptyResult();
  }
}

function onConfirm(e) {
  if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
  const raw = e && e.detail && e.detail.value !== undefined ? e.detail.value : keyword.value;
  const q = String(raw || '').trim();
  if (q) keyword.value = q;
  runSearch(q);
  addHistory(q);
}

function useHistory(h) {
  if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
  keyword.value = h;
  runSearch(h);
  addHistory(h);
}

function clearSearch() {
  if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
  keyword.value = '';
  runSearch('');
}

watch(keyword, (val) => {
  const q = String(val || '').trim();
  if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
  if (!q) {
    expandedKey.value = '';
    result.value = emptyResult();
    return;
  }
  searchTimer = setTimeout(() => {
    searchTimer = null;
    runSearch(q);
  }, 160);
});

function toggle(key) {
  expandedKey.value = expandedKey.value === key ? '' : key;
}

function pointFull(item) {
  return pointMap[String(item.subjectId || '') + '::' + String(item.title || '')] || item.snippet || '';
}

function caseOf(item) {
  return casesData.getCase(item.id);
}

function skillOf(item) {
  return skillsData.getSkill(item.id);
}

function skillTotal(item) {
  const sk = skillOf(item);
  return sk ? skillsData.totalPoints(sk) : 0;
}

function goExperiment(item) {
  if (!item || !item.id) return;
  uni.navigateTo({ url: '/pages/exp-detail/exp-detail?id=' + encodeURIComponent(item.id) });
}

function openDoc(item) {
  if (!item || !item.id) return;
  const content = (item.page ? item.page + '\n' : '') + (item.snippet || '');
  uni.showModal({
    title: item.name || '资料片段',
    content: content || '该资料暂无文字片段',
    confirmText: '去问答',
    cancelText: '关闭',
    success: (res) => {
      if (!res.confirm) return;
      globalThis.__medPendingScope = item.id;
      uni.navigateTo({ url: '/pages/chat/chat' });
    },
  });
}

onUnmounted(() => {
  if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
});

loadHistory();
</script>

<style scoped>
.search-box { display: flex; align-items: center; gap: 12rpx; background: #ffffff; border-radius: 24rpx; padding: 16rpx 22rpx; box-shadow: 0 4rpx 16rpx rgba(31, 35, 41, 0.04); }
.search-icon { font-size: 34rpx; color: #8a8f98; }
.search-input { flex: 1; min-width: 0; font-size: 28rpx; height: 48rpx; line-height: 48rpx; }
.search-clear { color: #9aa0a6; font-size: 38rpx; padding: 0 4rpx; }
.history-row { display: flex; align-items: center; flex-wrap: wrap; gap: 12rpx; margin: 20rpx 4rpx 0; }
.history-label { font-size: 24rpx; color: #8a8f98; }
.history-chips { display: flex; flex-wrap: wrap; gap: 12rpx; flex: 1; }
.history-chip { padding: 6rpx 18rpx; border-radius: 999rpx; background: #eef0ff; color: #5b5bd6; font-size: 23rpx; }
.history-clear { font-size: 23rpx; color: #8a8f98; }
.tip-card { margin-top: 20rpx; }
.tip-title { font-size: 30rpx; font-weight: 700; margin-bottom: 8rpx; }
.result-summary { margin: 20rpx 6rpx 4rpx; }
.section { margin-top: 16rpx; }
.section-head { display: flex; align-items: baseline; justify-content: space-between; margin: 8rpx 6rpx 12rpx; }
.section-name { font-size: 29rpx; font-weight: 700; color: #1f2329; }
.section-count { font-size: 23rpx; color: #8a8f98; }
.res-card { padding: 20rpx 24rpx; }
.res-top { display: flex; align-items: center; gap: 10rpx; margin-bottom: 8rpx; }
.res-dot { width: 14rpx; height: 14rpx; border-radius: 50%; flex-shrink: 0; }
.res-subject { font-size: 24rpx; color: #5b6270; font-weight: 600; }
.res-meta { font-size: 22rpx; color: #8a8f98; }
.res-title { font-size: 30rpx; font-weight: 600; color: #1f2329; line-height: 1.45; margin-bottom: 6rpx; }
.res-snippet { font-size: 26rpx; color: #4b5563; line-height: 1.6; }
.doc-snippet { font-size: 27rpx; }
.res-arrow { display: block; margin-top: 10rpx; font-size: 23rpx; color: #5b5bd6; text-align: right; }
.detail { margin-top: 14rpx; padding: 16rpx 18rpx; background: #fafbff; border: 1rpx solid #e8eaf6; border-radius: 16rpx; }
.detail-label { font-size: 23rpx; font-weight: 600; color: #6b7280; margin-bottom: 8rpx; }
.pitfall-title { margin-top: 12rpx; }
.detail-text { font-size: 26rpx; color: #374151; line-height: 1.65; }
.detail-line { font-size: 25rpx; color: #374151; line-height: 1.6; margin-bottom: 6rpx; }
.detail-k { font-weight: 600; color: #1f2329; }
.detail-tip { font-size: 23rpx; color: #6b7280; margin-top: 2rpx; }
.tag-row { display: flex; flex-wrap: wrap; gap: 10rpx; margin-top: 10rpx; }
.empty { text-align: center; padding: 50rpx 24rpx; }
.empty-title { font-size: 30rpx; font-weight: 600; margin-bottom: 8rpx; }
.empty-desc { font-size: 24rpx; color: #8a8f98; }
</style>
