<template>
  <view class="page chat-page">
    <!-- 问答范围 -->
    <view class="card scope-card">
      <view class="row between">
        <picker :range="scopeNames" :value="scopeIndex" @change="onScopeChange" class="grow">
          <view class="scope-pick">
            <text class="scope-icon">📚</text>
            <text class="scope-name">{{ scopeName }}</text>
            <text class="scope-caret">▾</text>
          </view>
        </picker>
        <view class="btn btn-ghost btn-sm" @click="clearHistory" v-if="messages.length">清空记录</view>
      </view>
      <view class="muted scope-desc">{{ scopeDesc }}</view>
    </view>

    <!-- 空态与示例问题 -->
    <view v-if="!messages.length" class="card welcome">
      <view class="welcome-title">MED小屋 · 医学知识库问答</view>
      <view class="welcome-sub">已接入 59 本云端医学教材（约 9.6 万个原文片段）与你的个人资料库，回答会附上<text class="strong">原文件对应页的直接截图</text>。</view>
      <view v-if="!hasKey" class="need-key" @click="goSettings">
        <view class="need-key-title">还没有配置 AI 模型 · 点这里去设置 →</view>
        <view class="need-key-sub">网页 / 桌面 / 安卓端的问答需要你自己的大模型 API Key：在「我的 → 设置 → AI 模型设置」选火山方舟 / DeepSeek / 智谱，粘贴 Key 保存即可（刷题、教材知识库、文献速递不需要 Key）。</view>
      </view>
      <view class="sugs">
        <view class="sug" v-for="s in suggestions" :key="s" @click="askSuggestion(s)">{{ s }}</view>
      </view>
    </view>

    <!-- 消息列表 -->
    <view v-for="(m, mi) in messages" :key="m.id" class="msg">
      <view class="q-row">
        <view class="q-bubble">{{ m.question }}</view>
      </view>
      <view class="a-card">
        <view v-if="m.loading" class="loading-row">
          <view class="dot"></view>
          <text>正在检索原文并生成回答…</text>
        </view>
        <view v-else-if="m.error" class="err-row">
          <text>{{ m.error }}</text>
          <text class="link retry" @click="retryMessage(mi)">重试</text>
          <text v-if="m.needSettings" class="link retry" @click="goSettings">去设置</text>
        </view>
        <template v-else>
          <view class="a-text">
            <view class="a-line" v-for="(line, li) in splitLines(m.answer)" :key="li">{{ line }}</view>
          </view>
          <view v-if="m.noAnswer" class="no-answer-tip">未在知识库中检索到相关原文，回答仅供参考</view>

          <!-- 原文引用：原文件直接截图 -->
          <view v-if="m.citations.length" class="cites">
            <view class="cites-title">原文引用 · 原文件直接截图</view>
            <view v-for="(c, ci) in m.citations" :key="ci" class="cite">
              <view class="cite-head">
                <text class="cite-no">[{{ c.index }}]</text>
                <text class="cite-doc">{{ c.docName }}</text>
                <text class="cite-loc">{{ c.loc }}</text>
                <text class="cite-verify" :class="c.verified ? 'ok' : 'warn'">{{ c.verifyText }}</text>
              </view>
              <view class="cite-quote">{{ c.quote }}</view>
              <view class="cite-shot" @click="onCiteTap(mi, ci)">
                <image v-if="c.snippetUrl" :src="c.snippetUrl" mode="widthFix" class="cite-img" />
                <view v-else-if="c.snippetState === 'loading'" class="shot-placeholder">正在定位原文件页图…</view>
                <view v-else class="shot-placeholder">{{ c.snippetState === 'missing' ? '该资料暂无原文件页图' : '点击查看原文件页图' }}</view>
              </view>
            </view>
          </view>

          <!-- 大纲模式 -->
          <view v-if="m.outline && m.outline.length" class="outline-box">
            <view class="outline-head" @click="m.outlineOpen = !m.outlineOpen">
              🧠 知识大纲（{{ m.outlineRows.length }} 项）{{ m.outlineOpen ? '▾' : '▸' }}
            </view>
            <view v-if="m.outlineOpen" class="outline-list">
              <view v-for="(r, ri) in m.outlineRows.slice(0, 80)" :key="ri" class="outline-row" :style="{ paddingLeft: (r.depth || 0) * 24 + 'rpx' }">{{ r.title }}</view>
            </view>
          </view>

          <view class="a-meta">{{ m.time }} · {{ m.engine }} {{ m.model }}</view>
        </template>
      </view>
    </view>

    <view class="bottom-space"></view>
  </view>

  <!-- 底部输入栏 -->
  <view class="composer">
    <textarea class="composer-input" v-model="inputValue" placeholder="输入医学问题，例如：高血压的分级标准？" auto-height :maxlength="500" confirm-type="send" @confirm="onSend" />
    <button class="btn btn-primary send-btn" :disabled="loading" @click="onSend">{{ loading ? '思考中' : '提问' }}</button>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import store from '../../core/utils/store.js';
