import __mod0_store from './store.js';
import __mod1_study_activity from './study-activity.js';

// utils/study-sync.js — 学习记录跨设备同步：本机打包、归一化、合并、写回（纯函数 + 本地存储）
const store = __mod0_store;
const activityUtil = __mod1_study_activity;

const MODULE = 'study_progress';

const KEYS = {
  POINT_FAV: 'med_point_favs_v1',
  POINT_MASTERED: 'med_point_mastered_v1',
  STUDY_META: 'med_study_sync_meta_v1',
  REVIEW_CARDS: 'med_review_cards_v1',
  REVIEW_SETTINGS: 'med_review_settings_v1',
  REVIEW_META: 'med_review_meta_v1',
  CASE_RECORDS: 'med_case_records_v1',
  CASE_META: 'med_case_sync_meta_v1',
  SKILL_RECORDS: 'med_skill_records_v1',
  SKILL_META: 'med_skill_sync_meta_v1',
  ACTIVITY: 'med_study_activity_v1',
  GOALS: 'med_study_goals_v1',
};

const LIMITS = {
  pointItems: 500,
  pointKeyLen: 160,
  reviewCards: 1500,
  records: 200,
  history: 30,
  activityDays: 366,
  deleted: 300,
};

function safeInt(v, min, max) {
  let n = Math.floor(Number(v) || 0);
  if (n < min) n = min;
  if (n > max) n = max;
  return n;
}

function safeNum(v) {
  const n = Number(v);
  if (!isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function str(v, maxLen) {
  return String(v === null || v === undefined ? '' : v).slice(0, maxLen);
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function normalizeStringList(raw, max, maxLen) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = {};
  const out = [];
  for (let i = 0; i < list.length && out.length < max; i++) {
    const s = str(list[i], maxLen || 160).trim();
    if (!s || seen[s]) continue;
    seen[s] = true;
    out.push(s);
  }
  return out;
}

function normalizePointSnapshot(raw, limit) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    items: normalizeStringList(src.items, limit || LIMITS.pointItems, LIMITS.pointKeyLen),
    updatedAt: safeNum(src.updatedAt),
  };
}

function normalizeReviewCard(raw, key) {
  if (!isPlainObject(raw)) return null;
  const k = str(raw.key || key, LIMITS.pointKeyLen).trim();
  if (!k) return null;
  const out = { key: k };
  if (raw.subjectId) out.subjectId = str(raw.subjectId, 64);
  if (raw.pointTitle) out.pointTitle = str(raw.pointTitle, 200);
  if (raw.removed) {
    out.removed = true;
    out.updatedAt = safeNum(raw.updatedAt);
    return out;
  }
  out.stage = safeInt(raw.stage, 0, 20);
  out.intervalDays = safeInt(raw.intervalDays, 0, 3650);
  out.dueAt = safeNum(raw.dueAt);
  out.reps = safeInt(raw.reps, 0, 100000);
  out.lapses = safeInt(raw.lapses, 0, 100000);
  out.firstReviewedAt = safeNum(raw.firstReviewedAt);
  out.lastReviewedAt = safeNum(raw.lastReviewedAt);
  out.updatedAt = safeNum(raw.updatedAt) || safeNum(raw.lastReviewedAt) || safeNum(raw.firstReviewedAt);
  out.removed = false;
  return out;
}

function normalizeReviewCards(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const out = {};
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length && Object.keys(out).length < LIMITS.reviewCards; i++) {
    const c = normalizeReviewCard(src[keys[i]], keys[i]);
    if (c) out[c.key] = c;
  }
  return out;
}

function normalizeReviewSettings(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const n = safeInt(src.newPerDay || 10, 1, 100);
  const allowed = [5, 10, 15, 20];
  return {
    newPerDay: allowed.indexOf(n) >= 0 ? n : 10,
    updatedAt: safeNum(src.updatedAt),
  };
}

