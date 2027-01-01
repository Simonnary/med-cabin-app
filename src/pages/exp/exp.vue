<template>
  <view class="page exp-page">
    <!-- 顶部标题与分段切换 -->
    <view class="head">
      <view class="head-row">
        <view>
          <view class="head-title">实验</view>
          <view class="head-date">{{ dateLabel }}</view>
        </view>
        <view class="head-actions">
          <view class="remind-btn" :class="{ 'remind-off': !remind }" @click="toggleRemind">{{ remind ? '提醒开' : '提醒关' }}</view>
          <view class="add-btn" @click="openAdd">＋</view>
        </view>
      </view>
      <view class="seg exp-seg">
        <view class="seg-item" :class="{ 'seg-item-on': tab === 'day' }" @click="switchTab('day')">日程表</view>
        <view class="seg-item" :class="{ 'seg-item-on': tab === 'templates' }" @click="switchTab('templates')">流程卡片</view>
        <view class="seg-item" :class="{ 'seg-item-on': tab === 'knowledge' }" @click="switchTab('knowledge')">实验知识</view>
      </view>
    </view>

    <!-- ============ 日程表 ============ -->
    <template v-if="tab === 'day'">
      <view class="card date-bar">
        <view class="date-nav" @click="prevDay">‹</view>
        <picker mode="date" :value="date" @change="onDatePick">
          <view class="date-value">{{ dateLabel }}</view>
        </picker>
        <view class="date-nav" @click="nextDay">›</view>
        <view class="today-btn" :class="{ 'today-on': isToday }" @click="goToday">今天</view>
      </view>

      <view v-if="timer.text" class="timer-bar" :class="timer.running ? 'timer-live' : 'timer-paused'">
        <view class="timer-info">
          <view class="timer-label">{{ timer.running ? '当前步骤计时中' : (timer.expired ? '已到时，请检查' : '计时已暂停') }} · {{ timer.flow }}</view>
          <view class="timer-name">{{ timer.name }}</view>
        </view>
        <view class="timer-clock">{{ timer.text }}</view>
        <view class="timer-actions">
          <view v-if="timer.running" class="timer-btn" @click="pauseTimer">暂停</view>
          <view v-else-if="!timer.expired" class="timer-btn" @click="resumeTimer">继续</view>
          <view class="timer-btn timer-btn-done" @click="doneStepById(timer.itemId)">完成</view>
        </view>
      </view>

      <view class="summary-bar">
        <text>{{ dayStats.flowCount }} 个流程 · {{ dayStats.stepCount }} 步 · 共 {{ dayStats.totalMin }} 分钟</text>
        <text v-if="dayItems.length" class="summary-right">已完成 {{ dayStats.doneCount }}/{{ dayStats.stepCount }}</text>
        <text v-if="dayItems.length" class="summary-clear" @click="clearDay">清空</text>
      </view>

      <view v-if="dayItems.length">
        <view v-for="item in dayItems" :key="item.id" class="day-row">
          <view class="time-col">
            <view class="t-start">{{ item.startClock }}</view>
            <view class="t-line"></view>
            <view class="t-end">{{ item.endClock }}</view>
          </view>
          <view class="step-card card" :class="{ 'is-done': item.status === 'done', 'is-overdue': item.status === 'overdue', 'is-running': item.status === 'running' }" @click="tapStep(item.id)">
            <view class="sc-top">
              <text class="sc-flow">{{ item.flowTitle }}</text>
              <text class="sc-status" :class="'status-' + item.status">{{ statusText(item.status) }}</text>
            </view>
            <view class="sc-name">{{ item.stepIndex + 1 }}. {{ item.name }}</view>
            <view v-if="expandedId === item.id" class="sc-detail">{{ item.detail }}</view>
            <view class="sc-foot">
              <text class="sc-dur">建议 {{ item.countdown }}</text>
              <view class="sc-actions">
                <view v-if="item.status !== 'done'" class="mini-btn" @click.stop="startTimer(item)">{{ item.status === 'running' ? '重新计时' : '开始计时' }}</view>
                <view v-if="item.status !== 'done'" class="mini-btn mini-primary" @click.stop="doneStep(item)">完成</view>
                <view v-if="item.status === 'done'" class="mini-btn" @click.stop="resetTimer(item)">重做</view>
              </view>
            </view>
            <view v-if="item.stepIndex === 0" class="flow-del" @click.stop="removeFlow(item.flowKey)">移除此流程</view>
          </view>
        </view>
      </view>

      <view v-else class="card empty">
        <view class="empty-title">{{ dateLabel }} 还没有实验安排</view>
        <view class="empty-desc">点右上角「＋」选一张规范流程卡片，设置起止时间后插入日程</view>
        <view class="btn btn-ghost empty-cta" @click="openAdd">插入实验流程</view>
        <view class="empty-alt" @click="switchTab('templates')">先去浏览规范流程卡片 →</view>
      </view>
    </template>

    <!-- ============ 规范流程卡片 ============ -->
    <template v-if="tab === 'templates'">
      <view class="sub-head">
        <view class="sub-title">规范化实验流程卡片</view>
        <view class="sub-create" @click="newTemplate">＋ 新建卡片</view>
      </view>
      <view class="sub-desc">共 {{ totalTemplates }} 张教学流程与自建卡片，每步可计时；操作参数以实验室已批准 SOP 为准</view>

      <view class="search">
        <text class="search-icon">⌕</text>
        <input class="search-input" v-model="tplKeyword" placeholder="搜索流程，如 Bradford、ELISA、电泳" confirm-type="search" />
        <text v-if="tplKeyword" class="search-clear" @click="tplKeyword = ''">×</text>
      </view>

      <view class="cats">
        <view v-for="c in tplCats" :key="c" class="cat" :class="{ 'cat-active': tplCat === c }" @click="tplCat = c">{{ c }}</view>
      </view>

      <view class="list-head">
        <text class="list-count">{{ templates.length }} 张流程卡片</text>
        <text class="list-tip">点击设置起止时间并插入日程</text>
      </view>

      <view v-if="templates.length">
        <view v-for="t in templates" :key="t.id" class="exp-card" @click="openTemplate(t.id)">
          <view class="exp-top">
            <view class="tag" :class="t.catClass">{{ t.category }}</view>
            <text class="exp-time">{{ t.stepCount }} 步 · {{ t.totalText }}</text>
          </view>
          <view class="exp-title">{{ t.title }}</view>
          <view class="exp-summary">{{ t.summary }}</view>
          <view class="exp-foot">
            <text class="exp-meta">{{ t.custom ? '我的自建卡片' : '规范流程模板' }}</text>
            <text class="exp-go">插入日程 →</text>
          </view>
          <view v-if="t.custom" class="tpl-delete" @click.stop="deleteTemplate(t.id)">删除此卡片</view>
        </view>
      </view>
      <view v-else class="card empty">
        <view class="empty-title">没有找到匹配的流程卡片</view>
        <view class="empty-desc">换个关键词，或点「＋ 新建卡片」保存自己的 SOP</view>
      </view>
    </template>

    <!-- ============ 实验知识速查 ============ -->
    <template v-if="tab === 'knowledge'">
      <view class="search knowledge-search">
        <text class="search-icon">⌕</text>
        <input class="search-input" v-model="keyword" placeholder="搜索实验，如 革兰、PCR、电泳" confirm-type="search" />
        <text v-if="keyword" class="search-clear" @click="keyword = ''">×</text>
      </view>

      <view class="cats">
        <view v-for="c in categories" :key="c" class="cat" :class="{ 'cat-active': activeCat === c }" @click="activeCat = c">{{ c }}</view>
      </view>

      <view class="list-head">
        <text class="list-count">{{ knowledgeList.length }} 个实验</text>
        <text class="list-tip">原理、材料、步骤与易错点</text>
      </view>

      <view v-if="knowledgeList.length">
        <view v-for="e in knowledgeList" :key="e.id" class="exp-card" @click="openDetail(e.id)">
          <view class="exp-top">
            <view class="tag" :class="e.catClass">{{ e.category }}</view>
            <text class="exp-time">{{ e.time }}</text>
          </view>
          <view class="exp-title">{{ e.title }}</view>
          <view class="exp-summary">{{ e.summary }}</view>
          <view class="exp-foot">
            <text class="exp-meta">{{ e.stepCount }} 个步骤 · {{ e.level }}</text>
            <text class="exp-go">查看详情 →</text>
          </view>
        </view>
      </view>
      <view v-else class="card empty">
        <view class="empty-title">没有找到相关实验</view>
        <view class="empty-desc">换个关键词，或切换到「全部」分类看看</view>
      </view>
    </template>

    <view class="disclaimer">前台页面可到时提醒，回到前台会校准；流程卡片时长为教学参考，实际操作以实验室已批准 SOP 为准。</view>
  </view>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue';
