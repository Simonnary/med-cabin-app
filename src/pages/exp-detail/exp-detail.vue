<template>
  <view class="page detail-page" v-if="exp">
    <view class="hero">
      <view class="hero-top">
        <view class="tag" :class="catClass">{{ exp.category }}</view>
        <text class="hero-time">{{ exp.time }} · {{ exp.level }}</text>
      </view>
      <view class="hero-title">{{ exp.title }}</view>
      <view class="hero-summary">{{ exp.summary }}</view>
      <view class="btn btn-primary hero-action" @click="insertToSchedule">＋ 设置起止时间并插入日程</view>
    </view>

    <view class="card block">
      <view class="block-title"><view class="block-bar"></view><text>实验原理</text></view>
      <view class="para">{{ exp.principle }}</view>
    </view>

    <view class="card block">
      <view class="block-title"><view class="block-bar bar-blue"></view><text>材料与试剂</text></view>
      <view class="chips">
        <view v-for="(m, mi) in exp.materials" :key="mi" class="chip">{{ m }}</view>
      </view>
    </view>

    <view class="card block">
      <view class="block-title"><view class="block-bar"></view><text>操作步骤</text></view>
      <view v-for="(s, si) in exp.steps" :key="si" class="step">
        <view class="step-no">{{ si + 1 }}</view>
        <view class="step-text">{{ s }}</view>
      </view>
    </view>

    <view class="card block warn-card">
      <view class="block-title"><view class="block-bar bar-amber"></view><text>注意事项</text></view>
      <view v-for="(p, pi) in exp.precautions" :key="pi" class="bullet">
        <view class="bullet-dot"></view>
        <view class="bullet-text">{{ p }}</view>
      </view>
    </view>

    <view class="card block">
      <view class="block-title"><view class="block-bar bar-purple"></view><text>结果与分析</text></view>
      <view class="para">{{ exp.result }}</view>
    </view>

    <view class="disclaimer">实验操作请严格遵守实验室安全规范，并在指导教师指导下进行。</view>
  </view>

  <view class="page" v-else>
    <view class="card empty">
      <view class="empty-title">没有找到这个实验</view>
      <view class="empty-desc">可能链接已失效，返回实验列表重新选择吧</view>
      <view class="btn btn-ghost back-btn" @click="goBack">返回上一页</view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import experimentsData from '../../core/data/experiments.js';
import schedule from '../../core/utils/schedule.js';

const { getExperiment } = experimentsData;

const CAT_CLASS = {
  '基础操作': '',
  '微生物学': 'tag-amber',
  '分子生物学': 'tag-blue',
  '生化与免疫': 'tag-purple',
  '细胞培养': '',
};

const exp = ref(null);
const catClass = ref('');

onLoad((options) => {
  const id = (options && options.id) || '';
  const found = getExperiment(id);
  if (!found) return;
  exp.value = found;
  catClass.value = CAT_CLASS[found.category] || '';
  try { uni.setNavigationBarTitle({ title: found.category + ' · 实验详情' }); } catch (e) { /* ignore */ }
});

function insertToSchedule() {
  if (!exp.value) return;
  uni.navigateTo({ url: '/pages/schedule-add/schedule-add?expId=' + exp.value.id + '&date=' + schedule.todayKey() });
}

function goBack() {
  uni.navigateBack();
}
</script>

<style scoped>
.hero { background: linear-gradient(140deg, #ffffff 0%, #f5f5ff 100%); border-radius: 28rpx; padding: 30rpx 28rpx 28rpx; box-shadow: 0 10rpx 30rpx rgba(31, 35, 41, 0.06); border: 1rpx solid rgba(91, 91, 214, 0.08); }
.hero-top { display: flex; align-items: center; justify-content: space-between; }
.hero-time { font-size: 22rpx; color: #8a8f98; }
.hero-title { font-size: 40rpx; font-weight: 700; color: #1f2329; line-height: 1.35; margin-top: 20rpx; }
.hero-summary { font-size: 26rpx; color: #4b5563; line-height: 1.65; margin-top: 10rpx; }
.hero-action { display: inline-flex; margin-top: 22rpx; }
.block { margin-top: 20rpx; padding: 28rpx 26rpx; }
.block-title { display: flex; align-items: center; font-size: 30rpx; font-weight: 700; color: #1f2329; margin-bottom: 18rpx; }
.block-bar { width: 8rpx; height: 30rpx; border-radius: 4rpx; background: #5b5bd6; margin-right: 14rpx; }
.bar-blue { background: #3b82f6; }
.bar-amber { background: #d08a1c; }
.bar-purple { background: #7c3aed; }
.para { font-size: 27rpx; color: #4b5563; line-height: 1.82; text-align: justify; }
.chips { display: flex; flex-wrap: wrap; }
.chip { font-size: 24rpx; color: #4b5563; background: #f4f5fa; border: 1rpx solid #e6e8f0; padding: 10rpx 20rpx; border-radius: 14rpx; margin: 0 14rpx 14rpx 0; line-height: 1.4; }
.step { display: flex; margin-bottom: 22rpx; }
.step:last-child { margin-bottom: 0; }
.step-no { width: 42rpx; height: 42rpx; border-radius: 50%; background: #eef0ff; color: #4444b8; font-size: 23rpx; font-weight: 700; display: flex; align-items: center; justify-content: center; margin-right: 16rpx; flex-shrink: 0; margin-top: 2rpx; }
.step-text { flex: 1; font-size: 27rpx; color: #4b5563; line-height: 1.75; text-align: justify; }
.warn-card { background: #fffbf3; border-color: rgba(184, 115, 15, 0.12); }
.bullet { display: flex; margin-bottom: 16rpx; }
.bullet:last-child { margin-bottom: 0; }
.bullet-dot { width: 10rpx; height: 10rpx; border-radius: 50%; background: #d08a1c; margin: 16rpx 16rpx 0 4rpx; flex-shrink: 0; }
.bullet-text { flex: 1; font-size: 26rpx; color: #6b5327; line-height: 1.75; }
.back-btn { margin: 28rpx auto 0; width: 240rpx; }
.empty-title { font-size: 30rpx; font-weight: 600; }
.empty-desc { margin-top: 10rpx; font-size: 24rpx; line-height: 1.6; }
.disclaimer { margin: 28rpx 8rpx 0; font-size: 21rpx; color: #a0a6b1; line-height: 1.6; }
.tag-amber { background: #fff4e5; color: #b26a00; }
.tag-blue { background: #e8f1ff; color: #2563eb; }
.tag-purple { background: #f1ebff; color: #7c3aed; }
</style>
