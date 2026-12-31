// 把小程序端 miniprogram/utils + miniprogram/data 的 CommonJS 模块移植为 APP 端 ESM 模块。
// 用法：node scripts/port-core.mjs
//
// 说明：
//  - 转换只做「模块语法」层面的改写（require → import / module.exports → export default），
//    业务逻辑一行不改，保证 APP 与小程序两端算法一致；后续若小程序端修复 bug，重跑本脚本即可同步。
//  - wx.* 调用保持原样，由 src/platform/wx-shim.js 在运行时注入适配层。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_ROOT, '..');
const SRC_UTILS = path.join(REPO_ROOT, 'miniprogram', 'utils');
const SRC_DATA = path.join(REPO_ROOT, 'miniprogram', 'data');
const DEST_UTILS = path.join(APP_ROOT, 'src', 'core', 'utils');
const DEST_DATA = path.join(APP_ROOT, 'src', 'core', 'data');

const UTILS = [
  'format.js',
  'pdf-text.js',
  'medical-terms.js',
  'retriever.js',
  'qa.js',
  'parser.js',
  'doc-view.js',
  'files.js',
  'store.js',
  'llm.js',
  'cloud-kb.js',
  'page-images.js',
  'quiz.js',
  'pubmed.js',
  'literature.js',
  'journal-rank.js',
  'literature-oa.js',
  'literature-kb.js',
  'cloud-import.js',
  'mindmap.js',
  'features.js',
  'schedule.js',
];
const DATA = ['cloud-kb.js', 'qbank.js', 'subjects.js', 'experiments.js', 'sop-templates.js'];

function identFor(relPath, index) {
  const base = relPath.replace(/^\.+\//, '').replace(/\.js$/, '').replace(/[^A-Za-z0-9]+/g, '_');
  return `__mod${index}_${base}`;
}

function toEsm(source, relPath) {
  let code = source.replace(/\r\n/g, '\n');
  // 去掉 'use strict';（ESM 默认严格模式）
  code = code.replace(/^[ \t]*['"]use strict['"];?[ \t]*\n/gm, '');

  const imports = [];
  const map = new Map();
  let idx = 0;

  // 1) 收集所有 require('...')，分配唯一导入标识符
  code = code.replace(/require\(\s*['"]([^'"]+)['"]\s*\)/g, (m, req) => {
    let key = req;
    if (!map.has(key)) {
      const ident = identFor(req, idx++);
      map.set(key, ident);
      let target = req;
      if (!target.endsWith('.js')) target += '.js';
      imports.push(`import ${ident} from '${target}';`);
    }
    return map.get(key);
  });

  // 2) module.exports = → export default
  const exportCount = (code.match(/module\.exports\s*=/g) || []).length;
  if (exportCount !== 1) {
    throw new Error(`${relPath}: 期望 1 处 module.exports，实际 ${exportCount}`);
  }
  code = code.replace(/module\.exports\s*=/, 'export default');

  if (/\bexports\./.test(code)) {
    throw new Error(`${relPath}: 存在 exports.xxx 写法，需要人工处理`);
  }

  const header = imports.length ? imports.join('\n') + '\n\n' : '';
  return header + code;
}

function portFflate() {
  const src = fs.readFileSync(path.join(SRC_UTILS, 'vendor', 'fflate.js'), 'utf8');
  const destDir = path.join(DEST_UTILS, 'vendor');
  fs.mkdirSync(destDir, { recursive: true });
  // UMD：在 ESM 中补齐 module/exports，让 UMD 走 module.exports 分支，再默认导出
  const wrapped =
    '// fflate (MIT) —— 从 miniprogram/utils/vendor/fflate.js 原样移植，外层加 ESM 包装\n' +
    'const module = { exports: {} };\nconst exports = module.exports;\n' +
    src +
    '\n\nexport default module.exports;\n';
  fs.writeFileSync(path.join(destDir, 'fflate.js'), wrapped, 'utf8');
}

function main() {
  fs.mkdirSync(DEST_UTILS, { recursive: true });
  fs.mkdirSync(DEST_DATA, { recursive: true });
  portFflate();

  let count = 0;
  for (const name of UTILS) {
    const src = fs.readFileSync(path.join(SRC_UTILS, name), 'utf8');
    fs.writeFileSync(path.join(DEST_UTILS, name), toEsm(src, `utils/${name}`), 'utf8');
    count++;
  }
  for (const name of DATA) {
    const src = fs.readFileSync(path.join(SRC_DATA, name), 'utf8');
    fs.writeFileSync(path.join(DEST_DATA, name), toEsm(src, `data/${name}`), 'utf8');
    count++;
  }

  // APP 端为完整 AI 版：features.js 的 MODE 改为 full（小程序端保持 lite）
  const featPath = path.join(DEST_UTILS, 'features.js');
  let feat = fs.readFileSync(featPath, 'utf8');
  feat = feat.replace("const MODE = 'lite';", "const MODE = 'full';");
  feat = feat.replace('// 小程序功能开关：区分「微信小程序无 AI 版」与「完整 AI 版」', '// 功能开关（APP 端固定为 full 完整 AI 版；小程序端 lite 见 miniprogram/utils/features.js）');
  fs.writeFileSync(featPath, feat, 'utf8');

  // cloud-sync 在 APP 端不启用（资料只存本机）：提供最小空实现，满足 literature-kb 的条件调用
  fs.writeFileSync(
    path.join(DEST_UTILS, 'cloud-sync.js'),
    [
      '// APP 端占位：资料库不上传云端同步（小程序端 utils/cloud-sync.js 依赖 wx.cloud.database）',
      'function ready() { return false; }',
      'function pushDoc() { return Promise.reject(new Error("APP 端未开启云端同步")); }',
      'export default { ready: ready, pushDoc: pushDoc };',
      '',
    ].join('\n'),
    'utf8'
  );

  console.log(`ported ${count} modules -> src/core (utils/data)`);
}

main();
