// 打包桌面端：把 dist/build/h5 复制到 desktop/web，再把 electron 的 dist 与 app 组装成可分发目录并 zip。
// 用法（在 med-cabin-app 根目录先执行 npm run build:h5，再在 desktop 目录 npm install）：
//   node desktop/pack.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const h5 = path.join(appRoot, 'dist', 'build', 'h5');
const web = path.join(here, 'web');
const electronDist = path.join(here, 'node_modules', 'electron', 'dist');
const outRoot = path.join(appRoot, 'dist', 'desktop');
// 组装目录放在系统临时目录：避免上次产物被安全软件 / 索引服务短暂占用时 EBUSY 删不掉旧目录
const stageRoot = path.join(os.tmpdir(), 'medcabin-desktop-pack');
const outDir = path.join(stageRoot, 'MED小屋-win-x64');
const pkg = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));

// 注意：不用 fs.cpSync —— 本机 Node 22.23 在 Windows 上递归 cpSync 会 0xC0000409 崩溃，这里手写递归复制
// skipNames：复制时跳过的文件名（如 Electron 自带的示例应用 default_app.asar）
function copyDir(src, dst, skipNames) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skipNames && skipNames.indexOf(e.name) >= 0) continue;
    const a = path.join(src, e.name);
    const b = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(a, b, skipNames);
    else fs.copyFileSync(a, b);
  }
}

if (!fs.existsSync(path.join(h5, 'index.html'))) {
  console.error('缺少 dist/build/h5，请先在项目根目录执行 npm run build:h5');
  process.exit(1);
}
if (!fs.existsSync(electronDist)) {
  console.error('缺少 electron，请先在 desktop 目录执行 npm install');
  process.exit(1);
}

console.log('[1/4] 复制 H5 构建产物 → desktop/web');
fs.rmSync(web, { recursive: true, force: true });
copyDir(h5, web);

console.log('[2/4] 复制 electron 运行时 → 临时组装目录');
try { fs.rmSync(stageRoot, { recursive: true, force: true }); } catch (e) { /* 上次残留删不掉也不影响本次换目录 */ }
fs.mkdirSync(stageRoot, { recursive: true });
copyDir(electronDist, outDir, ['default_app.asar']);
fs.renameSync(path.join(outDir, 'electron.exe'), path.join(outDir, 'MED小屋.exe'));

console.log('[3/4] 写入 resources/app（壳代码 + web 资源）');
const appDir = path.join(outDir, 'resources', 'app');
fs.mkdirSync(appDir, { recursive: true });
const appPkg = { ...pkg };
delete appPkg.devDependencies;
delete appPkg.scripts;
fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify(appPkg, null, 2), 'utf8');
fs.copyFileSync(path.join(here, 'main.js'), path.join(appDir, 'main.js'));
fs.copyFileSync(path.join(here, 'preload.js'), path.join(appDir, 'preload.js'));
fs.copyFileSync(path.join(here, 'updater.cjs'), path.join(appDir, 'updater.cjs'));
copyDir(web, path.join(appDir, 'web'));
fs.writeFileSync(
  path.join(outDir, '使用说明.txt'),
  'MED小屋 APP 桌面端（Windows x64）\r\n\r\n解压后双击「MED小屋.exe」即可使用。\r\n自动更新：启动时自动检查新版本并弹窗提示，也可在「我的 → 设置 → 桌面端更新」手动检查；下载完成后点「立即重启」自动替换并重启（请把程序放在有写入权限的目录）。\r\n首次使用 AI 问答：进入「我的 → 设置 → AI 模型设置」，可填自己的 API Key（火山方舟 / 智谱 / DeepSeek），或打开「云端代理」并填入代理口令（关注作者公众号并发送「小程序API」获取）。\r\n刷题 / 知识库 / 实验 / 文献速递无需 Key 即可使用；问答下方可对回答点赞 / 点踩纠正 / 反馈给作者。\r\n',
  'utf8'
);

console.log('[4/4] 压缩 zip');
const zipName = `med-cabin-desktop-win-x64-v${pkg.version}.zip`;
const zipPath = path.join(outRoot, zipName);
fs.mkdirSync(outRoot, { recursive: true });
fs.rmSync(zipPath, { force: true });
execFileSync(
  'powershell.exe',
  ['-NoProfile', '-Command', `Compress-Archive -Path "${outDir}\\*" -DestinationPath "${zipPath}" -CompressionLevel Optimal`],
  { stdio: 'inherit' }
);

const mb = (n) => (n / 1024 / 1024).toFixed(1) + ' MB';

// 生成自动更新清单：latest.json 随 zip 一起放到 GitHub Release 附件（并可选镜像到 CloudBase 静态托管）
const zipSize = fs.statSync(zipPath).size;
const hash = crypto.createHash('sha256');
const fd = fs.openSync(zipPath, 'r');
const buf = Buffer.alloc(1024 * 1024);
let read = 0;
while ((read = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, read));
fs.closeSync(fd);
const manifest = {
  version: pkg.version,
  url: `https://github.com/Simonnary/med-cabin-app/releases/download/v${pkg.version}/${zipName}`,
  sha256: hash.digest('hex'),
  size: zipSize,
  publishedAt: new Date().toISOString(),
  notes: process.env.MED_UPDATE_NOTES || '',
};
if (process.env.MED_UPDATE_MIRROR_URL) manifest.mirrorUrl = process.env.MED_UPDATE_MIRROR_URL;
const manifestPath = path.join(outRoot, 'latest.json');
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log('OK 目录:', outDir);
console.log('OK 压缩包:', zipPath, mb(zipSize));
console.log('OK 更新清单:', manifestPath);
console.log('发布提醒：把 zip 与 latest.json 上传到 GitHub Release（tag v' + pkg.version + '）；可选把 latest.json 部署到 CloudBase 静态托管 updates/desktop/latest.json 作为国内更新源。');
