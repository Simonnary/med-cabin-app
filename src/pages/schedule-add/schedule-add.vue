<template>
  <view class="page add-page">
    <view class="head-row">
      <view class="head-title">{{ mode === 'custom' ? '新建流程卡片' : '插入实验日程' }}</view>
      <view class="back-btn" @click="goBack">返回</view>
    </view>

    <!-- 日期与起止时间 -->
    <view class="card block">
      <view class="block-title">日程时间</view>
      <view class="field">
        <text class="field-label">日期</text>
        <picker mode="date" :value="date" @change="onDateChange">
          <view class="field-val">{{ date }} ›</view>
        </picker>
      </view>
      <view class="time-row">
        <view class="field time-field">
          <text class="field-label">开始时间</text>
          <picker mode="time" :value="startAt" @change="onStartChange">
            <view class="field-val">{{ startAt }} ›</view>
          </picker>
        </view>
        <view class="field time-field">
          <text class="field-label">结束时间</text>
          <picker mode="time" :value="endAt || startAt" @change="onEndChange">
            <view class="field-val">{{ endAt || startAt }} ›</view>
          </picker>
        </view>
      </view>
      <view class="field-tip">选结束时间会倒推开始时间，不自动缩短孵育/显色；单步时长仅按已核准的实验室 SOP 修改</view>
      <view v-if="conflict" class="conflict-tip">提示：该时段与当天已有实验日程重叠</view>
    </view>

    <!-- 选择规范流程卡片 -->
    <view v-if="mode === 'flow'" class="card block">
      <view class="block-title">选择规范流程卡片</view>
      <picker :range="templateNames" :value="templateIndex" @change="onTemplatePick">
        <view class="picker-box">{{ flowTitle }} ›</view>
      </picker>
      <view class="flow-meta">{{ flowCategory }} · {{ steps.length }} 步 · 预计 {{ totalMin }} 分钟</view>
      <view v-if="flowSummary" class="flow-summary">{{ flowSummary }}</view>
      <view v-if="flowCaution" class="flow-caution">注意：{{ flowCaution }}</view>
    </view>

    <!-- 自定义流程基础信息 -->
    <view v-if="mode === 'custom'" class="card block">
      <view class="block-title">流程卡片信息</view>
      <view class="field">
        <text class="field-label">名称</text>
        <input class="field-input" v-model="flowTitle" placeholder="如：考马斯亮蓝蛋白定量" />
      </view>
      <view class="field">
        <text class="field-label">分类</text>
        <picker :range="customCats" :value="catIndex" @change="onCatPick">
          <view class="field-val">{{ customCats[catIndex] }} ›</view>
        </picker>
      </view>
      <view class="field">
        <text class="field-label">简介</text>
        <input class="field-input" v-model="flowSummary" placeholder="一句话说明原理或用途" />
      </view>
    </view>

    <!-- 步骤与时长 -->
    <view class="card block">
      <view class="block-title">步骤与计时时长</view>
      <view v-for="(s, i) in steps" :key="i" class="step-row">
        <view class="step-no">{{ i + 1 }}</view>
        <view class="step-body">
          <template v-if="mode === 'custom'">
            <input class="step-input" placeholder="步骤名称" :value="s.name" @input="onStepNameInput(i, $event)" />
            <textarea class="step-desc step-detail-input" placeholder="填写本步骤操作要点、核准参数或 SOP 来源" :value="s.detail" @input="onStepDetailInput(i, $event)" :maxlength="2000" auto-height />
          </template>
          <template v-else>
            <view class="step-name">{{ s.name }}</view>
            <view v-if="s.detail" class="step-desc">{{ s.detail }}</view>
          </template>
        </view>
        <input class="min-input" type="digit" :value="s.minutes" @input="onMinInput(i, $event)" />
        <text class="min-unit">分</text>
        <view v-if="mode === 'custom'" class="remove-btn" @click="removeStep(i)">×</view>
      </view>

      <view v-if="mode === 'custom'" class="add-step">
        <input class="new-name" placeholder="新增步骤名称" v-model="newStepName" />
        <input class="new-min" type="digit" v-model="newStepMin" />
        <text class="min-unit">分</text>
        <view class="add-btn" @click="addStep">添加</view>
      </view>
    </view>

    <!-- 时间预览 -->
    <view class="card block">
      <view class="block-title">日程时间轴预览</view>
      <view v-for="p in preview" :key="p.no" class="pv-row">
        <text class="pv-time">{{ p.startClock }} – {{ p.endClock }}</text>
        <text class="pv-name">{{ p.no }}. {{ p.name }}</text>
        <text class="pv-dur">{{ p.minutesText }}</text>
      </view>
      <view class="pv-total">合计 {{ totalMin }} 分钟 · 结束 {{ endAt }}</view>
    </view>

    <view class="actions">
      <view v-if="mode === 'custom'" class="btn btn-ghost save-only" @click="saveOnly">仅保存卡片</view>
      <view class="btn btn-primary submit-btn" @click="submit">{{ mode === 'custom' ? '保存并插入日程' : '确认插入日程' }}</view>
    </view>

    <view class="disclaimer">每步完成后可自动开始下一步计时；到时提醒在 APP 前台生效。实际操作以实验室 SOP 为准。</view>
  </view>