import format from '../../core/utils/format.js';
import mindmap from '../../core/utils/mindmap.js';
import * as query from '../../services/query.js';
import { urlOf } from '../../platform/fs.js';

function splitLines(text) {
  return String(text || '').split(/\n+/).filter((s) => s.trim());
}

const messages = ref([]);
const inputValue = ref('');
const loading = ref(false);
const hasKey = ref(true);
const scopeDocId = ref('');
const scopeIndex = ref(0);
const scopeOptions = ref([{ id: '', name: '全部知识库', desc: '' }]);
const suggestions = ['高血压的分级标准是什么？', '急性阑尾炎的典型表现', '糖尿病酮症酸中毒的处理原则'];

const scopeNames = computed(() => scopeOptions.value.map((o) => o.name));
const scopeName = computed(() => (scopeOptions.value[scopeIndex.value] || {}).name || '全部知识库');
const scopeDesc = computed(() => {
  const o = scopeOptions.value[scopeIndex.value] || {};
  return o.desc || ('共 ' + scopeOptions.value.length + ' 个可问答范围');
});

function scrollToBottom() {
  setTimeout(() => {
    if (typeof uni !== 'undefined' && uni.pageScrollTo) uni.pageScrollTo({ scrollTop: 999999, duration: 200 });
  }, 80);
}

function buildCitation(c, docs) {
  return Object.assign(query.decorateCitation(c, docs), { snippetUrl: '' });
}

function toViewModel(q) {
  const docs = query.docsMap();
  return {
    id: q.id,
    question: q.question,
    answer: q.answer || '',
    loading: false,
    error: '',
    citations: (q.citations || []).map((c) => buildCitation(c, docs)),
    time: format.formatRelative(q.createdAt),
    noAnswer: !!q.noAnswer,
    engine: q.engine || 'AI',
    model: q.model || '',
    outline: q.outline || null,
    outlineRows: q.outline ? mindmap.flatten(q.outline) : [],
    outlineOpen: false,
  };
}

function refreshScope() {
  scopeOptions.value = query.getScopeOptions();
  let idx = scopeOptions.value.findIndex((o) => o.id === scopeDocId.value);
  if (idx < 0) { idx = 0; scopeDocId.value = ''; }
  scopeIndex.value = idx;
}

function loadHistory() {
  const list = store.getQA(scopeDocId.value).slice(-20).map(toViewModel);
  messages.value = list;
  if (list.length) resolveCites(list.length - 1);
}

function onScopeChange(e) {
  const idx = parseInt(e.detail.value, 10) || 0;
  scopeIndex.value = idx;
  const opt = scopeOptions.value[idx] || { id: '' };
  scopeDocId.value = opt.id || '';
  loadHistory();
}

async function resolveCites(mi) {
  const msg = messages.value[mi];
  if (!msg) return;
  for (let i = 0; i < msg.citations.length; i++) {
    const c = msg.citations[i];
    if (c.snippetUrl || c.snippetState === 'loading' || c.snippetState === 'missing') continue;
    if (c.isImage && c.snippetPath) {
      c.snippetUrl = urlOf(c.snippetPath);
      continue;
    }
    c.snippetState = 'loading';
    let path = '';
    try { path = await query.resolveCitationImage(c); } catch (e) { path = ''; }
    if (path) {
      c.snippetPath = path;
      c.snippetUrl = urlOf(path);
      c.snippetState = 'ready';
    } else {
      c.snippetState = 'missing';
    }
  }
}

function onCiteTap(mi, ci) {
  const msg = messages.value[mi];
  const c = msg && msg.citations && msg.citations[ci];
  if (!c) return;
  if (c.snippetUrl) {
    uni.previewImage({ urls: [c.snippetUrl], current: c.snippetUrl });
    return;
  }
  if (c.snippetState === 'loading') return;
  c.snippetState = 'idle';
  uni.showLoading({ title: '定位原文件页图…', mask: true });
  resolveCites(mi).then(() => {
    uni.hideLoading();
    const cite = messages.value[mi] && messages.value[mi].citations[ci];
    if (cite && cite.snippetUrl) uni.previewImage({ urls: [cite.snippetUrl], current: cite.snippetUrl });
    else uni.showToast({ title: '该资料暂无原文件页图', icon: 'none' });
  });
}