import { onShow, onHide } from '@dcloudio/uni-app';
import experimentsData from '../../core/data/experiments.js';
import SOP from '../../core/data/sop-templates.js';
import schedule from '../../core/utils/schedule.js';

const { CATEGORIES, EXPERIMENTS } = experimentsData;

const CAT_CLASS = {
  '基础操作': '',
  '微生物学': 'tag-amber',
  '分子生物学': 'tag-blue',
  '生化与免疫': 'tag-purple',
  '细胞培养': '',
};
const SOP_CAT_CLASS = {
  '蛋白提取': 'tag-purple',
  '蛋白定量': 'tag-purple',
  '电泳与免疫': 'tag-blue',
  '酶活性': 'tag-amber',
  '代谢物测定': '',
  '核酸': 'tag-blue',
  '微生物染色': 'tag-amber',
};

const tab = ref('day');
const date = ref(schedule.todayKey());
const dateLabel = ref('');
const isToday = ref(true);
const dayItems = ref([]);
const dayStats = ref({ flowCount: 0, stepCount: 0, doneCount: 0, totalMin: 0 });
const expandedId = ref('');
const remind = ref(true);
const timer = ref({ text: '', running: false, name: '', flow: '', itemId: '', expired: false });
// 自增序号：schedule 的模板存在本地存储里（非响应式），reload 时 +1 让 computed 重新读取
const refreshSeq = ref(0);

