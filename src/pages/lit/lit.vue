<template>
  <view class="page lit-page">
    <!-- 搜索 + 刷新 + 筛选 -->
    <view class="card search-card">
      <view class="row search-row">
        <input class="input grow" v-model="keyword" placeholder="输入关键词，如 diabetes / 冠心病" confirm-type="search" @confirm="onSearch" />
        <view class="btn btn-primary search-btn" @click="onSearch">{{ loading ? '搜索中' : '搜索' }}</view>
      </view>

      <view class="tool-row">
        <view class="refresh-btn" @click="onRefresh">↻ 刷新最新</view>
        <text class="tool-hint">{{ aiEnabled ? '重新拉取 PubMed，并更新中文标题与期刊指标' : '重新拉取 PubMed，并更新期刊指标' }}</text>
      </view>

      <view class="filter-panel">
        <view class="filter-row">
          <text class="filter-label">时间</text>
          <view class="chips grow">
            <view v-for="t in TIME_OPTIONS" :key="t.value" class="chip" :class="{ 'chip-on': days === t.value }" @click="onTimeChange(t.value)">{{ t.label }}</view>
          </view>
        </view>
        <view class="filter-row">
          <text class="filter-label">中科院分区</text>
          <view class="chips grow">
            <view v-for="o in CAS_OPTIONS" :key="o.value" class="chip" :class="{ 'chip-on': casFilter === o.value }" @click="casFilter = o.value">{{ o.label }}</view>
          </view>
        </view>
        <view class="filter-row">
          <text class="filter-label">影响因子</text>
          <view class="chips grow">
            <view v-for="o in IF_OPTIONS" :key="o.value" class="chip" :class="{ 'chip-on': ifMinFilter === o.value }" @click="ifMinFilter = o.value">{{ o.label }}</view>
          </view>
        </view>
        <view class="filter-foot" v-if="filterActive">
          <text class="muted">当前筛选：{{ filterSummary }}</text>
          <text class="link reset-btn" @click="resetFilters">重置分区/IF</text>
        </view>
      </view>
    </view>

    <!-- 状态行 -->
    <view class="meta-line" v-if="loaded && !loading">
      <text>{{ updatedAt ? '更新于 ' + updatedAt + ' · ' : '' }}数据来源 PubMed · {{ list.length }} 篇{{ filterActive ? ' · 显示 ' + displayList.length + ' 篇' : '' }}{{ aiEngine ? ' · AI: ' + aiEngine : '' }}</text>
    </view>
    <view class="query-note" v-if="queryNote && loaded && !loading">
      <text>{{ queryNote }}</text>
    </view>
    <view class="auto-note" v-if="autoRefreshNote">
      <text>✓ {{ autoRefreshNote }}</text>
    </view>

    <!-- 未配置 AI 模型时的提示（标题翻译 / AI 解读不可用） -->
    <view class="card ai-banner" v-if="!canAi && !loading">
      <view class="ai-banner-title">还没有配置 AI 模型</view>
      <view class="ai-banner-sub">配置后可用「标题中文翻译」和「AI 解读」：在「我的 → 设置 → AI 模型设置」选火山方舟 / DeepSeek / 智谱并粘贴自己的 API Key（游客模式选择智谱免费模型且 Key 留空可直接使用云端免费额度）→ 回到这里点「刷新最新」。</view>
      <view class="btn btn-sm btn-primary ai-banner-btn" @click="goSettings">去设置</view>
    </view>

    <view class="card loading-box" v-if="loading">
      <text>{{ loadingText }}</text>
    </view>

    <view class="enrich-note" v-if="enriching && !loading">
      <text>{{ aiEnabled && canAi ? '正在生成标题中文翻译、查询中科院分区与影响因子…' : '正在查询中科院分区与影响因子…' }}</text>
    </view>

    <view class="card warn-note" v-if="metricsError && !loading">
      <text>{{ metricsError }}</text>
      <view class="warn-sub" v-if="!metricsAvailable">请到「我的 → 设置 → 期刊指标（EasyScholar）」填写并测试自己的 SecretKey，保存后点击「刷新最新」。</view>
    </view>

    <view class="card warn-note warn-soft" v-if="translateError && !loading">
      <text>{{ translateError }}</text>
      <text class="link retry-link" @click="goSettings">去设置</text>
    </view>

    <view class="card empty" v-if="loaded && !loading && !displayList.length">
      <text>{{ emptyNote || '暂无文献' }}</text>
    </view>

    <!-- 文献卡片 -->
    <view class="card paper-card" v-for="p in displayList" :key="p.pmid">
      <view class="paper-help" :class="{ 'paper-help-ready': !!p.oa, 'paper-help-warn': !!p.oaError }" @click="openOaHelp(p)">!</view>
      <view class="paper-title">{{ p.title }}</view>
      <view class="title-zh" v-if="p.titleZh">
        <text class="zh-label">中文标题</text>
        <text class="zh-text">{{ p.titleZh }}</text>
      </view>
      <view class="title-zh title-zh-muted" v-else-if="aiEnabled && canAi && enriching">中文标题生成中…</view>

      <view class="muted paper-meta">{{ p.journal }} · {{ p.pubDate }}</view>
      <view class="muted paper-meta" v-if="p.authors">{{ p.authors }} 等</view>

      <view class="row wrap metric-row">
        <text class="tag" :class="casClass(p)">{{ p.casLabel }}</text>
        <text class="tag tag-ok">{{ p.ifLabel }}</text>
        <text class="tag tag-gray" v-if="p.jcrQuartile">JCR {{ p.jcrQuartile }}</text>
        <text class="tag tag-gray">PMID {{ p.pmid }}</text>
      </view>
      <view class="paper-kinds" v-if="p.kinds">{{ p.kinds }}</view>

      <view class="ai-note" v-if="p.aiNote && aiEnabled">
        <view class="ai-label">AI 中文亮点</view>
        <view class="ai-text">{{ p.aiNote }}</view>
      </view>

      <view class="row wrap actions-row">
        <view class="btn btn-sm btn-primary" v-if="aiEnabled" @click="onExplain(p)">{{ busyPmid === p.pmid ? '解读中…' : (p.aiNote ? '重新解读' : 'AI 解读') }}</view>
        <view class="btn btn-sm" @click="copyPmidLink(p)">复制 PMID 链接</view>
        <view class="btn btn-sm" :class="{ 'btn-on': !!p.inKb }" @click="onAddToKb(p)">{{ busyKbPmid === p.pmid ? (p.kbStage || '保存中…') : (p.inKb ? '✓ 已加入知识库' : '+ 加入知识库') }}</view>
      </view>
    </view>

    <!-- 开放获取信息弹层 -->
    <view v-if="oaModal" class="modal-mask" @click="oaModal = null">
      <view class="modal-box" @click.stop>
        <view class="modal-head">
          <view class="grow">
            <view class="modal-title">开放获取信息</view>
            <view class="modal-sub">{{ oaModal.title }}</view>
          </view>
          <view class="modal-x" @click="oaModal = null">×</view>
        </view>

        <view v-if="oaModal.loading" class="muted modal-block">正在查询 Europe PMC / OpenAlex 的合法开放获取全文…</view>

        <view v-else-if="oaModal.error" class="modal-block">
          <view class="modal-err">{{ oaModal.error }}</view>
          <view class="link retry-oa" @click="findOa(oaModal.pmid)">{{ busyOaPmid === oaModal.pmid ? '查找中…' : '重新查找 OA' }}</view>
        </view>

        <template v-else-if="oaModal.oa">
          <view class="modal-block">
            <view class="oa-title">{{ oaModal.oa.isOpenAccess ? '开放获取信息' : '暂未找到开放获取全文' }}</view>
            <view class="muted">{{ oaModal.oa.summary }}</view>
          </view>
          <view v-for="(c, ci) in (oaModal.oa.candidates || [])" :key="ci" class="oa-item">
            <view class="grow">
              <view class="oa-cand-label">{{ c.label || (c.isPdf ? 'PDF' : '网页') }}</view>
              <view class="oa-url">{{ c.url }}</view>
            </view>
            <text class="link copy" @click="copyText(c.url)">复制</text>
          </view>
          <view class="muted modal-block" v-if="!(oaModal.oa.candidates || []).length">未在 Europe PMC / OpenAlex 找到合法开放获取 PDF 或开放获取页面，可复制 PubMed 链接或通过学校图书馆查看授权全文。</view>
          <view class="row wrap oa-actions">
            <text class="link" @click="findOa(oaModal.pmid)">{{ busyOaPmid === oaModal.pmid ? '查找中…' : '重新查找 OA' }}</text>
            <text class="link" v-if="oaModal.doi" @click="copyText(oaModal.doi)">复制 DOI</text>
            <text class="link" @click="copyText('https://sci-hub.st/')">复制 Sci-Hub 网址</text>
          </view>
        </template>

        <view v-else class="modal-block">
          <view class="muted">尚未查询这篇文献的开放获取全文。</view>
          <view class="link retry-oa" @click="findOa(oaModal.pmid)">查找 OA 全文</view>
        </view>

        <view class="oa-foot">仅检索合法开放获取来源（Europe PMC / OpenAlex）；如需全文可优先使用学校图书馆已购数据库或联系作者。加入知识库会优先自动转存合法 OA PDF（含文字片段与原页图）；无法直接下载时尝试获取 PMC 开放获取全文；仍失败则回退保存题录、摘要、期刊指标与可用 OA 链接。仍获取不到全文时，也可自行到 Sci-Hub（https://sci-hub.st/）粘贴 DOI 查找——本应用不提供自动抓取，相关行为请遵守所在地区法律与出版协议。</view>
        <view class="btn btn-ghost modal-close" @click="oaModal = null">关闭</view>
      </view>
    </view>

    <view class="disclaimer">文献来自 NCBI PubMed 公开数据；开放获取信息来自 Europe PMC / OpenAlex 合法开放接口；中科院分区与影响因子由 EasyScholar 开放接口提供，仅供学习参考，不代表官方数据；不构成诊疗建议。</view>
  </view>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import store from '../../core/utils/store.js';
