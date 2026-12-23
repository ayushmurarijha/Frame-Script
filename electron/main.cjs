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
const fs = require('node:fs');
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

function saveApiKey(key) {
  const trimmed = String(key || '').trim();
  if (!trimmed) {
    writeConfig({});
    return;
  }
  if (safeStorage.isEncryptionAvailable()) {
    writeConfig({ encryptedKey: safeStorage.encryptString(trimmed).toString('base64') });
  } else {
    writeConfig({ plainKey: trimmed });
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
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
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
    width: 520,
    height: 360,
    resizable: false,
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

ipcMain.handle('settings:get', () => ({ hasKey: Boolean(loadApiKey()) }));
ipcMain.handle('settings:save', async (_event, key) => {
  saveApiKey(key);
  await restartServer();
  if (settingsWindow) settingsWindow.close();
  return { ok: true };
});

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
