<template>
  <view class="page me-page">
    <view class="card hero">
      <view class="hero-title">MED小屋</view>
      <view class="muted">完整 AI 版 · v{{ version }} · 医学教材知识库问答 / 刷题 / 文献速递</view>
    </view>

    <view class="card">
      <view class="section-title">数据概览</view>
      <view class="stat-grid">
        <view class="stat"><view class="stat-num">{{ cloudBooks }}</view><view class="muted">云端教材（本）</view></view>
        <view class="stat"><view class="stat-num">{{ cloudChunks }}</view><view class="muted">云端原文片段</view></view>
        <view class="stat"><view class="stat-num">{{ local.docs }}</view><view class="muted">我的资料（份）</view></view>
        <view class="stat"><view class="stat-num">{{ local.chunks }}</view><view class="muted">资料片段</view></view>
      </view>
      <view class="stat-grid stat-grid-second">
        <view class="stat"><view class="stat-num">{{ local.qa }}</view><view class="muted">问答记录</view></view>
        <view class="stat"><view class="stat-num">{{ quizStats.roundsPlayed || 0 }}</view><view class="muted">刷题局数</view></view>
        <view class="stat"><view class="stat-num">{{ wrongCount }}</view><view class="muted">错题</view></view>
        <view class="stat"><view class="stat-num">{{ favCount }}</view><view class="muted">收藏题</view></view>
      </view>
    </view>

    <view class="card">
      <view class="section-title">学习记录（四端同步）</view>
      <view class="stat-grid">
        <view class="stat"><view class="stat-num">{{ studyCounts.favPoints }}</view><view class="muted">收藏要点</view></view>
        <view class="stat"><view class="stat-num">{{ studyCounts.masteredPoints }}</view><view class="muted">已掌握要点</view></view>
        <view class="stat"><view class="stat-num">{{ studyCounts.reviewCards }}</view><view class="muted">复习卡片</view></view>
        <view class="stat"><view class="stat-num">{{ studyCounts.activeDays }}</view><view class="muted">学习天数</view></view>
      </view>
      <view class="muted study-extra">病例记录 {{ studyCounts.caseRecords }} · 技能自测 {{ studyCounts.skillRecords }}<text v-if="studyGoalText"> · {{ studyGoalText }}</text></view>
      <view class="muted study-tip">要点收藏/掌握、间隔复习、病例与技能记录与小程序端同步；本端刷题会计入每日学习活动并同步四端。</view>
    </view>

    <view class="card" @click="goSettings">
      <view class="section-title">账号与同步</view>
      <view class="row between">
        <view class="grow">
          <view class="menu-title">{{ accountState.loggedIn ? ('已登录：' + (accountState.email || '邮箱账号')) : (accountState.sessionExpired ? '登录已过期' : '游客模式') }}</view>
          <view class="muted">{{ accountState.loggedIn ? ('三端同步已开启 · 最近同步 ' + syncTimeText) : (accountState.sessionExpired ? '登录已过期 · 点此重新登录（本机资料与设置仍在）' : '数据仅保存在本机 · 点此登录 / 注册邮箱账号，开启三端同步') }}</view>
        </view>
        <text class="menu-arrow">›</text>
      </view>
    </view>

    <view class="card menu-card">
      <view class="menu-item" @click="goChat">
        <text class="menu-icon">💬</text>
        <view class="grow">
          <view class="menu-title">AI 问答</view>
          <view class="muted">云端教材 + 我的资料库问答，附原文页图</view>
        </view>
        <text class="menu-arrow">›</text>
      </view>
      <view class="menu-item" @click="goQuiz">
        <text class="menu-icon">📝</text>
        <view class="grow">
          <view class="menu-title">刷题小游戏</view>
          <view class="muted">云端教材题库 / 医学题库 / 错题复习 / 我的收藏</view>
        </view>
        <text class="menu-arrow">›</text>
      </view>
      <view class="menu-item" @click="goSettings">
        <text class="menu-icon">⚙️</text>
        <view class="grow">
          <view class="menu-title">API 设置</view>
          <view class="muted">账号与同步 · AI 模型 · 期刊指标</view>
        </view>
        <text class="menu-arrow">›</text>
      </view>
      <view class="menu-item" @click="goUpdate">
        <text class="menu-icon">🔄</text>
        <view class="grow">
          <view class="menu-title">自动更新</view>
          <view class="muted">桌面端 / 安卓端检查并安装新版本</view>
        </view>
        <text class="menu-arrow">›</text>
      </view>
      <view class="menu-item" @click="goKb">
        <text class="menu-icon">📚</text>
        <view class="grow">
          <view class="menu-title">知识库</view>
          <view class="muted">云端教材 59 本 + 我的资料库</view>
        </view>
        <text class="menu-arrow">›</text>
      </view>
      <view class="menu-item" @click="showAbout">
        <text class="menu-icon">ℹ️</text>
        <view class="grow">
          <view class="menu-title">关于 MED小屋</view>
          <view class="muted">数据存储与隐私说明</view>
        </view>
        <text class="menu-arrow">›</text>
      </view>
      <view class="menu-item" @click="clearQa">
        <text class="menu-icon">🧹</text>
        <view class="grow">
          <view class="menu-title">清空问答记录</view>
          <view class="muted">仅清除本机历史记录（{{ local.qa }} 条）</view>
        </view>
        <text class="menu-arrow">›</text>
      </view>
    </view>

    <view class="card">
      <view class="section-title">当前模型</view>
      <view class="row between">
        <view class="grow">
          <view class="menu-title">{{ engineLabel }}</view>
          <view class="muted">{{ modelLabel }} · {{ keyState }}</view>
        </view>
        <view class="btn btn-sm" @click="goSettings">更换</view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import store from '../../core/utils/store.js';
