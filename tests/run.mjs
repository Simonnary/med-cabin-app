// MED小屋 APP 核心逻辑回归测试（Node 离线运行，不访问网络）
// 运行：npm test（node --experimental-default-type=module tests/run.mjs）
import assert from 'node:assert/strict';
import nodeFsTop from 'node:fs';

// ---------- 1. 浏览器环境垫片（window / localStorage / uni）----------
const kv = new Map();
const localStorage = {
  getItem: (k) => (kv.has(k) ? kv.get(k) : null),
  setItem: (k, v) => { kv.set(k, String(v)); },
  removeItem: (k) => { kv.delete(k); },
  key: (i) => Array.from(kv.keys())[i] ?? null,
  get length() { return kv.size; },
};
globalThis.window = { localStorage: localStorage, location: { hostname: 'localhost', protocol: 'http:' } };
globalThis.localStorage = localStorage;
globalThis.uni = {
  request() {},
  showToast() {},
  showModal() {},
  showLoading() {},
  hideLoading() {},
  previewImage() {},
  setClipboardData() {},
  pageScrollTo() {},
  switchTab() {},
  navigateTo() {},
  showLoading() {},
  hideLoading() {},
};

const { installWxShim } = await import('../src/platform/wx-shim.js');
installWxShim();
const { hydrate, urlOf, exists, readFileSync, writeBytes } = await import('../src/platform/fs.js');
await hydrate();

const format = (await import('../src/core/utils/format.js')).default;
const docView = (await import('../src/core/utils/doc-view.js')).default;
const parser = (await import('../src/core/utils/parser.js')).default;
const retriever = (await import('../src/core/utils/retriever.js')).default;
const qa = (await import('../src/core/utils/qa.js')).default;
const store = (await import('../src/core/utils/store.js')).default;
const quiz = (await import('../src/core/utils/quiz.js')).default;
const cloudKb = (await import('../src/core/utils/cloud-kb.js')).default;
const pageImages = (await import('../src/core/utils/page-images.js')).default;
const features = (await import('../src/core/utils/features.js')).default;
const literature = (await import('../src/core/utils/literature.js')).default;
const mindmap = (await import('../src/core/utils/mindmap.js')).default;
const query = await import('../src/services/query.js');
const cloud = await import('../src/platform/cloud.js');

let pass = 0;
let fail = 0;
const failures = [];
function group(name) { console.log('\n■ ' + name); }
function check(name, fn) {
  try {
    fn();
    pass++;
    console.log('  ✓ ' + name);
  } catch (e) {
    fail++;
    failures.push(name + ': ' + (e && e.message));
    console.log('  ✗ ' + name + ' —— ' + ((e && e.message) || e));
  }
}
async function checkAsync(name, fn) {
  try {
    await fn();
    pass++;
    console.log('  ✓ ' + name);
  } catch (e) {
    fail++;
    failures.push(name + ': ' + (e && e.message));
    console.log('  ✗ ' + name + ' —— ' + ((e && e.message) || e));
  }
}

// ---------- 2. 基础工具 ----------
group('format / doc-view');
check('extOf / kindOf / kindLabel', () => {
  assert.equal(format.extOf('A.PDF'), 'pdf');
  assert.equal(format.kindOf('pdf'), 'pdf');
  assert.equal(format.kindOf('docx'), 'docx');
  assert.equal(format.kindLabel('pdf'), 'PDF');
  assert.equal(format.formatSize(2048), '2.0 KB');
  assert.ok(format.uid('doc').startsWith('doc_'));
});
check('decorateDoc 生成徽标与状态', () => {
  const d = docView.decorateDoc({ id: 'd1', name: 'x.pdf', kind: 'pdf', size: 1024, createdAt: Date.now(), status: 'ready', chunkCount: 3 });
  assert.equal(d.badge, 'PDF');
  assert.equal(d.statusText, '已解析');
  assert.ok(d.meta.includes('3 个片段'));
});

// ---------- 3. 解析与检索 ----------
group('parser / retriever / qa');
const sampleTxt =
  '高血压的分级标准\n\n根据诊室血压水平，高血压分为 1 级、2 级和 3 级：1 级收缩压 140-159 mmHg；2 级 160-179 mmHg；3 级 ≥180 mmHg。\n\n' +
  '急性阑尾炎\n\n典型表现为转移性右下腹痛，可伴发热、恶心呕吐，麦氏点压痛是常见体征。\n\n' +
  '糖尿病酮症酸中毒\n\n处理原则包括补液、小剂量胰岛素静脉滴注、纠正电解质紊乱与酸碱失衡、去除诱因。';
const sampleBytes = new TextEncoder().encode(sampleTxt);
const parsedDoc = parser.parseBytes('txt', sampleBytes);
const parsedChunks = parser.chunkPages(parsedDoc.pages || []);

check('parseBytes(txt) 提取字符数与页数', () => {
  assert.ok(parsedDoc.charCount > 50, 'charCount=' + parsedDoc.charCount);
  assert.ok((parsedDoc.pages || []).length >= 1);
});
check('chunkPages 生成原文片段', () => {
  assert.ok(parsedChunks.length >= 1, 'chunks=' + parsedChunks.length);
  assert.ok(parsedChunks[0].text.length > 10);
});
check('retriever.rank 命中「高血压分级」', () => {
  const chunks = parsedChunks.map((c, i) => ({ docId: 'doc_test', docName: '测试资料', index: i, text: c.text, page: c.page || null }));
  const ranked = retriever.rank('高血压的分级标准是什么', chunks, { topK: 3 });
  assert.ok(ranked.length >= 1);
  assert.ok(ranked[0].chunk.text.includes('高血压'));
});
check('qa.parseAnswer 解析 JSON 回答与引用核对', () => {
  const ranked = [{ chunk: { docId: 'doc_test', docName: '测试资料', index: 0, text: '高血压分为 1 级、2 级和 3 级：1 级收缩压 140-159 mmHg', page: 1 }, score: 1 }];
  const content = JSON.stringify({ answer: '高血压分为 1-3 级。', citations: [{ index: 1, quote: '1 级收缩压 140-159 mmHg' }] });
  const res = qa.parseAnswer(content, ranked, {});
  assert.equal(res.parsed, true);
  assert.equal(res.answer, '高血压分为 1-3 级。');
  assert.equal(res.citations.length, 1);
  assert.equal(res.citations[0].verified, true);
});
check('qa.parseAnswer 容错解析模型输出的不严格 JSON（换行/尾随逗号/截断/代码块/兜底）', () => {
  const quote = '表3-5-1 血压水平分类和定义 单位：mmHg 分类 收缩压 舒张压 正常血压 < 120 和 < 80 正常高值血压 120～139 和 / 或 80～89 高血压 ≥140 和 / 或 ≥90 1级高血压（轻度） 140～159 和 / 或 90～99';
  const ranked = [{ chunk: { docId: 'doc_test', docName: '内科学 第10版', index: 0, text: quote, page: 291 }, score: 1 }];
  // 1) 字符串内出现未转义换行（模型直接写多行）
  const literalNewline = '{\n"answer":"根据【资料片段 1】，高血压分级标准为：1级高血压（轻度）140～159和/或90～99。",\n"outline":[{"title":"血压水平分类和定义","children":[{"title":"分类 收缩压 舒张压","children":[{"title":"正常血压 < 120 和 < 80"}]}]}],\n"citations":[{"index":1,"quote":"表3-5-1 血压水平分类和定义\n单位：mmHg 分类 收缩压 舒张压\n正常血压 < 120 和 < 80"}]\n}';
  const r1 = qa.parseAnswer(literalNewline, ranked, { mode: 'outline' });
  assert.equal(r1.parsed, true);
  assert.ok(r1.answer.startsWith('根据【资料片段 1】'), r1.answer);
  assert.ok(r1.outline && r1.outline.length === 1);
  assert.equal(r1.citations.length, 1);
  // 2) 尾随逗号
  const trailing = '{"answer":"尾随逗号测试","outline":[{"title":"根","children":[{"title":"子"},],},],"citations":[{"index":1,"quote":"' + quote + '"},],}';
  const r2 = qa.parseAnswer(trailing, ranked, { mode: 'outline' });
  assert.equal(r2.parsed, true);
  assert.equal(r2.answer, '尾随逗号测试');
  assert.ok(r2.outline && r2.outline.length === 1);
  // 3) 输出截断（末尾缺少 } ）
  const good = JSON.stringify({ answer: '截断测试回答', citations: [{ index: 1, quote: quote }] });
  const r3 = qa.parseAnswer(good.slice(0, good.length - 1), ranked, {});
  assert.equal(r3.parsed, true);
  assert.equal(r3.answer, '截断测试回答');
  // 4) 代码块包裹 + 前后说明文字
  const fenced = '解析结果如下：\n```json\n' + good + '\n```\n以上。';
  const r4 = qa.parseAnswer(fenced, ranked, {});
  assert.equal(r4.parsed, true);
  assert.equal(r4.answer, '截断测试回答');
  // 5) 无法整体解析的坏 JSON：兜底提取 answer，绝不把原始 JSON 显示为答案
  const broken = '{"answer":"兜底提取的答案","outline":[ 这不是合法 JSON';
  const r5 = qa.parseAnswer(broken, ranked, {});
  assert.equal(r5.answer, '兜底提取的答案');
  assert.ok(!r5.answer.includes('"answer"'));
  assert.ok(r5.citations.length >= 1);
  // 6) 完全不是 JSON 的普通文本保持原样
  const plain = qa.parseAnswer('普通文本回答，没有 JSON。', ranked, {});
  assert.equal(plain.parsed, false);
  assert.equal(plain.answer, '普通文本回答，没有 JSON。');
});
check('qa.decideMode 可判定问答模式', () => {
  const ranked = [{ chunk: { docId: 'doc_test', docName: '测试资料', index: 0, text: '高血压分为 1 级、2 级和 3 级' }, score: 1 }];
  const mode = qa.decideMode('高血压的分级标准是什么', ranked);
  assert.ok(['brief', 'outline'].includes(mode), 'mode=' + mode);
  assert.equal(mode, 'brief');
  assert.equal(qa.decideMode('帮我画一份高血压的思维导图', ranked), 'outline');
  const msgs = qa.buildMessages('高血压分级', ranked, { mode: 'brief' });
  assert.ok(Array.isArray(msgs) && msgs.length >= 2);
  assert.ok(msgs[msgs.length - 1].content.includes('高血压'));
});
check('mindmap.flatten 展平大纲', () => {
  const rows = mindmap.flatten([{ title: '内科', children: [{ title: '高血压' }] }]);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].depth, 1);
});

// ---------- 4. 存储层（wx shim + 虚拟文件系统）----------
group('store / 虚拟文件系统（APP 平台层）');
const docId = 'doc_regress_1';
check('虚拟文件系统读写与 Blob URL', () => {
  writeBytes('/med/tmp/regress.txt', new TextEncoder().encode('hello'));
  assert.equal(exists('/med/tmp/regress.txt'), true);
  assert.equal(readFileSync('/med/tmp/regress.txt', 'utf8'), 'hello');
  assert.ok(String(urlOf('/med/tmp/regress.txt')).length > 0);
});
check('store 增删资料与片段文件', () => {
  store.addDoc({ id: docId, name: '测试.txt', kind: 'txt', ext: 'txt', size: 100, path: '/med/med_library/' + docId + '.txt', createdAt: Date.now(), status: 'ready', charCount: 50, chunkCount: 2 });
  store.saveChunks(docId, [{ index: 0, text: '高血压' }, { index: 1, text: '阑尾炎' }]);
  assert.equal(store.getChunks(docId).length, 2);
  assert.equal(store.getChunksForDocs([docId]).length, 2);
  assert.ok(store.getStats().chunks >= 2);
  store.removeDoc(docId);
  assert.equal(store.getDoc(docId), null);
  assert.equal(store.getChunks(docId).length, 0);
});
check('settings 读写（wx storage shim）', () => {
  const before = store.getSettings();
  store.saveSettings({ provider: 'ark', model: 'doubao-seed-evolving', apiKey: 'sk-test-123' });
  const after = store.getSettings();
  assert.equal(after.provider, 'ark');
  assert.equal(after.keys.ark, 'sk-test-123');
  store.saveSettings({ apiKey: '' });
  assert.equal(store.getSettings().apiKey, '');
  void before;
});

// ---------- 5. 云端教材目录与问答服务 ----------
group('cloud-kb 目录 / services/query');
check('云端教材 59 本、片段总数与问答范围', () => {
  assert.equal(cloudKb.books().length, 59);
  assert.ok(cloudKb.totalChunks() > 90000, 'totalChunks=' + cloudKb.totalChunks());
  assert.equal(cloudKb.bankBookCount('qbank') > 0, true);
  const first = cloudKb.books()[0];
  assert.equal(cloudKb.isCloudDoc(first.id), true);
  const opts = query.getScopeOptions();
  assert.equal(opts[0].id, '');
  assert.ok(opts.length >= 60);
});
check('hasApiKey 判定逻辑（自备 API Key 或游客免费通道；云端代理已下线）', () => {
  assert.equal(query.hasApiKey({ provider: 'ark', apiKey: '' }), false);
  assert.equal(query.hasApiKey({ provider: 'ark', apiKey: 'sk-x' }), true);
  // 小程序的「成长计划」免 Key 通道在 APP 端不可用，不算已配置
  assert.equal(query.hasApiKey({ provider: 'cloudbase' }), false);
  // 云端代理已下线：旧配置里的 cloudProxy / proxyToken 不再视为可用
  assert.equal(query.hasApiKey({ provider: 'ark', cloudProxy: true }), false);
  assert.equal(query.hasApiKey({ provider: 'ark', cloudProxy: true, proxyToken: 'pw-1' }), false);
  assert.equal(query.hasApiKey({ provider: 'ark', cloudProxy: false, proxyToken: 'pw-1' }), false);
  // 游客模式智谱免费模型且未填 Key：走云端免费通道
  assert.equal(query.hasApiKey({ provider: 'zhipu', model: 'glm-4.7-flash', apiKey: '' }), true);
});
check('云端代理已下线：settings.vue 不再包含代理开关 / 口令界面', () => {
  const settingsVue = nodeFsTop.readFileSync('src/pages/settings/settings.vue', 'utf8');
  assert.ok(!settingsVue.includes('云端代理'), '设置页不应再出现云端代理文案');
  assert.ok(!settingsVue.includes('v-model="proxyToken"') && !settingsVue.includes('onProxyChange'));
  assert.ok(settingsVue.includes('两种用法任选其一') && !settingsVue.includes('三种用法'));
});
check('登录过期提示 / 邮箱预填 / 我的页账号与同步位置', () => {
  const syncSrc2 = nodeFsTop.readFileSync('src/services/sync.js', 'utf8');
  assert.ok(syncSrc2.includes("LAST_EMAIL_KEY = 'med_last_login_email_v1'"));
  assert.ok(syncSrc2.includes('function markSessionExpired') && syncSrc2.includes("uni.$emit('med-session-expired'"));
  assert.ok(syncSrc2.includes('sessionExpired: !!state.sessionExpired') && syncSrc2.includes('lastEmail: state.lastEmail || readLastEmail()'));
  const appSrc = nodeFsTop.readFileSync('src/App.vue', 'utf8');
  assert.ok(appSrc.includes("uni.$on('med-session-expired'") && appSrc.includes('showSessionExpired'));
  assert.ok(appSrc.includes('登录已过期') && appSrc.includes('confirmText: \'去登录\''));
  const settingsVue = nodeFsTop.readFileSync('src/pages/settings/settings.vue', 'utf8');
  assert.ok(settingsVue.includes('登录已过期，请重新登录') && settingsVue.includes('authState.sessionExpired'));
  assert.ok(settingsVue.includes('email.value = lastEmail') && settingsVue.includes('lastExpiredSeen'));
  const meSrc = nodeFsTop.readFileSync('src/pages/me/me.vue', 'utf8');
  assert.ok(meSrc.includes('账号与同步') && meSrc.includes('accountState.sessionExpired') && meSrc.includes('登录已过期'));
  const iStudy = meSrc.indexOf('学习记录（四端同步）');
  const iAcct = meSrc.indexOf('账号与同步');
  const iChat = meSrc.indexOf('>AI 问答<');
  assert.ok(iStudy >= 0 && iAcct > iStudy && iChat > iAcct, '「账号与同步」应位于「学习记录」与「AI 问答」之间');
  // 菜单顺序：AI 问答 → 刷题 → API 设置 → 自动更新 → 知识库；设置页不再包含自动更新，独立到 update 页
  const iApi = meSrc.indexOf('>API 设置<');
  const iUpdate = meSrc.indexOf('>自动更新<');
  const iKb = meSrc.indexOf('>知识库<');
  assert.ok(iApi >= 0 && iUpdate > iApi && iKb > iUpdate, '菜单应依次为 API 设置 → 自动更新 → 知识库');
  assert.ok(meSrc.includes("goUpdate() { uni.navigateTo({ url: '/pages/update/update' })"));
  const settingsVue2 = nodeFsTop.readFileSync('src/pages/settings/settings.vue', 'utf8');
  assert.ok(!settingsVue2.includes('桌面端更新') && !settingsVue2.includes('安卓端更新') && !settingsVue2.includes('initDesktopUpdate') && !settingsVue2.includes('initAndroidUpdate'));
  const updateVue = nodeFsTop.readFileSync('src/pages/update/update.vue', 'utf8');
  assert.ok(updateVue.includes('桌面端更新') && updateVue.includes('checkDesktopUpdate') && updateVue.includes('installDesktopUpdate'));
  assert.ok(updateVue.includes('安卓端更新') && updateVue.includes('checkAndroidUpdate') && updateVue.includes('installAndroidUpdate') && updateVue.includes('downloadAndInstall'));
  assert.ok(updateVue.includes('网页版自动保持最新'));
  const pagesJson = nodeFsTop.readFileSync('src/pages.json', 'utf8');
  assert.ok(pagesJson.includes('"pages/update/update"'));
});
check('features 为完整 AI 版（full）', () => {
  assert.equal(features.MODE, 'full');
  assert.equal(features.isOn('chat'), true);
  assert.equal(features.isOn('quizAi'), true);
  assert.equal(features.isOn('chatExport'), true);
});
check('pageImages.autoSetForPdf 稳定可复现', () => {
  const a = pageImages.autoSetForPdf('外科学 第10版.pdf', 12345);
  const b = pageImages.autoSetForPdf('外科学 第10版.pdf', 12345);
  assert.ok(a.startsWith('pdf-'));
  assert.equal(a, b);
  assert.notEqual(a, pageImages.autoSetForPdf('外科学 第10版.pdf', 12346));
});
check('cloud.js 默认网关与密钥配置', () => {
  const cfg = cloud.getCloudConfig();
  assert.equal(cfg.envId, 'med-cabin-d4ge2uvfy41e2e806');
  assert.ok(cfg.gateway.includes('api.tcloudbasegateway.com'));
  // 默认密钥由构建时环境变量 VITE_MED_CLOUDBASE_KEY 注入（仓库不存密钥）；设置里填的密钥优先
  assert.equal(typeof cloud.DEFAULT_PUBLISHABLE_KEY, 'string');
  assert.equal(cfg.apiKey, cloud.DEFAULT_PUBLISHABLE_KEY);
  assert.equal(cloud.cloudConfigured(), !!cloud.DEFAULT_PUBLISHABLE_KEY);
  cloud.setCloudConfig({ apiKey: 'pk_test' });
  assert.equal(cloud.getCloudConfig().apiKey, 'pk_test');
  assert.equal(cloud.cloudConfigured(), true);
  assert.equal(cloud.storageObjectUrl('pages/a/p1.jpg').endsWith('/v1/storages/object/default/pages/a/p1.jpg'), true);
  // 小程序 fileID 里的 leading default/ 是桶名前缀，网关下载路径里桶名单独成段，需要去掉
  assert.equal(cloud.fileIDToKey('cloud://env.bucket/default/pages/a/p1.jpg'), 'pages/a/p1.jpg');
  assert.equal(cloud.fileIDToKey('cloud://env.bucket/pages/a/p1.jpg'), 'pages/a/p1.jpg');
  cloud.setCloudConfig({ apiKey: '' });
  assert.equal(cloud.getCloudConfig().apiKey, cloud.DEFAULT_PUBLISHABLE_KEY);
});