function normalizeHistory(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (let i = 0; i < list.length && out.length < LIMITS.history; i++) {
    const it = isPlainObject(list[i]) ? list[i] : {};
    out.push({
      score: safeNum(it.score !== undefined ? it.score : it.percent),
      total: safeNum(it.total || it.max),
      percent: safeInt(it.percent, 0, 100),
      at: safeNum(it.at || it.updatedAt),
    });
  }
  return out;
}

function normalizeCaseRecord(raw, id) {
  if (!isPlainObject(raw)) return null;
  const cid = str(raw.caseId || id, 80).trim();
  if (!cid) return null;
  const answers = Array.isArray(raw.lastAnswers) ? raw.lastAnswers.slice(0, 60).map(function (v) { return safeInt(v, -1, 99); }) : [];
  return {
    caseId: cid,
    lastScore: safeInt(raw.lastScore, 0, 1000),
    lastPercent: safeInt(raw.lastPercent, 0, 100),
    lastGrade: str(raw.lastGrade, 20),
    bestScore: safeInt(raw.bestScore, 0, 1000),
    bestPercent: safeInt(raw.bestPercent, 0, 100),
    total: safeInt(raw.total, 0, 1000),
    attempts: safeInt(raw.attempts, 0, 100000),
    lastAnswers: answers,
    history: normalizeHistory(raw.history),
    updatedAt: safeNum(raw.updatedAt),
  };
}

function normalizeSkillRecord(raw, id) {
  if (!isPlainObject(raw)) return null;
  const sid = str(id || raw.skillId, 80).trim();
  if (!sid) return null;
  const scores = {};
  const srcScores = isPlainObject(raw.scores) ? raw.scores : {};
  const scoreKeys = Object.keys(srcScores);
  for (let i = 0; i < scoreKeys.length && i < 120; i++) {
    const v = safeInt(srcScores[scoreKeys[i]], 0, 2);
    if (v > 0) scores[scoreKeys[i]] = v;
  }
  return {
    skillId: sid,
    scores: scores,
    lastScore: safeNum(raw.lastScore),
    maxScore: safeNum(raw.maxScore),
    percent: safeInt(raw.percent, 0, 100),
    grade: str(raw.grade, 20),
    bestPercent: safeInt(raw.bestPercent, 0, 100),
    ratedCount: safeInt(raw.ratedCount, 0, 200),
    totalCount: safeInt(raw.totalCount, 0, 200),
    history: normalizeHistory(raw.history),
    updatedAt: safeNum(raw.updatedAt),
  };
}

function normalizeRecordMap(raw, kind) {
  const src = isPlainObject(raw) ? raw : {};
  const out = {};
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length && Object.keys(out).length < LIMITS.records; i++) {
    const rec = kind === 'case' ? normalizeCaseRecord(src[keys[i]], keys[i]) : normalizeSkillRecord(src[keys[i]], keys[i]);
    if (!rec) continue;
    out[kind === 'case' ? rec.caseId : rec.skillId] = rec;
  }
  return out;
}

function normalizeDeleted(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const out = {};
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length && Object.keys(out).length < LIMITS.deleted; i++) {
    const k = str(keys[i], 100).trim();
    const ts = safeNum(src[keys[i]]);
    if (k && ts > 0) out[k] = ts;
  }
  return out;
}

function normalizeRecordSection(raw, kind) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    records: normalizeRecordMap(src.records, kind),
    deleted: normalizeDeleted(src.deleted),
    clearedAt: safeNum(src.clearedAt),
  };
}

function normalizeActivitySection(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const days = {};
  const srcDays = isPlainObject(src.days) ? src.days : {};
  const keys = Object.keys(srcDays).sort();
  const keep = keys.slice(-LIMITS.activityDays);
  keep.forEach(function (k) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
    const d = isPlainObject(srcDays[k]) ? srcDays[k] : {};
    days[k] = activityUtil.normalizeDay(d);
  });
  return { days: days, updatedAt: safeNum(src.updatedAt) };
}

