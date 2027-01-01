<template>
  <view class="page settings-page">
    <!-- ============ 账号与同步（游客模式 / 邮箱验证码登录） ============ -->
    <view class="card">
      <view class="title">账号与同步</view>
      <template v-if="!authState.loggedIn">
        <view class="sub">当前为游客模式：数据只保存在本机。登录后可在网页 / 电脑 / 安卓 / 微信小程序之间同步资料库、问答历史、错题/收藏/战绩、每日笔记、实验日程、学习记录（要点/复习/病例/技能/学习活动/考试目标）与设置；API 配置可用同步密码端到端加密后跨设备同步（云端只存密文）。</view>
        <view class="field-label">邮箱</view>
        <input class="input" v-model="email" type="text" placeholder="name@example.com（首次登录自动注册）" :disabled="otpSending || loggingIn" />
        <view class="row btn-row">
          <view class="btn btn-primary" @click="sendCode">{{ otpSending ? '发送中…' : (codeSent ? '重新发送验证码' : '发送验证码') }}</view>
        </view>
        <template v-if="codeSent">
          <view class="field-label">邮箱验证码</view>
          <input class="input" v-model="code" type="number" :maxlength="8" placeholder="输入邮箱收到的验证码" />
          <view class="row btn-row">
            <view class="btn btn-primary" @click="verifyCode">{{ loggingIn ? '登录中…' : '登录 / 注册' }}</view>
          </view>
          <view class="muted tip">新邮箱会自动创建账号，无需设置密码；验证码 10 分钟内有效。</view>
        </template>
      </template>
      <template v-else>
        <view class="muted tip">已登录：{{ authState.email || '（邮箱账号）' }}</view>
        <view class="muted tip">最近同步：{{ lastSyncText }}</view>
        <view class="row btn-row">
          <view class="btn btn-primary" @click="syncNowManual">{{ syncing ? '同步中…' : '立即同步' }}</view>
          <view class="btn btn-ghost" @click="logoutAccount">退出登录</view>
        </view>
        <view class="muted tip">同步内容：资料库元数据与文字片段、问答历史、错题/收藏/战绩、每日笔记、反馈记录、非敏感设置、实验日程、学习记录（要点收藏/掌握、间隔复习、病例/技能成绩、学习活动与考试目标）；API 配置设置同步密码后以密文同步（见下方）。退出后回到游客模式，本机数据保留。</view>

        <view class="pair-box">
          <view class="pair-title">绑定微信小程序</view>
          <view class="muted tip">在微信小程序打开「我的 → 资料库 → 同步 → 绑定邮箱账号」，输入下方 6 位绑定码。绑定后，小程序个人资料库会与网页 / 电脑 / 安卓共用同一份资料元数据和文字片段（原文件仍只保存在上传设备 / 微信云端备份）。</view>
          <view v-if="pairCode" class="pair-code-wrap">
            <view class="pair-code">{{ pairCode }}</view>
            <view class="muted tip">10 分钟内有效，仅可使用一次；重新生成后旧码立即失效。</view>
          </view>
          <view class="row btn-row">
            <view class="btn btn-primary" @click="makePairCode">{{ pairing ? '生成中…' : (pairCode ? '重新生成绑定码' : '生成小程序绑定码') }}</view>
            <view v-if="pairCode" class="btn btn-ghost" @click="copyPairCode">复制绑定码</view>
          </view>
          <view class="muted tip" v-if="pairMsg">{{ pairMsg }}</view>
        </view>

        <view class="cred-box">
          <view class="cred-title">API 配置加密同步</view>
          <view class="muted tip">登录后自动同步本机已有的 API 配置（AI 服务商 / 模型 / API Key / 云端代理口令 / EasyScholar Key）。上传前在本机用同步密码按 AES-256-GCM 加密，云端只保存密文，云端与开发者都看不到明文；换机或重装安卓 APP 后登录并输入一次同步密码即可自动恢复，无需重新配置。</view>
          <template v-if="credState.status === 'ready'">
            <view class="cred-ok">已开启 · {{ credState.updatedAt ? ('最近更新 ' + credTimeText) : '登录后自动同步' }}</view>
            <template v-if="!credEditing">
              <view class="row btn-row">
                <view class="btn btn-ghost" @click="startEditCreds">修改同步密码</view>
              </view>
            </template>
            <template v-else>
              <view class="field-label">新的同步密码（至少 6 位）</view>
              <input class="input" v-model="credPass" password placeholder="输入新的同步密码（请牢记）" />
              <view class="row btn-row">
                <view class="btn btn-primary" @click="changeCredsPass">{{ credBusy ? '处理中…' : '确认修改' }}</view>
                <view class="btn btn-ghost" @click="cancelEditCreds">取消</view>
              </view>
            </template>
          </template>
          <template v-else-if="credState.status === 'setup'">
            <view class="warn-tip">本机已配置 API，但还没有加密同步到云端。设置一个同步密码后会自动加密上传；其它设备登录并输入同一同步密码即可自动恢复。</view>
            <view class="field-label">设置同步密码（至少 6 位）</view>
            <input class="input" v-model="credPass" password placeholder="设置同步密码（请牢记，忘记无法解密）" />
            <view class="row btn-row">
              <view class="btn btn-primary" @click="setupCredsPass">{{ credBusy ? '加密上传中…' : '加密上传本机 API 配置' }}</view>
            </view>
          </template>
          <template v-else-if="credState.status === 'locked'">
            <template v-if="!credReset">
              <view class="warn-tip">云端已有加密的 API 配置。输入同步密码解锁并恢复到本机（每台设备只需输入一次，之后登录会自动同步）。</view>
              <view class="field-label">同步密码</view>
              <input class="input" v-model="credPass" password placeholder="输入同步密码" />
              <view class="row btn-row">
                <view class="btn btn-primary" @click="unlockCredsPass">{{ credBusy ? '解锁中…' : '解锁并恢复 API 配置' }}</view>
                <view class="btn btn-ghost" @click="forgotCredsPass">忘记密码？</view>
              </view>
            </template>
            <template v-else>
              <view class="warn-tip">重置将用本机当前 API 配置和新同步密码覆盖云端已保存的配置（若本机尚未配置 API Key，云端配置会被清空）。</view>
              <view class="field-label">新的同步密码（至少 6 位）</view>
              <input class="input" v-model="credPass" password placeholder="设置新的同步密码" />
              <view class="row btn-row">
                <view class="btn btn-primary" @click="resetCredsPass">{{ credBusy ? '重置中…' : '重置并覆盖云端配置' }}</view>
                <view class="btn btn-ghost" @click="cancelResetCreds">取消</view>
              </view>
            </template>
          </template>
          <template v-else>
            <view class="muted tip">{{ syncing ? '正在检查云端 API 加密配置…' : '本机尚未配置 API Key。填写并保存 API 配置后，这里会自动提示设置同步密码并加密上传。' }}</view>
          </template>
          <view class="muted tip" v-if="credState.status === 'error' && credState.error">加密同步状态：{{ credState.error }}</view>
          <view class="muted tip" v-if="credMsg">{{ credMsg }}</view>
        </view>
      </template>
      <view class="muted tip" v-if="authMsg">{{ authMsg }}</view>
    </view>

    <!-- ============ AI 模型设置 ============ -->
    <view class="card">
      <view class="title">AI 模型设置</view>
      <view class="sub">知识库问答、AI 标题翻译、AI 文献解读都使用这里配置的大模型</view>
      <view class="warn-tip">三种用法任选其一：① 填写自己的 API Key 直连（火山方舟 / DeepSeek / 智谱均可）；② 开启下方「云端代理」并填写代理口令，由云端 medAi 代调；③ 游客模式选择智谱免费模型（GLM-4.7-Flash / GLM-4.6V-Flash）且 API Key 留空时，默认使用作者提供的云端免费额度（云端安全代理，密钥不对外暴露）。刷题、教材知识库、文献检索不需要 AI 配置。</view>

      <view class="field-label">服务商</view>
      <picker :range="providerNames" :value="providerIndex" @change="onProviderChange">
        <view class="select-row">
          <text class="grow">{{ curProvider.name }}</text>
          <text class="muted">{{ curProvider.badge || '' }} ▾</text>
        </view>
      </picker>

      <view class="field-label">模型</view>
      <view class="chips" v-if="curProvider.models && curProvider.models.length">
        <view v-for="m in curProvider.models" :key="m.id" class="chip" :class="{ 'chip-on': model === m.id }" @click="model = m.id">{{ m.name }}</view>
      </view>
      <input class="input model-input" v-model="model" placeholder="模型 ID（可手动填写）" />

      <template v-if="curProvider.custom">
        <view class="field-label">Base URL</view>
        <input class="input" v-model="baseUrl" placeholder="https://api.siliconflow.cn/v1" />
      </template>

      <view class="guest-free-box" v-if="guestFreeActive">
        <view class="guest-free-title">游客模式 · 智谱免费通道已启用</view>
        <view class="muted">当前选择的 {{ model }} 无需填写 API Key，将使用作者提供的云端智谱免费额度（由云服务端安全代理调用，密钥不会下发到客户端，也不会在界面显示）。想用自己的额度时，在下方填入自己的 API Key 保存即可覆盖。</view>
      </view>

      <view class="field-label">API Key <text v-if="guestFreeActive" class="muted">（游客模式可留空）</text><text v-else-if="supportsProxy && cloudProxy" class="muted">（开启云端代理后可不填）</text></view>
      <input class="input" v-model="apiKey" password :placeholder="apiKeyPlaceholder" />

      <view v-if="supportsProxy && !guestFreeActive" class="proxy-box">
        <view class="switch-row">
          <view class="grow">
            <view class="switch-title">云端代理（免填自己的 API Key）</view>
            <view class="muted">由云函数 medAi 用云端已配置的模型代调，需要代理口令。口令获取：关注作者公众号并发送「小程序API」，把回复的口令粘贴到下方。</view>
          </view>
          <switch :checked="cloudProxy" color="#5b5bd6" @change="onProxyChange" />
        </view>
        <template v-if="cloudProxy">
          <view class="field-label">代理口令</view>
          <input class="input" v-model="proxyToken" password placeholder="粘贴公众号「小程序API」回复的代理口令" />
          <view class="muted tip">开启云端代理时无需填写自己的 API Key；保存后点「测试连接」可验证口令与云端模型是否可用。口令不随安装包分发；开启「API 配置加密同步」后随配置以密文同步。</view>
        </template>
      </view>

      <view class="guide-box">
        <view class="guide-title">配置方法（{{ curProvider.name }}）</view>
        <view class="guide-step" v-for="(step, si) in curProvider.guide" :key="si">{{ step }}</view>
        <view class="guide-link" v-if="curProvider.consoleUrl">
          <text class="muted">控制台地址：{{ curProvider.consoleUrl }}</text>
          <text class="link-btn" @click="copyConsoleUrl">复制地址</text>
        </view>
      </view>

      <view class="row btn-row">
        <view class="btn btn-primary" @click="saveModel">保存</view>
        <view class="btn" @click="testModel">{{ testing ? '测试中…' : '测试连接' }}</view>
      </view>
    </view>

    <!-- ============ 云端接入（仅自建且未内置 Publishable Key 的版本才显示） ============ -->
    <view class="card" v-if="showCloudCard">
      <view class="title">云端接入（CloudBase）</view>
      <view class="sub">当前构建没有内置云端访问密钥，需要手动填写后才能使用云端教材检索、题库、期刊指标与 OA 查询</view>

      <view class="field-label">环境 ID</view>
      <view class="code-line">{{ cloudCfg.envId }}</view>
      <view class="field-label">HTTP 网关</view>
      <view class="code-line">{{ cloudCfg.gateway }}</view>

      <view class="field-label">访问密钥（Publishable Key / AccessToken）</view>
      <textarea class="input key-area" v-model="cloudKey" placeholder="粘贴 CloudBase Publishable Key 或 AccessToken" auto-height :maxlength="3000" />
      <view class="row btn-row">
        <view class="btn btn-primary" @click="saveCloud">保存密钥</view>
        <view class="btn" @click="testCloud">{{ cloudTesting ? '测试中…' : '测试云端连接' }}</view>
      </view>
      <view class="muted tip">获取位置：CloudBase 控制台 → 身份认证 → API Key 管理 → 创建 Publishable Key（匿名、可在客户端使用）。若测试返回 ACCESS_DENIED，说明该环境尚未允许匿名调用云函数，需要在控制台配置访问策略。</view>
    </view>

    <!-- ============ 期刊指标 ============ -->
    <view class="card">
      <view class="title">期刊指标（EasyScholar）</view>
      <view class="sub">文献速递用于查询中科院分区与影响因子。未填写时使用云端已配置的共享密钥</view>
      <view class="muted tip">当前：{{ esState.hasCustom ? ('已配置自定义 Key ' + esState.masked) : '使用云端共享密钥' }}</view>
      <view class="field-label">你的 SecretKey（可选）</view>
      <input class="input" v-model="esKey" password placeholder="填写自己的 EasyScholar SecretKey" />
      <view class="row btn-row">
        <view class="btn btn-primary" @click="saveEs">保存</view>
        <view class="btn" @click="testEs">{{ esTesting ? '测试中…' : '测试' }}</view>
        <view class="btn btn-ghost" v-if="esState.hasCustom" @click="clearEs">清除</view>
      </view>
    </view>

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
  </view>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import store from '../../core/utils/store.js';