import features from '../../core/utils/features.js';
import * as lit from '../../services/literature.js';

const aiEnabled = features.isOn('litAi');
const TIME_OPTIONS = lit.TIME_OPTIONS;
const CAS_OPTIONS = lit.CAS_OPTIONS;
const IF_OPTIONS = lit.IF_OPTIONS;

const keyword = ref('');
const days = ref(30);
const casFilter = ref('all');
const ifMinFilter = ref('all');
const list = ref([]);
const loading = ref(false);
const loaded = ref(false);
const loadingText = ref('正在从 PubMed 搜索文献…');
const enriching = ref(false);
const updatedAt = ref('');
const busyPmid = ref('');
const aiEngine = ref('');
const autoRefreshNote = ref('');
const translateError = ref('');
const queryNote = ref('');
const metricsError = ref('');
const metricsAvailable = ref(true);
const busyOaPmid = ref('');
const busyKbPmid = ref('');
const oaModal = ref(null);
const baseEmptyNote = ref('');
const canAi = ref(false);

let seq = 0;                    // 请求序号：旧的异步响应晚到时不覆盖新结果
let lastSearchedKeyword = '';

const filterActive = computed(() => casFilter.value !== 'all' || ifMinFilter.value !== 'all');
const filterSummary = computed(() => {
  const parts = [];
  if (casFilter.value !== 'all') parts.push(casFilter.value === 'none' ? '中科院未收录' : '中科院' + casFilter.value + '区');
  if (ifMinFilter.value !== 'all') parts.push('IF≥' + ifMinFilter.value);
  return parts.join(' · ');
});

