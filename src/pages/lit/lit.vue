<template>
  <view class="page lit-page">
    <!-- 搜索 -->
    <view class="card search-card">
      <view class="row search-row">
        <input class="input grow" v-model="keyword" placeholder="输入关键词，如 hypertension / semaglutide" confirm-type="search" @confirm="onSearch" />
        <view class="btn btn-primary search-btn" @click="onSearch">{{ searching ? '搜索中' : '搜索' }}</view>
      </view>
      <view class="row time-row">
        <text class="muted time-label">时间</text>
        <view class="chips grow">
          <view v-for="t in TIME_OPTIONS" :key="t.value" class="chip" :class="{ 'chip-on': days === t.value }" @click="setDays(t.value)">{{ t.label }}</view>
        </view>
      </view>
    </view>

    <!-- 筛选 -->
    <view class="card filter-card" v-if="papers.length">
      <view class="filter-row">
        <text class="filter-label">中科院分区</text>
        <view class="chips">
          <view v-for="o in CAS_OPTIONS" :key="o.value" class="chip" :class="{ 'chip-on': cas === o.value }" @click="cas = o.value">{{ o.label }}</view>
        </view>
      </view>
      <view class="filter-row">
        <text class="filter-label">影响因子</text>
        <view class="chips">
          <view v-for="o in IF_OPTIONS" :key="o.value" class="chip" :class="{ 'chip-on': ifMin === o.value }" @click="ifMin = o.value">{{ o.label }}</view>
        </view>
      </view>
      <view class="muted">共 {{ papers.length }} 篇 · 筛选后 {{ filtered.length }} 篇</view>
    </view>

    <view v-if="error" class="card err-card">
      <text>{{ error }}</text>
      <text class="link retry" @click="onSearch">重试</text>
    </view>

    <!-- 文献列表 -->
    <view class="card paper-card" v-for="p in filtered" :key="p.pmid">
      <view class="paper-title">{{ p.titleZh || p.title }}</view>
      <view v-if="p.titleZh" class="paper-title-en">{{ p.title }}</view>
      <view class="muted paper-meta">{{ p.journal }} · {{ p.pubDate }} · {{ p.authors }}</view>
      <view class="row wrap tags-row">
        <text class="tag" :class="casClass(p)">{{ p.casLabel }}</text>
        <text class="tag tag-ok">{{ p.ifLabel }}</text>
        <text class="tag tag-gray">PMID {{ p.pmid }}</text>
      </view>
      <view class="row actions-row">
        <view class="btn btn-sm" @click="openOaInfo(p)">{{ p.oaLoading ? '查询中…' : '! 开放获取信息' }}</view>
        <view class="btn btn-sm btn-primary" @click="onAddToKb(p)">{{ addedMap[p.pmid] ? '已加入知识库' : '加入知识库' }}</view>
      </view>
    </view>

    <view v-if="!searching && searched && !papers.length && !error" class="card empty">没有检索到相关文献，换个关键词或放宽时间范围试试</view>

    <!-- 开放获取信息弹层 -->
    <view v-if="oaModal" class="modal-mask" @click="oaModal = null">
      <view class="modal-box" @click.stop>
        <view class="modal-title">! 开放获取信息</view>
        <view class="modal-sub">{{ oaModal.title }}</view>
        <view v-if="oaModal.loading" class="muted">正在查询开放获取全文…</view>
        <template v-else>
          <view v-if="oaModal.error" class="modal-err">{{ oaModal.error }}</view>
          <view v-else-if="oaModal.candidates.length" class="oa-list">
            <view class="muted">找到 {{ oaModal.candidates.length }} 个开放获取候选链接：</view>
            <view v-for="(c, ci) in oaModal.candidates" :key="ci" class="oa-item">
              <view class="oa-url">{{ c.url }}</view>
              <view class="row oa-actions">
                <text class="tag" :class="c.isPdf ? 'tag-ok' : 'tag-gray'">{{ c.isPdf ? 'PDF' : '网页' }}</text>
                <text class="link copy" @click="copyText(c.url)">复制链接</text>
              </view>
            </view>
          </view>
          <view v-else class="muted">暂未自动找到开放获取全文。</view>

          <view class="scihub-box">
            <view class="scihub-title">仍获取不到全文？</view>
            <view class="muted">可自行访问 Sci-Hub（https://sci-hub.st/）粘贴 DOI 查询下载；本应用不提供自动抓取，相关行为请遵守所在地区法律与出版协议。</view>
            <view class="row oa-actions">
              <text class="link" @click="copyText('https://sci-hub.st/')">复制 Sci-Hub 网址</text>
              <text class="link" v-if="oaModal.doi" @click="copyText(oaModal.doi)">复制 DOI（{{ oaModal.doi }}）</text>
            </view>
          </view>
        </template>
        <view class="btn btn-ghost modal-close" @click="oaModal = null">关闭</view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import store from '../../core/utils/store.js';
import * as lit from '../../services/literature.js';

const keyword = ref('');
const days = ref(30);
const cas = ref('all');
const ifMin = ref('all');
const papers = ref([]);
const searching = ref(false);
const searched = ref(false);
const error = ref('');
const addedMap = ref({});
const oaModal = ref(null);

const TIME_OPTIONS = lit.TIME_OPTIONS;
const CAS_OPTIONS = lit.CAS_OPTIONS;
const IF_OPTIONS = lit.IF_OPTIONS;

const filtered = computed(() => lit.filterPapers(papers.value, { cas: cas.value, ifMin: ifMin.value }));

