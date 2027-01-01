import __mod0_data_sop_templates from '../data/sop-templates.js';

// 实验日程表：规范化流程卡片 → 每日日程排程、计时与提醒设置（wx 本地存储）
const SOP = __mod0_data_sop_templates;

const DAYS_KEY = 'med_schedule_days_v1';
const CUSTOM_KEY = 'med_schedule_custom_v1';
const SETTINGS_KEY = 'med_schedule_settings_v1';
const TIMER_KEY = 'med_schedule_timer_v1';

const DEFAULT_SETTINGS = {
  remind: true,     // 到时自动提醒（弹窗 + 震动）
  autoNext: true,   // 标记完成时自动开始下一步计时
  vibrate: true,
};

function pad2(n) {
  return (n < 10 ? '0' : '') + n;
}

function read(key, fallback) {
  try {
    const v = wx.getStorageSync(key);
    if (v === '' || v === undefined || v === null) return fallback;
    return v;
  } catch (e) {
    return fallback;
  }
}

function write(key, value) {
  try {
    wx.setStorageSync(key, value);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: '本地存储空间不足，请清理部分日程后重试' };
  }
}

function dateKey(d) {
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const dt = d instanceof Date ? d : new Date();
  return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
}

function todayKey() {
  return dateKey(new Date());
}

function parseDateKey(key) {
  const p = String(key || '').split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function shiftDate(key, delta) {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + delta);
  return dateKey(d);
}

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function formatDateLabel(key) {
  const d = parseDateKey(key);
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEKDAYS[d.getDay()];
}

function timeToMinutes(str) {
  const p = String(str || '08:00').split(':');
  const h = Number(p[0]);
  const m = Number(p[1]);
  if (!isFinite(h) || !isFinite(m)) return 480;
  return Math.max(0, Math.min(1439, h * 60 + m));
}

function minutesToClock(totalMin, withDay) {
  const m = Math.round(Number(totalMin) || 0);
  const day = Math.floor(m / 1440);
  const within = ((m % 1440) + 1440) % 1440;
  const clock = pad2(Math.floor(within / 60)) + ':' + pad2(within % 60);
  return withDay && day > 0 ? '+' + day + '天 ' + clock : clock;
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? h + ':' + pad2(m) + ':' + pad2(r) : pad2(m) + ':' + pad2(r);
}

// 按每步建议时长依次排布起止时间；overrides 可逐条覆盖分钟数
function planSteps(steps, startAt, overrides) {
  const startMin = timeToMinutes(startAt);
  const ov = overrides || {};
  let cursor = startMin;
  const planned = [];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    const mins = Number(ov[i] !== undefined ? ov[i] : s.minutes);
    const dur = Math.max(0.5, isFinite(mins) && mins > 0 ? mins : 1);
    const sec = Math.round(dur * 60);
    const item = {
      stepIndex: i,
      name: s.name || ('步骤 ' + (i + 1)),
      detail: s.detail || '',
      minutes: dur,
      seconds: sec,
      startMin: cursor,
      endMin: cursor + sec / 60,
      startClock: minutesToClock(cursor, true),
      endClock: minutesToClock(cursor + sec / 60, true),
    };
    planned.push(item);
    cursor = item.endMin;
  }
  return planned;
}