function normalizeStudyProgress(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const review = isPlainObject(src.review) ? src.review : {};
  return {
    v: 1,
    pointFavs: normalizePointSnapshot(src.pointFavs),
    pointMastered: normalizePointSnapshot(src.pointMastered),
    review: {
      cards: normalizeReviewCards(review.cards),
      settings: normalizeReviewSettings(review.settings),
      clearedAt: safeNum(review.clearedAt),
    },
    cases: normalizeRecordSection(src.cases, 'case'),
    skills: normalizeRecordSection(src.skills, 'skill'),
    activity: normalizeActivitySection(src.activity),
    goals: activityUtil.normalizeGoals(src.goals),
  };
}

function mergeStringSnapshots(a, b) {
  const x = normalizePointSnapshot(a);
  const y = normalizePointSnapshot(b);
  if (x.updatedAt > y.updatedAt) return x;
  if (y.updatedAt > x.updatedAt) return y;
  const seen = {};
  const items = [];
  x.items.concat(y.items).forEach(function (it) {
    if (!seen[it]) { seen[it] = true; items.push(it); }
  });
  return { items: items.slice(0, LIMITS.pointItems), updatedAt: x.updatedAt };
}

function mergeReviewCards(aCards, bCards, clearedAt) {
  const all = {};
  Object.keys(aCards).forEach(function (k) { all[k] = aCards[k]; });
  Object.keys(bCards).forEach(function (k) {
    if (!all[k]) { all[k] = bCards[k]; return; }
    const ta = safeNum(all[k].updatedAt);
    const tb = safeNum(bCards[k].updatedAt);
    if (tb > ta) all[k] = bCards[k];
  });
  const out = {};
  Object.keys(all).forEach(function (k) {
    const c = all[k];
    const ts = safeNum(c.updatedAt) || safeNum(c.lastReviewedAt);
    if (clearedAt > 0 && ts <= clearedAt) return;
    out[k] = c;
  });
  return out;
}

function mergeRecordSections(aRaw, bRaw, kind) {
  const a = normalizeRecordSection(aRaw, kind);
  const b = normalizeRecordSection(bRaw, kind);
  const deleted = {};
  Object.keys(a.deleted).concat(Object.keys(b.deleted)).forEach(function (k) {
    deleted[k] = Math.max(deleted[k] || 0, a.deleted[k] || 0, b.deleted[k] || 0);
  });
  const clearedAt = Math.max(a.clearedAt, b.clearedAt);
  const records = {};
  const idField = kind === 'case' ? 'caseId' : 'skillId';
  function consider(rec) {
    if (!rec) return;
    const id = rec[idField];
    const ts = safeNum(rec.updatedAt);
    if (clearedAt > 0 && ts <= clearedAt) return;
    if (deleted[id] && ts <= deleted[id]) return;
    const prev = records[id];
    if (!prev || ts >= safeNum(prev.updatedAt)) records[id] = rec;
  }
  Object.keys(a.records).forEach(function (k) { consider(a.records[k]); });
  Object.keys(b.records).forEach(function (k) { consider(b.records[k]); });
  return { records: records, deleted: deleted, clearedAt: clearedAt };
}

function mergeActivity(aRaw, bRaw) {
  const a = normalizeActivitySection(aRaw);
  const b = normalizeActivitySection(bRaw);
  const days = {};
  Object.keys(a.days).forEach(function (k) { days[k] = Object.assign({}, a.days[k]); });
  Object.keys(b.days).forEach(function (k) {
    const cur = activityUtil.normalizeDay(days[k]);
    const other = b.days[k];
    activityUtil.METRICS.forEach(function (m) {
      cur[m] = Math.max(cur[m] || 0, other[m] || 0);
    });
    days[k] = cur;
  });
  return { days: days, updatedAt: Math.max(a.updatedAt, b.updatedAt) };
}

