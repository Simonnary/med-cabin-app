<script>
import sync from './services/sync.js';

export default {
  // 核心模块（cloud-kb / journal-rank / literature-oa）用 getApp().globalData.cloudReady 判断云端是否就绪；
  // APP / H5 端没有微信云开发 SDK，但可以通过 CloudBase HTTP 网关访问，所以这里直接标记为已就绪。
  globalData: {
    cloudReady: true,
    cloudEnv: '',
    userInfo: null,
  },
  onLaunch: function () {
    console.log('[MED小屋] App launch');
    this._sessionExpiredPrompted = false;
    try {
      if (typeof uni !== 'undefined' && typeof uni.$on === 'function') {
        uni.$on('med-session-expired', (payload) => this.showSessionExpired(payload));
      }
    } catch (e) { /* ignore */ }
    try {
      sync.onStateChange((s) => { if (s && s.loggedIn) this._sessionExpiredPrompted = false; });
    } catch (e) { /* ignore */ }
  },
  methods: {
    showSessionExpired(payload) {
      if (this._sessionExpiredPrompted) return;
      const st = sync.getState();
      if (st.loggedIn) return;
      this._sessionExpiredPrompted = true;
      const email = String((payload && payload.email) || st.lastEmail || st.email || '').trim();
      const content = '云端登录状态已失效（可能在其他设备重新登录或会话过期），请重新登录。本机资料与设置不受影响'
        + (email ? '，已为你预填上次登录邮箱：' + email : '') + '。';
      try {
        uni.showModal({
          title: '登录已过期',
          content,
          confirmText: '去登录',
          cancelText: '稍后',
          success: (res) => {
            if (res && res.confirm) {
              try { uni.navigateTo({ url: '/pages/settings/settings' }); } catch (e) { /* ignore */ }
            }
          },
        });
      } catch (e) { /* ignore */ }
    },
  },
  onShow: function () {
    // 从后台/其它应用切回前台时检查云端是否有新变更（已登录且已初始化时生效，2 秒节流）
    try { sync.requestRemotePull(); } catch (e) { /* ignore */ }
    const checkExpired = () => {
      try {
        const st = sync.getState();
        if (st.sessionExpired && !st.loggedIn) this.showSessionExpired({ email: st.lastEmail });
      } catch (e) { /* ignore */ }
    };
    if (globalThis.__medBoot && typeof globalThis.__medBoot.then === 'function') {
      globalThis.__medBoot.then(() => { setTimeout(checkExpired, 400); }).catch(() => {});
    } else {
      setTimeout(checkExpired, 400);
    }
  },
  onHide: function () {},
};
</script>

<style>
/* 全局样式：MED小屋 APP（浅色卡片风，沿用小程序端的紫蓝主色 #5b5bd6） */
page {
  background: #f4f5f9;
  color: #1f2329;
  font-size: 28rpx;
  line-height: 1.55;
}
.page {
  padding: 24rpx 24rpx 40rpx;
  box-sizing: border-box;
  min-height: 100vh;
}
.card {
  background: #ffffff;
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
  box-shadow: 0 4rpx 16rpx rgba(31, 35, 41, 0.04);
}
.row {
  display: flex;
  align-items: center;
}
.between {
  justify-content: space-between;
}
.wrap {
  flex-wrap: wrap;
}
.grow {
  flex: 1;
  min-width: 0;
}
.muted {
  color: #8a8f98;
  font-size: 24rpx;
}
.title {
  font-size: 32rpx;
  font-weight: 600;
}
.sub {
  font-size: 24rpx;
  color: #8a8f98;
  margin-top: 6rpx;
}
.section-title {
  font-size: 26rpx;
  color: #6b7280;
  margin: 18rpx 4rpx 12rpx;
  font-weight: 600;
}
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 14rpx 28rpx;
  border-radius: 999rpx;
  background: #eef0ff;
  color: #5b5bd6;
  font-size: 26rpx;
  line-height: 1.2;
  border: none;
}
.btn-primary {
  background: #5b5bd6;
  color: #ffffff;
  font-weight: 600;
}
.btn-ghost {
  background: #f3f4f6;
  color: #4b5563;
}
.btn-danger {
  background: #fdecec;
  color: #d64545;
}
.btn-sm {
  padding: 8rpx 20rpx;
  font-size: 24rpx;
}
.btn[disabled] {
  opacity: 0.55;
}
.btn::after {
  border: none;
}
.seg {
  display: flex;
  background: #eef0f5;
  border-radius: 16rpx;
  padding: 6rpx;
  gap: 6rpx;
}
.seg-item {
  flex: 1;
  text-align: center;
  padding: 12rpx 0;
  font-size: 26rpx;
  color: #5b6270;
  border-radius: 12rpx;
}
.seg-item-on {
  background: #ffffff;
  color: #5b5bd6;
  font-weight: 600;
  box-shadow: 0 2rpx 8rpx rgba(31, 35, 41, 0.08);
}
.tag {
  display: inline-block;
  padding: 2rpx 14rpx;
  border-radius: 999rpx;
  background: #eef0ff;
  color: #5b5bd6;
  font-size: 22rpx;
}
.tag-gray {
  background: #f1f2f4;
  color: #6b7280;
}
.tag-ok {
  background: #e7f7ee;
  color: #168a4e;
}
.tag-warn {
  background: #fff4e5;
  color: #b26a00;
}
.tag-danger {
  background: #fdecec;
  color: #d64545;
}
.input {
  background: #f5f6fa;
  border-radius: 16rpx;
  padding: 0 22rpx;
  font-size: 28rpx;
  width: 100%;
  box-sizing: border-box;
  /* uni-app 的 <input> 在 H5/App 上自带 1.4em 的固定高度，不显式给高度时内边距会把文字压扁 */
  height: 84rpx;
  min-height: 84rpx;
  line-height: 84rpx;
  display: flex;
  align-items: center;
}
.uni-input-wrapper {
  height: 100%;
}
.input.key-area,
textarea.input {
  height: auto;
  min-height: 160rpx;
  line-height: 1.5;
  padding: 16rpx 22rpx;
  display: block;
}
.field-label {
  font-size: 24rpx;
  color: #6b7280;
  margin: 16rpx 4rpx 8rpx;
}
.empty {
  text-align: center;
  color: #8a8f98;
  padding: 60rpx 20rpx;
}
.link {
  color: #5b5bd6;
}
</style>