function loadDays() {
  const v = read(DAYS_KEY, {});
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

function sortItems(list) {
  return list.slice().sort(function (a, b) {
    return (a.startMin || 0) - (b.startMin || 0);
  });
}

function listDay(date) {
  const key = dateKey(date);
  const days = loadDays();
  return sortItems(Array.isArray(days[key]) ? days[key] : []);
}

function decorate(items) {
  return items.map(function (it) {
    return Object.assign({}, it, {
      startClock: it.startClock || minutesToClock(it.startMin, true),
      endClock: it.endClock || minutesToClock(it.endMin, true),
      countdown: formatDuration(it.seconds || Math.round((it.minutes || 1) * 60)),
    });
  });
}

function listDayView(date) {
  return decorate(listDay(date));
}

function uid(prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

// 插入一个规范化流程到指定日期，返回生成的日程步骤
function insertFlow(options) {
  const opts = options || {};
  const key = dateKey(opts.date || todayKey());
  const steps = Array.isArray(opts.steps) ? opts.steps : [];
  if (!steps.length) return { ok: false, error: '请先选择包含步骤的实验流程' };
  const planned = planSteps(steps, opts.startAt || '08:00', opts.overrides);
  if (planned.length && planned[planned.length - 1].endMin >= 1440) {
    return { ok: false, error: '当前版本请将跨日流程拆分到两天安排' };
  }
  const flowKey = uid('flow');
  const flowTitle = opts.flowTitle || '自定义实验流程';
  const flowId = opts.flowId || '';
  const days = loadDays();
  const existing = Array.isArray(days[key]) ? days[key] : [];
  const now = Date.now();
  const created = planned.map(function (p) {
    return {
      id: uid('step'),
      date: key,
      flowKey: flowKey,
      flowId: flowId,
      flowTitle: flowTitle,
      stepIndex: p.stepIndex,
      name: p.name,
      detail: p.detail,
      minutes: p.minutes,
      seconds: p.seconds,
      startMin: p.startMin,
      endMin: p.endMin,
      startClock: p.startClock,
      endClock: p.endClock,
      status: 'pending',
      usedSec: 0,
      updatedAt: now,
    };
  });
  days[key] = sortItems(existing.concat(created));
  const res = write(DAYS_KEY, days);
  if (!res.ok) return res;
  return {
    ok: true,
    date: key,
    flowKey: flowKey,
    items: decorate(created),
    totalMinutes: Math.round((planned[planned.length - 1].endMin - planned[0].startMin) * 10) / 10,
    endClock: planned[planned.length - 1].endClock,
  };
}

function removeFlow(date, flowKey) {
  const key = dateKey(date);
  const days = loadDays();
  const existing = Array.isArray(days[key]) ? days[key] : [];
  days[key] = existing.filter(function (it) { return it.flowKey !== flowKey; });
  return write(DAYS_KEY, days);
}

function updateItem(date, itemId, patch) {
  const key = dateKey(date);
  const days = loadDays();
  const list = Array.isArray(days[key]) ? days[key] : [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === itemId) {
      const next = Object.assign({}, patch || {});
      if (next.updatedAt === undefined) next.updatedAt = Date.now();
      list[i] = Object.assign({}, list[i], next);
      days[key] = list;
      return write(DAYS_KEY, days);
    }
  }
  return { ok: false, error: '未找到该日程步骤' };
}

function clearDay(date) {
  const key = dateKey(date);
  const days = loadDays();
  delete days[key];
  return write(DAYS_KEY, days);
}

function getSettings() {
  return Object.assign({}, DEFAULT_SETTINGS, read(SETTINGS_KEY, {}));
}

function setSettings(patch) {
  const next = Object.assign(getSettings(), patch || {});
  if (!patch || patch.updatedAt === undefined) next.updatedAt = Date.now();
  return write(SETTINGS_KEY, next);
}

function getCustomTemplates() {
  const v = read(CUSTOM_KEY, []);
  return Array.isArray(v) ? v : [];
}

function allTemplates() {
  return SOP.SOP_TEMPLATES.concat(getCustomTemplates());
}

function getTemplate(id) {
  const builtin = SOP.getTemplate(id);
  if (builtin) return builtin;
  const custom = getCustomTemplates();
  for (let i = 0; i < custom.length; i++) {
    if (custom[i].id === id) return custom[i];
  }
  return null;
}

function saveCustomTemplate(tpl) {
  const list = getCustomTemplates();
  const copy = Object.assign({}, tpl, { id: tpl.id || uid('sop'), custom: true });
  copy.updatedAt = tpl.updatedAt !== undefined ? (Number(tpl.updatedAt) || 0) : Date.now();
  let found = false;
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === copy.id) { list[i] = copy; found = true; break; }
  }
  if (!found) list.push(copy);
  return write(CUSTOM_KEY, list);
}

function deleteCustomTemplate(id) {
  return write(CUSTOM_KEY, getCustomTemplates().filter(function (t) { return t.id !== id; }));
}

// 计时状态：dueAt 用真实时间戳，后台挂起后回到前台也能准确计算剩余时间
function saveTimer(state) {
  return write(TIMER_KEY, state || null);
}

function getTimer() {
  return read(TIMER_KEY, null);
}

function clearTimer() {
  return write(TIMER_KEY, null);
}

// 完成必须由用户明确确认，不以倒计时结束代替实验已完成。
function completeStep(date, id) {
  const list = listDay(date);
  const item = list.filter(function (s) { return s.id === id; })[0];
  if (!item) return { ok: false, error: '日程步骤已移除' };
  const marked = updateItem(date, id, { status: 'done' });
  if (!marked.ok) return marked;
  const t = getTimer();
  if (t && t.itemId === id) {
    const cleared = clearTimer();
    if (!cleared.ok) return cleared;
  }
  if (!getSettings().autoNext || getTimer()) return { ok: true };
  const next = list.filter(function (s) { return s.flowKey === item.flowKey && s.stepIndex === item.stepIndex + 1 && s.status === 'pending'; })[0];
  if (!next) return { ok: true };
  const sec = next.seconds || Math.round(next.minutes * 60);
  const started = saveTimer({ date: next.date, itemId: next.id, flowKey: next.flowKey, stepIndex: next.stepIndex,
    name: next.name, flowTitle: next.flowTitle, seconds: sec, remainingSec: sec, running: true, dueAt: Date.now() + sec * 1000 });
  if (!started.ok) return started;
  const updated = updateItem(next.date, next.id, { status: 'running' });
  if (!updated.ok) { clearTimer(); return updated; }
  return { ok: true, next: next };
}

export default {
  DEFAULT_SETTINGS: DEFAULT_SETTINGS,
  dateKey: dateKey,
  todayKey: todayKey,
  shiftDate: shiftDate,
  formatDateLabel: formatDateLabel,
  timeToMinutes: timeToMinutes,
  minutesToClock: minutesToClock,
  formatDuration: formatDuration,
  planSteps: planSteps,
  listDay: listDay,
  listDayView: listDayView,
  insertFlow: insertFlow,
  removeFlow: removeFlow,
  updateItem: updateItem,
  clearDay: clearDay,
  getSettings: getSettings,
  setSettings: setSettings,
  getCustomTemplates: getCustomTemplates,
  allTemplates: allTemplates,
  getTemplate: getTemplate,
  saveCustomTemplate: saveCustomTemplate,
  deleteCustomTemplate: deleteCustomTemplate,
  saveTimer: saveTimer,
  getTimer: getTimer,
  clearTimer: clearTimer,
  completeStep: completeStep,
};