// 指标还在查询时先不应用分区/IF 筛选，避免刚搜出来的文献短暂全部消失
const displayList = computed(() => {
  const l = list.value;
  const pending = l.some((p) => p.metricsStatus === 'loading');
  if (pending) return l.slice();
  return lit.filterPapers(l, { cas: casFilter.value, ifMin: ifMinFilter.value });
});

const emptyNote = computed(() => {
  if (loading.value || !loaded.value) return '';
  if (!list.value.length) return baseEmptyNote.value || '暂无文献';
  if (!displayList.value.length) return '当前结果中没有符合筛选条件的文献，请放宽筛选条件或点击「刷新最新」';
  return '';
});

function casClass(p) {
  if (p.metricsStatus === 'error' || p.metricsStatus === 'missing') return 'tag-warn';
  if (p.metricsStatus === 'not_found') return 'tag-gray';
  if (p.cas && p.cas <= 2) return 'tag-ok';
  return '';
}

function goSettings() {
  uni.navigateTo({ url: '/pages/settings/settings' });
}

function copyText(text) {
  uni.setClipboardData({ data: String(text || ''), success: () => uni.showToast({ title: '已复制', icon: 'none' }) });
}

function copyPmidLink(p) {
  if (!p || !p.pmid) return;
  copyText('https://pubmed.ncbi.nlm.nih.gov/' + p.pmid + '/');
}