import llm from '../../core/utils/llm.js';
import journalRank from '../../core/utils/journal-rank.js';
import { getCloudConfig, setCloudConfig, callFunction, DEFAULT_PUBLISHABLE_KEY } from '../../platform/cloud.js';
import { appProviders } from '../../platform/app-env.js';
import { isValidEmail } from '../../platform/auth.js';
import androidUpdate from '../../platform/android-update.js';
import sync from '../../services/sync.js';

// 官方构建已内置 CloudBase Publishable Key（环境 ID / 网关也是常量），普通用户无需也不可能需要改；
// 只有从源码自行构建、未设置 VITE_MED_CLOUDBASE_KEY 的版本才显示「云端接入」卡片。
const showCloudCard = !DEFAULT_PUBLISHABLE_KEY;

// APP 端只列可用服务商：「腾讯云 CloudBase（成长计划）」依赖微信基础库，已在 APP 端移除
const PROVIDERS = appProviders(llm.PROVIDERS);
const providerId = ref('ark');
const model = ref('');
const baseUrl = ref('');
const apiKey = ref('');
const cloudProxy = ref(false);
const proxyToken = ref('');
const testing = ref(false);

const cloudCfg = ref({ envId: '', gateway: '', apiKey: '' });
const cloudKey = ref('');
const cloudTesting = ref(false);