import cloudKb from '../../core/utils/cloud-kb.js';
import quiz from '../../core/utils/quiz.js';
import llm from '../../core/utils/llm.js';
import studySync from '../../core/utils/study-sync.js';
import studyActivity from '../../core/utils/study-activity.js';
import * as query from '../../services/query.js';
import sync from '../../services/sync.js';

const version = '0.4.9';
const accountState = ref({ loggedIn: false, email: '', uid: '', sessionExpired: false });
const syncTimeText = ref('尚未同步');
let unsubscribeAccount = null;
const cloudBooks = ref(0);
const cloudChunks = ref(0);
const local = ref({ docs: 0, chunks: 0, qa: 0 });
const quizStats = ref({});
const wrongCount = ref(0);
const favCount = ref(0);
const studyCounts = ref({ favPoints: 0, masteredPoints: 0, reviewCards: 0, caseRecords: 0, skillRecords: 0, activeDays: 0, hasGoals: false });
const studyGoalText = ref('');
const engineLabel = ref('');
const modelLabel = ref('');
const hasKey = ref(false);
const keyState = ref('未配置 AI 模型');

function refreshAccount() {
  const s = sync.getState();
  accountState.value = { loggedIn: !!s.loggedIn, email: s.email || '', uid: s.uid || '', sessionExpired: !!s.sessionExpired };
  const t = s.lastSyncAt || 0;
  if (!t) { syncTimeText.value = '尚未同步'; return; }
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  syncTimeText.value = p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function refresh() {
  refreshAccount();
  cloudBooks.value = (cloudKb.books() || []).length;
  cloudChunks.value = cloudKb.totalChunks();
  local.value = store.getStats();
  quizStats.value = quiz.getStats();
  wrongCount.value = quiz.getWrong().length;
  favCount.value = quiz.getFav().length;
  const sp = studySync.collectLocal();
  studyCounts.value = studySync.countsOf(sp);
  const g = sp.goals || {};
  if (g.examName || g.examDate) {
    const dl = studyActivity.daysLeft(g.examDate);
    studyGoalText.value = '考试目标：' + (g.examName || '未命名') + (g.examDate ? ('（' + g.examDate + (dl === null ? '' : '，剩 ' + dl + ' 天') + '）') : '');
  } else {
    studyGoalText.value = '';
  }
  const settings = store.getSettings();
  engineLabel.value = llm.providerLabel(settings);
  modelLabel.value = llm.resolveModel(settings);
  hasKey.value = query.hasApiKey(settings);
  const ownKey = !!(settings.apiKey && String(settings.apiKey).trim());
  const guestFree = llm.isGuestFreeActive(settings);
  keyState.value = ownKey ? 'API Key 已配置' : (guestFree ? '游客免费通道（智谱 GLM，作者提供）' : '未配置 AI 模型');
}

function goSettings() { uni.navigateTo({ url: '/pages/settings/settings' }); }
function goUpdate() { uni.navigateTo({ url: '/pages/update/update' }); }
function goKb() { uni.switchTab({ url: '/pages/kb/kb' }); }
function goChat() { globalThis.__medPendingScope = ''; uni.navigateTo({ url: '/pages/chat/chat' }); }
function goQuiz() { uni.navigateTo({ url: '/pages/quiz/quiz' }); }

function showAbout() {
  uni.showModal({
    title: '关于 MED小屋',
    content: '云端教材 59 本（约 9.6 万个原文片段）通过云函数按需检索，不需要下载到本机；你上传的资料、问答记录、刷题错题与收藏在游客模式下只保存在本机，登录邮箱账号后会在网页 / 电脑 / 安卓之间同步（API 配置可在「API 设置」中设置同步密码后经 AES-256-GCM 端到端加密跨设备同步，云端只存密文）。AI 回答由你在「API 设置」中选择的大模型服务生成（自备 API Key 直连；游客模式选择智谱免费模型且 Key 留空时使用作者提供的云端免费通道），引用原文一律使用原文件对应页的直接截图或原文片段。',
    showCancel: false,
    confirmText: '知道了',
  });
}

function clearQa() {
  uni.showModal({
    title: '清空问答记录',
    content: '将清空本机全部问答历史记录，确定继续？',
    confirmText: '清空',
    confirmColor: '#d64545',
    success: (res) => {
      if (!res.confirm) return;
      store.clearQA();
      refresh();
      uni.showToast({ title: '已清空', icon: 'none' });
    },
  });
}

function onRemoteSyncApplied() { refresh(); }

onShow(async () => {
  if (globalThis.__medBoot) { try { await globalThis.__medBoot; } catch (e) { /* ignore */ } }
  refresh();
  if (!unsubscribeAccount) unsubscribeAccount = sync.onStateChange(refreshAccount);
  if (typeof uni !== 'undefined' && typeof uni.$on === 'function') {
    if (typeof uni.$off === 'function') uni.$off('med-sync-remote-applied', onRemoteSyncApplied);
    uni.$on('med-sync-remote-applied', onRemoteSyncApplied);
  }
});

onUnmounted(() => {
  if (unsubscribeAccount) { unsubscribeAccount(); unsubscribeAccount = null; }
  if (typeof uni !== 'undefined' && typeof uni.$off === 'function') uni.$off('med-sync-remote-applied', onRemoteSyncApplied);
});
</script>

<style scoped>
.hero { padding: 32rpx 28rpx; }
.hero-title { font-size: 44rpx; font-weight: 800; color: #5b5bd6; margin-bottom: 8rpx; }
.stat-grid { display: flex; }
.stat-grid-second { margin-top: 24rpx; }
.study-extra { margin-top: 18rpx; }
.study-tip { margin-top: 8rpx; }
.stat { flex: 1; text-align: center; }
.stat-num { font-size: 36rpx; font-weight: 700; color: #1f2329; }
.menu-card { padding: 8rpx 24rpx; }
.menu-item { display: flex; align-items: center; padding: 22rpx 0; border-bottom: 1rpx solid #f0f1f5; gap: 16rpx; }
.menu-item:last-child { border-bottom: none; }
.menu-icon { font-size: 34rpx; }
.menu-title { font-size: 30rpx; font-weight: 600; }
.menu-arrow { color: #c0c4cc; font-size: 36rpx; }
</style>