// 流程卡片
const tplCats = SOP.SOP_CATEGORIES;
const tplCat = ref('全部');
const tplKeyword = ref('');

// 实验知识
const categories = CATEGORIES;
const activeCat = ref('全部');
const keyword = ref('');

let ticker = null;

const totalTemplates = computed(() => {
  refreshSeq.value;
  return schedule.allTemplates().length;
});

const templates = computed(() => {
  refreshSeq.value; // 依赖本地存储刷新
  const kw = String(tplKeyword.value || '').trim().toLowerCase();
  const cat = tplCat.value;
  return schedule.allTemplates().filter((t) => {
    const catOk = cat === '全部' || t.category === cat;
    const kwOk = !kw || (t.title + t.summary + t.category).toLowerCase().indexOf(kw) >= 0;
    return catOk && kwOk;
  }).map((t) => ({
    id: t.id,
    title: t.title,
    summary: t.summary,
    category: t.category,
    catClass: SOP_CAT_CLASS[t.category] || '',
    stepCount: t.steps.length,
    totalText: SOP.formatMinutes(SOP.totalMinutes(t)),
    custom: !!t.custom,
  }));
});

const knowledgeList = computed(() => {
  const cat = activeCat.value;
  const kw = String(keyword.value || '').trim().toLowerCase();
  return EXPERIMENTS.filter((e) => {
    const catOk = cat === '全部' || e.category === cat;
    const kwOk = !kw || (e.title + e.summary + e.category + e.principle).toLowerCase().indexOf(kw) >= 0;
    return catOk && kwOk;
  }).map((e) => ({
    id: e.id,
    title: e.title,
    summary: e.summary,
    category: e.category,
    catClass: CAT_CLASS[e.category] || '',
    time: e.time,
    level: e.level,
    stepCount: e.steps.length,
  }));
});

function statusText(s) {
  if (s === 'done') return '已完成';
  if (s === 'running') return '计时中';
  if (s === 'paused') return '已暂停';
  if (s === 'overdue') return '已到时';
  return '待开始';
}

function reload() {
  refreshSeq.value++;
  const d = date.value || schedule.todayKey();
  const items = schedule.listDayView(d);
  const flows = {};
  let doneCount = 0;
  let totalMin = 0;
  for (let i = 0; i < items.length; i++) {
    flows[items[i].flowKey] = 1;
    if (items[i].status === 'done') doneCount++;
    totalMin += Number(items[i].minutes) || 0;
  }
  date.value = d;
  dateLabel.value = schedule.formatDateLabel(d);
  isToday.value = d === schedule.todayKey();
  dayItems.value = items;
  dayStats.value = {
    flowCount: Object.keys(flows).length,
    stepCount: items.length,
    doneCount: doneCount,
    totalMin: Math.round(totalMin * 10) / 10,
  };
  remind.value = schedule.getSettings().remind;
}