// ---------- 6. 刷题 ----------
group('quiz 错题 / 收藏 / 战绩');
check('常量与知识点', () => {
  assert.equal(quiz.ROUND_SIZE, 10);
  assert.equal(quiz.QUESTION_TIMEOUT, 30);
  assert.ok(quiz.SUBJECTS.length > 0);
  assert.ok(quiz.allPoints().length > 0);
  assert.equal(quiz.randomPoints(1).length, 1);
});
check('错题本：加入 → 复习两次掌握移出', () => {
  quiz.addWrong({ subjectId: 's1', subjectName: '内科学', pointTitle: '高血压', question: 'Q1', options: ['a', 'b', 'c', 'd', 'e'], answerIndex: 0, myAnswer: 1, explanation: 'x', pointContent: 'p', source: 'textbook' });
  const list = quiz.getWrong();
  assert.equal(list.length, 1);
  const wid = list[0].id;
  const r1 = quiz.reviewWrongCorrect(wid);
  assert.equal(!!r1.mastered, false);
  const r2 = quiz.reviewWrongCorrect(wid);
  assert.equal(!!r2.mastered, true);
  assert.equal(quiz.getWrong().length, 0);
});
check('收藏：加入 / 判断 / 取消', () => {
  quiz.addFav({ subjectId: 's1', subjectName: '内科学', pointTitle: '高血压', question: 'favQ', options: ['a', 'b', 'c', 'd', 'e'], answerIndex: 0, explanation: 'x', pointContent: 'p', source: 'textbook' });
  assert.equal(quiz.isFav('favQ'), true);
  quiz.removeFav('favQ');
  assert.equal(quiz.isFav('favQ'), false);
});
check('战绩记录一局', () => {
  const before = quiz.getStats().roundsPlayed || 0;
  const s = quiz.recordRound({ correct: 8, total: 10, bestStreakInRound: 5, durationSec: 100 });
  assert.equal(s.roundsPlayed, before + 1);
  assert.ok(s.bestStreak >= 5);
});
await checkAsync('云端预生成结构化原题保留 chapterName 与空解析', async () => {
  const raw = {
    bank: 'qbank', source: 'qbank', bookId: 'qb_3c9ff7e239', docId: 'qb_3c9ff7e239',
    bookName: '内科学学习指导与习题集 第3版', shortName: '内科学', subjectName: '内科学', subjectId: 'qbank_qb_3c9ff7e239',
    pageSet: '', page: null, question: '下列疾病典型表现为限制性通气功能障碍的是',
    options: ['慢阻肺', '哮喘', '支气管炎', '弥漫性泛细支气管炎', '特发性肺纤维化'], answerIndex: 4,
    explanation: '', pointTitle: '第1章 总论', chapterName: '第1章 总论', pointContent: '', questionType: 'A1', structured: true,
  };
  const items = [1, 2, 3, 4].map((i) => Object.assign({}, raw, { id: 'qz_s_test_' + i }));
  store.write('med_quiz_prebuilt_v1', { textbook: { items: [], recent: [] }, qbank: { items: items, recent: [] } });
  try {
    const q = await quiz.askOneFromBank({}, 'qbank');
    assert.equal(q.id, 'qz_s_test_1');
    assert.equal(q.chapterName, '第1章 总论');
    assert.equal(q.pointTitle, '第1章 总论');
    assert.equal(q.explanation, '');
    assert.equal(q.prebuilt, true);
  } finally {
    store.write('med_quiz_prebuilt_v1', { textbook: { items: [], recent: [] }, qbank: { items: [], recent: [] } });
  }
});
check('章节题库：11 学科 / 22 章节 / 66 道原创题，按章节取题与随机抽题', () => {
  const outline = quiz.getChapterOutline();
  assert.equal(outline.length, 11);
  assert.equal(quiz.getLocalBankCount(), 66);
  let chapterTotal = 0;
  outline.forEach((s) => {
    assert.ok(s.subjectId && s.subjectName && Array.isArray(s.chapters) && s.chapters.length > 0);
    assert.equal(s.total, s.chapters.reduce((n, c) => n + c.count, 0));
    chapterTotal += s.chapters.length;
  });
  assert.equal(chapterTotal, 22);
  const first = outline[0];
  const ch = first.chapters[0];
  const qs = quiz.getChapterQuestions(first.subjectId, ch.id);
  assert.equal(qs.length, ch.count);
  assert.ok(qs.every((q) => q.subjectId === first.subjectId && q.subjectName === first.subjectName && q.chapterId === ch.id && q.chapterName === ch.name && q.source === 'qbank_local'));
  assert.ok(qs[0].id && qs[0].question && Array.isArray(qs[0].options) && qs[0].options.length >= 2 && typeof qs[0].answerIndex === 'number' && qs[0].explanation);
  const picked = quiz.randomChapterQuestions(first.subjectId, ch.id, 2);
  assert.equal(picked.length, Math.min(2, ch.count));
  assert.equal(new Set(picked.map((q) => q.question)).size, picked.length);
  assert.equal(quiz.getChapterQuestions('__none__', '__none__').length, 0);
  assert.equal(quiz.randomChapterQuestions('__none__', '__none__', 5).length, 0);
});
await checkAsync('全局搜索：要点 / 病例 / 实验 / 技能 / 我的资料库分组命中与数量限制', async () => {
  const globalSearch = (await import('../src/core/utils/global-search.js')).default;
  const empty = globalSearch.searchAll('   ');
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.points, []);
  assert.deepEqual(empty.cases, []);
  assert.deepEqual(empty.experiments, []);
  assert.deepEqual(empty.skills, []);
  assert.deepEqual(empty.docs, []);
  assert.deepEqual(globalSearch.tokensOf('肺炎， 链球菌 肺炎'), ['肺炎', '链球菌']);
  const pneu = globalSearch.searchAll('肺炎');
  assert.ok(pneu.points.length > 0 && pneu.cases.length > 0);
  assert.equal(pneu.total, pneu.points.length + pneu.cases.length + pneu.experiments.length + pneu.skills.length + pneu.docs.length);
  const pt = pneu.points[0];
  assert.ok(pt.subjectId && pt.subjectName && pt.no >= 1 && pt.title && pt.snippet);
  const cs = pneu.cases[0];
  assert.ok(cs.id && cs.title && cs.summary);
  const pcr = globalSearch.searchAll('PCR');
  assert.ok(pcr.experiments.length > 0 && pcr.skills.length > 0);
  assert.ok(pcr.experiments[0].id && pcr.experiments[0].title && pcr.experiments[0].summary);
  assert.ok(pcr.skills[0].id && pcr.skills[0].title && pcr.skills[0].summary);
  const cpr = globalSearch.searchAll('心肺复苏');
  assert.ok(cpr.skills.length > 0);
  const limited = globalSearch.searchAll('肺炎', { pointsLimit: 1, casesLimit: 1, expLimit: 1, skillsLimit: 1, docsLimit: 1 });
  assert.ok(limited.points.length <= 1 && limited.cases.length <= 1 && limited.experiments.length <= 1 && limited.skills.length <= 1 && limited.docs.length <= 1);
  assert.equal(limited.total, limited.points.length + limited.cases.length + limited.experiments.length + limited.skills.length + limited.docs.length);

  const docId = 'doc_global_search_test';
  store.addDoc({ id: docId, name: '全局搜索测试资料.pdf', ext: 'pdf', kind: 'pdf', size: 100, path: '', createdAt: Date.now(), status: 'ready', charCount: 20, chunkCount: 1 });
  store.saveChunks(docId, [{ index: 0, page: 12, text: '肺炎链球菌是社区获得性肺炎最常见的病原体。' }]);
  try {
    const withDoc = globalSearch.searchAll('肺炎链球菌');
    assert.ok(withDoc.docs.length > 0);
    const hit = withDoc.docs.find((d) => d.id === docId);
    assert.ok(hit, '应命中我的资料库片段');
    assert.equal(hit.name, '全局搜索测试资料.pdf');
    assert.equal(hit.page, '第 12 页');
    assert.ok(hit.snippet.includes('肺炎链球菌'));
    assert.equal(hit.kind, 'chunk');
    const titleHit = globalSearch.searchAll('全局搜索测试资料');
    assert.ok(titleHit.docs.some((d) => d.id === docId && d.kind === 'title'));
  } finally {
    store.removeDoc(docId);
  }
});
await checkAsync('章节题库 / 全局搜索页面与入口接线', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const pages = JSON.parse(read('pages.json')).pages.map((p) => p.path);
  assert.ok(pages.includes('pages/quiz-bank/quiz-bank'));
  assert.ok(pages.includes('pages/search/search'));
  const quizSrc = read('pages/quiz/quiz.vue');
  assert.ok(quizSrc.includes("import { onLoad, onShow } from '@dcloudio/uni-app'"));
  assert.ok(quizSrc.includes("opts.source === 'chapter' && opts.chapterId") && quizSrc.includes('startChapterRound'));
  assert.ok(quizSrc.includes('quiz.randomChapterQuestions(chapterSubjectId.value, chapterId.value, 50)'));
  assert.ok(quizSrc.includes("source.value === 'chapter'") && quizSrc.includes('goChapterBank'));
  assert.ok(quizSrc.includes("chapterName: q.chapterName || ''"));
  assert.ok(quizSrc.includes('question.chapterName') && quizSrc.includes('w.chapterName || w.pointTitle'));
  assert.ok(quizSrc.includes('原书未提供解析，正确答案已在上方标出。') && quizSrc.includes('explain-empty'));
  assert.ok(quizSrc.includes("studyActivity.record('quiz', { correct: isCorrect })") && quizSrc.includes("studyActivity.record('quizRound')"));
  const bankSrc = read('pages/quiz-bank/quiz-bank.vue');
  assert.ok(bankSrc.includes('quiz.getChapterOutline()') && bankSrc.includes('source=chapter'));
  const kbSrc = read('pages/kb/kb.vue');
  assert.ok(kbSrc.includes('openSearch') && kbSrc.includes('/pages/search/search') && kbSrc.includes('搜索要点、病例、实验、技能或资料'));
  const searchSrc = read('pages/search/search.vue');
  assert.ok(searchSrc.includes('globalSearch.searchAll') && searchSrc.includes("HISTORY_KEY = 'med_subject_search_history_v1'"));
  for (const label of ['核心要点', '临床思维病例', '生物实验', '技能自测', '我的资料库']) {
    assert.ok(searchSrc.includes(label), '全局搜索页缺少分组：' + label);
  }
  const portSrc = fs.readFileSync(path.join(root, '..', 'scripts', 'port-core.mjs'), 'utf8');
  for (const name of ["'library-search.js'", "'global-search.js'", "'quiz-bank.js'", "'cases.js'", "'skills.js'"]) {
    assert.ok(portSrc.includes(name), 'port-core 未登记：' + name);
  }
});

// ---------- 7. 文献速递纯函数 ----------
group('literature 筛选 / 翻译解析 / 指标合并');
check('filterPapers 分区与 IF 过滤', () => {
  const list = [
    { pmid: '1', metricsStatus: 'ok', cas: 1, impactFactor: 12.5 },
    { pmid: '2', metricsStatus: 'ok', cas: 3, impactFactor: 3.2 },
    { pmid: '3', metricsStatus: 'not_found', cas: 0, impactFactor: null },
    { pmid: '4', metricsStatus: 'loading' },
  ];
  assert.equal(literature.filterPapers(list, { cas: '1', ifMin: '5' }).length, 1);
  assert.equal(literature.filterPapers(list, { cas: '3', ifMin: 'all' }).length, 1);
  assert.equal(literature.filterPapers(list, { cas: 'none', ifMin: 'all' }).length, 1);
  assert.equal(literature.filterPapers(list, { cas: 'all', ifMin: 'all' }).length, 4);
});
check('parseTranslationResponse 解析翻译', () => {
  const list = [{ pmid: '12345', title: 'A title' }, { pmid: '67890', title: 'B title' }];
  const out = literature.parseTranslationResponse('{"translations":[{"pmid":"12345","zh":"一个标题"},{"pmid":"67890","zh":"另一个标题"}]}', list);
  assert.equal(out['12345'], '一个标题');
  assert.equal(out['67890'], '另一个标题');
});
check('mergeRankResults 合并期刊指标并生成标签', () => {
  const papers = [{ pmid: '1', journal: 'Nature' }, { pmid: '2', journal: 'Unknown J' }];
  const out = literature.mergeRankResults(papers, [{ journal: 'Nature', ok: true, found: true, cas: 1, casText: '1区', casTop: true, impactFactor: 50.5, ifText: '50.5' }]);
  assert.equal(out[0].metricsStatus, 'ok');
  assert.ok(out[0].casLabel.includes('1区'));
  assert.equal(out[0].ifLabel, 'IF 50.5');
  assert.equal(out[1].metricsStatus, 'missing');
});
check('hydratePaper 兼容旧缓存', () => {
  const p = literature.hydratePaper({ pmid: '9', title: 'T' });
  assert.equal(p.metricsStatus, 'loading');
  assert.equal(p.casLabel, '分区查询中…');
});

