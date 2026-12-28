'use strict';
/**
 * FrameScript Studio desktop shell.
 *
 * Starts the bundled API server on a free local port, then shows the web app in a
 * native window. The Gemini key is entered once in Settings and stored encrypted
 * with the operating system's keychain (Electron safeStorage).
 */
const { app, BrowserWindow, Menu, dialog, ipcMain, safeStorage, shell } = require('electron');
const { fork } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');

let mainWindow = null;
let settingsWindow = null;
let serverProcess = null;
let serverUrl = '';
let quitting = false;

// ---------- settings (API key) ----------
const configPath = () => path.join(app.getPath('userData'), 'config.json');

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), 'utf8'));
  } catch {
    return {};
  }
}

function writeConfig(config) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config), { mode: 0o600 });
}

function loadApiKey() {
  const cfg = readConfig();
  try {
    if (cfg.encryptedKey && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(cfg.encryptedKey, 'base64'));
    }
  } catch {
    /* fall through */
  }
  return cfg.plainKey || process.env.GEMINI_API_KEY || '';
}

function encryptVal(val) {
  if (safeStorage.isEncryptionAvailable()) {
    return { enc: safeStorage.encryptString(val).toString('base64') };
  }
  return { plain: val };
}

function decryptVal(encVal, plainVal) {
  try {
    if (encVal && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(encVal, 'base64'));
    }
  } catch { /* fall through */ }
  return plainVal || '';
}

function loadDriveCreds() {
  const cfg = readConfig();
  return {
    clientId: (cfg.driveClientId || process.env.GOOGLE_DESKTOP_CLIENT_ID || '').trim(),
    clientSecret: decryptVal(cfg.encryptedDriveSecret, cfg.plainDriveSecret || process.env.GOOGLE_DESKTOP_CLIENT_SECRET || '').trim(),
  };
}

// Optional stock-photo providers. Keys are stored encrypted like the Gemini key and
// forwarded to the bundled server as environment variables.
const PHOTO_KEY_FIELDS = [
  { field: 'pexelsKey', env: 'PEXELS_API_KEY', cfgEnc: 'encryptedPexelsKey', cfgPlain: 'plainPexelsKey' },
  { field: 'pixabayKey', env: 'PIXABAY_API_KEY', cfgEnc: 'encryptedPixabayKey', cfgPlain: 'plainPixabayKey' },
  { field: 'unsplashKey', env: 'UNSPLASH_ACCESS_KEY', cfgEnc: 'encryptedUnsplashKey', cfgPlain: 'plainUnsplashKey' },
];

function loadPhotoKeys() {
  const cfg = readConfig();
  const out = {};
  for (const f of PHOTO_KEY_FIELDS) {
    out[f.field] = decryptVal(cfg[f.cfgEnc], cfg[f.cfgPlain] || process.env[f.env] || '').trim();
  }
  return out;
}

function applyPhotoKeyPayload(cfg, payload) {
  for (const f of PHOTO_KEY_FIELDS) {
    const v = payload[f.field];
    if (v === null) {
      // explicit "remove saved key"
      delete cfg[f.cfgEnc];
      delete cfg[f.cfgPlain];
    } else if (typeof v === 'string' && v.trim()) {
      const e = encryptVal(v.trim());
      cfg[f.cfgEnc] = e.enc;
      cfg[f.cfgPlain] = e.plain;
    }
  }
}

function saveApiKey(payload) {
  const cfg = readConfig();
  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    if (trimmed) {
      const e = encryptVal(trimmed);
      cfg.encryptedKey = e.enc;
      cfg.plainKey = e.plain;
    }
    writeConfig(cfg);
    return;
  }
  if (payload && typeof payload === 'object') {
    if (payload.geminiKey) {
      const e = encryptVal(String(payload.geminiKey).trim());
      cfg.encryptedKey = e.enc;
      cfg.plainKey = e.plain;
    }
    if (typeof payload.driveClientId === 'string') {
      cfg.driveClientId = payload.driveClientId.trim();
    }
    if (payload.driveClientSecret) {
      const e = encryptVal(String(payload.driveClientSecret).trim());
      cfg.encryptedDriveSecret = e.enc;
      cfg.plainDriveSecret = e.plain;
    }
    applyPhotoKeyPayload(cfg, payload);
    writeConfig(cfg);
  }
}