function switchTab(t) { tab.value = t; }

function prevDay() { date.value = schedule.shiftDate(date.value, -1); reload(); }
function nextDay() { date.value = schedule.shiftDate(date.value, 1); reload(); }
function goToday() { date.value = schedule.todayKey(); reload(); }
function onDatePick(e) {
  if (e && e.detail && e.detail.value) { date.value = e.detail.value; reload(); }
}

function toggleRemind() {
  const next = !remind.value;
  schedule.setSettings({ remind: next });
  remind.value = next;
  uni.showToast({ title: next ? '到时自动提醒已开启' : '到时提醒已关闭', icon: 'none' });
}

function openAdd() {
  uni.navigateTo({ url: '/pages/schedule-add/schedule-add?date=' + date.value });
}
function newTemplate() {
  uni.navigateTo({ url: '/pages/schedule-add/schedule-add?mode=custom&date=' + date.value });
}

function findItem(id) {
  let items = dayItems.value;
  const t = schedule.getTimer();
  if (t && t.itemId === id && t.date !== date.value) items = schedule.listDay(t.date);
  for (let i = 0; i < items.length; i++) {
    if (items[i].id === id) return items[i];
  }
  return null;
}

function isCurrentTimer(id) {
  const t = schedule.getTimer();
  return !!(t && t.itemId === id);
}

function tapStep(id) {
  expandedId.value = expandedId.value === id ? '' : id;
}

function startTimer(item) {
  if (!item) return;
  const prev = schedule.getTimer();
  if (prev && prev.itemId === item.id && prev.running) {
    uni.showModal({
      title: '重新计时',
      content: '当前步骤正在计时，重新计时会从完整时长开始并清除已用时间，是否继续？',
      confirmText: '重新计时',
      success: (res) => { if (res.confirm) beginTimer(item); },
    });
    return;
  }
  beginTimer(item);
}

function beginTimer(item) {
  const totalSec = item.seconds || Math.round((item.minutes || 1) * 60);
  const elapsed = item.status === 'overdue' ? 0 : (item.usedSec || 0);
  let remain = totalSec - elapsed;
  if (remain < 1) remain = totalSec;
  const prevTimer = schedule.getTimer();
  if (prevTimer && prevTimer.itemId !== item.id) {
    const prevItems = schedule.listDay(prevTimer.date);
    let prevItem = null;
    for (let i = 0; i < prevItems.length; i++) {
      if (prevItems[i].id === prevTimer.itemId) { prevItem = prevItems[i]; break; }
    }
    // 已到时的步骤不能被新计时器覆盖成「已暂停」。
    if (prevItem && prevItem.status !== 'overdue') {
      const prevRemain = prevTimer.running ? Math.max(0, Math.ceil((prevTimer.dueAt - Date.now()) / 1000)) : prevTimer.remainingSec;
      schedule.updateItem(prevTimer.date, prevTimer.itemId, { status: 'paused', usedSec: Math.max(0, prevTimer.seconds - prevRemain) });
    }
  }
  const dueAt = Date.now() + remain * 1000;
  const saved = schedule.saveTimer({
    date: item.date,
    itemId: item.id,
    flowKey: item.flowKey,
    stepIndex: item.stepIndex,
    name: item.name,
    flowTitle: item.flowTitle,
    seconds: totalSec,
    dueAt: dueAt,
    remainingSec: remain,
    running: true,
  });
  if (!saved.ok) { uni.showToast({ title: saved.error || '保存计时失败', icon: 'none' }); return; }
  const updated = schedule.updateItem(item.date, item.id, { status: 'running' });
  if (!updated.ok) {
    schedule.clearTimer();
    uni.showToast({ title: updated.error || '更新步骤失败', icon: 'none' });
    return;
  }
  reload();
  startTicker();
  uni.showToast({ title: '开始计时 ' + schedule.formatDuration(remain), icon: 'none' });
}

function pauseTimer() {
  const t = schedule.getTimer();
  if (!t || !t.running) return;
  const remain = Math.max(0, Math.ceil((t.dueAt - Date.now()) / 1000));
  if (!remain) { timerCheck(); return; }
  const saved = schedule.saveTimer(Object.assign({}, t, { running: false, remainingSec: remain }));
  if (!saved.ok) { uni.showToast({ title: saved.error || '保存暂停状态失败', icon: 'none' }); return; }
  schedule.updateItem(t.date, t.itemId, { status: 'paused', usedSec: t.seconds - remain });
  stopTicker();
  syncTimerBar();
  reload();
  uni.showToast({ title: '已暂停，剩余 ' + schedule.formatDuration(remain), icon: 'none' });
}

