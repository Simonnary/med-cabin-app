// MED小屋 桌面端自动更新核心逻辑（纯 Node，无 Electron 依赖，主进程与 tests/run.mjs 共用）
//
// 发布链路：每个 GitHub Release 附带 med-cabin-desktop-win-x64-v<版本>.zip 与 latest.json；
// 更新检查优先读 CloudBase 静态托管上的 updates/desktop/latest.json（国内更快，未部署时 404 自动跳过），
// 读不到再回退 GitHub Releases 最新发布 API（无需额外维护清单）。
// 安装方式：下载 zip → 校验 SHA-256 → 解压到临时目录 → 由隐藏 PowerShell 脚本等待本进程退出后
// 用 robocopy 覆盖程序目录并重新启动新版本（便携版没有安装器，所以不用覆盖运行中的 exe）。
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const CLOUDBASE_MANIFEST_URL = 'https://med-cabin-d4ge2uvfy41e2e806-1584943889.tcloudbaseapp.com/updates/desktop/latest.json';
const GITHUB_LATEST_RELEASE_API = 'https://api.github.com/repos/Simonnary/med-cabin-app/releases/latest';
const DESKTOP_ASSET_PREFIX = 'med-cabin-desktop-win-x64-v';
const USER_AGENT = 'MEDCabinDesktopUpdater';

function parseVersion(v) {
  const m = String(v == null ? '' : v).trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function normalizeVersion(v) {
  const p = parseVersion(v);
  return p ? p.join('.') : '';
}

function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) throw new Error('版本号格式不正确：' + (pa ? b : a));
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

function isHttpUrl(u) {
  return /^https?:\/\//i.test(String(u || ''));
}

// 把两种来源统一成 { version, urls, sha256, size, notes, publishedAt, htmlUrl }：
// ① 自建清单 latest.json：{ version, url, mirrorUrl?, urls?, sha256?, size?, notes?, publishedAt?, htmlUrl? }
// ② GitHub Releases API /releases/latest：{ tag_name, assets:[{name, browser_download_url, size, digest?}], body, published_at, html_url }
function normalizeManifest(raw) {
  let data = raw;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch (e) {
      throw new Error('更新清单不是合法 JSON');
    }
  }
  if (!data || typeof data !== 'object') throw new Error('更新清单格式不正确');

  if (data.tag_name || Array.isArray(data.assets)) {
    const version = normalizeVersion(data.tag_name || data.name);
    if (!version) throw new Error('发布信息缺少版本号');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    let asset = assets.find((a) => a && a.name === DESKTOP_ASSET_PREFIX + version + '.zip');
    if (!asset) {
      asset = assets.find((a) => a && typeof a.name === 'string' && a.name.indexOf(DESKTOP_ASSET_PREFIX) === 0 && /\.zip$/i.test(a.name));
    }
    if (!asset || !isHttpUrl(asset.browser_download_url)) throw new Error('该版本未提供 Windows 桌面端安装包');
    let sha256 = '';
    const digest = String(asset.digest || '').toLowerCase();
    if (/^sha256:[0-9a-f]{64}$/.test(digest)) sha256 = digest.slice(7);
    return {
      version: version,
      urls: [asset.browser_download_url],
      sha256: sha256,
      size: Number(asset.size) || 0,
      notes: String(data.body || '').trim(),
      publishedAt: data.published_at || '',
      htmlUrl: data.html_url || '',
    };
  }

  const version = normalizeVersion(data.version);
  if (!version) throw new Error('更新清单缺少正确版本号');
  const urls = [];
  if (data.url) urls.push(String(data.url));
  if (data.mirrorUrl) urls.push(String(data.mirrorUrl));
  if (Array.isArray(data.urls)) data.urls.forEach((u) => urls.push(String(u)));
  const valid = urls.filter(isHttpUrl).filter((u, i, arr) => arr.indexOf(u) === i);
  if (!valid.length) throw new Error('更新清单缺少下载地址');
  const sha256 = String(data.sha256 || '').toLowerCase();
  return {
    version: version,
    urls: valid,
    sha256: /^[0-9a-f]{64}$/.test(sha256) ? sha256 : '',
    size: Number(data.size) || 0,
    notes: String(data.notes || '').trim(),
    publishedAt: data.publishedAt || '',
    htmlUrl: data.htmlUrl || '',
  };
}