</template>

<script setup>
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import SOP from '../../core/data/sop-templates.js';
import schedule from '../../core/utils/schedule.js';
import experimentsData from '../../core/data/experiments.js';

const { getExperiment } = experimentsData;

const CUSTOM_CATS = ['蛋白提取', '蛋白定量', '电泳与免疫', '酶活性', '代谢物测定', '核酸', '微生物染色', '实验准备', '数据分析', '自定义'];

function cloneSteps(steps) {
  return (steps || []).map((s) => ({ name: s.name || '', detail: s.detail || '', minutes: Number(s.minutes) || 1 }));
}

function shortName(text) {
  const t = String(text || '').trim();
  const head = t.split(/[：:，,。；;]/)[0].trim();
  return head.length > 18 ? head.slice(0, 18) : (head || '操作步骤');
}

const mode = ref('flow');
const date = ref(schedule.todayKey());
const startAt = ref('08:00');
const endAt = ref('');
const flowId = ref('');
const flowTitle = ref('');
const flowCategory = ref('');
const flowSummary = ref('');
const flowCaution = ref('');
const steps = ref([]);
const preview = ref([]);
const templateNames = ref([]);
const templateIndex = ref(0);
const totalMin = ref(0);
const conflict = ref(false);
const customCats = CUSTOM_CATS;
const catIndex = ref(9);
const newStepName = ref('');
const newStepMin = ref('5');

function recalc() {
  const list = steps.value;
  if (!list.length) {
    preview.value = [];
    totalMin.value = 0;
    endAt.value = startAt.value;
    conflict.value = false;
    return;
  }
  const planned = schedule.planSteps(list, startAt.value);
  preview.value = planned.map((p) => ({
    no: p.stepIndex + 1,
    name: p.name,
    startClock: p.startClock,
    endClock: p.endClock,
    minutesText: SOP.formatMinutes(p.minutes),
  }));
  totalMin.value = Math.round((planned[planned.length - 1].endMin - planned[0].startMin) * 10) / 10;
  endAt.value = schedule.minutesToClock(planned[planned.length - 1].endMin, false);
  conflict.value = checkConflict(planned[0].startMin, planned[planned.length - 1].endMin);
}

function checkConflict(startMin, endMin) {
  const existing = schedule.listDay(date.value);
  for (let i = 0; i < existing.length; i++) {
    const s = existing[i].startMin || 0;
    const e = existing[i].endMin || s;
    if (startMin < e && endMin > s) return true;
  }
  return false;
}