function resumeTimer() {
  const t = schedule.getTimer();
  if (!t || t.running || t.remainingSec <= 0) return;
  const remain = t.remainingSec;
  const resumed = Object.assign({}, t, { running: true, remainingSec: remain, dueAt: Date.now() + remain * 1000 });
  const saved = schedule.saveTimer(resumed);
  if (!saved.ok) { uni.showToast({ title: saved.error || '恢复计时失败', icon: 'none' }); return; }
  schedule.updateItem(t.date, t.itemId, { status: 'running' });
  startTicker();
  syncTimerBar();
  reload();
}

function resetTimer(item) {
  if (!item) return;
  if (isCurrentTimer(item.id)) {
    schedule.clearTimer();
    stopTicker();
    syncTimerBar();
  }
  const reset = schedule.updateItem(item.date, item.id, { status: 'pending', usedSec: 0 });
  if (!reset.ok) { uni.showToast({ title: reset.error || '重置失败', icon: 'none' }); return; }
  reload();
}

function doneStepById(id) {
  const item = findItem(id);
  if (item) doneStep(item);
  else {
    uni.showToast({ title: '未找到该日程步骤', icon: 'none' });
  }
}

function doneStep(item) {
  if (!item) return;
  const result = schedule.completeStep(item.date, item.id);
  if (!result.ok) { uni.showToast({ title: result.error || '完成步骤失败', icon: 'none' }); return; }
  if (result.next) uni.showToast({ title: '已完成，自动开始下一步计时', icon: 'none' });
  reload();
  restoreTimer();
}

function removeFlow(flowKey) {
  uni.showModal({
    title: '移除日程流程',
    content: '确认从这一天移除整个实验流程？流程卡片仍会保留。',
    success: (res) => {
      if (!res.confirm) return;
      const removed = schedule.removeFlow(date.value, flowKey);
      if (!removed.ok) { uni.showToast({ title: removed.error || '移除流程失败', icon: 'none' }); return; }
      const t = schedule.getTimer();
      if (t && t.flowKey === flowKey) {
        schedule.clearTimer();
        stopTicker();
        syncTimerBar();
      }
      reload();
    },
  });
}

function clearDay() {
  uni.showModal({
    title: '清空当天日程',
    content: '确认清空 ' + dateLabel.value + ' 的全部实验安排？',
    success: (res) => {
      if (!res.confirm) return;
      const cleared = schedule.clearDay(date.value);
      if (!cleared.ok) { uni.showToast({ title: cleared.error || '清空日程失败', icon: 'none' }); return; }
      const t = schedule.getTimer();
      if (t && t.date === date.value) {
        schedule.clearTimer();
        stopTicker();
        syncTimerBar();
      }
      reload();
    },
  });
}

// ---------- 计时器 ----------
function restoreTimer() {
  const t = schedule.getTimer();
  if (!t) { syncTimerBar(); return; }
  if (t.running) {
    const remain = Math.ceil((t.dueAt - Date.now()) / 1000);
    if (remain <= 0) { timerCheck(); return; }
    startTicker();
  }
  syncTimerBar();
}

function syncTimerBar() {
  const t = schedule.getTimer();
  if (!t) {
    timer.value = { text: '', running: false, name: '', flow: '', itemId: '', expired: false };
    return;
  }
  const remain = t.running ? Math.max(0, Math.ceil((t.dueAt - Date.now()) / 1000)) : (t.remainingSec || 0);
  timer.value = {
    text: schedule.formatDuration(remain),
    running: !!t.running,
    name: t.name || '',
    flow: t.flowTitle || '',
    itemId: t.itemId || '',
    expired: remain === 0,
  };
}

function startTicker() {
  stopTicker();
  ticker = setInterval(() => { tick(); }, 1000);
  syncTimerBar();
}