function evaluateUpdate(currentVersion, manifest) {
  const cur = normalizeVersion(currentVersion);
  if (!cur) throw new Error('当前版本号格式不正确：' + currentVersion);
  const m = manifest && Array.isArray(manifest.urls) ? manifest : normalizeManifest(manifest);
  const available = compareVersions(m.version, cur) > 0;
  return {
    available: available,
    current: cur,
    latest: m.version,
    notes: m.notes || '',
    urls: m.urls,
    sha256: m.sha256 || '',
    size: m.size || 0,
    publishedAt: m.publishedAt || '',
    htmlUrl: m.htmlUrl || '',
  };
}

function manifestUrls(env) {
  const custom = env && env.MED_UPDATE_MANIFEST_URL;
  if (custom) {
    return String(custom).split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [CLOUDBASE_MANIFEST_URL, GITHUB_LATEST_RELEASE_API];
}

function httpGetBuffer(url, opts) {
  const timeoutMs = (opts && opts.timeoutMs) || 15000;
  const maxRedirects = 5;
  const headers = Object.assign({ 'User-Agent': USER_AGENT }, (opts && opts.headers) || {});
  return new Promise((resolve, reject) => {
    let redirects = 0;
    let settled = false;
    function fail(err) {
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error(String(err)));
    }
    function go(target) {
      let lib;
      try {
        lib = /^https:/i.test(target) ? https : http;
      } catch (e) {
        fail(e);
        return;
      }
      const req = lib.get(target, { headers: headers }, (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          redirects++;
          if (redirects > maxRedirects) { fail(new Error('重定向次数过多')); return; }
          let next;
          try { next = new URL(res.headers.location, target).toString(); } catch (e) { fail(e); return; }
          go(next);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          fail(new Error('请求失败 HTTP ' + status));
          return;
        }
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > 1024 * 1024) {
            req.destroy();
            fail(new Error('响应过大'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          if (settled) return;
          settled = true;
          resolve(Buffer.concat(chunks));
        });
        res.on('error', fail);
      });
      req.setTimeout(timeoutMs, () => { req.destroy(new Error('请求超时')); });
      req.on('error', fail);
    }
    go(String(url));
  });
}

async function checkForUpdate(opts) {
  const o = opts || {};
  const urls = o.urls ? (Array.isArray(o.urls) ? o.urls : [o.urls]) : manifestUrls(null);
  const timeoutMs = o.timeoutMs || 12000;
  let lastErr = null;
  for (let i = 0; i < urls.length; i++) {
    try {
      const buf = await httpGetBuffer(urls[i], { timeoutMs: timeoutMs, headers: { Accept: 'application/json' } });
      const manifest = normalizeManifest(JSON.parse(buf.toString('utf8')));
      const info = evaluateUpdate(o.currentVersion, manifest);
      info.source = urls[i];
      return info;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('检查更新失败：没有可用的更新源');
}

function downloadToFile(url, destPath, opts) {
  const o = opts || {};
  const timeoutMs = o.timeoutMs || 30000;
  const onProgress = o.onProgress || function () {};
  const maxRedirects = 5;
  const headers = Object.assign({ 'User-Agent': USER_AGENT }, o.headers || {});
  return new Promise((resolve, reject) => {
    let redirects = 0;
    let settled = false;
    function fail(err) {
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error(String(err)));
    }
    function go(target) {
      const lib = /^https:/i.test(target) ? https : http;
      const req = lib.get(target, { headers: headers }, (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          redirects++;
          if (redirects > maxRedirects) { fail(new Error('重定向次数过多')); return; }
          let next;
          try { next = new URL(res.headers.location, target).toString(); } catch (e) { fail(e); return; }
          go(next);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          fail(new Error('下载失败 HTTP ' + status));
          return;
        }
        const total = Number(res.headers['content-length'] || 0) || 0;
        let received = 0;
        const out = fs.createWriteStream(destPath);
        out.on('error', fail);
        out.on('finish', () => {
          if (settled) return;
          settled = true;
          resolve({ bytes: received });
        });
        res.on('error', fail);
        res.on('data', (chunk) => {
          received += chunk.length;
          if (total) {
            try { onProgress(Math.min(1, received / total)); } catch (e) { /* ignore */ }
          }
        });
        res.pipe(out);
      });
      req.setTimeout(timeoutMs, () => { req.destroy(new Error('下载超时')); });
      req.on('error', fail);
    }
    go(String(url));
  });
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function canWriteDir(dir) {
  try {
    const probe = path.join(dir, '.med-update-probe-' + process.pid);
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe, { force: true });
    return true;
  } catch (e) {
    return false;
  }
}