onLoad((options) => {
  const opts = options || {};
  const d = /^\d{4}-\d{2}-\d{2}$/.test(opts.date || '') ? opts.date : schedule.todayKey();
  const m = opts.mode === 'custom' ? 'custom' : 'flow';
  const all = schedule.allTemplates();
  let chosen = null;
  let list = [];
  let fid = '';
  let ftitle = '';
  let fcat = '';
  let fsum = '';
  let fcaution = '';
  let ti = 0;

  if (m === 'custom') {
    fcat = '自定义';
    list = [{ name: '', detail: '', minutes: 5 }];
  } else if (opts.expId) {
    // 从「实验知识」的普通实验转入日程：默认每步 10 分钟，可自行调整
    const exp = getExperiment(opts.expId);
    if (exp) {
      fid = exp.id;
      ftitle = exp.title;
      fcat = exp.category;
      fsum = exp.summary;
      list = (exp.steps || []).map((s) => ({ name: shortName(s), detail: s, minutes: 10 }));
    }
  } else {
    for (let i = 0; i < all.length; i++) {
      if (all[i].id === opts.flowId) { chosen = all[i]; ti = i; break; }
    }
    if (!chosen && all.length) { chosen = all[0]; ti = 0; }
    if (chosen) {
      fid = chosen.id;
      ftitle = chosen.title;
      fcat = chosen.category;
      fsum = chosen.summary || '';
      fcaution = chosen.caution || '';
      list = cloneSteps(chosen.steps);
    }
  }

  mode.value = m;
  date.value = d;
  flowId.value = fid;
  flowTitle.value = ftitle;
  flowCategory.value = fcat;
  flowSummary.value = fsum;
  flowCaution.value = fcaution;
  steps.value = list;
  templateNames.value = all.map((t) => t.title);
  templateIndex.value = ti;
  try { uni.setNavigationBarTitle({ title: m === 'custom' ? '新建流程卡片' : '插入实验日程' }); } catch (e) { /* ignore */ }
  recalc();
});

function onDateChange(e) {
  date.value = e.detail.value;
  recalc();
}

function onStartChange(e) {
  startAt.value = e.detail.value;
  recalc();
}

// 固定步骤时长：选结束时间时倒推开始时间，不压缩显色/孵育。
function onEndChange(e) {
  const endMin = schedule.timeToMinutes(e.detail.value);
  const total = steps.value.reduce((n, s) => n + Number(s.minutes || 1), 0);
  const start = endMin - total;
  if (start < 0) {
    uni.showToast({ title: '流程需跨日，请调整日期/开始时间；不自动压缩步骤', icon: 'none' });
    return;
  }
  startAt.value = schedule.minutesToClock(start);
  endAt.value = e.detail.value;
  recalc();
}

function onTemplatePick(e) {
  const idx = Number(e.detail.value);
  const all = schedule.allTemplates();
  const t = all[idx];
  if (!t) return;
  templateIndex.value = idx;
  flowId.value = t.id;
  flowTitle.value = t.title;
  flowCategory.value = t.category;
  flowSummary.value = t.summary || '';
  flowCaution.value = t.caution || '';
  steps.value = cloneSteps(t.steps);
  recalc();
}

function onMinInput(idx, e) {
  const val = Number((e && e.detail && e.detail.value) || 0);
  const list = cloneSteps(steps.value);
  if (!list[idx]) return;
  list[idx].minutes = isFinite(val) && val >= 0.5 ? Math.round(val * 10) / 10 : 0.5;
  steps.value = list;
  recalc();
}

// ---------- 自定义流程卡片 ----------
function onStepNameInput(idx, e) {
  const list = cloneSteps(steps.value);
  if (!list[idx]) return;
  list[idx].name = (e && e.detail && e.detail.value) || '';
  steps.value = list;
}

function onStepDetailInput(idx, e) {
  const list = cloneSteps(steps.value);
  if (!list[idx]) return;
  list[idx].detail = (e && e.detail && e.detail.value) || '';
  steps.value = list;
}

function onCatPick(e) { catIndex.value = Number(e.detail.value); }

function addStep() {
  const name = String(newStepName.value || '').trim();
  const mins = Number(newStepMin.value);
  if (!name) { uni.showToast({ title: '请填写步骤名称', icon: 'none' }); return; }
  if (!isFinite(mins) || mins < 0.5) { uni.showToast({ title: '时长至少 0.5 分钟', icon: 'none' }); return; }
  steps.value = cloneSteps(steps.value).concat([{ name: name, detail: '', minutes: Math.round(mins * 10) / 10 }]);
  newStepName.value = '';
  newStepMin.value = '5';
  recalc();
}