function persistCache() {
  lit.saveCache({
    list: list.value,
    keyword: keyword.value,
    queryNote: queryNote.value,
    days: days.value,
    casFilter: casFilter.value,
    ifMinFilter: ifMinFilter.value,
    updatedAt: updatedAt.value,
  });
}

function findPaper(pmid) {
  const l = list.value;
  for (let i = 0; i < l.length; i++) {
    if (String(l[i].pmid) === String(pmid)) return l[i];
  }
  return null;
}

function patchPaper(pmid, patch) {
  list.value = list.value.map((p) => (String(p.pmid) === String(pmid) ? Object.assign({}, p, patch || {}) : p));
}

// 从个人资料库同步「是否已加入知识库」标记（按 PMID / DOI 去重判断）
function syncKbState() {
  const l = list.value;
  if (!l.length) return;
  let docs = [];
  try { docs = store.getDocs() || []; } catch (e) { docs = []; }
  let changed = false;
  const next = l.map((p) => {
    const existing = lit.findExisting(p);
    const inKb = !!existing;
    const kbDocId = existing ? existing.id : '';
    if (!!p.inKb !== inKb || String(p.kbDocId || '') !== String(kbDocId)) changed = true;
    return Object.assign({}, p, { inKb: inKb, kbDocId: kbDocId });
  });
  if (changed) list.value = next;
  void docs;
}

// ---------- 检索 / 刷新 ----------

function onSearch() {
  const kw = String(keyword.value || '').trim();
  if (!kw) { uni.showToast({ title: '请输入关键词', icon: 'none' }); return; }
  return runSearch({ auto: false, refresh: false });
}

// 独立刷新：重新拉取 PubMed、重新生成标题翻译并查询最新期刊指标
function onRefresh() {
  const kw = String(keyword.value || '').trim();
  if (!kw) { uni.showToast({ title: '请输入关键词', icon: 'none' }); return; }
  return runSearch({ auto: false, refresh: true });
}

function onTimeChange(value) {
  if (value === days.value) return;
  days.value = value;
  const kw = String(keyword.value || '').trim();
  if (kw && lastSearchedKeyword === kw && loaded.value) runSearch({ auto: false, refresh: false });
}

function resetFilters() {
  casFilter.value = 'all';
  ifMinFilter.value = 'all';
}