function mergeStudyProgress(localRaw, remoteRaw) {
  const a = normalizeStudyProgress(localRaw);
  const b = normalizeStudyProgress(remoteRaw);
  const clearedAt = Math.max(a.review.clearedAt, b.review.clearedAt);
  const settingsA = a.review.settings;
  const settingsB = b.review.settings;
  let settings = settingsA;
  if (settingsB.updatedAt > settingsA.updatedAt) settings = settingsB;
  else if (settingsA.updatedAt === 0 && settingsB.updatedAt === 0 && settingsA.newPerDay !== 10 && settingsB.newPerDay === 10) settings = settingsA;
  const goals = b.goals.updatedAt > a.goals.updatedAt ? b.goals : a.goals;
  return {
    v: 1,
    pointFavs: mergeStringSnapshots(a.pointFavs, b.pointFavs),
    pointMastered: mergeStringSnapshots(a.pointMastered, b.pointMastered),
    review: {
      cards: mergeReviewCards(a.review.cards, b.review.cards, clearedAt),
      settings: settings,
      clearedAt: clearedAt,
    },
    cases: mergeRecordSections(a.cases, b.cases, 'case'),
    skills: mergeRecordSections(a.skills, b.skills, 'skill'),
    activity: mergeActivity(a.activity, b.activity),
    goals: goals,
  };
}

function collectLocal() {
  const studyMeta = store.read(KEYS.STUDY_META, {}) || {};
  const reviewMeta = store.read(KEYS.REVIEW_META, {}) || {};
  const caseMeta = store.read(KEYS.CASE_META, {}) || {};
  const skillMeta = store.read(KEYS.SKILL_META, {}) || {};
  const reviewSettingsRaw = store.read(KEYS.REVIEW_SETTINGS, {}) || {};
  const favs = store.read(KEYS.POINT_FAV, []);
  const mastered = store.read(KEYS.POINT_MASTERED, []);
  const reviewSettings = normalizeReviewSettings(reviewSettingsRaw);
  if (!reviewSettings.updatedAt && reviewSettings.newPerDay !== 10 && reviewSettingsRaw && reviewSettingsRaw.newPerDay) {
    reviewSettings.updatedAt = 1;
  }
  return normalizeStudyProgress({
    pointFavs: { items: Array.isArray(favs) ? favs : [], updatedAt: safeNum(studyMeta.pointFavsUpdatedAt) },
    pointMastered: { items: Array.isArray(mastered) ? mastered : [], updatedAt: safeNum(studyMeta.pointMasteredUpdatedAt) },
    review: {
      cards: store.read(KEYS.REVIEW_CARDS, {}) || {},
      settings: reviewSettings,
      clearedAt: safeNum(reviewMeta.clearedAt),
    },
    cases: {
      records: store.read(KEYS.CASE_RECORDS, {}) || {},
      deleted: caseMeta.deleted || {},
      clearedAt: safeNum(caseMeta.clearedAt),
    },
    skills: {
      records: store.read(KEYS.SKILL_RECORDS, {}) || {},
      deleted: skillMeta.deleted || {},
      clearedAt: safeNum(skillMeta.clearedAt),
    },
    activity: store.read(KEYS.ACTIVITY, {}) || {},
    goals: store.read(KEYS.GOALS, {}) || {},
  });
}

function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map(function (k) {
      return JSON.stringify(k) + ':' + canon(v[k]);
    }).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}

function countsOf(progress) {
  const p = normalizeStudyProgress(progress);
  return {
    favPoints: p.pointFavs.items.length,
    masteredPoints: p.pointMastered.items.length,
    reviewCards: Object.keys(p.review.cards).filter(function (k) { return !p.review.cards[k].removed; }).length,
    caseRecords: Object.keys(p.cases.records).length,
    skillRecords: Object.keys(p.skills.records).length,
    activeDays: Object.keys(p.activity.days).filter(function (k) {
      const d = p.activity.days[k];
      return d.quizAnswered + d.review + d.cases + d.skills + d.pointsMastered > 0;
    }).length,
    hasGoals: !!(p.goals.examName || p.goals.examDate),
  };
}