function casClass(p) {
  if (p.metricsStatus === 'error' || p.metricsStatus === 'missing') return 'tag-warn';
  if (p.metricsStatus === 'not_found') return 'tag-gray';
  if (p.cas && p.cas <= 2) return 'tag-ok';
  return '';
}

function setDays(v) {
  days.value = v;
}

function refreshAdded(kw) {
  searched.value = true;
  if (!kw) return;
  searching.value = true;
  error.value = '';
  papers.value = [];
  addedMap.value = {};
  const settings = store.getSettings();
  lit.searchPapers({ keyword: kw, days: days.value, retMax: 10 }).then((list) => {
    papers.value = list;
    if (!list.length) { searching.value = false; return; }
    // 2) 期刊指标
    return lit.enrichRanks(list).then((ranked) => {
      papers.value = ranked;
      // 3) AI 标题翻译（不阻塞列表展示）
      return lit.enrichTranslations(ranked, settings).then((translated) => {
        papers.value = translated;
      });
    });
  }).catch((e) => {
    error.value = (e && e.message) || '检索失败，请稍后重试';
  }).then(() => {
    searching.value = false;
  });
}

function onSearch() {
  const kw = String(keyword.value || '').trim();
  if (!kw) { uni.showToast({ title: '请输入检索关键词', icon: 'none' }); return; }
  if (searching.value) return;
  refreshAdded(kw);
}

function copyText(text) {
  uni.setClipboardData({ data: String(text || ''), success: () => uni.showToast({ title: '已复制', icon: 'none' }) });
}

async function openOaInfo(p) {
  oaModal.value = {
    title: p.titleZh || p.title,
    doi: p.doi || '',
    loading: true,
    error: '',
    candidates: [],
  };
  try {
    const res = await lit.lookupOa(p);
    const cur = oaModal.value;
    if (!cur) return;
    cur.candidates = (res && res.candidates) || [];
    cur.loading = false;
    p.oa = res;
  } catch (e) {
    if (oaModal.value) {
      oaModal.value.loading = false;
      oaModal.value.error = (e && e.message) || '开放获取全文查询失败';
    }
  }
}

async function onAddToKb(p) {
  if (addedMap.value[p.pmid]) return;
  try {
    const existing = lit.findExisting(p);
    if (existing) {
      addedMap.value = Object.assign({}, addedMap.value, { [p.pmid]: true });
      uni.showToast({ title: '该文献已在知识库中', icon: 'none' });
      return;
    }
    uni.showLoading({ title: '正在加入知识库…', mask: true });
    const res = await lit.addToLibrary(p, p.oa || null);
    uni.hideLoading();
    addedMap.value = Object.assign({}, addedMap.value, { [p.pmid]: true });
    uni.showToast({ title: res && res.existed ? '已在知识库中' : '已加入「我的资料库」', icon: 'none' });
  } catch (e) {
    uni.hideLoading();
    uni.showToast({ title: (e && e.message) || '加入知识库失败', icon: 'none', duration: 2500 });
  }
}

onShow(async () => {
  if (globalThis.__medBoot) { try { await globalThis.__medBoot; } catch (e) { /* ignore */ } }
});
</script>

<style scoped>
.search-row { gap: 16rpx; }
.search-btn { padding: 18rpx 36rpx; border-radius: 16rpx; }
.time-row { margin-top: 18rpx; align-items: center; }
.time-label { margin-right: 14rpx; }
.chips { display: flex; flex-wrap: wrap; gap: 12rpx; }
.chip { padding: 8rpx 22rpx; border-radius: 999rpx; background: #f3f4f6; color: #4b5563; font-size: 24rpx; }
.chip-on { background: #5b5bd6; color: #ffffff; font-weight: 600; }
.filter-row { display: flex; align-items: center; margin-bottom: 14rpx; gap: 12rpx; }
.filter-label { font-size: 24rpx; color: #6b7280; width: 150rpx; flex-shrink: 0; }
.err-card { color: #d64545; font-size: 26rpx; }
.retry { margin-left: 16rpx; }
.paper-card { padding: 24rpx; }
.paper-title { font-size: 30rpx; font-weight: 600; line-height: 1.5; }
.paper-title-en { font-size: 24rpx; color: #6b7280; margin-top: 6rpx; line-height: 1.45; }
.paper-meta { margin-top: 10rpx; }
.tags-row { margin-top: 14rpx; gap: 10rpx; }
.actions-row { margin-top: 18rpx; gap: 14rpx; }
.modal-mask { position: fixed; left: 0; top: 0; right: 0; bottom: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: center; justify-content: center; z-index: 200; padding: 40rpx; box-sizing: border-box; }
.modal-box { background: #fff; border-radius: 24rpx; padding: 28rpx; width: 100%; max-height: 80vh; overflow-y: auto; box-sizing: border-box; }
.modal-title { font-size: 32rpx; font-weight: 700; }
.modal-sub { font-size: 24rpx; color: #6b7280; margin-top: 6rpx; margin-bottom: 16rpx; }
.modal-err { color: #b26a00; font-size: 26rpx; }
.oa-item { margin-top: 14rpx; background: #f7f8fc; border-radius: 14rpx; padding: 14rpx 16rpx; }
.oa-url { font-size: 22rpx; color: #3f4a8a; word-break: break-all; }
.oa-actions { margin-top: 8rpx; gap: 20rpx; align-items: center; }
.copy { font-size: 24rpx; }
.scihub-box { margin-top: 22rpx; padding-top: 18rpx; border-top: 1rpx solid #eef0f5; }
.scihub-title { font-size: 26rpx; font-weight: 600; margin-bottom: 6rpx; }
.modal-close { margin-top: 24rpx; width: 100%; padding: 18rpx 0; }
</style>
