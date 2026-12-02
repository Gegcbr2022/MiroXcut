// MiroXcut — главный процесс Electron (окно программы, файлы, сохранение, запись файла экспорта)
const { app, BrowserWindow, ipcMain, dialog, Menu, shell, protocol, clipboard } = require('electron');
const lic = require('./license.js');
const path = require('path');
const fs = require('fs/promises');
const fsn = require('fs');
const { Readable } = require('stream');

// The test build uses its own profile for projects and settings.
app.setPath('userData', path.join(app.getPath('appData'), 'MiroXcut-Test-5.6.8'));

// Свой адрес shaker:// — страница и видеофайлы с диска открываются с одного «сайта»,
// поэтому работает звук, перемотка и восстановление проекта после перезапуска.
protocol.registerSchemesAsPrivileged([{ scheme: 'shaker', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp',
};

// Отдаёт файл с поддержкой Range-запросов (нужно для перемотки видео)
async function serveFile(file, rangeHeader) {
  let st;
  try { st = await fs.stat(file); } catch { return new Response('not found', { status: 404 }); }
  if (!st.isFile()) return new Response('not found', { status: 404 });
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const size = st.size;
  const m = rangeHeader && /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (m && (m[1] || m[2])) {
    let start, end;
    if (m[1]) { start = +m[1]; end = m[2] ? Math.min(+m[2], size - 1) : size - 1; }
    else { start = Math.max(0, size - +m[2]); end = size - 1; }
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(Readable.toWeb(fsn.createReadStream(file, { start, end })), {
      status: 206,
      headers: { 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' },
    });
  }
  return new Response(Readable.toWeb(fsn.createReadStream(file)), { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } });
}

function handleShaker(req) {
  const u = new URL(req.url);
  if (u.host === 'app') {
    let p = decodeURIComponent(u.pathname);
    if (!p || p === '/') p = '/index.html';
    // Пока программа не активирована, окно получает только страницу активации — файлов редактора в нём просто нет
    if (!licOk && !PRE.has(p)) return new Response('forbidden', { status: 403 });
    const file = path.normalize(path.join(__dirname, p));
    if (!file.startsWith(__dirname + path.sep)) return new Response('forbidden', { status: 403 });
    return serveFile(file, null);
  }
  if (u.host === 'media') {
    if (!licOk) return new Response('forbidden', { status: 403 });
    const p = u.searchParams.get('p');
    if (!p || !path.isAbsolute(p)) return new Response('bad request', { status: 400 });
    return serveFile(p, req.headers.get('range'));
  }
  return new Response('not found', { status: 404 });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1600, height: 950, minWidth: 1100, minHeight: 680,
    backgroundColor: '#0c0c0e', title: 'MiroXcut Test', icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, devTools: !app.isPackaged, webviewTag: false },
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  mainWin = win;
  licOk = !!lic.status().ok;
  win.loadURL(licOk ? EDITOR : ACTIVATE);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('shaker://app/')) e.preventDefault(); });
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  win.on('closed', () => { if (mainWin === win) mainWin = null; });
}

// ===== Лицензия: ключ под код этого компьютера (без интернета) =====
// Решает только главный процесс: без ключа он открывает страницу активации и не отдаёт окну файлы редактора.
let licOk = false, mainWin = null;
const EDITOR = 'shaker://app/index.html', ACTIVATE = 'shaker://app/activate.html', PRE = new Set(['/activate.html', '/styles.css', '/icon.png']);
const toActivate = () => { if (mainWin && !mainWin.isDestroyed() && !mainWin.webContents.getURL().startsWith(ACTIVATE)) mainWin.loadURL(ACTIVATE); };
ipcMain.handle('lic-status', () => { const st = lic.status(); const was = licOk; licOk = !!st.ok; if (was && !licOk) toActivate(); return st; });
ipcMain.handle('lic-activate', (e, key) => { const st = lic.activate(String(key || '')); licOk = !!st.ok; return st; });
ipcMain.handle('lic-go', (e) => { licOk = !!lic.status().ok; const w = BrowserWindow.fromWebContents(e.sender); if (licOk && w) w.loadURL(EDITOR); return licOk; });
// ключи бывают на часы и минуты — срок проверяется и здесь, раз в 20 секунд
setInterval(() => { if (!licOk) return; const st = lic.status(); if (!st.ok) { licOk = false; toActivate(); } }, 20000);
ipcMain.handle('copy-text', (e, t) => { clipboard.writeText(String(t || '')); return true; });
const needLic = () => { if (!licOk) throw new Error('Программа не активирована'); };

// «Сохранить как…»
ipcMain.handle('save-file', async (event, { name, ext, data }) => {
  needLic();
  const win = BrowserWindow.fromWebContents(event.sender);
  const aud = ['wav', 'mp3', 'm4a'].includes(ext);
  const folder = app.getPath(ext === 'json' ? 'documents' : aud ? 'music' : 'videos');
  const filters = ext === 'json' ? [{ name: 'Проект MiroXcut', extensions: ['json'] }] : [{ name: aud ? 'Звук' : 'Видео', extensions: [ext] }];
  const res = await dialog.showSaveDialog(win, { defaultPath: path.join(folder, name), filters });
  if (res.canceled || !res.filePath) return { ok: false };
  await fs.writeFile(res.filePath, Buffer.from(data));
  return { ok: true, path: res.filePath };
});
// Экспорт «без потерь»: файл пишется на диск по кусочкам (кадры PNG могут занимать гигабайты — в памяти их не держим)
let wjob = null;
const wclose = async (del) => { const j = wjob; wjob = null; if (!j) return; try { await j.fh.close(); } catch (e) {} if (del) await fs.unlink(j.path).catch(() => {}); };
ipcMain.handle('out-pick', async (event, o) => {
  needLic();
  const win = BrowserWindow.fromWebContents(event.sender);
  const res = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('videos'), String(o.name || 'video')), filters: [{ name: 'Видео', extensions: [String(o.ext || 'mov')] }] });
  if (res.canceled || !res.filePath) return { ok: false };
  return { ok: true, path: res.filePath };
});
ipcMain.handle('w-open', async (event, p) => {
  needLic();
  await wclose(false);
  if (typeof p !== 'string' || !path.isAbsolute(p)) return { ok: false, error: 'нет пути' };
  try { wjob = { fh: await fs.open(p, 'w'), path: p, pos: 0 }; return { ok: true }; } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
ipcMain.handle('w-write', async (event, buf) => { needLic(); if (!wjob) throw new Error('файл не открыт'); const b = Buffer.from(buf), at = wjob.pos; await wjob.fh.write(b, 0, b.length, at); wjob.pos += b.length; return at; });
ipcMain.handle('w-patch', async (event, at, buf) => { needLic(); if (!wjob) throw new Error('файл не открыт'); const b = Buffer.from(buf); await wjob.fh.write(b, 0, b.length, at); return true; });
ipcMain.handle('w-close', async () => { if (!wjob) return { ok: false }; const p = wjob.path, size = wjob.pos; await wclose(false); return { ok: true, path: p, size }; });
ipcMain.handle('w-abort', async () => { await wclose(true); return true; });
app.on('before-quit', () => { if (wjob) wclose(true); });

ipcMain.handle('show-in-folder', (event, p) => { if (!licOk) return; if (typeof p === 'string' && p) shell.showItemInFolder(p); });

Menu.setApplicationMenu(null);
app.whenReady().then(() => {
  lic.init(app.getPath('userData'));
  protocol.handle('shaker', handleShaker);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

module.exports = { serveFile }; // для проверки