const esState = ref({ hasCustom: false, masked: '' });
const esKey = ref('');
const esTesting = ref(false);

const providerNames = computed(() => PROVIDERS.map((p) => p.name + (p.badge ? ' · ' + p.badge : '')));
const providerIndex = computed(() => {
  const i = PROVIDERS.findIndex((p) => p.id === providerId.value);
  return i < 0 ? 0 : i;
});
const curProvider = computed(() => PROVIDERS.find((p) => p.id === providerId.value) || PROVIDERS[0]);
// 云端代理 medAi 支持 ark / zhipu / deepseek / custom；服务商列表里除成长计划外都可用
const supportsProxy = computed(() => !!curProvider.value && curProvider.value.id !== 'cloudbase');

function loadFromSettings() {
  const s = store.getSettings();
  const usable = PROVIDERS.some((p) => p.id === s.provider);
  providerId.value = usable ? s.provider : 'ark';
  model.value = llm.resolveModel(usable ? s : { provider: providerId.value }) || '';
  baseUrl.value = s.baseUrl || '';
  apiKey.value = (s.keys && s.keys[providerId.value]) || (usable ? s.apiKey : '') || '';
  cloudProxy.value = !!s.cloudProxy;
  proxyToken.value = s.proxyToken || '';
}

function onProxyChange(e) {
  cloudProxy.value = !!(e && e.detail && e.detail.value);
}