function stopTicker() {
  if (ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

function tick() {
  const t = schedule.getTimer();
  if (!t || !t.running) { stopTicker(); syncTimerBar(); return; }
  const remain = Math.ceil((t.dueAt - Date.now()) / 1000);
  if (remain <= 0) { timerCheck(); return; }
  timer.value = Object.assign({}, timer.value, { text: schedule.formatDuration(remain), running: true, expired: false });
}

// 到时检查（对应小程序 utils/schedule-runtime.js 的前台检查逻辑；APP 不做后台推送）
function timerCheck() {
  const t = schedule.getTimer();
  if (!t || !t.running || t.dueAt > Date.now()) return false;
  const result = schedule.saveTimer(Object.assign({}, t, { running: false, remainingSec: 0 }));
  if (!result.ok) { uni.showToast({ title: result.error || '保存到时状态失败', icon: 'none' }); return false; }
  const overdue = schedule.updateItem(t.date, t.itemId, { status: 'overdue', usedSec: t.seconds });
  if (!overdue.ok) uni.showToast({ title: overdue.error || '更新到时状态失败', icon: 'none' });
  stopTicker();
  syncTimerBar();
  reload();
  const settings = schedule.getSettings();
  if (!settings.remind) return true;
  if (settings.vibrate && typeof uni.vibrateShort === 'function') {
    try { uni.vibrateShort({ type: 'heavy', fail: () => {} }); } catch (e) { /* 设备不支持震动 */ }
  }
  uni.showModal({
    title: '计时结束 · 到时提醒',
    content: '【' + t.flowTitle + '】的「' + t.name + '」已到设定时间，请检查。到时不代表实验已完成。',
    confirmText: '完成本步',
    cancelText: '稍后处理',
    success: (res) => {
      // 弹窗期间计时可能被用户修改，不能完成新任务。
      const current = schedule.getTimer();
      if (!res.confirm || !current || current.itemId !== t.itemId || current.dueAt !== t.dueAt) return;
      const completed = schedule.completeStep(t.date, t.itemId);
      if (!completed.ok) uni.showToast({ title: completed.error, icon: 'none' });
      reload();
      restoreTimer();
    },
  });
  return true;
}

function openTemplate(id) {
  uni.navigateTo({ url: '/pages/schedule-add/schedule-add?flowId=' + id + '&date=' + date.value });
}

function deleteTemplate(id) {
  uni.showModal({
    title: '删除自定义卡片',
    content: '确认删除这张自建流程卡片？已插入的日程不会受影响。',
    success: (res) => {
      if (!res.confirm) return;
      schedule.deleteCustomTemplate(id);
      uni.showToast({ title: '已删除', icon: 'none' });
    },
  });
}

function openDetail(id) {
  uni.navigateTo({ url: '/pages/exp-detail/exp-detail?id=' + id });
}

function onRemoteSyncApplied() { reload(); }

onShow(async () => {
  if (globalThis.__medBoot) { try { await globalThis.__medBoot; } catch (e) { /* ignore */ } }
  if (globalThis.__medExpJumpDate) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(globalThis.__medExpJumpDate)) date.value = globalThis.__medExpJumpDate;
    globalThis.__medExpJumpDate = '';
    tab.value = 'day';
  }
  if (globalThis.__medExpTab) { tab.value = globalThis.__medExpTab; globalThis.__medExpTab = ''; }
  if (typeof uni !== 'undefined' && typeof uni.$on === 'function') {
    if (typeof uni.$off === 'function') uni.$off('med-sync-remote-applied', onRemoteSyncApplied);
    uni.$on('med-sync-remote-applied', onRemoteSyncApplied);
  }
  reload();
  restoreTimer();
});

onHide(() => { stopTicker(); });
onUnmounted(() => {
  stopTicker();
  if (typeof uni !== 'undefined' && typeof uni.$off === 'function') uni.$off('med-sync-remote-applied', onRemoteSyncApplied);
});
</script>