function goSettings() {
  uni.navigateTo({ url: '/pages/settings/settings' });
}

function needSettingsFor(msg) {
  return /API Key|AI 模型|服务商|去.*设置/.test(String(msg || ''));
}

function promptKey() {
  uni.showModal({
    title: '还没有配置 AI 模型',
    content: '知识库问答需要调用大模型。请到「我的 → 设置 → AI 模型设置」选择服务商并填写你自己的 API Key（火山方舟豆包 / DeepSeek / 智谱 GLM 均可）。刷题、教材知识库、文献速递不需要 Key。',
    confirmText: '去设置',
    success: (res) => { if (res.confirm) goSettings(); },
  });
}

async function sendQuestion(question, existingId) {
  const settings = store.getSettings();
  const msg = {
    id: existingId || format.uid('qa'),
    question: question,
    answer: '',
    citations: [],
    loading: true,
    error: '',
    time: '刚刚',
    noAnswer: false,
    engine: '',
    model: '',
    outline: null,
    outlineRows: [],
    outlineOpen: false,
  };
  let idx = existingId ? messages.value.findIndex((m) => m.id === existingId) : -1;
  if (idx >= 0) messages.value.splice(idx, 1, msg);
  else { messages.value.push(msg); idx = messages.value.length - 1; }

  loading.value = true;
  scrollToBottom();

  try {
    const res = await query.askQuestion({ question: question, scopeDocId: scopeDocId.value, settings: settings });
    const cur = messages.value[idx];
    if (!cur) return;
    if (!res.ok) {
      cur.loading = false;
      cur.error = res.error || '问答失败，请重试';
      cur.needSettings = needSettingsFor(cur.error);
    } else {
      const docs = query.docsMap();
      cur.loading = false;
      cur.answer = res.answer || '';
      cur.citations = (res.citations || []).map((c) => buildCitation(c, docs));
      cur.noAnswer = !!res.noAnswer;
      cur.engine = res.engine || '';
      cur.model = res.model || '';
      cur.outline = res.outline || null;
      cur.outlineRows = res.outline ? mindmap.flatten(res.outline) : [];
      store.upsertQA(query.makeRecord(question, res, scopeDocId.value, msg.id));
      resolveCites(idx);
    }
  } catch (e) {
    const cur = messages.value[idx];
    if (cur) {
      cur.loading = false;
      cur.error = query.friendlyAiError(e);
      cur.needSettings = needSettingsFor(cur.error);
    }
  } finally {
    loading.value = false;
    scrollToBottom();
  }
}

function onSend() {
  const q = String(inputValue.value || '').trim();
  if (!q) { uni.showToast({ title: '请输入问题', icon: 'none' }); return; }
  if (loading.value) return;
  const settings = store.getSettings();
  if (!query.hasApiKey(settings)) { promptKey(); return; }
  inputValue.value = '';
  sendQuestion(q, '');
}

function askSuggestion(s) {
  if (loading.value) return;
  const settings = store.getSettings();
  if (!query.hasApiKey(settings)) { promptKey(); return; }
  sendQuestion(s, '');
}

function retryMessage(mi) {
  const msg = messages.value[mi];
  if (!msg || loading.value) return;
  sendQuestion(msg.question, msg.id);
}

function clearHistory() {
  uni.showModal({
    title: '清空问答记录',
    content: '将清空当前范围下的本地问答记录（不影响知识库内容）',
    success: (res) => {
      if (!res.confirm) return;
      store.clearQA(scopeDocId.value);
      messages.value = [];
    },
  });
}

onShow(async () => {
  if (globalThis.__medBoot) { try { await globalThis.__medBoot; } catch (e) { /* ignore */ } }
  if (globalThis.__medPendingScope !== undefined) {
    scopeDocId.value = globalThis.__medPendingScope || '';
    globalThis.__medPendingScope = undefined;
  }
  refreshScope();
  loadHistory();
  hasKey.value = query.hasApiKey(store.getSettings());
});
</script>