function onProviderChange(e) {
  const idx = parseInt(e.detail.value, 10) || 0;
  const p = PROVIDERS[idx] || PROVIDERS[0];
  providerId.value = p.id;
  const s = store.getSettings();
  const savedModel = s.models && s.models[p.id];
  apiKey.value = (s.keys && s.keys[p.id]) || '';
  if (p.models && p.models.length) model.value = savedModel || p.models[0].id;
  else model.value = savedModel || '';
  if (p.custom) baseUrl.value = s.baseUrl || '';
}

function saveModel() {
  const p = curProvider.value;
  const useProxy = supportsProxy.value && !!cloudProxy.value;
  const payload = {
    provider: p.id,
    model: String(model.value || '').trim(),
    apiKey: apiKey.value,
    cloudProxy: useProxy,
    proxyToken: String(proxyToken.value || '').trim(),
  };
  if (p.custom) payload.baseUrl = String(baseUrl.value || '').trim();
  if (!payload.model) { uni.showToast({ title: '请填写模型 ID', icon: 'none' }); return; }
  if (!guestFreeActive.value) {
    if (useProxy) {
      if (!payload.proxyToken) {
        uni.showToast({ title: '请填写代理口令', icon: 'none' });
        return;
      }
    } else if (!String(payload.apiKey || '').trim()) {
      uni.showToast({ title: '请填写 API Key，或开启云端代理', icon: 'none' });
      return;
    }
  }
  try {
    store.saveSettings(payload);
    sync.requestPush();
    uni.showToast({ title: '已保存', icon: 'success' });
  } catch (e) {
    uni.showToast({ title: (e && e.message) || '保存失败', icon: 'none' });
  }
}

