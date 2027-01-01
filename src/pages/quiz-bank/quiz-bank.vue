<template>
  <view class="page quiz-bank-page">
    <view class="card head-card">
      <view class="head-title">章节题库</view>
      <view class="muted">原创医学自测题 · {{ totalQuestions }} 道题 · {{ totalChapters }} 个章节 · 离线可用</view>
    </view>

    <view class="subject-chips">
      <view
        v-for="s in subjects"
        :key="s.subjectId"
        class="subject-chip"
        :class="{ 'subject-chip-on': activeSubject === s.subjectId }"
        @click="switchSubject(s.subjectId)"
      >{{ s.subjectName }} · {{ s.total }}</view>
    </view>

    <view v-for="g in groups" :key="g.subjectId" class="group">
      <view class="group-title">{{ g.subjectName }} <text class="group-total">{{ g.total }} 题</text></view>
      <view
        v-for="ch in g.chapters"
        :key="ch.chapterId"
        class="card chapter-card"
        @click="startChapter(ch)"
      >
        <view class="chapter-info">
          <view class="chapter-name">{{ ch.chapterName }}</view>
          <view class="chapter-desc">{{ ch.subjectName }} · {{ ch.count }} 道题 · 答错自动入错题本</view>
        </view>
        <view class="chapter-start">开始 ›</view>
      </view>
    </view>

    <view class="tip">题库为原创学习自测题，解析供复习参考；如与教材版本表述不一致，请以课堂与所用教材为准。</view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue';
import quiz from '../../core/utils/quiz.js';

const outline = quiz.getChapterOutline();
const totalQuestions = outline.reduce((n, s) => n + (s.total || 0), 0);
const totalChapters = outline.reduce((n, s) => n + (s.chapters || []).length, 0);

const subjects = ref(
  [{ subjectId: 'all', subjectName: '全部', total: totalQuestions }].concat(
    outline.map((s) => ({ subjectId: s.subjectId, subjectName: s.subjectName, total: s.total }))
  )
);
const activeSubject = ref('all');

const groups = computed(() => {
  const selected = activeSubject.value === 'all'
    ? outline
    : outline.filter((s) => s.subjectId === activeSubject.value);
  return selected.map((s) => ({
    subjectId: s.subjectId,
    subjectName: s.subjectName,
    total: s.total,
    chapters: s.chapters.map((c) => ({
      subjectId: s.subjectId,
      subjectName: s.subjectName,
      chapterId: c.id,
      chapterName: c.name,
      count: c.count,
    })),
  }));
});

function switchSubject(id) {
  activeSubject.value = id || 'all';
}

function startChapter(ch) {
  if (!ch || !ch.subjectId || !ch.chapterId) return;
  uni.navigateTo({
    url: '/pages/quiz/quiz?source=chapter&subjectId=' + encodeURIComponent(ch.subjectId) +
      '&subjectName=' + encodeURIComponent(ch.subjectName || '') +
      '&chapterId=' + encodeURIComponent(ch.chapterId) +
      '&chapterName=' + encodeURIComponent(ch.chapterName || ''),
  });
}
</script>

<style scoped>
.head-card { padding: 28rpx 24rpx; }
.head-title { font-size: 38rpx; font-weight: 800; color: #1f2329; margin-bottom: 8rpx; }
.subject-chips { display: flex; flex-wrap: wrap; gap: 14rpx; margin: 4rpx 0 20rpx; }
.subject-chip { padding: 10rpx 22rpx; border-radius: 999rpx; background: #ffffff; color: #5b6270; font-size: 24rpx; border: 2rpx solid transparent; }
.subject-chip-on { background: #eef0ff; color: #5b5bd6; border-color: #5b5bd6; font-weight: 600; }
.group { margin-bottom: 14rpx; }
.group-title { font-size: 28rpx; font-weight: 700; color: #1f2329; margin: 14rpx 4rpx 12rpx; }
.group-total { font-size: 22rpx; font-weight: 400; color: #8a8f98; margin-left: 10rpx; }
.chapter-card { display: flex; align-items: center; gap: 16rpx; padding: 22rpx 24rpx; }
.chapter-info { flex: 1; min-width: 0; }
.chapter-name { font-size: 30rpx; font-weight: 600; color: #1f2329; }
.chapter-desc { font-size: 23rpx; color: #8a8f98; margin-top: 6rpx; }
.chapter-start { font-size: 26rpx; font-weight: 600; color: #5b5bd6; flex-shrink: 0; }
.tip { margin: 22rpx 6rpx 10rpx; font-size: 23rpx; color: #8a8f98; line-height: 1.6; }
</style>