// ---------- local server ----------
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** Paths inside the packaged app. Unpacked binaries live outside app.asar. */
function resourcePath(...parts) {
  return path.join(app.getAppPath(), ...parts).replace('app.asar', 'app.asar.unpacked');
}

function bundledBinary(name) {
  try {
    const modulePath = name === 'ffmpeg' ? 'ffmpeg-static' : '@ffprobe-installer/ffprobe';
    const resolved = require(modulePath);
    const p = typeof resolved === 'string' ? resolved : resolved.path;
    return p ? p.replace('app.asar', 'app.asar.unpacked') : '';
  } catch {
    return '';
  }
}

function photoKeyEnv() {
  const keys = loadPhotoKeys();
  const env = {};
  for (const f of PHOTO_KEY_FIELDS) {
    if (keys[f.field]) env[f.env] = keys[f.field];
  }
  return env;
}

async function startServer() {
  const port = await getFreePort();
  const serverFile = path.join(app.getAppPath(), 'dist-server', 'server.mjs');
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: 'production',
    PORT: String(port),
    TRUST_PROXY: '0',
    GEMINI_API_KEY: loadApiKey(),
    ...photoKeyEnv(),
    FRAMESCRIPT_DIST: path.join(app.getAppPath(), 'dist'),
    FFMPEG_PATH: bundledBinary('ffmpeg'),
    FFPROBE_PATH: bundledBinary('ffprobe'),
  };
  serverProcess = fork(serverFile, ['--host', '127.0.0.1', '--port', String(port), '--production'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    cwd: app.getPath('userData'),
  });
  serverProcess.stdout.on('data', (d) => process.stdout.write(`[server] ${d}`));
  serverProcess.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
  serverProcess.on('exit', (code) => {
    serverProcess = null;
    if (!quitting) {
      dialog.showErrorBox('FrameScript Studio', `The built-in server stopped unexpectedly (code ${code}).`);
      app.quit();
    }
  });

  serverUrl = `http://127.0.0.1:${port}`;
  await waitForServer(`${serverUrl}/api/health`, 30_000);
}

async function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* not ready yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('The built-in server did not start in time.');
}

function stopServer() {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
}

async function restartServer() {
  quitting = true;
  stopServer();
  quitting = false;
  await startServer();
  if (mainWindow) mainWindow.loadURL(serverUrl);
}