function hasData(progress) {
  const c = countsOf(progress);
  return c.favPoints + c.masteredPoints + c.reviewCards + c.caseRecords + c.skillRecords + c.activeDays > 0 || c.hasGoals;
}

function isEmptyProgress(progress) {
  const p = normalizeStudyProgress(progress);
  return !hasData(p) && p.pointFavs.updatedAt === 0 && p.pointMastered.updatedAt === 0 &&
    p.review.clearedAt === 0 && p.cases.clearedAt === 0 && p.skills.clearedAt === 0 &&
    Object.keys(p.review.cards).length === 0 && Object.keys(p.cases.records).length === 0 &&
    Object.keys(p.skills.records).length === 0 && Object.keys(p.activity.days).length === 0;
}

// 将合并结果写回本机（只写发生变化的区块）
function applyLocal(mergedRaw) {
  const merged = normalizeStudyProgress(mergedRaw);
  const local = collectLocal();
  const applied = {};
  if (canon(local.pointFavs) !== canon(merged.pointFavs)) {
    store.write(KEYS.POINT_FAV, merged.pointFavs.items);
    applied.pointFavs = true;
  }
  if (canon(local.pointMastered) !== canon(merged.pointMastered)) {
    store.write(KEYS.POINT_MASTERED, merged.pointMastered.items);
    applied.pointMastered = true;
  }
  if (canon(local.pointFavs) !== canon(merged.pointFavs) || canon(local.pointMastered) !== canon(merged.pointMastered)) {
    store.write(KEYS.STUDY_META, {
      pointFavsUpdatedAt: merged.pointFavs.updatedAt,
      pointMasteredUpdatedAt: merged.pointMastered.updatedAt,
    });
  }
  if (canon(local.review.cards) !== canon(merged.review.cards)) {
    store.write(KEYS.REVIEW_CARDS, merged.review.cards);
    applied.review = true;
  }
  if (canon(local.review.settings) !== canon(merged.review.settings)) {
    const curRaw = store.read(KEYS.REVIEW_SETTINGS, {}) || {};
    if (Number(curRaw.newPerDay) !== merged.review.settings.newPerDay || Number(curRaw.updatedAt || 0) !== merged.review.settings.updatedAt) {
      store.write(KEYS.REVIEW_SETTINGS, merged.review.settings);
      applied.review = true;
    }
  }
  if (local.review.clearedAt !== merged.review.clearedAt) {
    store.write(KEYS.REVIEW_META, { clearedAt: merged.review.clearedAt });
    applied.review = true;
  }
  if (canon(local.cases) !== canon(merged.cases)) {
    store.write(KEYS.CASE_RECORDS, merged.cases.records);
    store.write(KEYS.CASE_META, { deleted: merged.cases.deleted, clearedAt: merged.cases.clearedAt });
    applied.cases = true;
  }
  if (canon(local.skills) !== canon(merged.skills)) {
    store.write(KEYS.SKILL_RECORDS, merged.skills.records);
    store.write(KEYS.SKILL_META, { deleted: merged.skills.deleted, clearedAt: merged.skills.clearedAt });
    applied.skills = true;
  }
  if (canon(local.activity) !== canon(merged.activity)) {
    store.write(KEYS.ACTIVITY, merged.activity);
    applied.activity = true;
  }
  if (canon(local.goals) !== canon(merged.goals)) {
    store.write(KEYS.GOALS, merged.goals);
    applied.goals = true;
  }
  return applied;
}

export default {
  MODULE: MODULE,
  KEYS: KEYS,
  LIMITS: LIMITS,
  normalizeStudyProgress: normalizeStudyProgress,
  mergeStudyProgress: mergeStudyProgress,
  collectLocal: collectLocal,
  applyLocal: applyLocal,
  countsOf: countsOf,
  hasData: hasData,
  isEmptyProgress: isEmptyProgress,
  canon: canon,
};
