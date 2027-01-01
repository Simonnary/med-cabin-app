import __mod0_store from './store.js';
import __mod1_cloud_sync from './cloud-sync.js';

// utils/study-activity.js — 每日学习活动与学习目标（纯本地，可同步）
const store = __mod0_store;

const ACTIVITY_KEY = 'med_study_activity_v1';
const GOALS_KEY = 'med_study_goals_v1';
const MAX_DAYS = 366;
const METRICS = ['quizAnswered', 'quizCorrect', 'quizRounds', 'review', 'cases', 'skills', 'pointsMastered'];

function pad2(n) { return n < 10 ? '0' + n : '' + n; }

function dayKey(now) {
  const d = new Date(Number(now) || Date.now());
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function dayOffsetKey(offset, now) {
  const d = new Date(Number(now) || Date.now());
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
}

function safeInt(v, min, max) {
  const n = Math.floor(Number(v) || 0);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function normalizeDay(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  METRICS.forEach(function (m) {
    out[m] = safeInt(src[m], 0, 100000);
  });
  return out;
}

function readActivityRaw() {
  const raw = store.read(ACTIVITY_KEY, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

function getDays() {
  const raw = readActivityRaw();
  const days = raw.days && typeof raw.days === 'object' && !Array.isArray(raw.days) ? raw.days : {};
  const out = {};
  Object.keys(days).forEach(function (k) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k)) out[k] = normalizeDay(days[k]);
  });
  return out;
}

function trimDays(days, now) {
  const keys = Object.keys(days).sort();
  if (keys.length <= MAX_DAYS) return days;
  const cutoff = dayKey(dayOffsetKey(-(MAX_DAYS - 1), now));
  const out = {};
  keys.forEach(function (k) {
    if (k >= cutoff) out[k] = days[k];
  });
  return out;
}

function writeDays(days, now) {
  const trimmed = trimDays(days, now);
  const res = store.write(ACTIVITY_KEY, { days: trimmed, updatedAt: Number(now) || Date.now() });
  if (res && res.ok === false) throw new Error(res.error || '保存学习活动失败');
  return trimmed;
}

function record(type, payload, now) {
  const nowMs = Number(now) || Date.now();
  const key = dayKey(nowMs);
  const days = getDays();
  const day = Object.assign({}, normalizeDay(days[key]));
  const p = payload && typeof payload === 'object' ? payload : {};
  if (type === 'quiz') {
    day.quizAnswered += 1;
    if (p.correct) day.quizCorrect += 1;
  } else if (type === 'quizRound') {
    day.quizRounds += 1;
  } else if (type === 'review') {
    day.review += 1;
  } else if (type === 'case') {
    day.cases += 1;
  } else if (type === 'skill') {
    day.skills += 1;
  } else if (type === 'pointMastered') {
    day.pointsMastered += 1;
  } else {
    return days[key] || normalizeDay({});
  }
  days[key] = normalizeDay(day);
  writeDays(days, nowMs);
  try {
    const cloudSync = __mod1_cloud_sync;
    if (cloudSync && typeof cloudSync.requestAutoSync === 'function') cloudSync.requestAutoSync();
  } catch (e) { /* 自动同步失败不影响记录 */ }
  return days[key];
}

// 近 N 天趋势（最旧在前），以及汇总与连续学习天数
function getTrendFor(daysCount, now) {
  const nowMs = Number(now) || Date.now();
  const all = getDays();
  const n = Math.max(1, Math.min(90, Number(daysCount) || 30));
  const list = [];
  let activeDays = 0;
  let totalAnswered = 0;
  let totalCorrect = 0;
  let totalReview = 0;
  let totalCases = 0;
  let totalSkills = 0;
  for (let i = n - 1; i >= 0; i--) {
    const ts = dayOffsetKey(-i, nowMs);
    const key = dayKey(ts);
    const d = normalizeDay(all[key]);
    const active = d.quizAnswered + d.review + d.cases + d.skills + d.pointsMastered > 0;
    if (active) activeDays++;
    totalAnswered += d.quizAnswered;
    totalCorrect += d.quizCorrect;
    totalReview += d.review;
    totalCases += d.cases;
    totalSkills += d.skills;
    list.push({
      date: key,
      label: key.slice(5),
      quizAnswered: d.quizAnswered,
      quizCorrect: d.quizCorrect,
      review: d.review,
      cases: d.cases,
      skills: d.skills,
      pointsMastered: d.pointsMastered,
      total: d.quizAnswered + d.review + d.cases + d.skills + d.pointsMastered,
      active: active,
    });
  }
  return {
    days: list,
    activeDays: activeDays,
    quizAnswered: totalAnswered,
    quizCorrect: totalCorrect,
    quizAccuracy: totalAnswered > 0 ? Math.round(totalCorrect * 100 / totalAnswered) : 0,
    review: totalReview,
    cases: totalCases,
    skills: totalSkills,
  };
}

function getStreak(now) {
  const nowMs = Number(now) || Date.now();
  const days = getDays();
  let streak = 0;
  let start = 0;
  const today = normalizeDay(days[dayKey(nowMs)]);
  const todayActive = today.quizAnswered + today.review + today.cases + today.skills + today.pointsMastered > 0;
  if (!todayActive) start = -1; // 今天还没学习时，从昨天开始算连续天数
  for (let i = start; i > -MAX_DAYS; i--) {
    const key = dayKey(dayOffsetKey(i, nowMs));
    const d = normalizeDay(days[key]);
    const active = d.quizAnswered + d.review + d.cases + d.skills + d.pointsMastered > 0;
    if (!active) break;
    streak++;
  }
  return streak;
}

function getSummary(now) {
  const nowMs = Number(now) || Date.now();
  const trend7 = getTrendFor(7, nowMs);
  const trend30 = getTrendFor(30, nowMs);
  const today = normalizeDay(getDays()[dayKey(nowMs)]);
  const goals = getGoals(nowMs);
  return {
    today: today,
    todayActive: today.quizAnswered + today.review + today.cases + today.skills + today.pointsMastered > 0,
    streak: getStreak(nowMs),
    week: trend7,
    month: trend30,
    goals: goals,
  };
}

// ---------- 学习目标 / 考试倒计时 ----------
function defaultGoals() {
  return { examName: '', examDate: '', sprint: false, dailyTarget: 30, updatedAt: 0 };
}

function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const p = String(s).split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
}