// ---------- windows ----------
function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0E1013',
    title: 'FrameScript Studio',
    webPreferences: {
      // The preload exposes window.studioSettings (Drive/YouTube sign-in, native dialogs).
      // Without it the app silently behaves like a plain browser tab.
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.loadURL(serverUrl);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(serverUrl)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function openSettings() {
  if (settingsWindow) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 540,
    height: 720,
    resizable: true,
    minimizable: false,
    maximizable: false,
    parent: mainWindow || undefined,
    modal: Boolean(mainWindow),
    backgroundColor: '#0E1013',
    title: 'Settings',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  settingsWindow.setMenuBarVisibility(false);
  settingsWindow.loadFile(path.join(__dirname, 'settings.html'));
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

ipcMain.handle('settings:get', () => {
  const drive = loadDriveCreds();
  const photo = loadPhotoKeys();
  return {
    hasKey: Boolean(loadApiKey()),
    driveClientId: drive.clientId,
    hasDriveSecret: Boolean(drive.clientSecret),
    hasPexelsKey: Boolean(photo.pexelsKey),
    hasPixabayKey: Boolean(photo.pixabayKey),
    hasUnsplashKey: Boolean(photo.unsplashKey),
  };
});
ipcMain.handle('settings:open', () => {
  openSettings();
  return { ok: true };
});
ipcMain.handle('settings:save', async (_event, key) => {
  saveApiKey(key);
  await restartServer();
  broadcastSettingsChanged();
  if (settingsWindow) settingsWindow.close();
  return { ok: true };
});

/** Tells the main window that Drive/photo settings changed so it can refresh without a manual reload. */
function broadcastSettingsChanged() {
  const drive = loadDriveCreds();
  const payload = { driveConfigured: drive.clientId.length > 10 };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('settings:changed', payload);
  }
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { label: 'Settings…', accelerator: 'Cmd+,', click: openSettings },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : [
          {
            label: 'File',
            submenu: [{ label: 'Settings…', accelerator: 'Ctrl+,', click: openSettings }, { role: 'quit' }],
          },
        ]),
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- lifecycle ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    buildMenu();
    try {
      await startServer();
    } catch (err) {
      dialog.showErrorBox('FrameScript Studio', String(err && err.message ? err.message : err));
      app.quit();
      return;
    }
    createMainWindow();
    if (!loadApiKey()) openSettings();
  });

  app.on('activate', () => {
    if (!mainWindow && serverUrl) createMainWindow();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('before-quit', () => {
    quitting = true;
    stopServer();
  });
}


ipcMain.handle('dialog:saveProject', async (_ev, { defaultName, content }) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    defaultPath: defaultName || 'project.framescript.json',
    filters: [{ name: 'FrameScript Project', extensions: ['json'] }],
  });
  if (canceled || !filePath) return { canceled: true };
  fs.writeFileSync(filePath, content, 'utf-8');
  return { canceled: false, filePath };
});

ipcMain.handle('dialog:openProject', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'FrameScript Project', extensions: ['json'] }],
  });
  if (canceled || !filePaths?.[0]) return { canceled: true };
  return { canceled: false, content: fs.readFileSync(filePaths[0], 'utf-8'), filePath: filePaths[0] };
});


// ---------- Google Drive Desktop Loopback OAuth (RFC 8252 + PKCE) ----------
function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function findLocalGoogleDriveDir() {
  try {
    const cloudDir = path.join(os.homedir(), 'Library', 'CloudStorage');
    if (fs.existsSync(cloudDir)) {
      const match = fs.readdirSync(cloudDir).find((d) => d.startsWith('GoogleDrive-'));
      if (match) {
        const myDrive = path.join(cloudDir, match, 'My Drive');
        return fs.existsSync(myDrive) ? myDrive : path.join(cloudDir, match);
      }
    }
  } catch { /* ignore */ }
  return app.getPath('downloads');
}

ipcMain.handle('drive:config', () => {
  const { clientId } = loadDriveCreds();
  return { configured: clientId.length > 10 };
});

/**
 * Shared Google loopback OAuth (RFC 8252 + PKCE) used by Drive and YouTube sign-in.
 * `scope` is the space-separated list of Google scopes, `serviceName` only affects the wording
 * of the browser pages.
 */