<style scoped>
.exp-page { padding-bottom: 60rpx; }
.head { padding: 6rpx 4rpx 0; }
.head-row { display: flex; align-items: flex-start; justify-content: space-between; }
.head-title { font-size: 44rpx; font-weight: 700; color: #1f2329; letter-spacing: 1rpx; }
.head-date { font-size: 24rpx; color: #8a8f98; margin-top: 6rpx; }
.head-actions { display: flex; align-items: center; gap: 14rpx; }
.remind-btn { height: 60rpx; line-height: 60rpx; padding: 0 20rpx; border-radius: 30rpx; background: #eef0ff; color: #4444b8; font-size: 22rpx; font-weight: 600; }
.remind-off { background: #eef0f2; color: #8a8f98; }
.add-btn { width: 68rpx; height: 68rpx; border-radius: 34rpx; background: linear-gradient(135deg, #7b7cf0, #5b5bd6); color: #ffffff; font-size: 44rpx; font-weight: 400; line-height: 64rpx; text-align: center; box-shadow: 0 8rpx 20rpx rgba(91, 91, 214, 0.28); }
.exp-seg { margin-top: 26rpx; }

.date-bar { display: flex; align-items: center; justify-content: space-between; margin-top: 24rpx; padding: 16rpx 24rpx; }
.date-nav { width: 60rpx; height: 60rpx; line-height: 56rpx; text-align: center; font-size: 42rpx; color: #5b5bd6; border-radius: 30rpx; background: #eef0ff; }
.date-value { font-size: 28rpx; font-weight: 700; color: #1f2329; }
.today-btn { font-size: 22rpx; color: #4b5563; padding: 10rpx 20rpx; border-radius: 22rpx; background: #f0f2f5; }
.today-on { color: #4444b8; background: #eef0ff; font-weight: 600; }

.timer-bar { margin-top: 20rpx; padding: 22rpx 24rpx; border-radius: 24rpx; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12rpx; }
.timer-live { background: linear-gradient(135deg, #5b5bd6, #7677ea); color: #ffffff; }
.timer-paused { background: #fff4e5; color: #b26a00; border: 1rpx solid #f3dfb8; }
.timer-info { flex: 1; min-width: 240rpx; }
.timer-label { font-size: 21rpx; opacity: 0.82; }
.timer-name { font-size: 27rpx; font-weight: 700; margin-top: 4rpx; }
.timer-clock { font-size: 50rpx; font-weight: 700; font-variant-numeric: tabular-nums; letter-spacing: 2rpx; }
.timer-actions { display: flex; gap: 10rpx; }
.timer-btn { padding: 10rpx 20rpx; border-radius: 24rpx; font-size: 22rpx; font-weight: 600; background: rgba(255, 255, 255, 0.22); color: inherit; }
.timer-btn-done { background: #ffffff; color: #4444b8; }
.timer-paused .timer-btn { background: rgba(184, 115, 15, 0.12); }
.timer-paused .timer-btn-done { background: #b26a00; color: #ffffff; }

.summary-bar { display: flex; align-items: center; margin: 24rpx 4rpx 14rpx; font-size: 23rpx; color: #8a8f98; }
.summary-right { margin-left: auto; color: #5b5bd6; }
.summary-clear { margin-left: 18rpx; color: #8a8f98; text-decoration: underline; }

.day-row { display: flex; align-items: stretch; margin-bottom: 16rpx; }
.time-col { width: 116rpx; flex-shrink: 0; padding: 22rpx 12rpx 22rpx 0; display: flex; flex-direction: column; align-items: flex-end; box-sizing: border-box; }
.t-start { font-size: 23rpx; font-weight: 700; color: #4444b8; font-variant-numeric: tabular-nums; }
.t-line { flex: 1; width: 3rpx; background: #d9dbf5; margin: 8rpx 0; border-radius: 2rpx; }
.t-end { font-size: 21rpx; color: #8a8f98; font-variant-numeric: tabular-nums; }

.step-card { flex: 1; margin-left: 6rpx; padding: 20rpx 22rpx; border-left: 8rpx solid #5b5bd6; box-shadow: 0 4rpx 16rpx rgba(31, 35, 41, 0.04); }
.is-running { border-left-color: #7b7cf0; background: #fafaff; }
.is-done { border-left-color: #b9c6c2; opacity: 0.78; }
.is-overdue { border-left-color: #d64545; background: #fff9f8; }
.sc-top { display: flex; align-items: center; justify-content: space-between; }
.sc-flow { font-size: 21rpx; color: #8a8f98; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 70%; }
.sc-status { font-size: 20rpx; padding: 4rpx 12rpx; border-radius: 14rpx; background: #eef0f2; color: #4b5563; flex-shrink: 0; }
.status-paused { background: #fff4e5; color: #b26a00; }
.status-running { background: #eef0ff; color: #4444b8; font-weight: 700; }
.status-done { background: #eef0ff; color: #4444b8; }
.status-overdue { background: #fdecec; color: #d64545; font-weight: 700; }
.sc-name { font-size: 28rpx; font-weight: 700; color: #1f2329; margin-top: 10rpx; line-height: 1.45; }
.is-done .sc-name { text-decoration: line-through; color: #4b5563; }
.sc-detail { font-size: 23rpx; color: #4b5563; line-height: 1.65; margin-top: 10rpx; padding: 12rpx 14rpx; border-radius: 12rpx; background: #f4f5ff; }
.sc-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 16rpx; }
.sc-dur { font-size: 21rpx; color: #8a8f98; }
.sc-actions { display: flex; gap: 10rpx; }
.mini-btn { padding: 8rpx 18rpx; border-radius: 20rpx; font-size: 21rpx; font-weight: 600; background: #eef0f2; color: #4b5563; }
.mini-primary { background: #5b5bd6; color: #ffffff; }
.flow-del { margin-top: 14rpx; padding-top: 12rpx; border-top: 1rpx solid #eceef3; font-size: 20rpx; color: #8a8f98; text-align: right; }

.empty-title { font-size: 30rpx; font-weight: 600; color: #1f2329; }
.empty-desc { margin-top: 10rpx; font-size: 24rpx; line-height: 1.6; }
.empty-cta { margin-top: 26rpx; }
.empty-alt { margin-top: 18rpx; font-size: 22rpx; color: #5b5bd6; }

.sub-head { display: flex; align-items: center; justify-content: space-between; margin-top: 26rpx; }
.sub-title { font-size: 30rpx; font-weight: 700; color: #1f2329; }
.sub-create { font-size: 23rpx; font-weight: 600; color: #5b5bd6; padding: 8rpx 18rpx; border-radius: 22rpx; background: #eef0ff; }
.sub-desc { font-size: 22rpx; color: #8a8f98; margin-top: 6rpx; }
.knowledge-search { margin-top: 26rpx; }

.search { display: flex; align-items: center; height: 84rpx; padding: 0 24rpx; margin-top: 20rpx; border-radius: 42rpx; background: #ffffff; border: 1rpx solid #eceef3; box-sizing: border-box; }
.search-icon { font-size: 34rpx; color: #8a8f98; margin-right: 12rpx; }
.search-input { flex: 1; font-size: 27rpx; color: #1f2329; height: 84rpx; }
.search-clear { width: 44rpx; height: 44rpx; border-radius: 50%; background: #eef0f2; color: #4b5563; font-size: 30rpx; text-align: center; line-height: 42rpx; }

.cats { display: flex; overflow-x: auto; white-space: nowrap; margin-top: 20rpx; gap: 14rpx; }
.cat { display: inline-flex; align-items: center; height: 60rpx; padding: 0 26rpx; border-radius: 30rpx; background: #ffffff; border: 1rpx solid #eceef3; font-size: 25rpx; color: #4b5563; flex-shrink: 0; box-sizing: border-box; }
.cat-active { background: #5b5bd6; border-color: #5b5bd6; color: #ffffff; font-weight: 600; }

.list-head { display: flex; align-items: center; justify-content: space-between; margin: 26rpx 4rpx 16rpx; }
.list-count { font-size: 26rpx; font-weight: 600; color: #1f2329; }
.list-tip { font-size: 22rpx; color: #8a8f98; }

.exp-card { background: #ffffff; border-radius: 28rpx; padding: 26rpx 28rpx 24rpx; margin-bottom: 18rpx; box-shadow: 0 8rpx 24rpx rgba(31, 35, 41, 0.05); border: 1rpx solid rgba(91, 91, 214, 0.06); }
.exp-top { display: flex; align-items: center; justify-content: space-between; }
.exp-time { font-size: 22rpx; color: #8a8f98; }
.exp-title { font-size: 31rpx; font-weight: 700; color: #1f2329; margin-top: 16rpx; line-height: 1.4; }
.exp-summary { font-size: 25rpx; color: #4b5563; line-height: 1.65; margin-top: 8rpx; }
.exp-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 20rpx; padding-top: 18rpx; border-top: 1rpx solid #eceef3; }
.exp-meta { font-size: 22rpx; color: #8a8f98; }
.exp-go { font-size: 23rpx; color: #5b5bd6; font-weight: 600; }
.tpl-delete { margin-top: 12rpx; font-size: 20rpx; color: #8a8f98; text-align: right; }

.tag-amber { background: #fff4e5; color: #b26a00; }
.tag-blue { background: #e8f1ff; color: #2563eb; }
.tag-purple { background: #f1ebff; color: #7c3aed; }
.disclaimer { margin: 28rpx 8rpx 0; font-size: 21rpx; color: #a0a6b1; line-height: 1.6; }
</style>