async function testModel() {
  if (testing.value) return;
  const useProxy = supportsProxy.value && !!cloudProxy.value;
  if (!guestFreeActive.value) {
    if (useProxy && !String(proxyToken.value || '').trim()) {
      uni.showToast({ title: '请先填写代理口令', icon: 'none' });
      return;
    }
    if (!useProxy && !String(apiKey.value || '').trim()) {
      uni.showToast({ title: '请先填写 API Key', icon: 'none' });
      return;
    }
  }
  testing.value = true;
  try {
    const s = store.getSettings();
    const res = await llm.testKey(Object.assign({}, s, {
      provider: providerId.value,
      model: model.value,
      apiKey: apiKey.value,
      cloudProxy: useProxy,
      proxyToken: String(proxyToken.value || '').trim(),
      baseUrl: baseUrl.value,
    }));
    uni.showToast({ title: '连接成功：' + ((res && res.content) || 'OK'), icon: 'none' });
  } catch (e) {
    uni.showModal({ title: '连接失败', content: (e && e.message) || '请检查 API Key / 代理口令 / 网络', showCancel: false });
  } finally {
    testing.value = false;
  }
}

function loadCloud() {
  const c = getCloudConfig();
  cloudCfg.value = c;
  cloudKey.value = c.apiKey || '';
}

function saveCloud() {
  const key = String(cloudKey.value || '').trim();
  if (!key) { uni.showToast({ title: '请填写访问密钥', icon: 'none' }); return; }
  setCloudConfig({ apiKey: key });
  loadCloud();
  uni.showToast({ title: '已保存', icon: 'success' });
}

async function testCloud() {
  if (cloudTesting.value) return;
  const key = String(cloudKey.value || '').trim();
  if (!key) { uni.showToast({ title: '请先填写访问密钥', icon: 'none' }); return; }
  setCloudConfig({ apiKey: key });
  cloudTesting.value = true;
  try {
    const r = await callFunction('medImport', { action: 'ping' });
    uni.showModal({ title: '云端连接成功', content: JSON.stringify(r).slice(0, 200), showCancel: false });
  } catch (e) {
    uni.showModal({ title: '云端连接失败', content: (e && e.message) || '请检查密钥', showCancel: false });
  } finally {
    cloudTesting.value = false;
  }
}

function loadEs() {
  esState.value = journalRank.getCustomKeyState();
}

function saveEs() {
  const key = String(esKey.value || '').trim();
  if (!key) { uni.showToast({ title: '请填写 SecretKey', icon: 'none' }); return; }
  try {
    journalRank.saveCustomKey(key);
    esKey.value = '';
    loadEs();
    sync.requestPush();
    uni.showToast({ title: '已保存', icon: 'success' });
  } catch (e) {
    uni.showToast({ title: (e && e.message) || '保存失败', icon: 'none' });
  }
}

async function testEs() {
  if (esTesting.value) return;
  const key = String(esKey.value || '').trim();
  if (key) {
    try { journalRank.saveCustomKey(key); esKey.value = ''; loadEs(); } catch (e) {
      uni.showToast({ title: (e && e.message) || 'SecretKey 格式不正确', icon: 'none' });
      return;
    }
  }
  esTesting.value = true;
  try {
    const res = await journalRank.lookupRanks(['Nature'], { test: true });
    uni.showToast({ title: '指标查询成功（' + (res.keySource === 'user' ? '我的 Key' : '共享 Key') + '）', icon: 'none' });
  } catch (e) {
    uni.showModal({ title: '指标查询失败', content: (e && e.message) || '请检查 SecretKey 或云端连接', showCancel: false });
  } finally {
    esTesting.value = false;
  }
}

function clearEs() {
  uni.showModal({
    title: '清除自定义 SecretKey',
    content: '清除后改为使用云端共享密钥',
    success: (res) => {
      if (!res.confirm) return;
      journalRank.clearCustomKey();
      loadEs();
      sync.requestPush();
      uni.showToast({ title: '已清除', icon: 'none' });
    },
  });
}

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

// ---------- 账号与同步（游客模式 → 邮箱验证码登录 / 三端同步） ----------
const authState = ref({ loggedIn: false, email: '', uid: '' });
const lastSyncAt = ref(0);
const syncing = ref(false);
const email = ref('');
const code = ref('');
const codeSent = ref(false);
const otpSending = ref(false);
const loggingIn = ref(false);
const authMsg = ref('');
const pairing = ref(false);
const pairCode = ref('');
const pairMsg = ref('');
const credState = ref({ status: 'off', error: '', updatedAt: 0 });
const credPass = ref('');
const credBusy = ref(false);
const credEditing = ref(false);
const credReset = ref(false);
const credMsg = ref('');
let lastCredStatus = 'off';
let unsubscribeAuth = null;

const credTimeText = computed(() => {
  if (!credState.value.updatedAt) return '';
  const d = new Date(credState.value.updatedAt);
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
});