// ---------- 8. 资料库导入链路（services/library）----------
group('services/library 导入 / 删除资料');
const library = await import('../src/services/library.js');
let importedDoc = null;
await checkAsync('importFile 导入 txt → 解析 → 存片段 → 可检索', async () => {
  importedDoc = await library.importFile({ name: 'sample-note.txt', bytes: sampleBytes });
  assert.equal(importedDoc.status, 'ready');
  assert.ok(importedDoc.chunkCount >= 1, 'chunkCount=' + importedDoc.chunkCount);
  assert.equal(store.getDoc(importedDoc.id).name, 'sample-note.txt');
  assert.equal(store.getChunks(importedDoc.id).length, importedDoc.chunkCount);
  const chunks = store.getChunksForDocs([importedDoc.id]).map((c, i) => Object.assign({}, c, { docId: importedDoc.id, docName: importedDoc.name }));
  const ranked = retriever.rank('高血压的分级标准', chunks, { topK: 2 });
  assert.ok(ranked.length >= 1);
  assert.ok(ranked[0].chunk.text.includes('高血压'));
  assert.ok(library.usageText().startsWith('资料 '));
});
await checkAsync('空文件被拒绝', async () => {
  let errMsg = '';
  try { await library.importFile({ name: 'empty.txt', bytes: new Uint8Array(0) }); } catch (e) { errMsg = e.message; }
  assert.ok(errMsg.includes('为空'), 'errMsg=' + errMsg);
});
await checkAsync('removeDoc 删除资料与片段', async () => {
  assert.ok(importedDoc && importedDoc.id);
  library.removeDoc(importedDoc.id);
  assert.equal(store.getDoc(importedDoc.id), null);
  assert.equal(store.getChunks(importedDoc.id).length, 0);
});

// ---------- 9. APP 环境适配：AI 服务商 / 报错翻译 / 文献缓存 ----------
group('platform/app-env 与 services/literature');
const appEnv = await import('../src/platform/app-env.js');
const litSvc = await import('../src/services/literature.js');
check('appProviders 过滤掉仅小程序可用的成长计划', () => {
  const ids = appEnv.appProviders([{ id: 'cloudbase' }, { id: 'ark' }, { id: 'deepseek' }]).map((p) => p.id);
  assert.deepEqual(ids, ['ark', 'deepseek']);
  assert.equal(appEnv.hasWechatCloudAI(), false);
});
check('normalizeAppSettings 迁移旧配置：关闭并清理已下线的云端代理', () => {
  store.saveSettings({ provider: 'cloudbase', model: 'deepseek-v4.1-flash', cloudProxy: true, proxyToken: '' });
  assert.equal(appEnv.normalizeAppSettings(), true);
  const s = store.getSettings();
  assert.equal(s.provider, 'ark');
  assert.equal(s.model, 'doubao-seed-evolving');
  assert.equal(s.cloudProxy, false);
  assert.equal(appEnv.normalizeAppSettings(), false); // 幂等
  // 云端代理已下线：旧版带口令的配置也强制清零
  store.saveSettings({ provider: 'ark', model: 'doubao-seed-evolving', cloudProxy: true, proxyToken: 'pw-1' });
  assert.equal(appEnv.normalizeAppSettings(), true);
  assert.equal(store.getSettings().cloudProxy, false);
  assert.equal(store.getSettings().proxyToken, '');
  assert.equal(appEnv.normalizeAppSettings(), false);
});
check('friendlyAiError 把下线代理 / 云端免费通道报错翻成 APP 能照做的提示', () => {
  const a = query.friendlyAiError(new Error('当前微信基础库不支持云开发 AI，请升级微信版本或切换到其他服务商'));
  assert.ok(a.includes('AI 模型设置') && a.includes('成长计划'), a);
  const b = query.friendlyAiError(new Error('请先在「我的 → AI 模型设置」中填写 API Key'));
  assert.ok(b.includes('API Key'), b);
  const c = query.friendlyAiError(new Error('云函数调用失败：xxx'));
  assert.ok(c.includes('云端免费通道'), c);
  const p = query.friendlyAiError(new Error('代理口令不正确或未填写：请到「我的 → 设置 → AI 模型设置 → 代理口令」检查'));
  assert.ok(p.includes('云端代理功能已下线'), p);
  assert.equal(query.friendlyAiError(new Error('其他错误')), '其他错误');
});
await checkAsync('llm 云端代理已下线：旧 cloudProxy 配置被忽略，自备 Key 走直连、无 Key 本地拒绝', async () => {
  const llm = (await import('../src/core/utils/llm.js')).default;
  const calls = [];
  const origCloud = wx.cloud && wx.cloud.callFunction;
  const origReq = wx.request;
  wx.cloud = wx.cloud || {};
  wx.cloud.callFunction = (opts) => {
    calls.push(opts.data);
    opts.success({ result: { ok: true, content: 'should-not-call' } });
  };
  let reqs = 0;
  wx.request = (opts) => {
    reqs++;
    opts.success({ statusCode: 200, data: { choices: [{ message: { content: 'ok-direct' } }], model: opts.data.model } });
  };
  try {
    const base = { provider: 'ark', model: 'doubao-seed-evolving', apiKey: '', cloudProxy: true, proxyToken: 'pw-1' };
    assert.equal(llm.canVision(base), false);
    await assert.rejects(() => llm.chat({ settings: base, messages: [{ role: 'user', content: 'hi' }] }), /API Key/);
    assert.equal(calls.length, 0, '旧 cloudProxy 不应再调用 medAi 代理');
    assert.equal(reqs, 0);
    const res = await llm.chat({ settings: Object.assign({}, base, { apiKey: 'sk-direct' }), messages: [{ role: 'user', content: 'hi' }], maxTokens: 120 });
    assert.equal(res.content, 'ok-direct');
    assert.equal(reqs, 1, '应直连服务商');
    assert.equal(calls.length, 0);
  } finally {
    if (origCloud) wx.cloud.callFunction = origCloud; else delete wx.cloud.callFunction;
    wx.request = origReq;
  }
});
const llmCore = (await import('../src/core/utils/llm.js')).default;
check('llm 游客模式智谱免费模型判定与 hasApiKey / canVision', () => {
  // 非 zhipu / 非免费模型 / 已填自己的 Key 都不走游客免费通道
  assert.equal(llmCore.isGuestFreeModel({ provider: 'zhipu', model: 'glm-4.7-flash' }), true);
  assert.equal(llmCore.isGuestFreeModel({ provider: 'zhipu', model: 'glm-4.6v-flash' }), true);
  assert.equal(llmCore.isGuestFreeModel({ provider: 'zhipu' }), true); // 默认模型 glm-4.7-flash
  assert.equal(llmCore.isGuestFreeModel({ provider: 'zhipu', model: 'glm-4-plus' }), false);
  assert.equal(llmCore.isGuestFreeModel({ provider: 'ark', model: 'glm-4.7-flash' }), false);
  assert.equal(llmCore.isGuestFreeActive({ provider: 'zhipu', model: 'glm-4.7-flash', apiKey: '' }), true);
  assert.equal(llmCore.isGuestFreeActive({ provider: 'zhipu', model: 'glm-4.7-flash', apiKey: 'sk-user' }), false);
  assert.equal(llmCore.isGuestFreeActive({ provider: 'zhipu', model: 'glm-4-plus', apiKey: '' }), false);
  assert.equal(llmCore.isGuestFreeActive({ provider: 'ark', model: 'doubao-seed-evolving', apiKey: '' }), false);
  // 游客模式选智谱免费模型且没填 Key：视为已配置，允许问答 / 图片识字（视觉模型同属免费通道）
  assert.equal(query.hasApiKey({ provider: 'zhipu', model: 'glm-4.7-flash', apiKey: '' }), true);
  assert.equal(query.hasApiKey({ provider: 'zhipu', model: 'glm-4.7-flash', apiKey: 'sk-x' }), true);
  assert.equal(query.hasApiKey({ provider: 'zhipu', model: 'glm-4-plus', apiKey: '' }), false);
  assert.equal(llmCore.canVision({ provider: 'zhipu', model: 'glm-4.7-flash', apiKey: '' }), true);
});
await checkAsync('llm 游客免费通道：调用 medAi guestFree，不传任何 Key / 口令', async () => {
  const calls = [];
  const orig = wx.cloud && wx.cloud.callFunction;
  wx.cloud = wx.cloud || {};
  let nextResult = { ok: true, content: 'ok-guest', model: 'glm-4.7-flash', engine: '智谱 GLM（游客免费通道）' };
  wx.cloud.callFunction = (opts) => {
    calls.push(opts.data);
    opts.success({ result: nextResult });
  };
  try {
    const settings = { provider: 'zhipu', model: 'glm-4.7-flash', apiKey: '', cloudProxy: false };
    const res = await llmCore.chat({ settings, messages: [{ role: 'user', content: 'hi' }], maxTokens: 120 });
    assert.equal(res.content, 'ok-guest');
    assert.ok(res.engine.includes('游客免费通道'));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].action, 'chat');
    assert.equal(calls[0].provider, 'zhipu');
    assert.equal(calls[0].model, 'glm-4.7-flash');
    assert.equal(calls[0].guestFree, true);
    assert.ok(!('proxyToken' in calls[0]), '游客免费通道请求不应携带代理口令');
    assert.ok(!('apiKey' in calls[0]), '游客免费通道请求不应携带任何 API Key');
    // 填入自己的 Key 时优先直连（不走游客通道）
    let directUrl = '';
    const origReq = wx.request;
    wx.request = (o) => { directUrl = o.url; o.success({ statusCode: 200, data: { choices: [{ message: { content: 'ok-direct' } }], model: 'glm-4.7-flash' } }); };
    try {
      const res2 = await llmCore.chat({ settings: { provider: 'zhipu', model: 'glm-4.7-flash', apiKey: 'sk-user' }, messages: [{ role: 'user', content: 'hi' }] });
      assert.equal(res2.content, 'ok-direct');
      assert.ok(directUrl.includes('open.bigmodel.cn'));
      assert.equal(calls.length, 1, '填自己的 Key 不应调用云端免费通道');
    } finally {
      wx.request = origReq;
    }
    // 云端未配置智谱 Key / 限流时返回可读提示
    nextResult = { ok: false, code: 'GUEST_FREE_KEY_MISSING', error: '游客免费通道暂不可用：云端尚未配置智谱 API Key，请稍后在「设置 → AI 模型设置」填写自己的 API Key' };
    let msg = '';
    try { await llmCore.chat({ settings, messages: [{ role: 'user', content: 'hi' }] }); } catch (e) { msg = e.message; }
    assert.ok(msg.includes('免费通道') && msg.includes('API Key'), msg);
    assert.ok(query.friendlyAiError(new Error(msg)).includes('免费通道'));
  } finally {
    if (orig) wx.cloud.callFunction = orig; else delete wx.cloud.callFunction;
  }
});
await checkAsync('llm 直接调用：智谱 json:true 时带 response_format json_object', async () => {
  let captured = null;
  const orig = wx.request;
  wx.request = (o) => { captured = o.data; o.success({ statusCode: 200, data: { choices: [{ message: { content: '{"answer":"ok"}' } }], model: 'glm-4.7-flash' } }); };
  try {
    await llmCore.chat({ settings: { provider: 'zhipu', model: 'glm-4.7-flash', apiKey: 'sk-direct-test' }, messages: [{ role: 'user', content: 'hi' }], json: true });
    assert.ok(captured && captured.response_format && captured.response_format.type === 'json_object', JSON.stringify(captured));
    assert.equal(captured.model, 'glm-4.7-flash');
  } finally {
    wx.request = orig;
  }
});
check('literature 服务：检索缓存 / 中文标题缓存 / 自动刷新判定 / 翻译开关', () => {
  litSvc.saveZhCache({ '111': '高血压新指南' });
  assert.equal(litSvc.loadZhCache()['111'], '高血压新指南');
  litSvc.saveCache({ list: [{ pmid: '111', title: 'T', journal: 'J', metricsStatus: 'ok', casLabel: '1区', ifLabel: 'IF 10' }], keyword: 'hypertension', days: 30, casFilter: 'all', ifMinFilter: 'all', updatedAt: '10:00' });
  const c = litSvc.loadCache();
  assert.equal(c.keyword, 'hypertension');
  assert.equal(c.list.length, 1);
  assert.equal(c.list[0].metricsStatus, 'ok');
  assert.equal(litSvc.needsAutoRefresh(c), false); // 刚保存，不用自动刷新
  assert.equal(litSvc.needsAutoRefresh(Object.assign({}, c, { lastFetchedAt: Date.now() - 25 * 3600 * 1000 })), true);
  assert.equal(litSvc.needsAutoRefresh(Object.assign({}, c, { list: [{ pmid: '1', metricsStatus: 'loading' }] })), true);
  assert.equal(litSvc.needsAutoRefresh(null), false);
  assert.equal(litSvc.canTranslate({ apiKey: '' }), false);
  assert.equal(litSvc.canTranslate({ apiKey: 'sk-x' }), true);
  assert.equal(litSvc.canTranslate({ apiKey: '', cloudProxy: true }), false);
  assert.equal(litSvc.canTranslate({ apiKey: '', cloudProxy: true, proxyToken: 'pw-1' }), false);
});
await checkAsync('literature 服务：中文关键词自动转英文检索式（避免 PubMed 忽略中文返回无关文献）', async () => {
  const en = await litSvc.resolveSearchQuery('diabetes', {});
  assert.equal(en.query, 'diabetes');
  assert.equal(en.translated, false);
  assert.equal(litSvc.queryNoteOf(en), '');
  const cn = await litSvc.resolveSearchQuery('糖尿病', {});
  assert.equal(cn.translated, true);
  assert.equal(cn.via, 'dict');
  assert.ok(cn.query.indexOf('diabetes') >= 0 && cn.query.indexOf('[Title/Abstract]') >= 0, cn.query);
  assert.ok(litSvc.queryNoteOf(cn).includes('医学词典'), litSvc.queryNoteOf(cn));
  const dka = await litSvc.resolveSearchQuery('糖尿病酮症酸中毒怎么治疗', {});
  assert.ok(dka.query.indexOf('"diabetic ketoacidosis"[Title/Abstract]') >= 0, dka.query);
  assert.ok(dka.query.indexOf('diabetes mellitus') < 0 && dka.query.indexOf('diabetes[') < 0, dka.query);
  const obesity = await litSvc.resolveSearchQuery('肥胖', { provider: 'ark', apiKey: '' });
  assert.equal(obesity.via, 'dict');
  assert.ok(obesity.query.indexOf('obesity[Title/Abstract]') >= 0, obesity.query);
  const gut = await litSvc.resolveSearchQuery('肠道菌群', { provider: 'ark', apiKey: '' });
  assert.equal(gut.via, 'dict');
  assert.ok(gut.query.indexOf('"gut microbiome"[Title/Abstract]') >= 0 && gut.query.indexOf('"gut microbiota"[Title/Abstract]') >= 0, gut.query);
  const tumor = await litSvc.resolveSearchQuery('肿瘤', { provider: 'ark', apiKey: '' });
  assert.equal(tumor.via, 'dict');
  assert.ok(tumor.query.indexOf('neoplasm[Title/Abstract]') >= 0 || tumor.query.indexOf('cancer[Title/Abstract]') >= 0, tumor.query);
  const mixed = await litSvc.resolveSearchQuery('hypertension 高血压', {});
  assert.equal(mixed.query, 'hypertension');
  const pubmedCore = (await import('../src/core/utils/pubmed.js')).default;
  const singleQ = pubmedCore.buildQueryInfo(obesity.query, 30);
  assert.equal(singleQ.mode, 'advanced');
  assert.ok(singleQ.query.indexOf('[Title/Abstract][Title/Abstract]') < 0, singleQ.query);
  assert.ok(singleQ.query.indexOf('[PDAT]') >= 0, singleQ.query);
  await assert.rejects(() => litSvc.resolveSearchQuery('酮症酸中毒', { apiKey: '' }), /不收录中文关键词/);
  const llm = (await import('../src/core/utils/llm.js')).default;
  const orig = llm.chat;
  llm.chat = async () => ({ content: '```json\n{"terms":["diabetic ketoacidosis","ketoacidosis"]}\n```' });
  try {
    const ai = await litSvc.resolveSearchQuery('酮症酸中毒', { apiKey: 'sk-test' });
    assert.equal(ai.via, 'ai');
    assert.equal(ai.translated, true);
    assert.ok(ai.query.indexOf('"diabetic ketoacidosis"[Title/Abstract]') >= 0 && ai.query.indexOf(' OR ') >= 0, ai.query);
  } finally { llm.chat = orig; }
});