async function runSearch(opts) {
  const o = opts || {};
  const isAuto = !!o.auto;
  const isRefresh = !!o.refresh;
  const kw = String(keyword.value || '').trim();
  if (!kw) {
    if (!isAuto) uni.showToast({ title: '请输入关键词', icon: 'none' });
    return;
  }
  const mySeq = ++seq;
  lastSearchedKeyword = kw;
  baseEmptyNote.value = '';
  loading.value = true;
  loaded.value = false;
  loadingText.value = isRefresh ? '正在刷新最新文献…' : '正在从 PubMed 搜索文献…';
  list.value = [];
  autoRefreshNote.value = '';
  enriching.value = false;
  translateError.value = '';
  metricsError.value = '';
  metricsAvailable.value = true;
  busyPmid.value = '';
  busyOaPmid.value = '';
  busyKbPmid.value = '';

  let fetched = [];
  let searchRes = null;
  try {
    searchRes = await lit.searchPapers({ keyword: kw, days: days.value, retMax: 10, settings: store.getSettings() });
    fetched = (searchRes && searchRes.list) || [];
  } catch (err) {
    if (mySeq !== seq) return;
    loading.value = false;
    loaded.value = true;
    list.value = [];
    enriching.value = false;
    if (isAuto) baseEmptyNote.value = '自动更新失败，请稍后重试';
    else uni.showToast({ title: (err && err.message) || '搜索失败', icon: 'none', duration: 3200 });
    return;
  }
  if (mySeq !== seq) return;

  queryNote.value = lit.queryNoteOf(searchRes);
  list.value = fetched;
  loading.value = false;
  loaded.value = true;
  updatedAt.value = lit.timeStamp();
  baseEmptyNote.value = fetched.length ? '' : ('近 ' + days.value + ' 天没有命中文献，换个关键词或放宽时间范围试试');
  syncKbState();
  persistCache();
  if (!fetched.length) {
    if (isRefresh && !isAuto) uni.showToast({ title: '暂无最新文献', icon: 'none' });
    return;
  }

  // 并行富化：中文标题 + 期刊指标（谁先回来先更新列表）
  enriching.value = true;
  const settings = store.getSettings();
  const result = await lit.enrich(fetched, settings, {
    onUpdate: (u) => {
      if (mySeq !== seq) return;
      list.value = u.list;
      if (u.aiEngine) aiEngine.value = u.aiEngine;
    },
  });
  if (mySeq !== seq) return;
  list.value = result.list;
  enriching.value = false;
  translateError.value = result.translateError || '';
  metricsError.value = result.metricsError || '';
  metricsAvailable.value = result.metricsAvailable !== false;
  if (result.aiEngine) aiEngine.value = result.aiEngine;
  persistCache();
  if (isAuto && list.value.length) autoRefreshNote.value = '今日已自动更新 ' + list.value.length + ' 篇';
  else if (isRefresh && !isAuto) uni.showToast({ title: '已刷新最新', icon: 'none' });
}

// ---------- AI 中文亮点解读 ----------

function promptKeyForAi() {
  uni.showModal({
    title: '还没有配置 AI 模型',
    content: 'AI 解读与标题中文翻译需要调用大模型。请到「我的 → 设置 → AI 模型设置」选择火山方舟 / DeepSeek / 智谱并填写自己的 API Key；游客模式也可选择智谱免费模型（GLM-4.7-Flash / GLM-4.6V-Flash）且 Key 留空，直接使用作者提供的云端免费额度。',
    confirmText: '去设置',
    success: (res) => { if (res.confirm) goSettings(); },
  });
}

async function onExplain(p) {
  if (!aiEnabled) return;
  if (busyPmid.value) return;
  const settings = store.getSettings();
  if (!lit.canTranslate(settings)) { promptKeyForAi(); return; }
  busyPmid.value = p.pmid;
  try {
    const res = await lit.explainPaper(p, settings);
    patchPaper(p.pmid, { aiNote: res.note });
    if (res.engine) aiEngine.value = res.engine;
    persistCache();
  } catch (e) {
    uni.showToast({ title: (e && e.message) || '解读失败', icon: 'none', duration: 2500 });
  } finally {
    busyPmid.value = '';
  }
}

// ---------- 开放获取信息弹层 ----------

function syncOaModal(pmid, patch) {
  const m = oaModal.value;
  if (!m || String(m.pmid) !== String(pmid)) return;
  oaModal.value = Object.assign({}, m, patch || {});
}