// 游客模式 + 智谱免费模型（且未填自己的 API Key）→ 默认走作者提供的云端免费通道
const guestFreeActive = computed(() => {
  if (authState.value.loggedIn) return false;
  if (!curProvider.value || curProvider.value.id !== 'zhipu') return false;
  if (String(apiKey.value || '').trim()) return false;
  return !!llm.isGuestFreeModel({ provider: 'zhipu', model: model.value });
});
const apiKeyPlaceholder = computed(() => {
  if (guestFreeActive.value) return '游客模式可留空（默认使用作者提供的智谱免费额度）';
  if (supportsProxy.value && cloudProxy.value) return '已开启云端代理，无需填写自己的 Key';
  return '粘贴服务商的 API Key';
});

function copyConsoleUrl() {
  const url = (curProvider.value && curProvider.value.consoleUrl) || '';
  if (!url) return;
  uni.setClipboardData({
    data: url,
    success: () => uni.showToast({ title: '已复制控制台地址', icon: 'none' }),
  });
}

const lastSyncText = computed(() => {
  if (!lastSyncAt.value) return '尚未同步';
  const d = new Date(lastSyncAt.value);
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
});

function refreshAuth() {
  const s = sync.getState();
  authState.value = { loggedIn: !!s.loggedIn, email: s.email || '', uid: s.uid || '' };
  lastSyncAt.value = s.lastSyncAt || 0;
  syncing.value = !!s.syncing;
  const c = s.creds || { status: 'off', error: '', updatedAt: 0 };
  credState.value = { status: c.status || 'off', error: c.error || '', updatedAt: Number(c.updatedAt) || 0 };
  if (c.status !== lastCredStatus) {
    lastCredStatus = c.status || 'off';
    credReset.value = false;
    credPass.value = '';
    if (credState.value.status !== 'ready') credEditing.value = false;
  }
  if (!s.loggedIn) {
    pairCode.value = '';
    pairMsg.value = '';
    credPass.value = '';
    credEditing.value = false;
    credReset.value = false;
    credMsg.value = '';
    credState.value = { status: 'off', error: '', updatedAt: 0 };
    lastCredStatus = 'off';
  }
}

async function makePairCode() {
  if (pairing.value) return;
  pairing.value = true;
  pairMsg.value = '';
  try {
    const r = await sync.createPairCode();
    pairCode.value = r.code;
    pairMsg.value = '绑定码已生成：请在小程序资料库的同步菜单里输入，10 分钟内使用。';
  } catch (e) {
    pairMsg.value = '生成失败：' + ((e && e.message) || '请稍后重试');
  } finally {
    pairing.value = false;
  }
}

function copyPairCode() {
  if (!pairCode.value) return;
  uni.setClipboardData({
    data: pairCode.value,
    success: () => uni.showToast({ title: '已复制绑定码', icon: 'none' }),
  });
}

function startEditCreds() {
  credEditing.value = true;
  credPass.value = '';
  credMsg.value = '';
}

function cancelEditCreds() {
  credEditing.value = false;
  credPass.value = '';
  credMsg.value = '';
}

function cancelResetCreds() {
  credReset.value = false;
  credPass.value = '';
  credMsg.value = '';
}

async function setupCredsPass() {
  if (credBusy.value) return;
  const pass = String(credPass.value || '');
  if (pass.length < 6) { credMsg.value = '同步密码至少 6 位'; return; }
  credBusy.value = true;
  credMsg.value = '';
  try {
    await sync.setupCreds(pass);
    credPass.value = '';
    credMsg.value = '已设置同步密码并加密上传本机 API 配置；其它设备登录后输入同一同步密码即可自动恢复。';
    refreshAuth();
  } catch (e) {
    credMsg.value = (e && e.message) || '设置失败，请重试';
  } finally {
    credBusy.value = false;
  }
}

async function changeCredsPass() {
  if (credBusy.value) return;
  const pass = String(credPass.value || '');
  if (pass.length < 6) { credMsg.value = '同步密码至少 6 位'; return; }
  credBusy.value = true;
  credMsg.value = '';
  try {
    await sync.setupCreds(pass);
    credPass.value = '';
    credEditing.value = false;
    credMsg.value = '同步密码已修改，云端 API 配置已用新密码重新加密上传；其它设备需输入新同步密码解锁。';
    refreshAuth();
  } catch (e) {
    credMsg.value = (e && e.message) || '修改失败，请重试';
  } finally {
    credBusy.value = false;
  }
}

async function unlockCredsPass() {
  if (credBusy.value) return;
  const pass = String(credPass.value || '');
  if (pass.length < 6) { credMsg.value = '请输入同步密码（至少 6 位）'; return; }
  credBusy.value = true;
  credMsg.value = '';
  try {
    await sync.unlockCreds(pass);
    credPass.value = '';
    credMsg.value = '已解锁，云端 API 配置已恢复到本机；之后登录会自动同步。';
    loadFromSettings();
    loadEs();
    refreshAuth();
  } catch (e) {
    credMsg.value = (e && e.message) || '解锁失败，请重试';
  } finally {
    credBusy.value = false;
  }
}

