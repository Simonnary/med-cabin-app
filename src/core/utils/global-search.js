import __mod0_data_subjects from '../data/subjects.js';
import __mod1_data_cases from '../data/cases.js';
import __mod2_data_experiments from '../data/experiments.js';
import __mod3_data_skills from '../data/skills.js';
import __mod4_store from './store.js';
import __mod5_library_search from './library-search.js';

// utils/global-search.js — 全局搜索：核心要点 / 病例 / 实验 / 技能自测 / 我的资料
const { SUBJECTS } = __mod0_data_subjects;
const { CASES } = __mod1_data_cases;
const { EXPERIMENTS } = __mod2_data_experiments;
const { SKILLS } = __mod3_data_skills;
const store = __mod4_store;
const librarySearch = __mod5_library_search;

function tokensOf(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const parts = q.split(/[\s,，。；;、/|+()（）【】\[\]"'“”‘’]+/).filter(Boolean);
  const seen = {};
  const out = [];
  parts.forEach(function (t) {
    if (!seen[t]) { seen[t] = true; out.push(t); }
  });
  return out.length ? out : [q];
}

function matchesAll(haystack, tokens) {
  const s = String(haystack || '').toLowerCase();
  for (let i = 0; i < tokens.length; i++) {
    if (s.indexOf(tokens[i]) < 0) return false;
  }
  return true;
}

function snippetAround(text, tokens, len) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  const lower = raw.toLowerCase();
  let idx = -1;
  for (let i = 0; i < tokens.length; i++) {
    const p = lower.indexOf(tokens[i]);
    if (p >= 0 && (idx < 0 || p < idx)) idx = p;
  }
  const size = len || 90;
  if (idx < 0) return raw.slice(0, size) + (raw.length > size ? '…' : '');
  const start = Math.max(0, idx - 24);
  const end = Math.min(raw.length, idx + size);
  return (start > 0 ? '…' : '') + raw.slice(start, end) + (end < raw.length ? '…' : '');
}

function searchPoints(tokens, limit) {
  const out = [];
  for (let i = 0; i < SUBJECTS.length && out.length < limit; i++) {
    const s = SUBJECTS[i];
    const points = s.points || [];
    for (let j = 0; j < points.length && out.length < limit; j++) {
      const p = points[j];
      const hay = [s.name, s.en, p.title, p.content].join(' ');
      if (!matchesAll(hay, tokens)) continue;
      out.push({
        subjectId: s.id,
        subjectName: s.name,
        color: s.color || '#0E7C66',
        no: j + 1,
        title: p.title,
        snippet: snippetAround(p.content, tokens, 86),
      });
    }
  }
  return out;
}

function searchCases(tokens, limit) {
  const out = [];
  for (let i = 0; i < CASES.length && out.length < limit; i++) {
    const c = CASES[i];
    const hay = [c.title, c.category, c.summary, (c.tags || []).join(' '), c.patient, c.exam, c.labs].join(' ');
    if (!matchesAll(hay, tokens)) continue;
    out.push({
      id: c.id,
      title: c.title,
      category: c.category || '',
      summary: snippetAround(c.summary || c.patient || '', tokens, 80),
    });
  }
  return out;
}

function searchExperiments(tokens, limit) {
  const out = [];
  for (let i = 0; i < EXPERIMENTS.length && out.length < limit; i++) {
    const e = EXPERIMENTS[i];
    const steps = (e.steps || []).map(function (s) { return (s.title || '') + ' ' + (s.detail || ''); }).join(' ');
    const hay = [e.title, e.category, e.purpose, e.principle, (e.materials || []).join(' '), steps].join(' ');
    if (!matchesAll(hay, tokens)) continue;
    out.push({
      id: e.id,
      title: e.title,
      category: e.category || '',
      summary: snippetAround(e.purpose || e.principle || '', tokens, 80),
    });
  }
  return out;
}

function searchSkills(tokens, limit) {
  const out = [];
  for (let i = 0; i < SKILLS.length && out.length < limit; i++) {
    const s = SKILLS[i];
    const items = (s.items || []).map(function (it) { return (it.text || '') + ' ' + (it.tip || ''); }).join(' ');
    const hay = [s.title, s.category, s.summary, items, (s.pitfalls || []).join(' ')].join(' ');
    if (!matchesAll(hay, tokens)) continue;
    out.push({
      id: s.id,
      title: s.title,
      category: s.category || '',
      summary: snippetAround(s.summary || '', tokens, 80),
    });
  }
  return out;
}

function searchDocs(tokens, limit) {
  const docs = store.getDocs();
  if (!docs.length) return [];
  let chunks = [];
  for (let i = 0; i < docs.length; i++) {
    try {
      const list = store.getChunks(docs[i].id) || [];
      for (let j = 0; j < list.length; j++) {
        const c = list[j] || {};
        chunks.push({ id: docs[i].id + ':' + j, docId: docs[i].id, text: String(c.text || ''), page: c.page || null, index: j });
      }
    } catch (e) { /* 忽略单个资料读取失败 */ }
    if (chunks.length > 4000) break; // 避免超大资料库阻塞输入
  }
  const res = librarySearch.searchLibrary(docs, chunks, tokens.join(' '), { limit: Math.max(limit * 2, 12) });
  const out = [];
  const seenDoc = {};
  (res.results || []).forEach(function (r) {
    if (out.length >= limit) return;
    const docId = r.docId || (r.doc && r.doc.id) || '';
    if (!docId) return;
    const doc = docs.filter(function (d) { return d.id === docId; })[0] || r.doc || {};
    if (seenDoc[docId] && out.length >= 4) return;
    seenDoc[docId] = true;
    out.push({
      id: docId,
      name: doc.name || r.name || '资料',
      page: r.loc || '',
      kind: r.type === 'doc' ? 'title' : 'chunk',
      snippet: r.snippet || snippetAround(r.text || '', tokens, 86),
    });
  });
  return out;
}

function searchAll(rawQuery, opts) {
  const query = String(rawQuery || '').trim();
  const tokens = tokensOf(query);
  if (!query || !tokens.length) {
    return { query: '', total: 0, points: [], cases: [], experiments: [], skills: [], docs: [] };
  }
  const o = opts || {};
  const points = searchPoints(tokens, o.pointsLimit || 12);
  const cases = searchCases(tokens, o.casesLimit || 6);
  const experiments = searchExperiments(tokens, o.expLimit || 6);
  const skills = searchSkills(tokens, o.skillsLimit || 6);
  const docs = searchDocs(tokens, o.docsLimit || 6);
  return {
    query: query,
    total: points.length + cases.length + experiments.length + skills.length + docs.length,
    points: points,
    cases: cases,
    experiments: experiments,
    skills: skills,
    docs: docs,
  };
}

export default {
  tokensOf: tokensOf,
  searchAll: searchAll,
  searchPoints: searchPoints,
  searchCases: searchCases,
  searchExperiments: searchExperiments,
  searchSkills: searchSkills,
  searchDocs: searchDocs,
};