function googleLoopbackSignIn(scope, serviceName) {
  const { clientId, clientSecret } = loadDriveCreds();
  if (!clientId) {
    throw new Error('Add your Google Desktop Client ID in FrameScript Studio → Settings first.');
  }

  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
  const state = base64Url(crypto.randomBytes(16));

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      try { srv.close(); } catch { /* ignore */ }
      if (err) reject(err);
      else resolve(val);
    };

    const srv = http.createServer(async (req, res) => {
      try {
        const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
        if (urlObj.pathname !== '/oauth/callback') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const errParam = urlObj.searchParams.get('error');
        const code = urlObj.searchParams.get('code');
        const returnedState = urlObj.searchParams.get('state');
        if (errParam || !code || returnedState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<h2>${serviceName} sign-in was cancelled.</h2><p>You can close this tab and return to FrameScript Studio.</p>`);
          finish(new Error(errParam || `${serviceName} sign-in was cancelled.`));
          return;
        }

        const redirectUri = `http://127.0.0.1:${srv.address().port}/oauth/callback`;
        const body = new URLSearchParams({
          client_id: clientId,
          code,
          code_verifier: codeVerifier,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri,
        });
        if (clientSecret) body.set('client_secret', clientSecret);

        const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        });
        const tokenData = await tokenResp.json();
        if (!tokenResp.ok || !tokenData.access_token) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<h2>Could not complete ${serviceName} sign-in.</h2><p>Check your Desktop Client ID/Secret in Settings.</p>`);
          finish(new Error(tokenData.error_description || tokenData.error || 'Token exchange failed.'));
          return;
        }

        let email = null;
        let displayName = null;
        try {
          const uResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
          });
          if (uResp.ok) {
            const u = await uResp.json();
            email = u.email || null;
            displayName = u.name || null;
          }
        } catch { /* non-fatal */ }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<h2>Connected to ${serviceName}!</h2><p>You can close this tab and return to FrameScript Studio.</p>`);
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.focus();
        finish(null, { accessToken: tokenData.access_token, email, displayName });
      } catch (e) {
        finish(e);
      }
    });

    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      const redirectUri = `http://127.0.0.1:${port}/oauth/callback`;
      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', clientId);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', scope);
      authUrl.searchParams.set('code_challenge', codeChallenge);
      authUrl.searchParams.set('code_challenge_method', 'S256');
      authUrl.searchParams.set('state', state);
      authUrl.searchParams.set('prompt', 'consent');
      shell.openExternal(authUrl.toString());
    });

    setTimeout(() => finish(new Error(`${serviceName} sign-in timed out. Please try again.`)), 180_000);
  });
}

ipcMain.handle('drive:signIn', () =>
  googleLoopbackSignIn(
    'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
    'Google Drive',
  ),
);

// YouTube uploads need the YouTube Data API v3 enabled in the same Google Cloud project.
ipcMain.handle('youtube:signIn', () =>
  googleLoopbackSignIn(
    'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/userinfo.email',
    'YouTube',
  ),
);


ipcMain.handle('dialog:saveMp4', async (_ev, { defaultName, bytes }) => {
  const defaultDir = findLocalGoogleDriveDir();
  const { canceled, filePath } = await dialog.showSaveDialog({
    defaultPath: path.join(defaultDir, defaultName || 'framescript-video.mp4'),
    filters: [{ name: 'MP4 Video', extensions: ['mp4'] }],
  });
  if (canceled || !filePath) return { canceled: true };
  fs.writeFileSync(filePath, Buffer.from(bytes));
  shell.showItemInFolder(filePath);
  return { canceled: false, filePath };
});


// ---------- v29 Desktop Integration (Dock Progress, Drag-Out MP4 & Strict IPC Guard) ----------
function isSafeFilename(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 180 && !/[\\/\0]/.test(name) && !name.includes('..');
}

ipcMain.on('render:progress', (_ev, payload) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const p = Number(payload?.progress01);
  if (!Number.isFinite(p) || p < 0 || p >= 1) {
    mainWindow.setProgressBar(-1);
    if (process.platform === 'darwin' && app.dock) app.dock.setBadge('');
  } else {
    mainWindow.setProgressBar(Math.max(0, Math.min(1, p)));
    if (process.platform === 'darwin' && app.dock) {
      app.dock.setBadge(`${Math.round(p * 100)}%`);
    }
  }
});

ipcMain.on('render:dragMp4', (ev, payload) => {
  const filePath = typeof payload?.filePath === 'string' ? payload.filePath : '';
  if (!filePath || !filePath.endsWith('.mp4') || !fs.existsSync(filePath)) return;
  const iconPath = path.join(app.getAppPath(), 'build', 'icon.png');
  try {
    ev.sender.startDrag({
      file: filePath,
      icon: fs.existsSync(iconPath) ? iconPath : undefined,
    });
  } catch { /* ignore drag error */ }
});