function normalizeGoals(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    examName: String(src.examName || '').slice(0, 40),
    examDate: isValidDate(src.examDate) ? src.examDate : '',
    sprint: !!src.sprint,
    dailyTarget: safeInt(src.dailyTarget || 30, 1, 500),
    updatedAt: Math.max(0, Math.floor(Number(src.updatedAt) || 0)),
  };
}

function getGoals(now) {
  const raw = store.read(GOALS_KEY, null);
  const goals = normalizeGoals(raw || {});
  goals.daysLeft = daysLeft(goals.examDate, now);
  return goals;
}

function daysLeft(examDate, now) {
  if (!isValidDate(examDate)) return null;
  const p = String(examDate).split('-').map(Number);
  const target = new Date(p[0], p[1] - 1, p[2], 0, 0, 0, 0).getTime();
  const d = new Date(Number(now) || Date.now());
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
  return Math.round((target - today) / 86400000);
}

function setGoals(patch, now) {
  const nowMs = Number(now) || Date.now();
  const prev = normalizeGoals(store.read(GOALS_KEY, {}) || {});
  const src = patch && typeof patch === 'object' ? patch : {};
  const next = normalizeGoals(Object.assign({}, prev, src, { updatedAt: nowMs }));
  const res = store.write(GOALS_KEY, next);
  if (res && res.ok === false) throw new Error(res.error || '保存学习目标失败');
  try {
    const cloudSync = __mod1_cloud_sync;
    if (cloudSync && typeof cloudSync.requestAutoSync === 'function') cloudSync.requestAutoSync();
  } catch (e) { /* 忽略 */ }
  const out = Object.assign({}, next);
  out.daysLeft = daysLeft(next.examDate, nowMs);
  return out;
}

function clearGoals(now) {
  return setGoals({ examName: '', examDate: '', sprint: false, dailyTarget: 30 }, now);
}

export default {
  ACTIVITY_KEY: ACTIVITY_KEY,
  GOALS_KEY: GOALS_KEY,
  METRICS: METRICS,
  dayKey: dayKey,
  normalizeDay: normalizeDay,
  record: record,
  getDays: getDays,
  getTrend: getTrendFor,
  getTrendFor: getTrendFor,
  getStreak: getStreak,
  getSummary: getSummary,
  normalizeGoals: normalizeGoals,
  getGoals: getGoals,
  setGoals: setGoals,
  clearGoals: clearGoals,
  daysLeft: daysLeft,
  isValidDate: isValidDate,
};
