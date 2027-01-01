<template>
  <view class="page update-page">
    <!-- ============ 桌面端更新（仅 Windows 桌面端显示） ============ -->
    <view class="card" v-if="desktopBridge">
      <view class="title">桌面端更新</view>
      <view class="sub">可在这里手动检查更新；开启「自动更新」后，每次发现可用更新都会弹窗提示并在后台自动下载，下载完成后提示重启安装</view>
      <view class="muted tip">当前版本：v{{ desktopVersion || '—' }}</view>
      <view class="switch-row upd-auto-row">
        <view class="grow">
          <view class="switch-title">自动更新</view>
          <view class="muted">开启后每次启动（及运行中每 6 小时）自动检查新版本，发现新版本会弹窗提示并自动下载；关闭后仅可手动检查更新。</view>
        </view>
        <switch :checked="desktopAutoUpdate" color="#5b5bd6" @change="onAutoUpdateChange" />
      </view>
      <view class="muted tip" v-if="desktopMsg">{{ desktopMsg }}</view>
      <view class="upd-notes" v-if="desktopInfo && desktopInfo.available && desktopInfo.notes">{{ desktopInfo.notes }}</view>
      <view class="row btn-row">
        <view class="btn" @click="checkDesktopUpdate">{{ desktopChecking ? '检查中…' : '检查更新' }}</view>
        <view class="btn btn-primary" v-if="desktopInfo && desktopInfo.available" @click="installDesktopUpdate">{{ desktopInstalling ? '下载中…' : '下载并更新' }}</view>
      </view>
    </view>

    <!-- ============ 安卓端更新（仅安卓 APP 原生桥显示） ============ -->
    <view class="card" v-if="androidBridge">
      <view class="title">安卓端更新</view>
      <view class="sub">在应用内检查并下载新版 APK，校验 SHA-256 与文件大小后调起系统安装器覆盖安装（同一正式签名可直接升级，无需卸载）</view>
      <view class="muted tip">当前版本：v{{ androidVersion || '—' }}</view>
      <view class="muted tip" v-if="androidMsg">{{ androidMsg }}</view>
      <view class="upd-notes" v-if="androidInfo && androidInfo.available && androidInfo.notes">{{ androidInfo.notes }}</view>
      <view class="row btn-row">
        <view class="btn" @click="checkAndroidUpdate">{{ androidChecking ? '检查中…' : '检查更新' }}</view>
        <view class="btn btn-primary" v-if="androidInfo && androidInfo.available" @click="installAndroidUpdate">{{ androidInstalling ? (androidProgress > 0 ? ('下载中 ' + androidProgress + '%') : '下载中…') : '下载并安装更新' }}</view>
      </view>
    </view>

    <!-- ============ 网页版（H5）：无客户端更新概念 ============ -->
    <view class="card" v-if="!desktopBridge && !androidBridge">
      <view class="title">网页版自动保持最新</view>
      <view class="sub">当前为网页版（H5），每次刷新页面或重新打开链接即为最新版本，无需手动更新。</view>
      <view class="muted tip">桌面端与安卓端可在这里检查并安装新版本。</view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import androidUpdate from '../../platform/android-update.js';

// 桌面端（Electron）更新桥由 desktop/preload.js 注入；H5 / 安卓版不显示这张卡片
const desktopBridge = (typeof window !== 'undefined' && window.medDesktopUpdate) ? window.medDesktopUpdate : null;
const desktopVersion = ref('');
const desktopAutoUpdate = ref(true);
const desktopChecking = ref(false);
const desktopInstalling = ref(false);
const desktopInfo = ref(null);
const desktopMsg = ref('');

async function initDesktopUpdate() {
  if (!desktopBridge) return;
  try {
    const r = await desktopBridge.getVersion();
    desktopVersion.value = (r && r.version) || '';
    if (typeof desktopBridge.getAutoUpdate === 'function') {
      const a = await desktopBridge.getAutoUpdate();
      desktopAutoUpdate.value = !!(a && a.enabled);
    }
  } catch (e) { /* ignore */ }
}

function onAutoUpdateChange(e) {
  const on = !!(e && e.detail && e.detail.value);
  desktopAutoUpdate.value = on;
  if (!desktopBridge || typeof desktopBridge.setAutoUpdate !== 'function') return;
  Promise.resolve(desktopBridge.setAutoUpdate(on)).then((r) => {
    if (r && r.ok === false) throw new Error(r.error || '设置失败');
    uni.showToast({ title: on ? '已开启自动更新' : '已关闭自动更新', icon: 'none' });
    desktopMsg.value = on
      ? '已开启自动更新：发现新版本会弹窗提示并自动下载，下载完成后提示重启安装'
      : '已关闭自动更新：需要时请手动点击「检查更新」';
  }).catch(() => {
    desktopAutoUpdate.value = !on;
    uni.showToast({ title: '设置失败，请重试', icon: 'none' });
  });
}

