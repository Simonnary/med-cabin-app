// MED小屋 桌面端（Electron 壳）
// 用本机 127.0.0.1 的临时 HTTP 服务托管 H5 构建产物（web/ 目录），再用 BrowserWindow 载入。
// 为什么不用 file://：CloudBase 网关的 CORS 会拒绝 null origin（file://），但会回显 http://127.0.0.1:<port>。
const { app, BrowserWindow, shell, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawn } = require('child_process');
const updater = require('./updater.cjs');

const WEB_ROOT = path.join(__dirname, 'web');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};

// 固定端口段：让页面来源 http://127.0.0.1:<port> 跨次启动保持一致，
// localStorage / IndexedDB（登录态、资料库、设置、刷题记录等）才能持久保存；只有端口被占用时才顺延/回退随机端口。
const PREFERRED_PORTS = [48921, 48922, 48923, 48924, 48925, 48926, 48927, 48928];

function createLocalServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const rel = urlPath === '/' ? '/index.html' : urlPath;
        const target = path.normalize(path.join(WEB_ROOT, rel));
        if (!target.startsWith(WEB_ROOT)) {
          res.writeHead(403);
          res.end('forbidden');
          return;
        }
        let file = target;
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(WEB_ROOT, 'index.html');
        const ext = path.extname(file).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        fs.createReadStream(file).pipe(res);
      } catch (e) {
        res.writeHead(500);
        res.end('server error');
      }
    });
    let idx = 0;
    function tryListen() {
      const port = idx < PREFERRED_PORTS.length ? PREFERRED_PORTS[idx] : 0;
      const onError = (err) => {
        if (idx < PREFERRED_PORTS.length && err && err.code === 'EADDRINUSE') {
          idx++;
          tryListen();
          return;
        }
        reject(err);
      };
      server.once('error', onError);
      server.listen(port, '127.0.0.1', () => {
        server.removeListener('error', onError);
        resolve(server);
      });
    }
    tryListen();
  });
}

let mainWindow = null;
let server = null;
let updateBusy = false;
let pendingUpdate = null; // 已下载解压、等待用户确认重启的更新
let lastUpdateInfo = null;

function appVersion() {
  return process.env.MED_UPDATE_CURRENT_VERSION || app.getVersion();
}

function updateStatePath() {
  return path.join(app.getPath('userData'), 'update-state.json');
}

function loadUpdateState() {
  try {
    return JSON.parse(fs.readFileSync(updateStatePath(), 'utf8')) || {};
  } catch (e) {
    return {};
  }
}

function saveUpdateState(patch) {
  try {
    const next = Object.assign(loadUpdateState(), patch || {});
    fs.mkdirSync(path.dirname(updateStatePath()), { recursive: true });
    fs.writeFileSync(updateStatePath(), JSON.stringify(next, null, 2), 'utf8');
  } catch (e) { /* ignore */ }
}

async function checkForUpdates() {
  const info = await updater.checkForUpdate({
    currentVersion: appVersion(),
    urls: updater.manifestUrls(process.env),
    timeoutMs: 12000,
  });
  lastUpdateInfo = info;
  return info;
}

// 启动自动检查发现新版本时的原生弹窗；选「稍后」会记住该版本，下次启动不再重复打扰（手动检查不受影响）
async function promptAndInstall(info) {
  const lines = [];
  lines.push('当前版本 v' + info.current + '，最新版本 v' + info.latest + '。');
  if (info.size) lines.push('安装包约 ' + (info.size / 1024 / 1024).toFixed(1) + ' MB。');
  if (info.notes) lines.push('', info.notes.length > 500 ? info.notes.slice(0, 500) + '…' : info.notes);
  lines.push('', '是否现在下载并更新？下载完成后会提示重启应用以完成安装。');
  const r = await dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: '发现新版本',
    message: '发现新版本 v' + info.latest,
    detail: lines.join('\n'),
    buttons: ['稍后', '立即更新'],
    defaultId: 1,
    cancelId: 0,
    noLink: true,
  });
  if (r.response !== 1) {
    saveUpdateState({ skippedVersion: info.latest });
    return { ok: true, skipped: true };
  }
  return downloadAndApply(info);
}

