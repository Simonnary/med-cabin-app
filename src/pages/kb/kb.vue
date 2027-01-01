<template>
  <view class="page">
    <!-- AI 问答入口 -->
    <view class="card ask-entry" @click="openChat">
      <view class="ask-icon">💬</view>
      <view class="grow">
        <view class="ask-title">AI 问答</view>
        <view class="muted">基于云端 59 本教材 + 我的资料库回答，附原文页图</view>
      </view>
      <text class="ask-go">去提问 ›</text>
    </view>

    <view class="search-entry" @click="openSearch">
      <text class="search-entry-icon">⌕</text>
      <text class="search-entry-ph">搜索要点、病例、实验、技能或资料</text>
      <text class="search-entry-go">搜索 ›</text>
    </view>

    <view class="seg">
      <view class="seg-item" :class="{ 'seg-item-on': tab === 'cloud' }" @click="tab = 'cloud'">云端教材 {{ cloudCount }}</view>
      <view class="seg-item" :class="{ 'seg-item-on': tab === 'local' }" @click="tab = 'local'">我的资料库 {{ docs.length }}</view>
    </view>

    <!-- 云端教材 -->
    <view v-if="tab === 'cloud'">
      <view class="search-box">
        <input class="input" v-model="keyword" placeholder="搜索教材，如：内科学 / 传染病 / 病理" confirm-type="search" />
      </view>
      <view class="muted hint">共 {{ books.length }} 本云端教材 · {{ totalChunks }} 个原文片段，无需上传即可直接问答</view>
      <view class="card book-card" v-for="b in filteredBooks" :key="b.id">
        <view class="row between">
          <view class="grow">
            <view class="book-name">{{ b.name }}</view>
            <view class="sub">约 {{ b.pageCount || '-' }} 页 · {{ b.chunkCount || 0 }} 个原文片段</view>
          </view>
          <view class="btn btn-primary btn-sm" @click="askBook(b)">问答</view>
        </view>
      </view>
      <view v-if="!filteredBooks.length" class="card empty">没有找到匹配的教材</view>
    </view>

    <!-- 我的资料库 -->
    <view v-else>
      <view class="row between upload-row">
        <view class="btn btn-primary" @click="onUpload">{{ busy ? '处理中…' : '＋ 上传资料' }}</view>
        <text class="muted">{{ usage }}</text>
      </view>
      <view v-if="busy" class="busy-tip">{{ busyText }}</view>
      <view v-if="!docs.length" class="card empty">还没有资料。支持 PDF / Word(docx) / 文本(txt、md) / 图片(jpg、png、webp)，单文件最大 100MB。</view>
      <view class="card doc-card" v-for="d in docs" :key="d.id" @click="onDocTap(d)">
        <view class="row between">
          <text class="doc-name grow">{{ d.name }}</text>
          <text class="tag" :class="d.statusClass">{{ d.statusText }}</text>
        </view>
        <view class="sub">{{ d.badge }} · {{ d.meta }}</view>
        <view v-if="d.errMsg" class="doc-err">{{ d.errMsg }}</view>
        <view class="row doc-actions">
          <view class="btn btn-sm" @click.stop="askDoc(d)">问答</view>
          <view class="btn btn-sm btn-danger" @click.stop="confirmDelete(d)">删除</view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import store from '../../core/utils/store.js';
import cloudKb from '../../core/utils/cloud-kb.js';
import docView from '../../core/utils/doc-view.js';
import * as library from '../../services/library.js';

const tab = ref('cloud');
const keyword = ref('');
const books = ref([]);
const docs = ref([]);
const usage = ref('');
const busy = ref(false);
const busyText = ref('');

const cloudCount = computed(() => books.value.length);
const totalChunks = computed(() => books.value.reduce((n, b) => n + (b.chunkCount || 0), 0));
const filteredBooks = computed(() => {
  const k = String(keyword.value || '').trim().toLowerCase();
  if (!k) return books.value;
  return books.value.filter((b) => String(b.name || '').toLowerCase().indexOf(k) >= 0);
});

function refresh() {
  books.value = cloudKb.books() || [];
  docs.value = (store.getDocs() || []).map((d) => Object.assign(docView.decorateDoc(d), { errMsg: d.errMsg || '' }));
  usage.value = library.usageText();
}