// ---------- 10b. 问答反馈与 AI 自我优化 ----------
group('feedback 问答反馈与 AI 自我优化');
const feedback = (await import('../src/core/utils/feedback.js')).default;
check('feedback：记录 AI 反馈并在相似问题注入纠正记忆', () => {
  feedback.clearFeedback();
  const r = feedback.addFeedback({ target: 'ai', useful: false, qaId: 'qa_1', question: '糖尿病酮症酸中毒的处理原则是什么？', answer: '补液…', note: '还需要小剂量胰岛素静脉滴注，并注意补钾。' });
  assert.ok(r.id);
  assert.equal(feedback.listFeedback().length, 1);
  assert.equal(feedback.relevantFeedback('糖尿病酮症酸中毒如何处理？').length, 1);
  const g = feedback.buildGuidance('糖尿病酮症酸中毒的处理原则');
  assert.ok(g.includes('小剂量胰岛素') && g.includes('反馈'), g);
  assert.equal(feedback.buildGuidance('急性阑尾炎的典型表现'), '');
  feedback.addFeedback({ target: 'ai', useful: false, qaId: 'qa_2', question: '高血压的分级标准是什么？', note: '1 级收缩压 ≥140 mmHg' });
  assert.equal(feedback.relevantFeedback('急性阑尾炎的典型表现').length, 0);
  const g2 = feedback.buildGuidance('高血压如何分级');
  assert.ok(g2.includes('140 mmHg'), g2);
  const up = feedback.updateFeedback(r.id, { note: '更新后的纠正' });
  assert.equal(up.note, '更新后的纠正');
  assert.equal(feedback.forQa('qa_1').ai.id, r.id);
  feedback.clearFeedback();
  assert.equal(feedback.listFeedback().length, 0);
});
check('qa.buildMessages 在系统提示词中注入用户反馈纠正记忆', () => {
  const ranked = [{ chunk: { docId: 'd', docName: '内科学 第10版', index: 0, page: 774, text: '糖尿病酮症酸中毒治疗包括补液、胰岛素、纠正电解质和酸碱失衡。' }, score: 1 }];
  const plain = qa.buildMessages('糖尿病酮症酸中毒处理', ranked, { mode: 'brief' });
  assert.ok(!plain[0].content.includes('用户反馈纠正记忆'));
  const guided = qa.buildMessages('糖尿病酮症酸中毒处理', ranked, { mode: 'brief', feedbackGuidance: '- 关于「糖尿病酮症酸中毒」：用户补充/纠正：注意补钾。' });
  assert.ok(guided[0].content.includes('用户反馈纠正记忆') && guided[0].content.includes('注意补钾'));
  assert.ok(guided[1].content.includes('糖尿病酮症酸中毒治疗包括补液'));
});
await checkAsync('services/feedback.submitAuthorFeedback 通过 medImport feedback action 提交（不含 Key/口令）', async () => {
  const svc = await import('../src/services/feedback.js');
  const orig = uni.request;
  const prevCfg = cloud.getCloudConfig();
  cloud.setCloudConfig({ apiKey: 'pk_test_feedback' });
  let seen = null;
  uni.request = (opts) => { seen = opts; opts.success({ statusCode: 200, data: { ok: true, action: 'feedback', id: 'fb_test_1' } }); };
  try {
    const r = await svc.submitAuthorFeedback({ id: 'fb_test_1', target: 'author', question: 'Q', answer: 'A', note: '回答有误', model: 'doubao', engine: '火山方舟' });
    assert.equal(r.ok, true);
    assert.equal(seen.url.endsWith('/v1/functions/medImport'), true);
    assert.equal(seen.data.action, 'feedback');
    assert.equal(seen.data.note, '回答有误');
    assert.equal('apiKey' in seen.data, false);
    assert.equal('proxyToken' in seen.data, false);
  } finally {
    uni.request = orig;
    cloud.setCloudConfig({ apiKey: prevCfg.apiKey === cloud.DEFAULT_PUBLISHABLE_KEY ? '' : prevCfg.apiKey });
  }
});

// ---------- 10. 实验模块（core/data/experiments、sop-templates、utils/schedule 移植） ----------
group('实验（schedule / experiments / sop-templates）与底部四模块');
const schedule = (await import('../src/core/utils/schedule.js')).default;
const SOP = (await import('../src/core/data/sop-templates.js')).default;
const expData = (await import('../src/core/data/experiments.js')).default;
check('内置实验与流程模板已移植', () => {
  assert.ok(expData.EXPERIMENTS.length >= 10, 'experiments=' + expData.EXPERIMENTS.length);
  assert.ok(SOP.SOP_TEMPLATES.length >= 13, 'templates=' + SOP.SOP_TEMPLATES.length);
  assert.equal(expData.CATEGORIES[0], '全部');
  assert.ok(expData.getExperiment(expData.EXPERIMENTS[0].id));
});
check('insertFlow → 开始计时 → 完成自动下一步 → removeFlow', () => {
  const day = '2026-12-31';
  schedule.clearDay(day);
  schedule.clearTimer();
  const tpl = SOP.SOP_TEMPLATES[0];
  const ins = schedule.insertFlow({ date: day, startAt: '09:00', flowId: tpl.id, flowTitle: tpl.title, steps: tpl.steps });
  assert.equal(ins.ok, true);
  assert.equal(ins.items.length, tpl.steps.length);
  const items = schedule.listDayView(day);
  assert.equal(items.length, tpl.steps.length);
  assert.equal(items[0].status, 'pending');
  assert.ok(items[0].updatedAt > 0, 'insertFlow 应写入 updatedAt');
  const started = schedule.saveTimer({ date: day, itemId: items[0].id, flowKey: items[0].flowKey, stepIndex: 0, name: items[0].name, flowTitle: items[0].flowTitle, seconds: items[0].seconds, remainingSec: items[0].seconds, running: true, dueAt: Date.now() + items[0].seconds * 1000 });
  assert.equal(started.ok, true);
  schedule.updateItem(day, items[0].id, { status: 'running' });
  const startedItem = schedule.listDay(day)[0];
  assert.ok(startedItem.updatedAt > 0, 'updateItem 应刷新 updatedAt');
  assert.equal(startedItem.status, 'running');
  const done = schedule.completeStep(day, items[0].id);
  assert.equal(done.ok, true);
  assert.ok(done.next, '应自动开始下一步计时');
  assert.equal(schedule.getTimer().itemId, items[1].id);
  const rm = schedule.removeFlow(day, items[0].flowKey);
  assert.equal(rm.ok, true);
  assert.equal(schedule.listDay(day).length, 0);
  schedule.clearTimer();
});
check('自定义流程卡片保存 / 读取 / 删除', () => {
  const r = schedule.saveCustomTemplate({ id: 'sop_test_custom', title: '测试卡片', category: '自定义', summary: 's', steps: [{ name: '一步', detail: '', minutes: 2 }] });
  assert.equal(r.ok, true);
  const found = schedule.getTemplate('sop_test_custom');
  assert.ok(found && found.custom);
  assert.ok(found.updatedAt > 0, '自定义流程卡片应写入 updatedAt');
  schedule.deleteCustomTemplate('sop_test_custom');
  assert.equal(schedule.getTemplate('sop_test_custom'), null);
});
check('日程设置 setSettings 刷新 updatedAt，读取保留布尔默认值', () => {
  wx.removeStorageSync('med_schedule_settings_v1');
  const before = schedule.getSettings();
  assert.equal(before.remind, true);
  const r = schedule.setSettings({ remind: false, vibrate: false });
  assert.equal(r.ok, true);
  const saved = schedule.getSettings();
  assert.equal(saved.remind, false);
  assert.equal(saved.vibrate, false);
  assert.equal(saved.autoNext, true);
  assert.ok(saved.updatedAt > 0, 'setSettings 应写入 updatedAt');
  wx.removeStorageSync('med_schedule_settings_v1');
});
await checkAsync('底部 tabBar 为四模块（知识库/实验/文献速递/我的）且图标齐全', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const pages = JSON.parse(fs.readFileSync(path.join(root, 'pages.json'), 'utf8'));
  const list = pages.tabBar.list;
  assert.deepEqual(list.map((t) => t.text), ['知识库', '实验', '文献速递', '我的']);
  assert.deepEqual(list.map((t) => t.pagePath), ['pages/kb/kb', 'pages/exp/exp', 'pages/lit/lit', 'pages/me/me']);
  for (const t of list) {
    assert.ok(fs.existsSync(path.join(root, t.iconPath)), '缺少图标 ' + t.iconPath);
    assert.ok(fs.existsSync(path.join(root, t.selectedIconPath)), '缺少选中图标 ' + t.selectedIconPath);
  }
  // chat / quiz 变成普通页面，仍需在 pages 中注册
  const paths = pages.pages.map((p) => p.path);
  assert.ok(paths.includes('pages/chat/chat') && paths.includes('pages/quiz/quiz'));
  assert.ok(paths.includes('pages/exp-detail/exp-detail') && paths.includes('pages/schedule-add/schedule-add'));
  assert.equal(paths[0], 'pages/kb/kb');
  // 所有页面标题统一为「MED小屋」，窗口/浏览器标签/顶部标题不随模块切换变化
  for (const p of pages.pages) {
    assert.equal(p.style && p.style.navigationBarTitleText, 'MED小屋', p.path + ' 的 navigationBarTitleText 应为 MED小屋');
  }
  assert.equal(pages.globalStyle.navigationBarTitleText, 'MED小屋');
});

// ---------- 11. 桌面端自动更新（desktop/updater.cjs） ----------
group('桌面端自动更新（desktop/updater.cjs）');
const updater = (await import('../desktop/updater.cjs')).default;
const nodeFs = await import('node:fs');
const nodeOs = await import('node:os');
const nodePath = await import('node:path');
const nodeHttp = await import('node:http');
const { execFileSync } = await import('node:child_process');

check('版本比较与规范化', () => {
  assert.equal(updater.normalizeVersion('v0.2.0'), '0.2.0');
  assert.equal(updater.normalizeVersion('bad'), '');
  assert.equal(updater.compareVersions('0.1.3', '0.2.0'), -1);
  assert.equal(updater.compareVersions('v0.2.0', '0.2.0'), 0);
  assert.equal(updater.compareVersions('0.10.0', '0.9.9'), 1);
  assert.equal(updater.compareVersions('1.0.0', '0.99.99'), 1);
  assert.throws(() => updater.compareVersions('x', '1.0.0'));
});

check('更新清单规范化（自建 latest.json 与 GitHub Release 两种结构）', () => {
  const custom = updater.normalizeManifest({
    version: 'v0.2.0',
    url: 'https://example.com/a.zip',
    mirrorUrl: 'https://example.com/mirror.zip',
    sha256: 'A'.repeat(64),
    size: 123,
    notes: '更新说明',
  });
  assert.equal(custom.version, '0.2.0');
  assert.deepEqual(custom.urls, ['https://example.com/a.zip', 'https://example.com/mirror.zip']);
  assert.equal(custom.sha256, 'a'.repeat(64));
  assert.equal(custom.size, 123);
  assert.equal(custom.notes, '更新说明');
  const gh = updater.normalizeManifest({
    tag_name: 'v0.3.0',
    body: 'fix',
    html_url: 'https://github.com/x/releases/tag/v0.3.0',
    assets: [
      { name: 'source.zip', browser_download_url: 'https://github.com/x/source.zip' },
      { name: 'med-cabin-desktop-win-x64-v0.3.0.zip', browser_download_url: 'https://github.com/x/desk.zip', size: 999, digest: 'sha256:' + 'b'.repeat(64) },
    ],
  });
  assert.equal(gh.version, '0.3.0');
  assert.deepEqual(gh.urls, ['https://github.com/x/desk.zip']);
  assert.equal(gh.sha256, 'b'.repeat(64));
  assert.equal(gh.size, 999);
  assert.equal(gh.htmlUrl, 'https://github.com/x/releases/tag/v0.3.0');
  assert.throws(() => updater.normalizeManifest({ tag_name: 'v0.3.0', assets: [] }), /未提供 Windows 桌面端安装包/);
  assert.throws(() => updater.normalizeManifest({ version: '0.2.0' }), /缺少下载地址/);
  assert.throws(() => updater.normalizeManifest('not json'), /合法 JSON/);
});

check('evaluateUpdate 判断是否有新版本', () => {
  const m = updater.normalizeManifest({ version: '0.2.0', url: 'https://example.com/a.zip', notes: 'n' });
  const up = updater.evaluateUpdate('0.1.3', m);
  assert.equal(up.available, true);
  assert.equal(up.current, '0.1.3');
  assert.equal(up.latest, '0.2.0');
  assert.equal(updater.evaluateUpdate('0.2.0', { version: '0.2.0', url: 'https://example.com/a.zip' }).available, false);
  assert.equal(updater.evaluateUpdate('0.3.0', { version: '0.2.0', url: 'https://example.com/a.zip' }).available, false);
});

check('manifestUrls 支持环境变量覆盖，默认 CloudBase 优先、GitHub 兜底', () => {
  assert.deepEqual(updater.manifestUrls({ MED_UPDATE_MANIFEST_URL: 'https://a/1.json, https://b/2.json' }), ['https://a/1.json', 'https://b/2.json']);
  const def = updater.manifestUrls({});
  assert.ok(def[0].includes('tcloudbaseapp.com/updates/desktop/latest.json'));
  assert.ok(def[1].includes('api.github.com/repos/Simonnary/med-cabin-app/releases/latest'));
});

check('apply 脚本为纯 ASCII 且通过环境变量传递路径', () => {
  const script = updater.buildApplyScript();
  assert.ok(/^[\x00-\x7F]*$/.test(script), 'apply 脚本必须为纯 ASCII');
  assert.ok(script.includes('$env:MED_UPDATE_PID'));
  assert.ok(script.includes('$env:MED_UPDATE_SRC'));
  assert.ok(script.includes('$env:MED_UPDATE_DST'));
  assert.ok(script.includes('$env:MED_UPDATE_EXE'));
  assert.ok(script.includes('robocopy'));
  assert.ok(script.includes('Start-Process'));
  assert.ok(!script.includes('MED小屋'), '脚本本体不应包含中文路径');
});

check('Windows 更新脚本启动命令经 cmd /c start 脱离 Electron 进程组（修复重启不生效）', () => {
  const launch = updater.buildWindowsApplyLaunch('C:\\Users\\x\\AppData\\Local\\Temp\\medcabin-apply-update-1.ps1');
  assert.equal(launch.command, 'cmd.exe');
  assert.ok(launch.args.includes('/d') && launch.args.includes('/c') && launch.args.includes('start'));
  assert.ok(launch.args.includes('""'), 'start 的第一个参数必须是空标题');
  assert.ok(launch.args.includes('/min') && launch.args.includes('powershell.exe') && launch.args.includes('-File'));
  assert.equal(launch.args[launch.args.length - 1], 'C:\\Users\\x\\AppData\\Local\\Temp\\medcabin-apply-update-1.ps1');
  const script = updater.buildApplyScript();
  assert.ok(script.includes('medcabin-update.log') && script.includes('robocopy exit') && script.includes('$rc -ge 8'));
  assert.ok(script.includes('-WorkingDirectory $dst'), 'Start-Process 应带工作目录');
});