async function downloadAndApply(info) {
  if (updateBusy) return { ok: false, error: '正在更新中，请稍候' };
  if (!info || !info.available) return { ok: false, error: '当前已是最新版本' };
  updateBusy = true;
  const win = mainWindow;
  const setProgress = (v) => {
    try {
      if (win && !win.isDestroyed()) win.setProgressBar(v);
    } catch (e) { /* ignore */ }
  };
  try {
    const exePath = app.getPath('exe');
    const installDir = path.dirname(exePath);
    const exeName = path.basename(exePath);
    const tempDir = app.getPath('temp');
    let prepared = pendingUpdate;
    if (!prepared || prepared.version !== info.latest || !fs.existsSync(prepared.stagingDir)) {
      if (!updater.canWriteDir(installDir)) {
        const r = await dialog.showMessageBox(win, {
          type: 'warning',
          title: '无法自动更新',
          message: '当前程序目录不可写，无法自动更新',
          detail: '请手动下载新版本压缩包并解压覆盖：\n' + (info.htmlUrl || info.urls[0]),
          buttons: ['取消', '打开下载页'],
          defaultId: 1,
          cancelId: 0,
          noLink: true,
        });
        if (r.response === 1) shell.openExternal(info.htmlUrl || info.urls[0]);
        return { ok: false, error: '程序目录不可写' };
      }
      setProgress(0.02);
      prepared = await updater.prepareUpdate({
        info: info,
        tempDir: tempDir,
        installDir: installDir,
        exeName: exeName,
        onProgress: (p) => setProgress(Math.max(0.02, Math.min(1, p))),
      });
      pendingUpdate = prepared;
    }
    setProgress(-1);
    const r = await dialog.showMessageBox(win, {
      type: 'info',
      title: '更新已就绪',
      message: '新版本 v' + prepared.version + ' 已下载完成',
      detail: '点击「立即重启」会替换程序文件并重新启动 MED小屋；稍后重启则保留本次已下载的更新包。',
      buttons: ['稍后重启', '立即重启'],
      defaultId: 1,
      cancelId: 0,
      noLink: true,
    });
    if (r.response !== 1) return { ok: true, ready: true, pendingRestart: true, version: prepared.version };
    applyPreparedUpdate(prepared);
    return { ok: true, ready: true, restarting: true, version: prepared.version };
  } catch (e) {
    setProgress(-1);
    const msg = (e && e.message) || '更新失败';
    try {
      await dialog.showMessageBox(win, {
        type: 'error',
        title: '更新失败',
        message: msg,
        detail: '请稍后重试，或手动下载新版本覆盖安装：\n' + (info.htmlUrl || (info.urls && info.urls[0]) || ''),
        buttons: ['知道了'],
        noLink: true,
      });
    } catch (e2) { /* ignore */ }
    return { ok: false, error: msg };
  } finally {
    updateBusy = false;
  }
}

function applyPreparedUpdate(prepared) {
  try {
    const tempDir = app.getPath('temp');
    const scriptPath = path.join(tempDir, 'medcabin-apply-update-' + Date.now() + '.ps1');
    updater.writeApplyScript(scriptPath);
    const env = Object.assign({}, process.env, {
      MED_UPDATE_PID: String(process.pid),
      MED_UPDATE_SRC: prepared.stagingDir,
      MED_UPDATE_DST: prepared.installDir,
      MED_UPDATE_EXE: prepared.exeName,
      MED_UPDATE_ZIP: prepared.zipPath,
    });
    const child = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath,
    ], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: env,
    });
    child.unref();
    setTimeout(() => app.quit(), 400);
  } catch (e) {
    dialog.showErrorBox('更新失败', '无法启动更新程序：' + ((e && e.message) || e));
  }
}