async function onUpload() {
  if (busy.value) return;
  let picked;
  try {
    picked = await library.pickFile();
  } catch (e) {
    const msg = (e && e.message) || '已取消选择';
    if (msg.indexOf('取消') < 0) uni.showToast({ title: msg, icon: 'none', duration: 2500 });
    return;
  }
  busy.value = true;
  busyText.value = '正在解析「' + picked.name + '」…';
  await new Promise((r) => setTimeout(r, 50));
  try {
    const doc = await library.importFile(picked);
    refresh();
    if (doc.chunkCount > 0) {
      uni.showToast({ title: '已导入：' + doc.chunkCount + ' 个原文片段', icon: 'none', duration: 2200 });
    } else {
      uni.showToast({ title: doc.errMsg || '已保存，但未解析出文字', icon: 'none', duration: 2500 });
    }
  } catch (e) {
    uni.showToast({ title: (e && e.message) || '导入失败', icon: 'none', duration: 2500 });
  } finally {
    busy.value = false;
    busyText.value = '';
  }
}

function openChat() {
  globalThis.__medPendingScope = '';
  uni.navigateTo({ url: '/pages/chat/chat' });
}

function openSearch() {
  uni.navigateTo({ url: '/pages/search/search' });
}

function askBook(b) {
  globalThis.__medPendingScope = b.id;
  uni.navigateTo({ url: '/pages/chat/chat' });
}

function askDoc(d) {
  globalThis.__medPendingScope = d.id;
  uni.navigateTo({ url: '/pages/chat/chat' });
}

function onDocTap(d) {
  uni.showModal({
    title: d.name,
    content: d.badge + ' · ' + d.meta + (d.errMsg ? '\n' + d.errMsg : ''),
    confirmText: '去问答',
    cancelText: '关闭',
    success: (res) => { if (res.confirm) askDoc(d); },
  });
}

function confirmDelete(d) {
  uni.showModal({
    title: '删除资料',
    content: '将删除「' + d.name + '」及其原文片段索引，不影响其他资料',
    confirmText: '删除',
    confirmColor: '#d64545',
    success: (res) => {
      if (!res.confirm) return;
      library.removeDoc(d.id);
      if (globalThis.__medPendingScope === d.id) globalThis.__medPendingScope = undefined;
      refresh();
      uni.showToast({ title: '已删除', icon: 'none' });
    },
  });
}

function onRemoteSyncApplied() { refresh(); }

onShow(async () => {
  if (globalThis.__medBoot) { try { await globalThis.__medBoot; } catch (e) { /* ignore */ } }
  if (typeof uni !== 'undefined' && typeof uni.$on === 'function') {
    if (typeof uni.$off === 'function') uni.$off('med-sync-remote-applied', onRemoteSyncApplied);
    uni.$on('med-sync-remote-applied', onRemoteSyncApplied);
  }
  refresh();
});

onUnmounted(() => {
  if (typeof uni !== 'undefined' && typeof uni.$off === 'function') uni.$off('med-sync-remote-applied', onRemoteSyncApplied);
});
</script>

<style scoped>
.ask-entry { display: flex; align-items: center; gap: 16rpx; margin-bottom: 20rpx; padding: 22rpx 24rpx; background: linear-gradient(135deg, #5b5bd6, #7677ea); }
.ask-icon { font-size: 40rpx; }
.ask-title { font-size: 30rpx; font-weight: 700; color: #ffffff; }
.ask-entry .muted { color: rgba(255, 255, 255, 0.85); }
.ask-go { font-size: 24rpx; font-weight: 600; color: #ffffff; flex-shrink: 0; }
.search-entry { display: flex; align-items: center; gap: 12rpx; background: #ffffff; border-radius: 22rpx; padding: 20rpx 24rpx; margin-bottom: 20rpx; box-shadow: 0 4rpx 16rpx rgba(31, 35, 41, 0.04); }
.search-entry-icon { font-size: 32rpx; color: #8a8f98; }
.search-entry-ph { flex: 1; min-width: 0; font-size: 26rpx; color: #8a8f98; }
.search-entry-go { font-size: 24rpx; font-weight: 600; color: #5b5bd6; flex-shrink: 0; }
.search-box { margin-top: 20rpx; }
.search-box .input { background: #ffffff; box-shadow: 0 4rpx 16rpx rgba(31, 35, 41, 0.04); }
.hint { margin: 14rpx 4rpx 16rpx; }
.book-card { padding: 20rpx 24rpx; }
.book-name { font-size: 30rpx; font-weight: 600; }
.upload-row { margin-top: 20rpx; }
.busy-tip { margin-top: 12rpx; color: #5b5bd6; font-size: 24rpx; }
.doc-name { font-size: 30rpx; font-weight: 600; margin-right: 12rpx; }
.doc-err { margin-top: 8rpx; color: #b26a00; font-size: 24rpx; }
.doc-actions { margin-top: 14rpx; gap: 14rpx; }
.doc-card { padding: 20rpx 24rpx; }
</style>