function extractZip(zipPath, destDir) {
  if (process.platform !== 'win32') throw new Error('桌面端自动更新目前仅支持 Windows');
  fs.mkdirSync(destDir, { recursive: true });
  try {
    execFileSync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Expand-Archive -LiteralPath $env:MED_UPDATE_ZIP_SRC -DestinationPath $env:MED_UPDATE_ZIP_DST -Force',
    ], {
      env: Object.assign({}, process.env, { MED_UPDATE_ZIP_SRC: zipPath, MED_UPDATE_ZIP_DST: destDir }),
      stdio: 'pipe',
      windowsHide: true,
    });
  } catch (e) {
    const stderr = e && e.stderr ? String(e.stderr).trim() : '';
    throw new Error('解压更新包失败' + (stderr ? '：' + stderr.slice(0, 200) : ''));
  }
}

// 下载 → 校验 → 解压到临时目录；返回后续覆盖安装所需的路径信息。
// opts: { info(来自 checkForUpdate), tempDir, installDir, exeName, onProgress, timeoutMs }
async function prepareUpdate(opts) {
  const o = opts || {};
  const info = o.info;
  if (!info || !info.available) throw new Error('没有可用的更新');
  if (!parseVersion(info.latest)) throw new Error('更新版本号格式不正确');
  if (!o.tempDir || !o.installDir) throw new Error('缺少临时目录或安装目录参数');
  const exeName = o.exeName || 'MED小屋.exe';
  fs.mkdirSync(o.tempDir, { recursive: true });
  const zipPath = path.join(o.tempDir, 'medcabin-update-v' + info.latest + '.zip');
  const stagingDir = path.join(o.tempDir, 'medcabin-update-v' + info.latest + '-' + Date.now());
  const urls = Array.isArray(info.urls) ? info.urls : [];
  let lastErr = null;
  let downloaded = false;
  for (let i = 0; i < urls.length; i++) {
    try {
      try { fs.rmSync(zipPath, { force: true }); } catch (e) { /* ignore */ }
      await downloadToFile(urls[i], zipPath, { onProgress: o.onProgress, timeoutMs: o.timeoutMs });
      downloaded = true;
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!downloaded) {
    try { fs.rmSync(zipPath, { force: true }); } catch (e) { /* ignore */ }
    throw new Error('下载更新失败：' + ((lastErr && lastErr.message) || '网络错误'));
  }
  if (info.sha256) {
    const actual = await sha256File(zipPath);
    if (actual !== String(info.sha256).toLowerCase()) {
      try { fs.rmSync(zipPath, { force: true }); } catch (e) { /* ignore */ }
      throw new Error('更新包校验失败（SHA-256 不匹配）');
    }
  }
  try {
    try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
    extractZip(zipPath, stagingDir);
    if (!fs.existsSync(path.join(stagingDir, exeName))) throw new Error('更新包内容不完整（缺少 ' + exeName + '）');
    if (!fs.existsSync(path.join(stagingDir, 'resources', 'app', 'main.js'))) throw new Error('更新包内容不完整（缺少主程序脚本）');
  } catch (e) {
    try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch (e2) { /* ignore */ }
    throw e;
  }
  return { version: info.latest, zipPath: zipPath, stagingDir: stagingDir, installDir: o.installDir, exeName: exeName };
}

// 生成应用更新用的 PowerShell 脚本（纯 ASCII；中文路径通过环境变量传入，避免编码问题）。
// 环境变量：MED_UPDATE_PID 当前进程 PID、MED_UPDATE_SRC 解压目录、MED_UPDATE_DST 程序目录、
//          MED_UPDATE_EXE 程序 exe 文件名、MED_UPDATE_ZIP 更新包路径。
// 成功启动新版本后清理暂存/脚本/日志；失败（robocopy 返回码 >= 8）时重启旧版本并保留 %TEMP%/medcabin-update.log 供排查。
function buildApplyScript() {
  return [
    '# MED Cabin desktop auto-update applier (generated; ASCII only, paths come from env vars)',
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$log = Join-Path $env:TEMP 'medcabin-update.log'",
    'function Write-UpdateLog([string]$m) {',
    '  try { Add-Content -LiteralPath $log -Value ((Get-Date -Format "yyyy-MM-dd HH:mm:ss") + " " + $m) -Encoding UTF8 } catch { }',
    '}',
    'try { Remove-Item -Force -LiteralPath $log } catch { }',
    'Write-UpdateLog "apply script started"',
    '$targetPid = [int]$env:MED_UPDATE_PID',
    'if ($targetPid -gt 0) {',
    '  for ($i = 0; $i -lt 120; $i++) {',
    '    if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) { break }',
    '    Start-Sleep -Milliseconds 500',
    '  }',
    '}',
    'Start-Sleep -Milliseconds 1200',
    '$src = $env:MED_UPDATE_SRC',
    '$dst = $env:MED_UPDATE_DST',
    '$exe = $env:MED_UPDATE_EXE',
    '$zip = $env:MED_UPDATE_ZIP',
    'Write-UpdateLog ("copying " + $src + " -> " + $dst)',
    'robocopy $src $dst /E /IS /IT /NFL /NDL /NJH /NJS /R:3 /W:1 | Out-Null',
    '$rc = $LASTEXITCODE',
    'Write-UpdateLog ("robocopy exit " + $rc)',
    'if ($rc -ge 8) {',
    '  Write-UpdateLog "robocopy failed; restarting existing version"',
    '  Start-Process -FilePath (Join-Path $dst $exe) -WorkingDirectory $dst',
    '  Remove-Item -Recurse -Force -LiteralPath $src',
    '  Remove-Item -Force -LiteralPath $zip',
    '  Remove-Item -Force -LiteralPath $MyInvocation.MyCommand.Path',
    '  exit 1',
    '}',
    'Write-UpdateLog "starting new version"',
    'Start-Process -FilePath (Join-Path $dst $exe) -WorkingDirectory $dst',
    'Remove-Item -Recurse -Force -LiteralPath $src',
    'Remove-Item -Force -LiteralPath $zip',
    'Remove-Item -Force -LiteralPath $log',
    'Remove-Item -Force -LiteralPath $MyInvocation.MyCommand.Path',
    '',
  ].join('\r\n');
}

// Windows 启动更新脚本必须脱离 Electron 的作业对象/进程组：Electron 调用 app.quit() 退出时
// 会回收直接 spawn 的子进程（即使 detached: true），导致脚本在等待旧进程退出时被终止、更新不生效。
// 经 cmd.exe /c start 由 Shell 启动独立 powershell 进程可存活到 Electron 退出之后。
function buildWindowsApplyLaunch(scriptPath) {
  const script = String(scriptPath || '');
  return {
    command: 'cmd.exe',
    args: ['/d', '/c', 'start', '""', '/min', 'powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script],
  };
}

function writeApplyScript(scriptPath) {
  fs.mkdirSync(path.dirname(scriptPath), { recursive: true });
  fs.writeFileSync(scriptPath, buildApplyScript(), 'ascii');
  return scriptPath;
}

module.exports = {
  CLOUDBASE_MANIFEST_URL: CLOUDBASE_MANIFEST_URL,
  GITHUB_LATEST_RELEASE_API: GITHUB_LATEST_RELEASE_API,
  parseVersion: parseVersion,
  normalizeVersion: normalizeVersion,
  compareVersions: compareVersions,
  normalizeManifest: normalizeManifest,
  evaluateUpdate: evaluateUpdate,
  manifestUrls: manifestUrls,
  checkForUpdate: checkForUpdate,
  downloadToFile: downloadToFile,
  sha256File: sha256File,
  canWriteDir: canWriteDir,
  extractZip: extractZip,
  prepareUpdate: prepareUpdate,
  buildApplyScript: buildApplyScript,
  buildWindowsApplyLaunch: buildWindowsApplyLaunch,
  writeApplyScript: writeApplyScript,
};