async function autoCheckForUpdates() {
  if (process.env.MED_UPDATE_DISABLE_AUTO === '1') return;
  if (!app.isPackaged && process.env.MED_UPDATE_FORCE_AUTO !== '1') return;
  try {
    const info = await checkForUpdates();
    if (!info.available) return;
    if (loadUpdateState().skippedVersion === info.latest) return;
    await promptAndInstall(info);
  } catch (e) { /* 启动静默检查失败不打扰用户 */ }
}

function setupUpdateIpc() {
  ipcMain.handle('med-update:version', () => ({ version: appVersion(), isDesktop: true }));
  ipcMain.handle('med-update:check', async () => {
    try {
      const info = await checkForUpdates();
      return {
        ok: true,
        current: info.current,
        latest: info.latest,
        available: !!info.available,
        notes: info.notes || '',
        size: info.size || 0,
        htmlUrl: info.htmlUrl || '',
      };
    } catch (e) {
      return { ok: false, error: (e && e.message) || '检查更新失败' };
    }
  });
  ipcMain.handle('med-update:install', async () => {
    try {
      let info = lastUpdateInfo;
      if (!info || !info.available) info = await checkForUpdates();
      if (!info.available) return { ok: false, error: '当前已是最新版本' };
      return await downloadAndApply(info);
    } catch (e) {
      return { ok: false, error: (e && e.message) || '更新失败' };
    }
  });
}

async function createWindow() {
  server = await createLocalServer();
  const port = server.address().port;
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 840,
    minWidth: 380,
    minHeight: 600,
    title: 'MED小屋',
    autoHideMenuBar: true,
    backgroundColor: '#f5f6fb',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  mainWindow.setMenuBarVisibility(false);

  // 站外链接（文献原文、Sci-Hub 提示里的网址等）交给系统浏览器，不在应用窗口里跳走
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://127.0.0.1:' + port)) {
      e.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  const route = process.env.MED_SELFTEST_ROUTE ? '#/' + String(process.env.MED_SELFTEST_ROUTE).replace(/^\/+/, '') : '';
  await mainWindow.loadURL('http://127.0.0.1:' + port + '/' + route);

  // 构建自检：设环境变量 MED_SELFTEST_OUT=<结果文件>，加载 6 秒后把页面标题、正文摘要与跨域探测结果写入并退出
  if (process.env.MED_SELFTEST_OUT) {
    setTimeout(async () => {
      try {
        const checkUpdateInSelftest = process.env.MED_SELFTEST_UPDATE === '1' ? 'true' : 'false';
        const info = await mainWindow.webContents.executeJavaScript(`
          (async () => {
            const out = {
              title: document.title,
              text: (document.body.innerText || '').slice(0, 300),
              hasUpdateCard: (document.body.innerText || '').indexOf('桌面端更新') >= 0,
              desktopBridge: !!(window.medDesktopUpdate && window.medDesktopUpdate.isDesktop),
            };
            try {
              if (window.medDesktopUpdate) out.desktopVersion = (await window.medDesktopUpdate.getVersion()).version;
              if (window.medDesktopUpdate && ${checkUpdateInSelftest}) out.updateCheck = await window.medDesktopUpdate.check();
            } catch (e) {
              out.bridgeError = String(e);
            }
            try {
              const r = await fetch('https://med-cabin-d4ge2uvfy41e2e806.api.tcloudbasegateway.com/v1/functions/medImport', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test' },
                body: JSON.stringify({ action: 'ping' }),
              });
              out.corsProbe = { ok: true, status: r.status };
            } catch (e) {
              out.corsProbe = { ok: false, error: String(e) };
            }
            return out;
          })()
        `);
        fs.writeFileSync(process.env.MED_SELFTEST_OUT, JSON.stringify(info, null, 2), 'utf8');
      } catch (e) {
        fs.writeFileSync(process.env.MED_SELFTEST_OUT, JSON.stringify({ error: String(e) }), 'utf8');
      }
      app.exit(0);
    }, 6000);
  } else {
    setTimeout(() => { autoCheckForUpdates().catch(() => {}); }, 5000);
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  setupUpdateIpc();
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(createWindow);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  app.on('window-all-closed', () => {
    if (server) {
      try {
        server.close();
      } catch (e) { /* ignore */ }
    }
    app.quit();
  });
}