<style scoped>
.chat-page { padding-bottom: 20rpx; }
.scope-card { padding: 18rpx 24rpx; }
.scope-pick { display: flex; align-items: center; gap: 8rpx; }
.scope-icon { font-size: 30rpx; }
.scope-name { font-size: 30rpx; font-weight: 600; color: #1f2329; }
.scope-caret { color: #8a8f98; font-size: 24rpx; }
.scope-desc { margin-top: 6rpx; }
.welcome { padding: 36rpx 28rpx; }
.welcome-title { font-size: 36rpx; font-weight: 700; }
.welcome-sub { margin-top: 12rpx; color: #6b7280; font-size: 26rpx; line-height: 1.6; }
.welcome-sub .strong { color: #5b5bd6; font-weight: 600; }
.sugs { margin-top: 24rpx; display: flex; flex-direction: column; gap: 14rpx; }
.need-key { margin-top: 22rpx; background: #fff7e8; border: 1rpx solid #ffe2b8; border-radius: 18rpx; padding: 20rpx 22rpx; }
.need-key-title { font-size: 28rpx; font-weight: 600; color: #b26a00; }
.need-key-sub { margin-top: 8rpx; font-size: 24rpx; line-height: 1.6; color: #8a5a10; }
.sug { background: #f4f5ff; color: #4a4ab8; border-radius: 16rpx; padding: 18rpx 22rpx; font-size: 26rpx; }
.msg { margin-bottom: 24rpx; }
.q-row { display: flex; justify-content: flex-end; margin-bottom: 12rpx; }
.q-bubble { background: #5b5bd6; color: #fff; padding: 16rpx 24rpx; border-radius: 24rpx 24rpx 6rpx 24rpx; max-width: 82%; font-size: 28rpx; line-height: 1.5; }
.a-card { background: #fff; border-radius: 24rpx; padding: 24rpx; box-shadow: 0 4rpx 16rpx rgba(31, 35, 41, 0.04); }
.a-line { margin-bottom: 8rpx; font-size: 28rpx; line-height: 1.7; color: #1f2329; }
.loading-row { display: flex; align-items: center; gap: 12rpx; color: #6b7280; font-size: 26rpx; }
.dot { width: 14rpx; height: 14rpx; border-radius: 50%; background: #5b5bd6; animation: pulse 1.1s infinite ease-in-out; }
@keyframes pulse { 0% { opacity: 0.25; } 50% { opacity: 1; } 100% { opacity: 0.25; } }
.err-row { color: #d64545; font-size: 26rpx; }
.retry { margin-left: 16rpx; }
.no-answer-tip { margin-top: 12rpx; font-size: 24rpx; color: #b26a00; background: #fff7e8; border-radius: 12rpx; padding: 10rpx 16rpx; }
.cites { margin-top: 20rpx; border-top: 1rpx solid #f0f1f5; padding-top: 16rpx; }
.cites-title { font-size: 24rpx; color: #6b7280; font-weight: 600; margin-bottom: 12rpx; }
.cite { background: #fafbff; border: 1rpx solid #e8eaf6; border-radius: 18rpx; padding: 16rpx 18rpx; margin-bottom: 16rpx; }
.cite-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8rpx; font-size: 24rpx; }
.cite-no { color: #5b5bd6; font-weight: 700; }
.cite-doc { color: #1f2329; font-weight: 600; }
.cite-loc { color: #6b7280; }
.cite-verify { font-size: 22rpx; padding: 2rpx 12rpx; border-radius: 999rpx; }
.cite-verify.ok { background: #e7f7ee; color: #168a4e; }
.cite-verify.warn { background: #fff4e5; color: #b26a00; }
.cite-quote { margin-top: 10rpx; font-size: 25rpx; color: #4b5563; line-height: 1.6; }
.cite-shot { margin-top: 12rpx; border-radius: 14rpx; overflow: hidden; background: #f1f3f9; }
.cite-img { width: 100%; display: block; }
.shot-placeholder { padding: 28rpx 0; text-align: center; color: #6b7280; font-size: 24rpx; }
.outline-box { margin-top: 16rpx; background: #f7f8fc; border-radius: 16rpx; padding: 14rpx 18rpx; }
.outline-head { font-size: 26rpx; color: #3f4a8a; font-weight: 600; }
.outline-list { margin-top: 10rpx; }
.outline-row { font-size: 24rpx; color: #4b5563; padding: 4rpx 0; }
.a-meta { margin-top: 16rpx; font-size: 22rpx; color: #a0a6b1; }
.bottom-space { height: 220rpx; }
.composer { position: fixed; left: 0; right: 0; bottom: var(--window-bottom, 0); background: #ffffff; border-top: 1rpx solid #eceef3; padding: 16rpx 20rpx; display: flex; align-items: flex-end; gap: 14rpx; box-sizing: border-box; z-index: 50; }
.composer-input { flex: 1; min-height: 72rpx; max-height: 220rpx; background: #f5f6fa; border-radius: 20rpx; padding: 16rpx 20rpx; font-size: 28rpx; line-height: 1.4; box-sizing: border-box; }
.send-btn { margin: 0; padding: 0 34rpx; height: 72rpx; line-height: 72rpx; border-radius: 20rpx; font-size: 28rpx; }
</style>