// 卡片右上角「!」：打开该篇的开放获取信息；首次打开自动查询
function openOaHelp(p) {
  const pmid = String(p.pmid);
  oaModal.value = {
    pmid: pmid,
    title: p.titleZh || p.title || '文献信息',
    doi: p.doi || '',
    loading: !!p.oaLoading || busyOaPmid.value === pmid,
    error: p.oaError || '',
    oa: p.oa || null,
  };
  if (!p.oa && !p.oaLoading && !busyOaPmid.value) findOa(pmid);
}

async function findOa(pmid) {
  const target = findPaper(pmid);
  if (!target || busyOaPmid.value) return;
  busyOaPmid.value = pmid;
  patchPaper(pmid, { oaLoading: true, oaError: '' });
  syncOaModal(pmid, { loading: true, error: '' });
  try {
    const res = await lit.lookupOa(target);
    busyOaPmid.value = '';
    patchPaper(pmid, { oa: res, oaLoading: false, oaError: '' });
    syncOaModal(pmid, { oa: res, loading: false, error: '', doi: res.doi || (oaModal.value && oaModal.value.doi) || '' });
    persistCache();
  } catch (err) {
    const msg = (err && err.message) || '开放获取全文查询失败';
    busyOaPmid.value = '';
    patchPaper(pmid, { oaLoading: false, oaError: msg });
    syncOaModal(pmid, { loading: false, error: msg });
  }
}

// ---------- 加入个人知识库 ----------

function promptOpenExisting(doc) {
  if (!doc || !doc.id) return;
  uni.showModal({
    title: '已在知识库',
    content: '这篇论文已在「我的资料库」中，是否前往「知识库」页查看？',
    confirmText: '去查看',
    cancelText: '取消',
    success: (res) => { if (res.confirm) uni.switchTab({ url: '/pages/kb/kb' }); },
  });
}

async function onAddToKb(p) {
  const pmid = String(p.pmid);
  if (busyKbPmid.value) return;
  try {
    const existing = lit.findExisting(p);
    if (existing) {
      syncKbState();
      promptOpenExisting(existing);
      return;
    }
  } catch (e) { /* 去重信息读不到时继续尝试保存，保存时还会再查一次 */ }

  busyKbPmid.value = pmid;
  patchPaper(pmid, { kbLoading: true, kbStage: '查询 OA 全文…' });
  try {
    const res = await lit.addPaperToLibrary(p, {
      onStage: (text) => patchPaper(pmid, { kbStage: text }),
    });
    busyKbPmid.value = '';
    const doc = res.saved && res.saved.doc;
    patchPaper(pmid, { kbLoading: false, kbStage: '', inKb: true, kbDocId: doc ? doc.id : '' });
    if (res.oaUpdated && res.oa) patchPaper(pmid, { oa: res.oa, oaError: '', oaLoading: false });
    persistCache();
    if (res.saved && res.saved.existed) {
      promptOpenExisting(doc);
    } else if (doc && doc.kind === 'pdf') {
      uni.showToast({ title: '已转存 OA PDF 到知识库', icon: 'none', duration: 2200 });
    } else if (res.usedFullText) {
      uni.showToast({ title: '已加入知识库（OA 全文）', icon: 'none', duration: 2200 });
    } else if (res.pdfNote || res.fullTextError) {
      uni.showToast({ title: '未获取 OA 全文，已存题录摘要', icon: 'none', duration: 2600 });
    } else if (res.oaErr) {
      uni.showToast({ title: '已存题录，摘要待补', icon: 'none', duration: 2000 });
    } else {
      uni.showToast({ title: '已加入知识库（题录摘要）', icon: 'none', duration: 2000 });
    }
  } catch (e) {
    busyKbPmid.value = '';
    patchPaper(pmid, { kbLoading: false, kbStage: '' });
    uni.showToast({ title: (e && e.message) || '保存到知识库失败', icon: 'none', duration: 2600 });
  }
}

// ---------- 生命周期 ----------