async function checkDesktopUpdate() {
  if (!desktopBridge || desktopChecking.value) return;
  desktopChecking.value = true;
  desktopMsg.value = '';
  try {
    const r = await desktopBridge.check();
    if (!r || !r.ok) {
      desktopInfo.value = null;
      desktopMsg.value = '检查失败：' + ((r && r.error) || '网络错误');
      return;
    }
    if (r.available) {
      desktopInfo.value = r;
      desktopMsg.value = '发现新版本 v' + r.latest + (r.size ? '（约 ' + (r.size / 1024 / 1024).toFixed(1) + ' MB）' : '');
    } else {
      desktopInfo.value = null;
      desktopMsg.value = '当前已是最新版本 v' + r.current;
    }
  } catch (e) {
    desktopMsg.value = '检查失败：' + ((e && e.message) || '请稍后重试');
  } finally {
    desktopChecking.value = false;
  }
}

async function installDesktopUpdate() {
  if (!desktopBridge || desktopInstalling.value || !desktopInfo.value) return;
  desktopInstalling.value = true;
  desktopMsg.value = '正在下载更新包，请保持网络畅通，下载完成后会弹窗提示重启…';
  try {
    const r = await desktopBridge.install();
    if (r && r.ok) {
      desktopMsg.value = r.restarting ? '更新完成，正在重启…' : (r.pendingRestart ? '更新包已下载完成，再次点击「下载并更新」即可重启安装' : '更新完成');
    } else {
      desktopMsg.value = '更新失败：' + ((r && r.error) || '请稍后重试');
    }
  } catch (e) {
    desktopMsg.value = '更新失败：' + ((e && e.message) || '请稍后重试');
  } finally {
    desktopInstalling.value = false;
  }
}

// ---------- 安卓端应用内更新（Android WebView 原生桥 window.medAndroidUpdate） ----------
const androidBridge = androidUpdate.isAvailable();
const androidVersion = ref('');
const androidChecking = ref(false);
const androidInstalling = ref(false);
const androidInfo = ref(null);
const androidMsg = ref('');
const androidProgress = ref(0);

function initAndroidUpdate() {
  if (!androidBridge) return;
  const v = androidUpdate.getVersionInfo();
  androidVersion.value = v.version || '';
}

async function checkAndroidUpdate() {
  if (!androidBridge || androidChecking.value) return;
  androidChecking.value = true;
  androidMsg.value = '';
  try {
    const r = await androidUpdate.checkForUpdate({ currentVersion: androidVersion.value });
    if (r.available) {
      androidInfo.value = r;
      const mb = r.size ? '（约 ' + (r.size / 1024 / 1024).toFixed(2) + ' MB）' : '';
      androidMsg.value = '发现新版本 v' + r.latest + mb;
    } else {
      androidInfo.value = null;
      androidMsg.value = '当前已是最新版本 v' + r.current;
    }
  } catch (e) {
    androidInfo.value = null;
    androidMsg.value = '检查失败：' + ((e && e.message) || '请稍后重试');
  } finally {
    androidChecking.value = false;
  }
}

async function installAndroidUpdate() {
  if (!androidBridge || androidInstalling.value || !androidInfo.value) return;
  androidInstalling.value = true;
  androidProgress.value = 0;
  androidMsg.value = '正在下载更新包…';
  try {
    const evt = await androidUpdate.downloadAndInstall(androidInfo.value, (ev) => {
      if (!ev) return;
      if (ev.type === 'progress') {
        androidProgress.value = Number(ev.percent) || 0;
        androidMsg.value = '正在下载更新包 ' + androidProgress.value + '%';
      } else if (ev.type === 'verifying') {
        androidMsg.value = '下载完成，正在校验安装包…';
      } else if (ev.type === 'installing') {
        androidMsg.value = '校验通过，正在调起系统安装器…';
      } else if (ev.type === 'start') {
        androidMsg.value = '正在连接下载线路…';
      }
    });
    if (evt && evt.type === 'need-permission') {
      androidMsg.value = '请先在系统设置中允许 MED小屋「安装未知应用」，返回后再次点击「下载并安装更新」';
      uni.showModal({
        title: '需要安装权限',
        content: '请在系统设置中允许 MED小屋「安装未知应用」，返回后再次点击「下载并安装更新」。',
        showCancel: false,
        confirmText: '知道了',
      });
    } else {
      androidMsg.value = '安装包已校验，已调起系统安装器，请按提示完成安装（覆盖安装无需卸载）';
    }
  } catch (e) {
    androidMsg.value = '更新失败：' + ((e && e.message) || '请稍后重试');
  } finally {
    androidInstalling.value = false;
  }
}

onShow(() => {
  initDesktopUpdate();
  initAndroidUpdate();
});
</script>

<style scoped>
.tip { margin-top: 8rpx; }
.btn-row { margin-top: 16rpx; gap: 12rpx; flex-wrap: wrap; }
.switch-row { display: flex; align-items: center; margin-top: 20rpx; gap: 16rpx; }
.upd-auto-row { margin-top: 16rpx; padding: 16rpx 18rpx; border-radius: 16rpx; background: #f7f8fb; border: 1rpx solid #e8eaf2; }
.switch-title { font-size: 28rpx; font-weight: 600; }
.upd-notes { margin-top: 12rpx; background: #f5f6fa; border-radius: 12rpx; padding: 14rpx 18rpx; font-size: 24rpx; color: #4b5563; line-height: 1.6; white-space: pre-wrap; max-height: 240rpx; overflow-y: auto; }
</style>