function forgotCredsPass() {
  uni.showModal({
    title: '重置云端同步密码',
    content: '将用本机当前 API 配置和新同步密码覆盖云端已保存的配置；若本机未配置 API Key，云端已保存的配置会被清空。',
    confirmText: '继续',
    cancelText: '取消',
    success: (res) => {
      if (!res.confirm) return;
      credPass.value = '';
      credReset.value = true;
      credMsg.value = '';
    },
  });
}

async function resetCredsPass() {
  if (credBusy.value) return;
  const pass = String(credPass.value || '');
  if (pass.length < 6) { credMsg.value = '同步密码至少 6 位'; return; }
  credBusy.value = true;
  credMsg.value = '';
  try {
    await sync.setupCreds(pass, { allowEmpty: true });
    credPass.value = '';
    credReset.value = false;
    credMsg.value = '已重置同步密码并覆盖云端配置；之后登录会自动同步。';
    loadFromSettings();
    loadEs();
    refreshAuth();
  } catch (e) {
    credMsg.value = (e && e.message) || '重置失败，请重试';
  } finally {
    credBusy.value = false;
  }
}

async function sendCode() {
  if (otpSending.value || loggingIn.value) return;
  const addr = String(email.value || '').trim().toLowerCase();
  if (!isValidEmail(addr)) { authMsg.value = '请输入正确的邮箱地址'; return; }
  otpSending.value = true;
  authMsg.value = '';
  try {
    await sync.sendEmailCode(addr);
    email.value = addr;
    codeSent.value = true;
    authMsg.value = '验证码已发送到 ' + addr + '，请查收邮箱（也看看垃圾箱），10 分钟内有效。';
  } catch (e) {
    authMsg.value = (e && e.message) || '发送验证码失败，请稍后重试';
  } finally {
    otpSending.value = false;
  }
}

async function verifyCode() {
  if (loggingIn.value) return;
  const token = String(code.value || '').trim();
  if (!/^\d{4,8}$/.test(token)) { authMsg.value = '请输入邮箱收到的验证码'; return; }
  loggingIn.value = true;
  authMsg.value = '正在登录并同步数据，请稍候…';
  try {
    const r = await sync.loginWithCode(token);
    code.value = '';
    codeSent.value = false;
    loadFromSettings();
    loadEs();
    refreshAuth();
    if (r && r.syncError) {
      authMsg.value = '登录成功，但首次同步失败：' + r.syncError;
    } else {
      const c = r && r.summary && r.summary.counts;
      const cs = (sync.getState().creds || {}).status;
      const credHint = cs === 'locked'
        ? '；云端有加密的 API 配置，请在下方输入同步密码恢复'
        : (cs === 'setup' ? '；本机已有 API 配置，可在下方设置同步密码加密同步到云端' : '');
      authMsg.value = '登录成功' + (c ? ('，已同步：资料 ' + c.docs + ' 份、问答 ' + c.qa + ' 条、错题 ' + c.wrong + ' 道、收藏 ' + c.fav + ' 道') + (c.study && (c.study.activeDays || c.study.favPoints || c.study.masteredPoints || c.study.reviewCards) ? '、学习记录已同步' : '') : '') + credHint;
    }
  } catch (e) {
    authMsg.value = (e && e.message) || '登录失败，请重试';
  } finally {
    loggingIn.value = false;
    refreshAuth();
  }
}

async function syncNowManual() {
  if (syncing.value) return;
  syncing.value = true;
  authMsg.value = '正在同步…';
  try {
    const r = await sync.syncNow();
    lastSyncAt.value = Date.now();
    loadFromSettings();
    loadEs();
    const n = r && r.pushed ? r.pushed.length : 0;
    authMsg.value = n ? ('同步完成（上传 ' + n + ' 项变更）') : '同步完成（云端与本机已是最新）';
  } catch (e) {
    authMsg.value = '同步失败：' + ((e && e.message) || '请稍后重试');
  } finally {
    syncing.value = false;
    refreshAuth();
  }
}

function logoutAccount() {
  uni.showModal({
    title: '退出登录',
    content: '退出后回到游客模式，本机数据保留；之后在其它端登录同一邮箱即可继续同步。',
    confirmText: '退出',
    cancelText: '取消',
    success: async (res) => {
      if (!res.confirm) return;
      try {
        await sync.logout();
        codeSent.value = false;
        code.value = '';
        pairCode.value = '';
        pairMsg.value = '';
        authMsg.value = '已退出登录（游客模式）';
      } catch (e) {
        authMsg.value = '退出失败，请重试';
      }
      refreshAuth();
    },
  });
}