onLoad(async () => {
  if (globalThis.__medBoot) { try { await globalThis.__medBoot; } catch (e) { /* ignore */ } }
  canAi.value = lit.canTranslate(store.getSettings());
  const cache = lit.loadCache();
  if (!cache) return;
  lastSearchedKeyword = String(cache.keyword || '').trim();
  keyword.value = cache.keyword || '';
  queryNote.value = cache.queryNote || '';
  days.value = cache.days || 30;
  casFilter.value = cache.casFilter || 'all';
  ifMinFilter.value = cache.ifMinFilter || 'all';
  updatedAt.value = cache.updatedAt || '';
  list.value = cache.list;
  loaded.value = true;
  syncKbState();
  // 每日自动刷新：距上次拉取超过 24 小时（或上次指标还没查完）用上次关键词自动更新一次
  if (lit.needsAutoRefresh(cache)) runSearch({ auto: true, refresh: false });
});

function onRemoteSyncApplied() {
  canAi.value = lit.canTranslate(store.getSettings());
  syncKbState();
}

onShow(async () => {
  if (globalThis.__medBoot) { try { await globalThis.__medBoot; } catch (e) { /* ignore */ } }
  canAi.value = lit.canTranslate(store.getSettings());
  if (typeof uni !== 'undefined' && typeof uni.$on === 'function') {
    if (typeof uni.$off === 'function') uni.$off('med-sync-remote-applied', onRemoteSyncApplied);
    uni.$on('med-sync-remote-applied', onRemoteSyncApplied);
  }
  syncKbState();
});

onUnmounted(() => {
  if (typeof uni !== 'undefined' && typeof uni.$off === 'function') uni.$off('med-sync-remote-applied', onRemoteSyncApplied);
});
</script>