function removeStep(idx) {
  const list = cloneSteps(steps.value);
  if (list.length <= 1) { uni.showToast({ title: '至少保留一个步骤', icon: 'none' }); return; }
  list.splice(idx, 1);
  steps.value = list;
  recalc();
}

function saveOnly() {
  const ok = saveCard();
  if (ok) uni.showToast({ title: '流程卡片已保存', icon: 'success' });
}

function saveCard() {
  const title = String(flowTitle.value || '').trim();
  if (!title) { uni.showToast({ title: '请填写流程名称', icon: 'none' }); return false; }
  const clean = cloneSteps(steps.value);
  for (let i = 0; i < clean.length; i++) {
    if (!clean[i].name) { uni.showToast({ title: '请填写第 ' + (i + 1) + ' 步名称', icon: 'none' }); return false; }
  }
  const newId = flowId.value || ('sop_' + Date.now().toString(36));
  const res = schedule.saveCustomTemplate({
    id: newId,
    title: title,
    category: customCats[catIndex.value] || '自定义',
    summary: String(flowSummary.value || '').trim() || '自建生化实验规范化流程',
    caution: '',
    steps: clean,
    custom: true,
  });
  if (!res.ok) { uni.showToast({ title: res.error || '保存失败', icon: 'none' }); return false; }
  flowId.value = newId;
  return true;
}

function submit() {
  const title = String(flowTitle.value || '').trim();
  if (!title) { uni.showToast({ title: '请先选择或填写实验流程', icon: 'none' }); return; }
  if (steps.value.some((s) => !String(s.name || '').trim() || !isFinite(Number(s.minutes)) || Number(s.minutes) < 0.5)) {
    uni.showToast({ title: '请核对步骤名称和时长（至少30秒）', icon: 'none' });
    return;
  }
  if (schedule.timeToMinutes(startAt.value) + totalMin.value >= 1440) {
    uni.showToast({ title: '当前版本请将跨日流程拆分到两天安排', icon: 'none' });
    return;
  }
  if (mode.value === 'custom' && !saveCard()) return;
  const doInsert = () => {
    const res = schedule.insertFlow({
      date: date.value,
      startAt: startAt.value,
      flowId: flowId.value,
      flowTitle: title,
      steps: steps.value,
    });
    if (!res.ok) { uni.showToast({ title: res.error || '插入失败', icon: 'none' }); return; }
    // 通知「实验」tab 页切回日程表并跳到插入日期
    globalThis.__medExpJumpDate = date.value;
    globalThis.__medExpTab = 'day';
    uni.showToast({ title: '已插入 ' + date.value.slice(5) + ' 日程', icon: 'success' });
    setTimeout(() => { uni.navigateBack(); }, 600);
  };
  if (conflict.value) {
    uni.showModal({
      title: '与现有日程时间重叠',
      content: '该时段已有其他实验安排，仍要插入吗？',
      confirmText: '仍然插入',
      success: (res) => { if (res.confirm) doInsert(); },
    });
  } else {
    doInsert();
  }
}

function goBack() {
  uni.navigateBack();
}
</script>

