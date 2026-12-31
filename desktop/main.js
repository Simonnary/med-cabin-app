// MED小屋 桌面端（Electron 壳）
// 用本机 127.0.0.1 的临时 HTTP 服务托管 H5 构建产物（web/ 目录），再用 BrowserWindow 载入。
// 为什么不用 file://：CloudBase 网关的 CORS 会拒绝 null origin（file://），但会回显 http://127.0.0.1:<port>。
const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');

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
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

let mainWindow = null;
let server = null;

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

  await mainWindow.loadURL('http://127.0.0.1:' + port + '/');

  // 构建自检：设环境变量 MED_SELFTEST_OUT=<结果文件>，加载 6 秒后把页面标题、正文摘要与跨域探测结果写入并退出
  if (process.env.MED_SELFTEST_OUT) {
    setTimeout(async () => {
      try {
        const info = await mainWindow.webContents.executeJavaScript(`
          (async () => {
            const out = { title: document.title, text: (document.body.innerText || '').slice(0, 300) };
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
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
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