<style scoped>
.search-row { gap: 16rpx; }
.search-btn { padding: 18rpx 36rpx; border-radius: 16rpx; }
.tool-row { margin-top: 16rpx; display: flex; align-items: center; gap: 14rpx; flex-wrap: wrap; }
.refresh-btn { background: #eef0ff; color: #4a4ab8; border-radius: 999rpx; padding: 8rpx 24rpx; font-size: 24rpx; font-weight: 600; }
.tool-hint { font-size: 22rpx; color: #8a8f98; }
.filter-panel { margin-top: 18rpx; border-top: 1rpx solid #f0f1f5; padding-top: 16rpx; }
.filter-row { display: flex; align-items: center; margin-bottom: 14rpx; gap: 12rpx; }
.filter-label { font-size: 24rpx; color: #6b7280; width: 150rpx; flex-shrink: 0; }
.chips { display: flex; flex-wrap: wrap; gap: 12rpx; }
.chip { padding: 8rpx 22rpx; border-radius: 999rpx; background: #f3f4f6; color: #4b5563; font-size: 24rpx; }
.chip-on { background: #5b5bd6; color: #ffffff; font-weight: 600; }
.filter-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 4rpx; }
.reset-btn { font-size: 24rpx; }
.meta-line { font-size: 22rpx; color: #8a8f98; margin: 4rpx 6rpx 12rpx; }
.query-note { font-size: 22rpx; color: #3f6b4a; background: #eff8f1; border-radius: 12rpx; padding: 10rpx 16rpx; margin: 0 6rpx 12rpx; line-height: 1.5; }
.auto-note { font-size: 24rpx; color: #168a4e; margin: 0 6rpx 12rpx; }
.ai-banner { border: 1rpx solid #ffe2b8; background: #fff7e8; }
.ai-banner-title { font-size: 28rpx; font-weight: 600; color: #b26a00; }
.ai-banner-sub { margin-top: 8rpx; font-size: 24rpx; color: #8a5a10; line-height: 1.6; }
.ai-banner-btn { margin-top: 14rpx; }
.loading-box { text-align: center; color: #6b7280; font-size: 26rpx; padding: 40rpx 24rpx; }
.enrich-note { font-size: 24rpx; color: #5b5bd6; margin: 0 6rpx 14rpx; }
.warn-note { color: #b26a00; font-size: 26rpx; }
.warn-soft { background: #fffaf2; }
.warn-sub { margin-top: 8rpx; font-size: 24rpx; color: #8a5a10; line-height: 1.6; }
.retry-link { margin-left: 16rpx; }
.paper-card { padding: 26rpx 24rpx 24rpx; position: relative; }
.paper-help { position: absolute; top: 18rpx; right: 18rpx; width: 52rpx; height: 52rpx; line-height: 52rpx; text-align: center; border-radius: 50%; background: #eef0ff; color: #5b5bd6; font-weight: 700; font-size: 30rpx; }
.paper-help-ready { background: #e7f7ee; color: #168a4e; }
.paper-help-warn { background: #fff4e5; color: #b26a00; }
.paper-title { font-size: 30rpx; font-weight: 600; line-height: 1.5; padding-right: 64rpx; }
.title-zh { margin-top: 10rpx; display: flex; align-items: flex-start; gap: 10rpx; }
.zh-label { flex-shrink: 0; font-size: 20rpx; color: #5b5bd6; background: #eef0ff; border-radius: 8rpx; padding: 2rpx 10rpx; margin-top: 4rpx; }
.zh-text { font-size: 28rpx; color: #1f2329; line-height: 1.55; }
.title-zh-muted { font-size: 24rpx; color: #a0a6b1; }
.paper-meta { margin-top: 8rpx; }
.metric-row { margin-top: 14rpx; gap: 10rpx; }
.paper-kinds { margin-top: 10rpx; font-size: 24rpx; color: #6b7280; }
.ai-note { margin-top: 16rpx; background: #f5f6ff; border-radius: 16rpx; padding: 16rpx 18rpx; }
.ai-label { font-size: 22rpx; color: #5b5bd6; font-weight: 600; margin-bottom: 6rpx; }
.ai-text { font-size: 26rpx; color: #2b3040; line-height: 1.65; }
.actions-row { margin-top: 18rpx; gap: 12rpx; }
.btn-on { background: #e7f7ee; color: #168a4e; font-weight: 600; }
.desc { padding: 0 6rpx 20rpx; }
.modal-mask { position: fixed; left: 0; top: 0; right: 0; bottom: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: center; justify-content: center; z-index: 200; padding: 40rpx; box-sizing: border-box; }
.modal-box { background: #fff; border-radius: 24rpx; padding: 28rpx; width: 100%; max-height: 80vh; overflow-y: auto; box-sizing: border-box; }
.modal-head { display: flex; align-items: flex-start; gap: 12rpx; }
.modal-title { font-size: 32rpx; font-weight: 700; }
.modal-sub { font-size: 24rpx; color: #6b7280; margin-top: 6rpx; }
.modal-x { width: 56rpx; height: 56rpx; line-height: 52rpx; text-align: center; font-size: 44rpx; color: #9aa1ad; }
.modal-block { margin-top: 16rpx; }
.modal-err { color: #b26a00; font-size: 26rpx; }
.retry-oa { font-size: 26rpx; margin-top: 10rpx; }
.oa-title { font-size: 28rpx; font-weight: 600; }
.oa-item { margin-top: 14rpx; background: #f7f8fc; border-radius: 14rpx; padding: 14rpx 16rpx; display: flex; align-items: center; gap: 14rpx; }
.oa-cand-label { font-size: 24rpx; color: #1f2329; font-weight: 600; }
.oa-url { font-size: 22rpx; color: #3f4a8a; word-break: break-all; margin-top: 4rpx; }
.copy { font-size: 24rpx; flex-shrink: 0; }
.oa-actions { margin-top: 16rpx; gap: 24rpx; font-size: 24rpx; }
.oa-foot { margin-top: 22rpx; padding-top: 18rpx; border-top: 1rpx solid #eef0f5; font-size: 22rpx; color: #8a8f98; line-height: 1.6; }
.modal-close { margin-top: 24rpx; width: 100%; padding: 18rpx 0; }
.disclaimer { margin: 24rpx 8rpx 0; font-size: 22rpx; color: #a0a6b1; line-height: 1.6; }
</style>