// 本地回环 HTTP 服务器：验证 检查更新 → 下载（含 302 重定向）→ SHA-256 校验 → 解压 全链路（不访问外网）
await checkAsync('检查更新 / 下载 / SHA-256 校验 / 解压 全链路（本地 HTTP 服务器）', async () => {
  if (process.platform !== 'win32') return; // 桌面端更新仅支持 Windows（解压依赖 Expand-Archive）
  const tmpRoot = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'medcabin-updater-test-'));
  const srcDir = nodePath.join(tmpRoot, 'src');
  const packDir = nodePath.join(tmpRoot, 'pack');
  nodeFs.mkdirSync(nodePath.join(srcDir, 'resources', 'app'), { recursive: true });
  nodeFs.writeFileSync(nodePath.join(srcDir, 'MED小屋.exe'), 'fake-exe-content');
  nodeFs.writeFileSync(nodePath.join(srcDir, 'resources', 'app', 'main.js'), '// fake main');
  nodeFs.mkdirSync(packDir, { recursive: true });
  const zipPath = nodePath.join(packDir, 'desktop.zip');
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path "${srcDir}\\*" -DestinationPath "${zipPath}" -Force`], { stdio: 'pipe', windowsHide: true });
  const hash = await updater.sha256File(zipPath);
  const zipBuf = nodeFs.readFileSync(zipPath);
  let manifestJson = '';
  const server = nodeHttp.createServer((req, res) => {
    if (req.url === '/latest.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(manifestJson);
      return;
    }
    if (req.url === '/r.zip') {
      res.writeHead(302, { Location: '/pkg.zip' });
      res.end();
      return;
    }
    if (req.url === '/pkg.zip') {
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': zipBuf.length });
      res.end(zipBuf);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    manifestJson = JSON.stringify({ version: '0.2.0', url: base + '/r.zip', sha256: hash, size: zipBuf.length, notes: '测试更新' });
    const info = await updater.checkForUpdate({ currentVersion: '0.1.3', urls: [base + '/latest.json'], timeoutMs: 5000 });
    assert.equal(info.available, true);
    assert.equal(info.latest, '0.2.0');
    assert.equal(info.sha256, hash);
    let progressCalled = false;
    const prepared = await updater.prepareUpdate({
      info: info,
      tempDir: nodePath.join(tmpRoot, 'tmp'),
      installDir: nodePath.join(tmpRoot, 'install'),
      exeName: 'MED小屋.exe',
      onProgress: () => { progressCalled = true; },
      timeoutMs: 5000,
    });
    assert.equal(progressCalled, true, '下载进度回调应被调用');
    assert.ok(nodeFs.existsSync(nodePath.join(prepared.stagingDir, 'MED小屋.exe')));
    assert.ok(nodeFs.existsSync(nodePath.join(prepared.stagingDir, 'resources', 'app', 'main.js')));
    // SHA-256 不匹配必须拒绝
    const badInfo = Object.assign({}, info, { sha256: 'c'.repeat(64) });
    await assert.rejects(() => updater.prepareUpdate({
      info: badInfo, tempDir: nodePath.join(tmpRoot, 'tmp'), installDir: nodePath.join(tmpRoot, 'install'), exeName: 'MED小屋.exe', timeoutMs: 5000,
    }), /SHA-256/);
    // 没有新版本时不触发更新
    assert.equal(updater.evaluateUpdate('0.2.0', { version: '0.2.0', url: base + '/pkg.zip' }).available, false);
  } finally {
    server.close();
    try { nodeFs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  }
});

// ---------- 12. 账号云同步（sync-core 纯逻辑 + 本地墓碑/设置时间戳） ----------
group('账号云同步（游客本地 / 邮箱账号三端同步）');
const syncCore = (await import('../src/services/sync-core.js')).default;
const credCrypto = (await import('../src/services/cred-crypto.js')).default;
const syncService = (await import('../src/services/sync.js')).default;
const authMod = (await import('../src/platform/auth.js')).default;
const studySync = (await import('../src/core/utils/study-sync.js')).default;
const studyActivity = (await import('../src/core/utils/study-activity.js')).default;

check('isValidEmail 邮箱格式校验', () => {
  assert.equal(authMod.isValidEmail('student@example.com'), true);
  assert.equal(authMod.isValidEmail(' a.b+1@sub.example.cn '), true);
  assert.equal(authMod.isValidEmail(''), false);
  assert.equal(authMod.isValidEmail('abc'), false);
  assert.equal(authMod.isValidEmail('a@b'), false);
  assert.equal(authMod.isValidEmail('a b@c.com'), false);
});

check('sanitizeSettings 只保留非敏感设置，绝不包含密钥字段', () => {
  const clean = syncCore.sanitizeSettings({
    provider: 'ark', model: 'doubao-seed-evolving', apiKey: 'SECRET_KEY', proxyToken: 'PROXY', cloudProxy: true,
    baseUrl: 'https://x/v1', keys: { ark: 'SECRET_KEY' }, updatedAt: 123,
    homeModules: { textbook: true, experiments: false, literature: true },
    moduleOrder: ['literature', 'textbook', 'experiments'],
  });
  assert.equal(clean.provider, 'ark');
  assert.equal(clean.model, 'doubao-seed-evolving');
  assert.equal(clean.updatedAt, 123);
  assert.deepEqual(clean.homeModules, { textbook: true, experiments: false, literature: true });
  assert.deepEqual(clean.moduleOrder, ['literature', 'textbook', 'experiments']);
  const json = JSON.stringify(clean);
  assert.ok(!json.includes('SECRET'), '不能包含 API Key');
  assert.ok(!json.includes('PROXY'), '不能包含代理口令');
  assert.ok(!('apiKey' in clean) && !('keys' in clean) && !('proxyToken' in clean) && !('cloudProxy' in clean) && !('baseUrl' in clean));
});

check('packChunks / unpackChunks 中文片段压缩往返一致', () => {
  const chunks = [{ index: 0, page: 12, text: '高血压的分级标准：1 级 140-159 mmHg，2 级 160-179 mmHg。'.repeat(20) }];
  const packed = syncCore.packChunks(chunks);
  assert.equal(packed.gz, 1);
  assert.equal(packed.count, 1);
  assert.ok(packed.b64.length > 0);
  assert.deepEqual(syncCore.unpackChunks(packed), chunks);
  assert.deepEqual(syncCore.unpackChunks(null), []);
  assert.deepEqual(syncCore.unpackChunks({ gz: 1, b64: '!!!bad' }), []);
});

check('generatePairCode：6 位大写字母数字绑定码，排除 0/O/1/I 易混淆字符', () => {
  assert.equal(syncCore.PAIR_ALPHABET, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  assert.equal(syncCore.generatePairCode(() => 0), 'AAAAAA');
  assert.equal(syncCore.generatePairCode(() => 0.999999), '999999');
  for (let i = 0; i < 20; i++) {
    const code = syncCore.generatePairCode();
    assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
  }
  const settingsVue = nodeFsTop.readFileSync('src/pages/settings/settings.vue', 'utf8');
  assert.ok(settingsVue.includes('绑定微信小程序') && settingsVue.includes('createPairCode') && settingsVue.includes('生成小程序绑定码'));
});

check('API 配置秘密字段收集 / 哈希 / 非敏感设置仍不含密钥', () => {
  const s1 = syncCore.collectSecrets({
    provider: 'zhipu', model: 'glm-4.7-flash', apiKey: 'sk-secret-AAA', baseUrl: 'https://x/v1',
    keys: { ark: 'ark-secret-123', zhipu: '' }, cloudProxy: true, proxyToken: 'proxy-secret',
    homeModules: { textbook: false }, moduleOrder: ['experiments'], updatedAt: 123,
  }, 'es-secret-key-123');
  assert.equal(s1.provider, 'zhipu');
  assert.equal(s1.apiKey, 'sk-secret-AAA');
  assert.equal(s1.keys.zhipu, 'sk-secret-AAA');
  assert.equal(s1.keys.ark, 'ark-secret-123');
  assert.equal(s1.proxyToken, 'proxy-secret');
  assert.equal(s1.easyScholarKey, 'es-secret-key-123');
  assert.equal(s1.homeModules, undefined);
  assert.equal(s1.updatedAt, undefined);
  assert.equal(syncCore.hasSecrets(s1), true);
  assert.equal(syncCore.hasSecrets(syncCore.collectSecrets({ provider: 'ark', model: 'doubao-seed-evolving' }, '')), false);

  const h1 = syncCore.hashSecrets(s1);
  // 字段顺序 / 空值不影响哈希
  const h1b = syncCore.hashSecrets({
    easyScholarKey: 'es-secret-key-123', proxyToken: 'proxy-secret', cloudProxy: true,
    keys: { zhipu: 'sk-secret-AAA', ark: 'ark-secret-123', deepseek: '' },
    apiKey: 'sk-secret-AAA', baseUrl: 'https://x/v1', model: 'glm-4.7-flash', provider: 'zhipu',
  });
  assert.equal(h1, h1b);
  const h2 = syncCore.hashSecrets(Object.assign({}, s1, { apiKey: 'sk-secret-BBB', keys: Object.assign({}, s1.keys, { zhipu: 'sk-secret-BBB' }) }));
  assert.notEqual(h1, h2);
  assert.ok(!h1.includes('sk-secret'));

  // 普通设置同步模块仍然完全不含密钥字段
  const clean = syncCore.sanitizeSettings(Object.assign({ updatedAt: 9 }, s1));
  assert.equal(clean.apiKey, undefined);
  assert.equal(clean.keys, undefined);
  assert.equal(clean.proxyToken, undefined);
  assert.equal(clean.easyScholarKey, undefined);
  assert.equal(clean.cloudProxy, undefined);

  // 远端快照 → 本机设置补丁（完全采用远端，包含清空与切换服务商）
  const patch = syncCore.settingsPatchFromSecrets(
    { provider: 'deepseek', model: 'deepseek-chat', apiKey: 'sk-D', keys: { deepseek: 'sk-D', ark: 'ark-old' }, cloudProxy: false, proxyToken: '', baseUrl: '' },
    { provider: 'ark', model: 'doubao-seed-evolving', updatedAt: 100 },
    2000
  );
  assert.equal(patch.provider, 'deepseek');
  assert.equal(patch.model, 'deepseek-chat');
  assert.equal(patch.apiKey, 'sk-D');
  assert.deepEqual(patch.keys, { ark: 'ark-old', deepseek: 'sk-D' });
  assert.equal(patch.cloudProxy, false);
  assert.equal(patch.proxyToken, '');
  assert.equal(patch.updatedAt, 2000);
});

check('decideCredsAction：首次设置 / 自动上传 / 自动应用 / 锁定 / 清空 / 重设', () => {
  const localA = { provider: 'ark', model: 'doubao-seed-evolving', apiKey: 'sk-AAAA', keys: { ark: 'sk-AAAA' } };
  const secA = syncCore.collectSecrets(localA, '');
  const hashA = syncCore.hashSecrets(secA);
  const blob = { v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: 20000, salt: 'c2FsdA==', iv: 'aXY=', ct: 'Y3Q=', updatedAt: 1000 };
  assert.equal(syncCore.isCredBlob(blob), true);
  assert.equal(syncCore.isCredBlob(Object.assign({}, blob, { alg: 'none' })), false);
  assert.equal(syncCore.isCredBlob(null), false);

  // 本机无配置、云端也无 → 不处理
  let d = syncCore.decideCredsAction({ localSecrets: {}, credState: null, remoteBlob: null, now: 5000 });
  assert.equal(d.action, 'none'); assert.equal(d.status, 'off');

  // 本机有配置、云端无、未设同步密码 → 提示设置同步密码
  d = syncCore.decideCredsAction({ localSecrets: secA, credState: null, remoteBlob: null, now: 5000 });
  assert.equal(d.action, 'none'); assert.equal(d.status, 'setup');

  // 本机有配置、云端无、已有密钥材料 → 加密上传（时间戳取本机设置最后修改时间）
  d = syncCore.decideCredsAction({ localSecrets: secA, credState: null, remoteBlob: null, hasMaterial: true, baselineUpdatedAt: 800, now: 5000 });
  assert.equal(d.action, 'upload'); assert.equal(d.localUpdatedAt, 800);

  // 云端有密文、本机无匹配密钥材料 → 需解锁
  d = syncCore.decideCredsAction({ localSecrets: {}, credState: null, remoteBlob: blob, hasMaterial: false, now: 5000 });
  assert.equal(d.action, 'none'); assert.equal(d.status, 'locked');
  d = syncCore.decideCredsAction({ localSecrets: {}, credState: null, remoteBlob: blob, hasMaterial: true, materialMatchesRemote: false, now: 5000 });
  assert.equal(d.status, 'locked');

  // 云端更新（本机与上次同步一致）→ 解密应用
  d = syncCore.decideCredsAction({ localSecrets: secA, credState: { hash: hashA, updatedAt: 500 }, remoteBlob: blob, hasMaterial: true, materialMatchesRemote: true, now: 5000 });
  assert.equal(d.action, 'apply');
  // 云端密文未变化（时间戳等于上次同步版本）→ 不重复解密
  d = syncCore.decideCredsAction({ localSecrets: secA, credState: { hash: hashA, updatedAt: 1000 }, remoteBlob: blob, hasMaterial: true, materialMatchesRemote: true, now: 5000 });
  assert.equal(d.action, 'none'); assert.equal(d.status, 'ready');

  // 本机新改动（哈希变化）→ 用当前时间上传覆盖云端
  const secB = Object.assign({}, secA, { apiKey: 'sk-BBBB', keys: { ark: 'sk-BBBB' } });
  d = syncCore.decideCredsAction({ localSecrets: secB, credState: { hash: hashA, updatedAt: 500 }, remoteBlob: blob, hasMaterial: true, materialMatchesRemote: true, now: 5000 });
  assert.equal(d.action, 'upload'); assert.equal(d.localUpdatedAt, 5000);

  // 本机清空全部 API 配置（有上次同步记录）→ 上传空快照让其它设备也清空
  d = syncCore.decideCredsAction({ localSecrets: {}, credState: { hash: hashA, updatedAt: 500 }, remoteBlob: blob, hasMaterial: true, materialMatchesRemote: true, now: 6000 });
  assert.equal(d.action, 'upload');

  // 首次在新设备但本机有旧游客配置：设置时间戳早于云端 → 以云端为准；晚于云端 → 以本机为准
  d = syncCore.decideCredsAction({ localSecrets: secA, credState: null, remoteBlob: blob, hasMaterial: true, materialMatchesRemote: true, baselineUpdatedAt: 500, now: 5000 });
  assert.equal(d.action, 'apply');
  d = syncCore.decideCredsAction({ localSecrets: secA, credState: null, remoteBlob: blob, hasMaterial: true, materialMatchesRemote: true, baselineUpdatedAt: 3000, now: 5000 });
  assert.equal(d.action, 'upload'); assert.equal(d.localUpdatedAt, 3000);

  // 主动设置/重设同步密码 → 强制上传（新 salt 重新加密覆盖）
  d = syncCore.decideCredsAction({ localSecrets: secA, credState: { hash: hashA, updatedAt: 500 }, remoteBlob: blob, hasMaterial: true, materialMatchesRemote: true, forceUpload: true, now: 5000 });
  assert.equal(d.action, 'upload');

  // 云端模块格式异常 → 不覆盖远端，标记错误
  d = syncCore.decideCredsAction({ localSecrets: secA, credState: null, remoteBlob: { bad: true }, hasMaterial: true, now: 5000 });
  assert.equal(d.action, 'none'); assert.equal(d.status, 'error');
});

await checkAsync('cred-crypto：AES-256-GCM 加解密往返、密文不含明文、错误密码与篡改均失败', async () => {
  const secret = { provider: 'ark', model: 'doubao-seed-evolving', apiKey: 'sk-plain-text-key-12345678', proxyToken: 'PROXY-TOKEN-SECRET', easyScholarKey: 'es-key-12345678', keys: { ark: 'sk-plain-text-key-12345678' } };
  const mat = await credCrypto.createKeyMaterial('test-sync-pass-123', 20000);
  assert.equal(mat.iter, 20000);
  assert.ok(mat.salt && mat.key && mat.salt !== mat.key);
  const blob = await credCrypto.encryptCreds(secret, mat, 1700000000000);
  assert.equal(blob.v, 1);
  assert.equal(blob.alg, 'AES-256-GCM');
  assert.equal(blob.kdf, 'PBKDF2-SHA256');
  assert.equal(blob.iter, 20000);
  assert.equal(blob.updatedAt, 1700000000000);
  assert.ok(blob.salt && blob.iv && blob.ct);
  const blobStr = JSON.stringify(blob);
  assert.ok(!blobStr.includes('sk-plain-text-key'), '密文不应包含明文 API Key');
  assert.ok(!blobStr.includes('PROXY-TOKEN-SECRET'), '密文不应包含明文代理口令');
  assert.ok(!blobStr.includes('es-key-12345678'), '密文不应包含 EasyScholar Key');

  const out = await credCrypto.decryptCreds(blob, mat);
  assert.deepEqual(out, secret);
  assert.equal(syncCore.isCredBlob(blob), true);

  // 同一密钥两次加密 IV 不同、密文不同
  const blob2 = await credCrypto.encryptCreds(secret, mat, 1700000000000);
  assert.notEqual(blob2.iv, blob.iv);
  assert.notEqual(blob2.ct, blob.ct);
  assert.deepEqual(await credCrypto.decryptCreds(blob2, mat), secret);

  // 篡改密文 → 认证失败
  const bad = Object.assign({}, blob, { ct: blob.ct.slice(0, -4) + (blob.ct.endsWith('AAAA') ? 'BBBB' : 'AAAA') });
  let tamperFailed = false;
  try { await credCrypto.decryptCreds(bad, mat); } catch (e) { tamperFailed = true; }
  assert.equal(tamperFailed, true, '篡改密文应解密失败');

  // 用同步密码从 blob 派生解锁（模拟另一台设备）：正确密码成功、错误密码失败
  const unlocked = await credCrypto.decryptWithPassphrase(blob, 'test-sync-pass-123');
  assert.deepEqual(unlocked.payload, secret);
  assert.equal(unlocked.material.salt, blob.salt);
  assert.equal(unlocked.material.iter, 20000);
  assert.deepEqual(await credCrypto.decryptCreds(blob, unlocked.material), secret);
  let wrongErr = null;
  try { await credCrypto.decryptWithPassphrase(blob, 'wrong-password-456'); } catch (e) { wrongErr = e; }
  assert.ok(wrongErr && /密码/.test(wrongErr.message), '错误密码应给出明确提示');

  // 短密码拒绝
  let shortErr = null;
  try { await credCrypto.createKeyMaterial('12345', 20000); } catch (e) { shortErr = e; }
  assert.ok(shortErr && /6 位/.test(shortErr.message));

  // 同步服务已导出加密同步接口
  assert.equal(typeof syncService.setupCreds, 'function');
  assert.equal(typeof syncService.unlockCreds, 'function');
  assert.equal(typeof syncService.requestPush, 'function');
  const settingsVue = nodeFsTop.readFileSync('src/pages/settings/settings.vue', 'utf8');
  assert.ok(settingsVue.includes('API 配置加密同步') && settingsVue.includes('setupCreds(') && settingsVue.includes('unlockCreds(') && settingsVue.includes('AES-256-GCM'));
});

await checkAsync('API 配置加密同步两设备流程：A 设置密码上传 → B 输入密码解锁恢复 → 修改后自动上传新版', async () => {
  // A 设备：本机已有 API 配置，首次设置同步密码后加密上传
  const secA = syncCore.collectSecrets({
    provider: 'ark', model: 'doubao-seed-evolving', apiKey: 'sk-A-secret', keys: { ark: 'sk-A-secret' },
    cloudProxy: false, proxyToken: '', baseUrl: '', homeModules: { textbook: true }, updatedAt: 1000,
  }, 'esA12345678');
  const matA = await credCrypto.createKeyMaterial('sync-pass-A', 20000);
  const dA = syncCore.decideCredsAction({ localSecrets: secA, credState: null, remoteBlob: null, hasMaterial: true, forceUpload: true, baselineUpdatedAt: 1000, now: 2000 });
  assert.equal(dA.action, 'upload');
  const blobA = await credCrypto.encryptCreds(syncCore.canonicalSecrets(secA), matA, 2000);
  const stateA = { hash: syncCore.hashSecrets(secA), updatedAt: blobA.updatedAt };
  const dA2 = syncCore.decideCredsAction({ localSecrets: secA, credState: stateA, remoteBlob: blobA, hasMaterial: true, materialMatchesRemote: true, now: 3000 });
  assert.equal(dA2.action, 'none'); assert.equal(dA2.status, 'ready');

  // B 设备：新设备（本机无 API 配置）登录后锁定 → 输入同步密码解锁 → 远端较新，解密恢复
  const dB0 = syncCore.decideCredsAction({ localSecrets: {}, credState: null, remoteBlob: blobA, hasMaterial: false, now: 4000 });
  assert.equal(dB0.status, 'locked');
  const unlocked = await credCrypto.decryptWithPassphrase(blobA, 'sync-pass-A');
  assert.equal(unlocked.payload.apiKey, 'sk-A-secret');
  const dB1 = syncCore.decideCredsAction({ localSecrets: {}, credState: null, remoteBlob: blobA, hasMaterial: true, materialMatchesRemote: true, now: 4100 });
  assert.equal(dB1.action, 'apply');
  const patchB = syncCore.settingsPatchFromSecrets(unlocked.payload, { provider: 'ark', model: 'doubao-seed-evolving', updatedAt: 0 }, blobA.updatedAt);
  assert.equal(patchB.provider, 'ark');
  assert.equal(patchB.apiKey, 'sk-A-secret');
  assert.deepEqual(patchB.keys, { ark: 'sk-A-secret' });
  const secB = syncCore.collectSecrets(patchB, unlocked.payload.easyScholarKey);
  assert.equal(syncCore.hashSecrets(secB), stateA.hash);
  const stateB = { hash: syncCore.hashSecrets(secB), updatedAt: blobA.updatedAt };
  const dB2 = syncCore.decideCredsAction({ localSecrets: secB, credState: stateB, remoteBlob: blobA, hasMaterial: true, materialMatchesRemote: true, now: 5000 });
  assert.equal(dB2.action, 'none'); assert.equal(dB2.status, 'ready');

  // B 修改本机 API Key → 自动用同一同步密码加密上传新版本，A 下次同步可解密得到新 Key
  const secB2 = Object.assign({}, secB, { apiKey: 'sk-B-new', keys: Object.assign({}, secB.keys, { ark: 'sk-B-new' }) });
  const dB3 = syncCore.decideCredsAction({ localSecrets: secB2, credState: stateB, remoteBlob: blobA, hasMaterial: true, materialMatchesRemote: true, now: 6000 });
  assert.equal(dB3.action, 'upload');
  const blobB = await credCrypto.encryptCreds(syncCore.canonicalSecrets(secB2), unlocked.material, dB3.localUpdatedAt);
  const fromB = await credCrypto.decryptWithPassphrase(blobB, 'sync-pass-A');
  assert.equal(fromB.payload.apiKey, 'sk-B-new');
  assert.deepEqual(fromB.payload.keys, { ark: 'sk-B-new' });
});

check('detectLocalDeletions：上次同步后有、现在没有的条目记为墓碑', () => {
  const last = { docs: ['d1', 'd2'], wrong: ['错题A', '错题B'], fav: ['收藏A'] };
  const cur = { docs: ['d1'], wrong: ['错题A'], fav: [] };
  const t = syncCore.detectLocalDeletions(cur, last, syncCore.emptyTombstones(), 999);
  assert.equal(t.docs.d2, 999);
  assert.ok(!t.docs.d1);
  assert.equal(t.wrong['错题B'], 999);
  assert.ok(!t.wrong['错题A']);
  assert.equal(t.fav['收藏A'], 999);
});

check('mergeAll：资料/片段/问答/错题收藏/战绩/笔记/反馈/设置 合并 + 墓碑与密钥过滤', () => {
  const local = {
    docs: [
      { id: 'd1', name: '远程资料', kind: 'pdf', createdAt: 100, chunkCount: 1 },
      { id: 'd3', name: '本地资料', kind: 'pdf', createdAt: 400, chunkCount: 1 },
    ],
    chunks: { d1: [], d3: [{ index: 0, page: 2, text: '本地片段' }] },
    qa: [
      { id: 'q2', question: '问2', answer: '答2改', createdAt: 150 },
      { id: 'q3', question: '问3', answer: '答3', createdAt: 250 },
    ],
    wrong: [{ id: 'w1', question: '错题1', createdAt: 200 }, { id: 'w2', question: '错题2', createdAt: 250 }],
    fav: [{ id: 'f2', question: '收藏2', createdAt: 250 }],
    stats: { totalAnswered: 12, totalCorrect: 9, roundsPlayed: 3, bestStreak: 3, daysPlayed: ['2026-12-31'], lastPlayDate: '2026-12-31' },
    journal: { '2026-12-30': '本地笔记更详细一些', '2026-12-31': '本地新增' },
    feedback: [
      { id: 'fb1', createdAt: 100, updatedAt: 200, question: 'q', note: '更新' },
      { id: 'fb2', createdAt: 150, updatedAt: 150, question: 'q2', note: 'n2' },
    ],
    settings: {
      provider: 'ark', model: 'doubao-seed-evolving', apiKey: 'SECRET_KEY', keys: { ark: 'SECRET_KEY' }, proxyToken: 'PROXY',
      cloudProxy: true, updatedAt: 100, homeModules: { textbook: true, experiments: false, literature: true },
      moduleOrder: ['textbook', 'experiments', 'literature'],
    },
    tombstones: { docs: { d2: 500 }, wrong: {}, fav: {}, qaClearedAt: 0 },
  };
  const remote = {
    docs: { docs: [{ id: 'd1', name: '远程资料', kind: 'pdf', createdAt: 100 }, { id: 'd2', name: '将删除', kind: 'pdf', createdAt: 50 }], deleted: {} },
    'doc:d1': syncCore.packChunks([{ index: 0, page: 1, text: '远端片段' }]),
    'doc:d2': syncCore.packChunks([{ index: 0, page: 1, text: '应被删除的片段' }]),
    qa: { items: [{ id: 'q1', question: '问1', answer: '答1', createdAt: 200 }, { id: 'q2', question: '问2', answer: '答2', createdAt: 100 }], clearedAt: 0 },
    quiz_wrong: { items: [{ id: 'w1', question: '错题1', createdAt: 300 }], deleted: {} },
    quiz_fav: { items: [{ id: 'f1', question: '收藏1', createdAt: 300 }], deleted: {} },
    quiz_stats: { totalAnswered: 10, totalCorrect: 8, roundsPlayed: 2, bestStreak: 4, daysPlayed: ['2026-12-30'], lastPlayDate: '2026-12-30' },
    journal: { '2026-12-30': '远程笔记' },
    feedback: [{ id: 'fb1', createdAt: 100, updatedAt: 100, question: 'q', note: '旧' }],
    settings: syncCore.sanitizeSettings({ provider: 'zhipu', model: 'glm-4.7-flash', updatedAt: 500 }),
  };
  const r = syncCore.mergeAll(local, remote, 1000);
  const m = r.merged;
  // 资料：d1/d3 保留，d2 被墓碑删除；远端 d1 片段解压后合并并需写入本地
  assert.deepEqual(m.docs.map((d) => d.id).sort(), ['d1', 'd3']);
  assert.deepEqual(m.chunks.d1, [{ index: 0, page: 1, text: '远端片段' }]);
  assert.deepEqual(m.chunks.d3, [{ index: 0, page: 2, text: '本地片段' }]);
  assert.deepEqual(r.chunkWrites, ['d1']);
  assert.ok(r.removedDocModules.includes('doc:d2'));
  assert.equal(m.tombstones.docs.d2, 500);
  // 问答：按 id 去重保留较新，按时间升序（与本地 QA 列表顺序一致）
  assert.deepEqual(m.qa.map((q) => q.id), ['q2', 'q1', 'q3']);
  assert.equal(m.qa.find((q) => q.id === 'q2').answer, '答2改');
  // 错题/收藏：按 question 去重保留较新 + 并集
  assert.equal(m.wrong.length, 2);
  assert.equal(m.wrong.find((w) => w.question === '错题1').createdAt, 300);
  assert.equal(m.fav.length, 2);
  // 战绩：各计数取最大、打卡日并集
  assert.equal(m.stats.totalAnswered, 12);
  assert.equal(m.stats.totalCorrect, 9);
  assert.equal(m.stats.roundsPlayed, 3);
  assert.equal(m.stats.bestStreak, 4);
  assert.deepEqual(m.stats.daysPlayed, ['2026-12-30', '2026-12-31']);
  assert.equal(m.stats.lastPlayDate, '2026-12-31');
  // 笔记：同一天保留更长文本
  assert.equal(m.journal['2026-12-30'], '本地笔记更详细一些');
  assert.equal(m.journal['2026-12-31'], '本地新增');
  // 反馈：union，同 id 取 updatedAt 较新
  assert.equal(m.feedback.length, 2);
  assert.equal(m.feedback.find((f) => f.id === 'fb1').note, '更新');
  // 设置：updatedAt 较新的远端胜出，且不含密钥
  assert.equal(m.settings.provider, 'zhipu');
  assert.equal(m.settings.updatedAt, 500);
  assert.ok(!JSON.stringify(m.settings).includes('SECRET'));
  assert.ok(!JSON.stringify(r.records.settings).includes('SECRET'));
  assert.ok(!JSON.stringify(r.records.settings).includes('PROXY'));
  // 上传模块记录
  assert.ok(r.records['doc:d1'] && r.records['doc:d1'].gz === 1);
  assert.ok(r.records['doc:d3'] && r.records['doc:d3'].gz === 1);
  assert.equal(r.records.quiz_stats.totalAnswered, 12);
});

check('mergeAll：实验日程三模块（自建卡片/每日步骤/日程设置）合并 + 删除墓碑', () => {
  const localTplNew = { id: 'tpl_l1', title: '本地新卡片', category: '自定义', summary: '', caution: '', steps: [{ name: '取样', detail: '', minutes: 5 }], custom: true, updatedAt: 2000 };
  const localTplTie = { id: 'tpl_tie', title: '本地平局', steps: [{ name: '一步', minutes: 2 }], updatedAt: 500 };
  const remoteTplOld = { id: 'tpl_l1', title: '远端旧卡片', steps: [{ name: '旧', minutes: 1 }], updatedAt: 1000 };
  const remoteTpl = { id: 'tpl_r1', title: '远端卡片', steps: [{ name: '离心', minutes: 10 }], updatedAt: 1500 };
  const remoteTplGone = { id: 'tpl_gone', title: '已删卡片', steps: [{ name: '删', minutes: 1 }], updatedAt: 400 };
  const remoteTplTie = { id: 'tpl_tie', title: '远端平局', steps: [{ name: '两步', minutes: 3 }], updatedAt: 500 };
  const localStepNew = { id: 'st_same', date: '2026-12-30', flowKey: 'f1', flowId: '', flowTitle: '本地流程', stepIndex: 0, name: '本地新步骤', detail: '', minutes: 6, seconds: 360, startMin: 540, endMin: 546, startClock: '09:00', endClock: '09:06', status: 'done', usedSec: 300, updatedAt: 3000 };
  const remoteStepOld = { id: 'st_same', date: '2026-12-30', flowKey: 'f1', flowTitle: '本地流程', stepIndex: 0, name: '远端旧步骤', minutes: 5, seconds: 300, startMin: 540, status: 'pending', updatedAt: 800 };
  const localStepOther = { id: 'st_local', date: '2026-12-31', flowKey: 'f2', flowTitle: '另一流程', stepIndex: 0, name: '本地另一个步骤', minutes: 4, seconds: 240, startMin: 480, status: 'pending', updatedAt: 1200 };
  const remoteStep = { id: 'st_remote', date: '2026-12-29', flowKey: 'f3', flowTitle: '远端流程', stepIndex: 1, name: '远端步骤', minutes: 8, seconds: 480, startMin: 600, status: 'running', usedSec: 60, updatedAt: 1300 };
  const remoteStepGone = { id: 'st_gone', date: '2026-12-29', flowKey: 'f3', flowTitle: '远端流程', stepIndex: 0, name: '已删步骤', minutes: 5, seconds: 300, startMin: 540, status: 'pending', updatedAt: 400 };
  const local = {
    scheduleCustom: [localTplNew, localTplTie],
    scheduleDays: { '2026-12-30': [localStepNew], '2026-12-31': [localStepOther] },
    scheduleSettings: { remind: true, autoNext: true, vibrate: true, updatedAt: 1000 },
    tombstones: { docs: {}, wrong: {}, fav: {}, qaClearedAt: 0, scheduleCustom: { tpl_gone: 900 }, scheduleDays: { st_gone: 900 } },
  };
  const remote = {
    schedule_custom: { items: [remoteTplOld, remoteTplTie, remoteTpl, remoteTplGone], deleted: {} },
    schedule_days: { days: { '2026-12-29': [remoteStep, remoteStepGone], '2026-12-30': [remoteStepOld] }, deleted: {} },
    schedule_settings: { remind: false, autoNext: true, vibrate: false, updatedAt: 2000 },
  };
  const r = syncCore.mergeAll(local, remote, 5000);
  const m = r.merged;
  // 自建卡片：本地较新胜出、平局保留本地、墓碑删除远端旧条目；按 updatedAt 倒序
  assert.deepEqual(m.scheduleCustom.map((t) => t.id), ['tpl_l1', 'tpl_r1', 'tpl_tie']);
  assert.equal(m.scheduleCustom[0].title, '本地新卡片');
  assert.equal(m.scheduleCustom.find((t) => t.id === 'tpl_tie').title, '本地平局');
  assert.equal(m.tombstones.scheduleCustom.tpl_gone, 900);
  // 每日步骤：同 id updatedAt 新者胜出，墓碑删除，按日期与 startMin 排序
  assert.deepEqual(Object.keys(m.scheduleDays), ['2026-12-29', '2026-12-30', '2026-12-31']);
  assert.equal(m.scheduleDays['2026-12-30'].length, 1);
  assert.equal(m.scheduleDays['2026-12-30'][0].name, '本地新步骤');
  assert.equal(m.scheduleDays['2026-12-30'][0].status, 'done');
  assert.deepEqual(m.scheduleDays['2026-12-29'].map((s) => s.id), ['st_remote']);
  assert.equal(m.scheduleDays['2026-12-31'][0].id, 'st_local');
  assert.equal(m.tombstones.scheduleDays.st_gone, 900);
  // 日程设置：updatedAt 较新的远端胜出
  assert.equal(m.scheduleSettings.remind, false);
  assert.equal(m.scheduleSettings.vibrate, false);
  assert.equal(m.scheduleSettings.updatedAt, 2000);
  // 上传记录：三个模块都带合并结果与墓碑
  assert.deepEqual(r.records.schedule_custom.items.map((t) => t.id), ['tpl_l1', 'tpl_r1', 'tpl_tie']);
  assert.equal(r.records.schedule_custom.deleted.tpl_gone, 900);
  assert.equal(r.records.schedule_days.days['2026-12-30'][0].id, 'st_same');
  assert.equal(r.records.schedule_days.deleted.st_gone, 900);
  assert.equal(r.records.schedule_settings.remind, false);
  // localKeysOf / detectLocalDeletions 针对日程 id 推断删除
  const keys = syncCore.localKeysOf({ scheduleCustom: [localTplNew], scheduleDays: { '2026-12-31': [localStepOther] } });
  assert.deepEqual(keys.scheduleCustom, ['tpl_l1']);
  assert.deepEqual(keys.scheduleDays, ['st_local']);
  const tomb = syncCore.detectLocalDeletions(
    { scheduleCustom: ['tpl_l1'], scheduleDays: ['st_local'] },
    { scheduleCustom: ['tpl_l1', 'tpl_removed'], scheduleDays: ['st_local', 'st_removed'] },
    {}, 777
  );
  assert.equal(tomb.scheduleCustom.tpl_removed, 777);
  assert.equal(tomb.scheduleDays.st_removed, 777);
  // 无任何日程数据（也无墓碑）时不上传空模块
  const empty = syncCore.mergeAll({}, {}, 6000);
  assert.equal(empty.records.schedule_custom, undefined);
  assert.equal(empty.records.schedule_days, undefined);
  assert.equal(empty.records.schedule_settings, undefined);
});

check('mergeAll：清空问答墓碑 clearedAt 会过滤旧问答，新问答保留', () => {
  const r = syncCore.mergeAll(
    { qa: [{ id: 'qNew', question: '新问', createdAt: 2000 }], tombstones: { qaClearedAt: 1500 } },
    { qa: { items: [{ id: 'qOld', question: '旧问', createdAt: 1000 }, { id: 'qNew2', question: '另一新', createdAt: 1800 }], clearedAt: 0 } },
    3000
  );
  assert.deepEqual(r.merged.qa.map((q) => q.id), ['qNew2', 'qNew']);
  assert.equal(r.merged.tombstones.qaClearedAt, 1500);
  assert.equal(r.records.qa.clearedAt, 1500);
});

check('study_progress 归一化：只保留白名单字段，丢弃密钥与未知字段', () => {
  const p = studySync.normalizeStudyProgress({
    pointFavs: { items: ['s1::A', 's1::A', '', 's2::B'], updatedAt: 100 },
    pointMastered: { items: ['s2::B'], updatedAt: 120 },
    review: {
      cards: {
        c1: { key: 'c1', subjectId: 's1', pointTitle: '静息电位', stage: 2, intervalDays: 3, dueAt: 500, reps: 2, lapses: 1, firstReviewedAt: 200, lastReviewedAt: 300, updatedAt: 300 },
        c2: { key: 'c2', removed: true, updatedAt: 400 },
      },
      settings: { newPerDay: 15, updatedAt: 300 },
      clearedAt: 50,
    },
    cases: {
      records: { case1: { caseId: 'case1', lastScore: 8, lastPercent: 80, lastGrade: '良', bestScore: 9, bestPercent: 90, total: 10, attempts: 2, lastAnswers: [1, 2], history: [{ score: 8, total: 10, percent: 80, at: 300 }], updatedAt: 350 } },
      deleted: { oldCase: 200 },
      clearedAt: 0,
    },
    skills: {
      records: { sk1: { skillId: 'sk1', scores: { p1: 2, p2: 0, p3: 1 }, lastScore: 16, maxScore: 20, percent: 80, grade: '良', bestPercent: 90, ratedCount: 2, totalCount: 3, history: [], updatedAt: 360 } },
      deleted: {},
      clearedAt: 0,
    },
    activity: { days: { '2027-01-01': { quizAnswered: 5, quizCorrect: 4, quizRounds: 1, review: 2, cases: 1, skills: 1, pointsMastered: 3, extra: 99 }, 'bad-key': { quizAnswered: 1 } }, updatedAt: 400 },
    goals: { examName: '期末', examDate: '2027-06-01', sprint: true, dailyTarget: 40, updatedAt: 450 },
    apiKey: 'SECRET_SHOULD_DROP',
    easyScholarKey: 'SECRET2_SHOULD_DROP',
    extra: { x: 1 },
  });
  assert.equal(p.v, 1);
  assert.deepEqual(Object.keys(p).sort(), ['activity', 'cases', 'goals', 'pointFavs', 'pointMastered', 'review', 'skills', 'v']);
  assert.deepEqual(p.pointFavs, { items: ['s1::A', 's2::B'], updatedAt: 100 });
  assert.deepEqual(Object.keys(p.review.cards.c2).sort(), ['key', 'removed', 'updatedAt']);
  assert.equal(p.review.cards.c1.pointTitle, '静息电位');
  assert.equal(p.review.cards.c1.stage, 2);
  assert.deepEqual(p.skills.records.sk1.scores, { p1: 2, p3: 1 });
  assert.equal(p.activity.days['2027-01-01'].quizAnswered, 5);
  assert.equal(p.activity.days['2027-01-01'].extra, undefined);
  assert.equal(p.activity.days['bad-key'], undefined);
  assert.equal(p.goals.examName, '期末');
  assert.equal(p.cases.records.case1.lastAnswers.length, 2);
  const serialized = JSON.stringify(p);
  assert.ok(!serialized.includes('SECRET'), 'study_progress 归一化结果不能包含密钥字段');
  assert.equal(syncCore.deepEqual(p, studySync.normalizeStudyProgress(p)), true, '归一化应幂等');
});

check('study_progress 合并：快照较新胜 / 复习逐卡+墓碑 / 病例技能墓碑 / 活动逐指标取大 / 目标较新胜', () => {
  const local = studySync.normalizeStudyProgress({
    pointFavs: { items: ['p1', 'p2'], updatedAt: 100 },
    pointMastered: { items: ['p1'], updatedAt: 100 },
    review: { cards: { c1: { key: 'c1', stage: 1, updatedAt: 100 }, c3: { key: 'c3', stage: 1, updatedAt: 100 } }, settings: { newPerDay: 10, updatedAt: 100 } },
    cases: { records: { caseA: { caseId: 'caseA', lastScore: 5, updatedAt: 100 }, caseDel: { caseId: 'caseDel', lastScore: 6, updatedAt: 100 } }, deleted: {}, clearedAt: 0 },
    skills: { records: { skillA: { skillId: 'skillA', percent: 40, updatedAt: 50 } }, deleted: {}, clearedAt: 0 },
    activity: { days: { '2027-01-01': { quizAnswered: 2, quizCorrect: 1 } }, updatedAt: 100 },
    goals: { examName: '旧目标', examDate: '', dailyTarget: 30, updatedAt: 100 },
  });
  const remote = studySync.normalizeStudyProgress({
    pointFavs: { items: ['p2', 'p3'], updatedAt: 200 },
    pointMastered: { items: ['p2'], updatedAt: 50 },
    review: { cards: { c1: { key: 'c1', stage: 2, updatedAt: 300 }, c2: { key: 'c2', removed: true, updatedAt: 200 }, c3: { key: 'c3', stage: 5, updatedAt: 50 } }, settings: { newPerDay: 15, updatedAt: 300 } },
    cases: { records: { caseA: { caseId: 'caseA', lastScore: 9, updatedAt: 300 }, caseB: { caseId: 'caseB', lastScore: 7, updatedAt: 300 }, caseDel: { caseId: 'caseDel', lastScore: 9, updatedAt: 100 } }, deleted: { caseDel: 250 }, clearedAt: 0 },
    skills: { records: { skillA: { skillId: 'skillA', percent: 80, updatedAt: 200 } }, deleted: {}, clearedAt: 0 },
    activity: { days: { '2027-01-01': { quizAnswered: 5, quizCorrect: 2 }, '2026-12-31': { review: 3 } }, updatedAt: 200 },
    goals: { examName: '新目标', examDate: '2027-06-01', dailyTarget: 40, sprint: true, updatedAt: 200 },
  });
  const m = studySync.mergeStudyProgress(local, remote);
  assert.deepEqual(m.pointFavs.items, ['p2', 'p3']);
  assert.equal(m.pointFavs.updatedAt, 200);
  assert.deepEqual(m.pointMastered.items, ['p1']);
  assert.equal(m.pointMastered.updatedAt, 100);
  assert.equal(m.review.cards.c1.stage, 2);
  assert.equal(m.review.cards.c2.removed, true);
  assert.equal(m.review.cards.c3.stage, 1);
  assert.equal(m.review.settings.newPerDay, 15);
  assert.equal(m.cases.records.caseA.lastScore, 9);
  assert.equal(m.cases.records.caseB.lastScore, 7);
  assert.equal(m.cases.records.caseDel, undefined, '病例删除墓碑应过滤旧记录');
  assert.equal(m.cases.deleted.caseDel, 250);
  assert.equal(m.skills.records.skillA.percent, 80);
  assert.equal(m.activity.days['2027-01-01'].quizAnswered, 5);
  assert.equal(m.activity.days['2027-01-01'].quizCorrect, 2);
  assert.equal(m.activity.days['2026-12-31'].review, 3);
  assert.equal(m.goals.examName, '新目标');
  assert.equal(m.goals.examDate, '2027-06-01');
  assert.equal(m.goals.sprint, true);
  // 同 updatedAt 的要点快照取并集；clearedAt 过滤旧复习卡片
  const tie = studySync.mergeStudyProgress(
    studySync.normalizeStudyProgress({ pointFavs: { items: ['a'], updatedAt: 100 } }),
    studySync.normalizeStudyProgress({ pointFavs: { items: ['b'], updatedAt: 100 } })
  );
  assert.deepEqual(tie.pointFavs.items, ['a', 'b']);
  const cleared = studySync.mergeStudyProgress(
    studySync.normalizeStudyProgress({ review: { cards: { old: { key: 'old', stage: 1, updatedAt: 100 }, fresh: { key: 'fresh', stage: 1, updatedAt: 600 } }, clearedAt: 0 } }),
    studySync.normalizeStudyProgress({ review: { cards: {}, clearedAt: 500 } })
  );
  assert.equal(cleared.review.cards.old, undefined);
  assert.ok(cleared.review.cards.fresh);
  assert.equal(cleared.review.clearedAt, 500);
  assert.equal(studySync.isEmptyProgress(studySync.normalizeStudyProgress({})), true);
  const counts = studySync.countsOf(m);
  assert.equal(counts.favPoints, 2);
  assert.equal(counts.masteredPoints, 1);
  assert.equal(counts.reviewCards, 2);
  assert.equal(counts.caseRecords, 2);
  assert.equal(counts.skillRecords, 1);
  assert.ok(counts.activeDays >= 2);
  assert.equal(counts.hasGoals, true);
});

check('study-sync collectLocal / applyLocal 使用与小程序相同的 12 个本机键并可幂等写回', () => {
  const keys = Object.values(studySync.KEYS);
  keys.forEach((k) => { try { wx.removeStorageSync(k); } catch (e) { /* ignore */ } });
  const progress = studySync.normalizeStudyProgress({
    pointFavs: { items: ['s1::收藏'], updatedAt: 1000 },
    pointMastered: { items: ['s2::掌握'], updatedAt: 1100 },
    review: { cards: { c1: { key: 'c1', subjectId: 's1', pointTitle: '静息电位', stage: 2, intervalDays: 3, dueAt: 5000, reps: 2, lapses: 0, firstReviewedAt: 1200, lastReviewedAt: 1300, updatedAt: 1300 } }, settings: { newPerDay: 15, updatedAt: 1200 }, clearedAt: 0 },
    cases: { records: { case1: { caseId: 'case1', lastScore: 8, updatedAt: 1400 } }, deleted: { oldCase: 900 }, clearedAt: 0 },
    skills: { records: { sk1: { skillId: 'sk1', scores: { p1: 2 }, percent: 80, updatedAt: 1500 } }, deleted: {}, clearedAt: 0 },
    activity: { days: { '2027-01-01': { quizAnswered: 3, quizCorrect: 2, quizRounds: 1 } }, updatedAt: 1600 },
    goals: { examName: '期末', examDate: '2027-06-01', sprint: true, dailyTarget: 40, updatedAt: 1700 },
  });
  const applied = studySync.applyLocal(progress);
  assert.equal(applied.pointFavs, true);
  assert.equal(applied.pointMastered, true);
  assert.equal(applied.review, true);
  assert.equal(applied.cases, true);
  assert.equal(applied.skills, true);
  assert.equal(applied.activity, true);
  assert.equal(applied.goals, true);
  const local = studySync.collectLocal();
  assert.deepEqual(local.pointFavs.items, ['s1::收藏']);
  assert.deepEqual(local.pointMastered.items, ['s2::掌握']);
  assert.equal(local.review.cards.c1.stage, 2);
  assert.equal(local.review.settings.newPerDay, 15);
  assert.equal(local.cases.records.case1.lastScore, 8);
  assert.equal(local.cases.deleted.oldCase, 900);
  assert.equal(local.skills.records.sk1.percent, 80);
  assert.equal(local.activity.days['2027-01-01'].quizAnswered, 3);
  assert.equal(local.goals.examName, '期末');
  assert.equal(studySync.canon(local), studySync.canon(progress));
  assert.deepEqual(studySync.applyLocal(local), {}, '再次写回应无变化');
  // 本机键名与小程序端保持一致
  assert.ok(wx.getStorageSync('med_point_favs_v1'));
  assert.ok(wx.getStorageSync('med_review_cards_v1'));
  assert.ok(wx.getStorageSync('med_study_activity_v1'));
  assert.ok(wx.getStorageSync('med_study_goals_v1'));
  keys.forEach((k) => { try { wx.removeStorageSync(k); } catch (e) { /* ignore */ } });
});

check('study-activity：刷题/复习/病例/技能/掌握活动按日累加，考试目标与倒计时计算', () => {
  try { wx.removeStorageSync(studyActivity.ACTIVITY_KEY); wx.removeStorageSync(studyActivity.GOALS_KEY); } catch (e) { /* ignore */ }
  const t = new Date(2027, 0, 1, 10, 0, 0).getTime();
  studyActivity.record('quiz', { correct: true }, t);
  studyActivity.record('quiz', { correct: false }, t);
  studyActivity.record('quizRound', {}, t);
  studyActivity.record('review', {}, t);
  studyActivity.record('case', {}, t);
  studyActivity.record('skill', {}, t);
  studyActivity.record('pointMastered', {}, t);
  const day = studyActivity.getDays()['2027-01-01'];
  assert.deepEqual(day, { quizAnswered: 2, quizCorrect: 1, quizRounds: 1, review: 1, cases: 1, skills: 1, pointsMastered: 1 });
  assert.equal(studyActivity.getStreak(t), 1);
  const g = studyActivity.setGoals({ examName: '期末', examDate: '2027-01-10', dailyTarget: 20, sprint: true }, t);
  assert.equal(g.examName, '期末');
  assert.equal(g.examDate, '2027-01-10');
  assert.equal(g.dailyTarget, 20);
  assert.equal(g.daysLeft, 9);
  assert.equal(studyActivity.daysLeft('2027-01-10', t), 9);
  assert.equal(studyActivity.daysLeft('bad-date', t), null);
  studyActivity.clearGoals(t);
  assert.equal(studyActivity.getGoals(t).examName, '');
  try { wx.removeStorageSync(studyActivity.ACTIVITY_KEY); wx.removeStorageSync(studyActivity.GOALS_KEY); } catch (e) { /* ignore */ }
});

check('mergeAll：study_progress 四端合并（APP 刷题活动 + 小程序要点/复习/病例/技能/目标保留，空数据不上传）', () => {
  const localStudy = studySync.normalizeStudyProgress({
    pointFavs: { items: ['s1::本地收藏'], updatedAt: 6000 },
    activity: { days: { '2027-01-01': { quizAnswered: 3, quizCorrect: 2, quizRounds: 1 } }, updatedAt: 5000 },
  });
  const remoteStudy = {
    pointFavs: { items: ['s1::旧收藏'], updatedAt: 4000 },
    pointMastered: { items: ['s1::已掌握'], updatedAt: 4100 },
    review: { cards: { 's1::已掌握': { key: 's1::已掌握', subjectId: 's1', pointTitle: '已掌握', stage: 2, intervalDays: 3, dueAt: 9000, reps: 2, lapses: 0, firstReviewedAt: 4200, lastReviewedAt: 4500, updatedAt: 4500, removed: false } }, settings: { newPerDay: 15, updatedAt: 4200 }, clearedAt: 0 },
    cases: { records: { case1: { caseId: 'case1', lastScore: 8, lastPercent: 80, lastGrade: '良', bestScore: 8, bestPercent: 80, total: 10, attempts: 1, lastAnswers: [1, 2], history: [], updatedAt: 4300 } }, deleted: {}, clearedAt: 0 },
    skills: { records: { sk1: { skillId: 'sk1', scores: { p1: 2 }, lastScore: 10, maxScore: 20, percent: 50, grade: '中', bestPercent: 80, ratedCount: 1, totalCount: 2, history: [], updatedAt: 4400 } }, deleted: {}, clearedAt: 0 },
    activity: { days: { '2027-01-01': { quizAnswered: 2, quizCorrect: 1, quizRounds: 0, review: 4, cases: 1, skills: 1, pointsMastered: 2 }, '2026-12-31': { review: 3 } }, updatedAt: 4500 },
    goals: { examName: '期末', examDate: '2027-06-01', sprint: true, dailyTarget: 40, updatedAt: 9000 },
    apiKey: 'SECRET_SHOULD_DROP',
  };
  const r = syncCore.mergeAll({ studyProgress: localStudy, tombstones: syncCore.emptyTombstones() }, { study_progress: remoteStudy }, 10000);
  const sp = r.merged.studyProgress;
  assert.deepEqual(sp.pointFavs.items, ['s1::本地收藏']);
  assert.deepEqual(sp.pointMastered.items, ['s1::已掌握']);
  assert.equal(sp.review.cards['s1::已掌握'].stage, 2);
  assert.equal(sp.cases.records.case1.lastScore, 8);
  assert.equal(sp.skills.records.sk1.percent, 50);
  assert.equal(sp.activity.days['2027-01-01'].quizAnswered, 3);
  assert.equal(sp.activity.days['2027-01-01'].review, 4);
  assert.equal(sp.activity.days['2027-01-01'].quizRounds, 1);
  assert.equal(sp.activity.days['2026-12-31'].review, 3);
  assert.equal(sp.goals.examName, '期末');
  assert.ok(r.records.study_progress, '合并结果与远端有差异时应生成上传模块');
  assert.equal(r.records.study_progress.goals.examName, '期末');
  assert.ok(!JSON.stringify(r.records.study_progress).includes('SECRET'));
  assert.equal(syncCore.studyUploadNeeded(sp, remoteStudy), true);
  const r2 = syncCore.mergeAll({ studyProgress: sp, tombstones: syncCore.emptyTombstones() }, { study_progress: r.records.study_progress }, 11000);
  assert.equal(r2.records.study_progress, undefined, '远端与合并结果一致时不需要重复上传');
  assert.equal(syncCore.studyUploadNeeded(sp, r.records.study_progress), false);
  const r3 = syncCore.mergeAll({}, {}, 12000);
  assert.equal(r3.records.study_progress, undefined, '本地为空且远端不存在时不上传空模块');
  const r4 = syncCore.mergeAll({ studyProgress: studySync.normalizeStudyProgress({}) }, { study_progress: studySync.normalizeStudyProgress({}) }, 13000);
  assert.equal(r4.records.study_progress, undefined);
});

await checkAsync('APP study_progress 同步接线：sync-core / sync / quiz / me / settings / port-core', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const coreSrc = read('services/sync-core.js');
  const syncSrc = read('services/sync.js');
  const stubSrc = read('core/utils/cloud-sync.js');
  const quizSrc = read('pages/quiz/quiz.vue');
  const meSrc = read('pages/me/me.vue');
  const settingsSrc = read('pages/settings/settings.vue');
  const portSrc = fs.readFileSync(path.join(root, '..', 'scripts', 'port-core.mjs'), 'utf8');
  assert.ok(coreSrc.includes("import studySync from '../core/utils/study-sync.js'"));
  assert.ok(coreSrc.includes('...Object.values(studySync.KEYS)'));
  assert.ok(coreSrc.includes('studySync.mergeStudyProgress(l.studyProgress || {}, remote.study_progress || {})'));
  assert.ok(coreSrc.includes('records.study_progress = studyProgress') && coreSrc.includes('export function studyUploadNeeded'));
  assert.ok(syncSrc.includes('studySync.collectLocal()') && syncSrc.includes('studySync.applyLocal(merged.studyProgress || {})'));
  assert.ok(syncSrc.includes('studyProgress: studySync.collectLocal()') && syncSrc.includes('sp: studySig'));
  assert.ok(syncSrc.includes('cloudSync.setAutoSyncHandler(schedulePush)'));
  assert.ok(stubSrc.includes('requestAutoSync') && stubSrc.includes('setAutoSyncHandler'));
  assert.ok(quizSrc.includes("studyActivity.record('quiz', { correct: isCorrect })") && quizSrc.includes("studyActivity.record('quizRound')"));
  assert.ok(quizSrc.includes('sync.requestPush()'));
  assert.ok(meSrc.includes('学习记录（四端同步）') && meSrc.includes('studySync.countsOf') && meSrc.includes('studyActivity.daysLeft'));
  assert.ok(settingsSrc.includes('学习记录（要点收藏/掌握、间隔复习、病例/技能成绩、学习活动与考试目标）'));
  assert.ok(portSrc.includes("'study-activity.js'") && portSrc.includes("'study-sync.js'"));
  assert.equal(typeof studySync.normalizeStudyProgress, 'function');
  assert.equal(typeof studyActivity.record, 'function');
});

await checkAsync('APP 同步服务接线：日程三键纳入 sync 同步范围并进入数据签名', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const syncSrc = fs.readFileSync(path.join(root, 'services', 'sync.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(root, 'services', 'sync-core.js'), 'utf8');
  assert.ok(syncSrc.includes('KEYS.scheduleCustom') && syncSrc.includes('KEYS.scheduleDays') && syncSrc.includes('KEYS.scheduleSettings'));
  assert.ok(syncSrc.includes('scheduleCustom: arr(') && syncSrc.includes('scheduleSettings: obj('));
  assert.ok(syncSrc.includes('sc: scheduleCustom.map') && syncSrc.includes('sd: Object.keys(scheduleDays)') && syncSrc.includes('ss: [schSet.remind'));
  assert.ok(coreSrc.includes("scheduleCustom: 'med_schedule_custom_v1'") && coreSrc.includes("scheduleDays: 'med_schedule_days_v1'") && coreSrc.includes("scheduleSettings: 'med_schedule_settings_v1'"));
  assert.ok(coreSrc.includes('KEYS.scheduleCustom, KEYS.scheduleDays, KEYS.scheduleSettings'));
  const st0 = syncService.getState();
  assert.equal(st0.sessionExpired, false);
  assert.equal(typeof st0.lastEmail, 'string');
});

check('remoteMetaSignature：按 module+updated_at 排序生成远端变更签名（忽略 data 与行顺序）', () => {
  const a = syncCore.remoteMetaSignature([
    { module: 'quiz_wrong', updated_at: '2027-01-01T00:00:02Z', data: { x: 1 } },
    { module: 'docs', updated_at: '2027-01-01T00:00:01Z' },
  ]);
  const b = syncCore.remoteMetaSignature([
    { module: 'docs', updated_at: '2027-01-01T00:00:01Z' },
    { module: 'quiz_wrong', updated_at: '2027-01-01T00:00:02Z', data: { x: 999 } },
  ]);
  assert.equal(a, b);
  assert.equal(a, 'docs@2027-01-01T00:00:01Z|quiz_wrong@2027-01-01T00:00:02Z');
  const c = syncCore.remoteMetaSignature([
    { module: 'docs', updated_at: '2027-01-01T00:00:01Z' },
    { module: 'quiz_wrong', updated_at: '2027-01-01T00:00:03Z' },
  ]);
  assert.notEqual(a, c);
  assert.equal(syncCore.remoteMetaSignature(null), '');
});

await checkAsync('APP 多端自动拉取接线：轻量签名轮询 + 聚焦/可见/联网 + 页面刷新事件', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const syncSrc = fs.readFileSync(path.join(root, 'services', 'sync.js'), 'utf8');
  assert.ok(syncSrc.includes('REMOTE_POLL_MS = 45000') && syncSrc.includes('pullRemoteIfChanged()'));
  assert.ok(syncSrc.includes("window.addEventListener('focus'") && syncSrc.includes("window.addEventListener('online'") && syncSrc.includes("document.addEventListener('visibilitychange'"));
  assert.ok(syncSrc.includes('fetchRemoteMeta') && syncSrc.includes('select=module,updated_at'));
  assert.ok(syncSrc.includes("uni.$emit('med-sync-remote-applied'") && syncSrc.includes('remoteSig'));
  assert.equal(typeof syncService.pullRemoteIfChanged, 'function');
  assert.equal(typeof syncService.requestRemotePull, 'function');
  for (const page of ['pages/kb/kb.vue', 'pages/me/me.vue', 'pages/exp/exp.vue', 'pages/quiz/quiz.vue', 'pages/lit/lit.vue']) {
    const s = fs.readFileSync(path.join(root, page), 'utf8');
    assert.ok(s.includes('med-sync-remote-applied') && s.includes('onRemoteSyncApplied'), page + ' 未订阅远端拉取刷新事件');
  }
  assert.ok(fs.readFileSync(path.join(root, 'App.vue'), 'utf8').includes('requestRemotePull'));
});

await checkAsync('android-update：版本比较 / 清单规范化 / 应用内更新接线', async () => {
  const au = (await import('../src/platform/android-update.js')).default;
  assert.equal(au.compareVersions('0.4.3', '0.4.2'), 1);
  assert.equal(au.compareVersions('v0.4.3', '0.4.3'), 0);
  assert.equal(au.compareVersions('0.4.2', '0.4.3'), -1);
  assert.throws(() => au.compareVersions('bad', '0.4.2'), /版本号/);

  const orig = uni.request;
  let seenUrl = '';
  uni.request = (opts) => {
    seenUrl = opts.url;
    opts.success({
      statusCode: 200,
      data: { version: '0.4.3', androidUrl: 'https://cdn/a.apk', androidMirrorUrl: 'https://gh/a.apk', androidSha256: 'a'.repeat(64), androidSize: 1234, notes: '更新说明' },
    });
  };
  try {
    const r = await au.checkForUpdate({ currentUrl: '', currentVersion: '0.4.2' });
    assert.equal(r.available, true);
    assert.equal(r.latest, '0.4.3');
    assert.equal(r.urls[0], 'https://cdn/a.apk');
    assert.equal(r.urls[1], 'https://gh/a.apk');
    assert.equal(r.sha256, 'a'.repeat(64));
    assert.equal(r.size, 1234);
    assert.ok(seenUrl.includes('tcloudbaseapp.com') && /[?&]_t=\d+/.test(seenUrl), 'CloudBase 清单请求应带防缓存时间戳');
    const r2 = await au.checkForUpdate({ currentVersion: '0.4.3' });
    assert.equal(r2.available, false);
    assert.ok(au.withCacheBust('https://x.tcloudbaseapp.com/a.json').includes('_t='));
    assert.equal(au.withCacheBust('https://api.github.com/x'), 'https://api.github.com/x');
  } finally {
    uni.request = orig;
  }

  const fallback = au.normalizeManifest({ version: '0.5.0' });
  assert.ok(fallback.urls[0].includes('/updates/android/med-cabin-android-v0.5.0.apk'));
  assert.ok(fallback.urls[1].includes('releases/download/v0.5.0/med-cabin-android-v0.5.0.apk'));
  const gh = au.normalizeManifest({
    tag_name: 'v0.4.3',
    assets: [{ name: 'med-cabin-android-v0.4.3.apk', browser_download_url: 'https://gh/dl/apk', size: 610094, digest: 'sha256:' + 'b'.repeat(64) }],
    body: 'notes', html_url: 'https://gh/release',
  });
  assert.equal(gh.version, '0.4.3');
  assert.equal(gh.sha256, 'b'.repeat(64));
  assert.equal(gh.size, 610094);
  assert.equal(gh.urls[0], 'https://gh/dl/apk');
  const badUrlFallback = au.normalizeManifest({ version: '0.4.3', androidUrl: 'not-url' });
  assert.ok(badUrlFallback.urls[0].includes('/updates/android/med-cabin-android-v0.4.3.apk'));
  assert.throws(() => au.normalizeManifest({ version: 'bad' }), /./);

  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const updatePageSrc = fs.readFileSync(path.join(appRoot, 'src/pages/update/update.vue'), 'utf8');
  assert.ok(updatePageSrc.includes('安卓端更新') && updatePageSrc.includes('checkAndroidUpdate') && updatePageSrc.includes('installAndroidUpdate') && updatePageSrc.includes('downloadAndInstall'));
  const settingsPageSrc = fs.readFileSync(path.join(appRoot, 'src/pages/settings/settings.vue'), 'utf8');
  assert.ok(!settingsPageSrc.includes('安卓端更新') && !settingsPageSrc.includes('桌面端更新'));
  const mainJava = fs.readFileSync(path.join(appRoot, 'android/src/com/medcabin/app/MainActivity.java'), 'utf8');
  assert.ok(mainJava.includes('new UpdateBridge(this, webView), "medAndroidUpdate"'));
  const bridgeJava = fs.readFileSync(path.join(appRoot, 'android/src/com/medcabin/app/UpdateBridge.java'), 'utf8');
  assert.ok(bridgeJava.includes('getVersionName') && bridgeJava.includes('getVersionCode') && bridgeJava.includes('downloadAndInstall') && bridgeJava.includes('SHA-256') && bridgeJava.includes('__medAndroidUpdateEvent'));
  const providerJava = fs.readFileSync(path.join(appRoot, 'android/src/com/medcabin/app/UpdateFileProvider.java'), 'utf8');
  assert.ok(providerJava.includes('com.medcabin.app.update') && providerJava.includes('openFile'));
  const manifest = fs.readFileSync(path.join(appRoot, 'android/AndroidManifest.xml'), 'utf8');
  assert.ok(manifest.includes('REQUEST_INSTALL_PACKAGES') && manifest.includes('UpdateFileProvider') && manifest.includes('com.medcabin.app.update'));
});

check('deepEqual 忽略对象键顺序、区分类型', () => {
  assert.equal(syncCore.deepEqual({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 }), true);
  assert.equal(syncCore.deepEqual({ a: 1 }, { a: 2 }), false);
  assert.equal(syncCore.deepEqual([1, 2], [2, 1]), false);
  assert.equal(syncCore.deepEqual(null, {}), false);
});

check('store.removeDoc / clearQA 写入同步墓碑，saveSettings 写入 updatedAt', () => {
  const id = 'doc_sync_tomb_test';
  store.addDoc({ id, name: 't.txt', ext: 'txt', kind: 'txt', size: 5, path: '', createdAt: Date.now(), status: 'ready', charCount: 5, chunkCount: 1 });
  store.saveChunks(id, [{ index: 0, page: null, text: 'hello' }]);
  store.removeDoc(id);
  const tomb = wx.getStorageSync('med_sync_tombstones_v1');
  assert.ok(tomb && tomb.docs && tomb.docs[id] > 0, '删除资料应写入 docs 墓碑');
  store.clearQA();
  const tomb2 = wx.getStorageSync('med_sync_tombstones_v1');
  assert.ok(tomb2.qaClearedAt > 0, '清空问答应写入 qaClearedAt');
  const saved = store.saveSettings({ provider: 'ark', model: 'doubao-seed-evolving' });
  assert.ok(saved.updatedAt > 0, '保存设置应写入 updatedAt');
});

// ---------- 汇总 ----------
console.log('\n==========================================');
console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
if (fail) {
  console.log('失败项：\n - ' + failures.join('\n - '));
  process.exit(1);
}
console.log('ALL APP CORE TESTS PASSED');