onShow(async () => {
  if (globalThis.__medBoot) { try { await globalThis.__medBoot; } catch (e) { /* ignore */ } }
  loadFromSettings();
  loadCloud();
  loadEs();
  initDesktopUpdate();
  initAndroidUpdate();
  refreshAuth();
  if (!unsubscribeAuth) unsubscribeAuth = sync.onStateChange(refreshAuth);
});

onUnmounted(() => {
  if (unsubscribeAuth) { unsubscribeAuth(); unsubscribeAuth = null; }
});
</script>

<style scoped>
.select-row { display: flex; align-items: center; background: #f5f6fa; border-radius: 16rpx; padding: 20rpx 22rpx; }
.chips { display: flex; flex-wrap: wrap; gap: 12rpx; margin-bottom: 14rpx; }
.chip { padding: 8rpx 22rpx; border-radius: 999rpx; background: #f3f4f6; color: #4b5563; font-size: 24rpx; }
.chip-on { background: #5b5bd6; color: #ffffff; font-weight: 600; }
.model-input { margin-top: 4rpx; }
.switch-row { display: flex; align-items: center; margin-top: 20rpx; gap: 16rpx; }
.proxy-box { margin-top: 20rpx; padding: 18rpx 20rpx; border-radius: 16rpx; background: #f7f7ff; border: 1rpx solid #e4e4fb; }
.proxy-box .switch-row { margin-top: 0; }
.upd-auto-row { margin-top: 16rpx; padding: 16rpx 18rpx; border-radius: 16rpx; background: #f7f8fb; border: 1rpx solid #e8eaf2; }
.guest-free-box { margin-top: 20rpx; padding: 18rpx 20rpx; border-radius: 16rpx; background: #eefaf4; border: 1rpx solid #bfe8d5; }
.guest-free-title { font-size: 28rpx; font-weight: 600; color: #0e7c66; margin-bottom: 8rpx; }
.guide-box { margin-top: 22rpx; padding: 18rpx 20rpx; border-radius: 16rpx; background: #f7f8fb; border: 1rpx solid #e8eaf2; }
.guide-title { font-size: 26rpx; font-weight: 600; color: #333333; margin-bottom: 10rpx; }
.guide-step { font-size: 24rpx; color: #4b5563; line-height: 1.7; margin-bottom: 4rpx; }
.guide-link { margin-top: 10rpx; display: flex; flex-wrap: wrap; gap: 12rpx; align-items: center; font-size: 24rpx; }
.link-btn { color: #5b5bd6; font-weight: 600; }
.switch-title { font-size: 28rpx; font-weight: 600; }
.btn-row { margin-top: 22rpx; gap: 16rpx; }
.code-line { background: #f5f6fa; border-radius: 12rpx; padding: 14rpx 18rpx; font-size: 24rpx; color: #4b5563; word-break: break-all; }
.key-area { min-height: 120rpx; font-size: 24rpx; }
.pair-box { margin-top: 24rpx; padding: 20rpx 22rpx; border-radius: 16rpx; background: #f7f7ff; border: 1rpx solid #e4e4fb; }
.pair-title { font-size: 28rpx; font-weight: 600; color: #333333; }
.pair-code-wrap { margin-top: 14rpx; text-align: center; }
.pair-code { font-size: 52rpx; font-weight: 800; letter-spacing: 12rpx; color: #4b4bc9; padding: 16rpx 0 8rpx; font-family: Consolas, Menlo, monospace; }
.cred-box { margin-top: 24rpx; padding: 20rpx 22rpx; border-radius: 16rpx; background: #f2fbf8; border: 1rpx solid #c5eadf; }
.cred-title { font-size: 28rpx; font-weight: 600; color: #0e6e5c; }
.cred-ok { margin-top: 14rpx; font-size: 24rpx; font-weight: 600; color: #0e7c66; }
.tip { margin-top: 14rpx; line-height: 1.6; }
.warn-tip { margin-top: 16rpx; background: #fff7e8; color: #b26a00; border-radius: 12rpx; padding: 14rpx 18rpx; font-size: 24rpx; }
.upd-notes { margin-top: 12rpx; background: #f5f6fa; border-radius: 12rpx; padding: 14rpx 18rpx; font-size: 24rpx; color: #4b5563; line-height: 1.6; white-space: pre-wrap; max-height: 240rpx; overflow-y: auto; }
</style>