<style scoped>
.head-row { display: flex; align-items: center; justify-content: space-between; margin: 6rpx 4rpx 4rpx; }
.head-title { font-size: 40rpx; font-weight: 700; color: #1f2329; }
.back-btn { font-size: 24rpx; color: #5b5bd6; padding: 10rpx 22rpx; border-radius: 24rpx; background: #eef0ff; }
.block { margin-top: 22rpx; padding: 24rpx 26rpx; }
.block-title { font-size: 28rpx; font-weight: 700; color: #1f2329; margin-bottom: 18rpx; display: flex; align-items: center; }
.block-title::before { content: ''; width: 6rpx; height: 28rpx; border-radius: 3rpx; background: #5b5bd6; margin-right: 14rpx; }
.field { display: flex; align-items: center; min-height: 76rpx; border-bottom: 1rpx solid #eceef3; }
.field-label { width: 150rpx; flex-shrink: 0; font-size: 25rpx; color: #4b5563; }
.field-val { flex: 1; font-size: 27rpx; font-weight: 600; color: #1f2329; text-align: right; }
.field-input { flex: 1; font-size: 26rpx; color: #1f2329; text-align: right; height: 70rpx; }
.time-row { display: flex; gap: 20rpx; }
.time-field { flex: 1; width: 0; border-bottom: 1rpx solid #eceef3; }
.time-field .field-label { width: 130rpx; }
.field-tip { margin-top: 14rpx; font-size: 21rpx; color: #8a8f98; line-height: 1.6; }
.conflict-tip { margin-top: 14rpx; padding: 12rpx 16rpx; border-radius: 12rpx; background: #fff4e5; color: #b26a00; font-size: 22rpx; }
.picker-box { padding: 18rpx 22rpx; border-radius: 16rpx; background: #f4f5ff; font-size: 28rpx; font-weight: 700; color: #4444b8; }
.flow-meta { margin-top: 14rpx; font-size: 23rpx; color: #8a8f98; }
.flow-summary { margin-top: 12rpx; font-size: 24rpx; color: #4b5563; line-height: 1.65; }
.flow-caution { margin-top: 12rpx; padding: 14rpx 16rpx; border-radius: 12rpx; background: #fff4e5; font-size: 22rpx; color: #b26a00; line-height: 1.6; }
.step-row { display: flex; align-items: center; padding: 16rpx 0; border-bottom: 1rpx solid #eceef3; }
.step-no { width: 44rpx; height: 44rpx; line-height: 44rpx; text-align: center; border-radius: 22rpx; background: #eef0ff; color: #4444b8; font-size: 22rpx; font-weight: 700; flex-shrink: 0; }
.step-body { flex: 1; width: 0; margin: 0 12rpx; }
.step-name { font-size: 26rpx; font-weight: 600; color: #1f2329; line-height: 1.45; }
.step-desc { margin-top: 6rpx; font-size: 21rpx; color: #8a8f98; line-height: 1.55; }
.step-detail-input { width: 100%; min-height: 60rpx; padding: 8rpx 0; font-size: 22rpx; }
.step-input { font-size: 25rpx; color: #1f2329; height: 56rpx; }
.min-input { width: 84rpx; height: 56rpx; padding: 0 8rpx; border-radius: 12rpx; background: #f2f3fa; text-align: center; font-size: 25rpx; font-weight: 600; color: #4444b8; }
.min-unit { font-size: 21rpx; color: #8a8f98; margin-left: 6rpx; flex-shrink: 0; }
.remove-btn { width: 44rpx; height: 44rpx; line-height: 40rpx; text-align: center; margin-left: 8rpx; color: #d64545; font-size: 32rpx; }
.add-step { display: flex; align-items: center; margin-top: 18rpx; gap: 10rpx; }
.new-name { flex: 1; height: 64rpx; padding: 0 16rpx; border-radius: 14rpx; background: #f2f3fa; font-size: 24rpx; }
.new-min { width: 84rpx; height: 64rpx; text-align: center; border-radius: 14rpx; background: #f2f3fa; font-size: 24rpx; }
.add-btn { padding: 14rpx 22rpx; border-radius: 16rpx; background: #eef0ff; color: #4444b8; font-size: 23rpx; font-weight: 600; }
.pv-row { display: flex; align-items: baseline; padding: 10rpx 0; font-size: 23rpx; }
.pv-time { width: 220rpx; flex-shrink: 0; font-variant-numeric: tabular-nums; color: #4444b8; font-weight: 600; }
.pv-name { flex: 1; color: #1f2329; }
.pv-dur { color: #8a8f98; font-size: 21rpx; }
.pv-total { margin-top: 12rpx; padding-top: 14rpx; border-top: 1rpx solid #eceef3; font-size: 23rpx; font-weight: 600; color: #4444b8; }
.actions { display: flex; gap: 16rpx; margin-top: 30rpx; }
.save-only { width: 240rpx; flex-shrink: 0; }
.submit-btn { flex: 1; }
.disclaimer { margin: 28rpx 8rpx 0; font-size: 21rpx; color: #a0a6b1; line-height: 1.6; }
</style>
