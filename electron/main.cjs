'use strict';

/**
 * VoxelForge desktop shell.
 *
 * The game ships as a static Vite bundle in ../dist. Instead of loading it with
 * file:// (where fetch() and some storage APIs are restricted), we serve it
 * from a private app:// scheme. That keeps IndexedDB, standalone publishing and
 * the MCP bridge working exactly as they do on a local web server.
 */

const { app, BrowserWindow, protocol, session, shell } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const SCHEME = 'app';
const HOST = 'voxelforge';
const APP_ORIGIN = `${SCHEME}://${HOST}`;
const APP_URL = `${APP_ORIGIN}/index.html`;
const DIST_DIR = path.join(__dirname, '..', 'dist');
const ICON_PNG = path.join(__dirname, '..', 'build', 'icon.png');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.voxelforge.app');

    protocol.handle(SCHEME, async (request) => {
      let filePath;
      try {
        const url = new URL(request.url);
        if (url.host !== HOST) return new Response('Not found', { status: 404 });
        let relative = decodeURIComponent(url.pathname);
        if (relative === '/' || relative === '') relative = '/index.html';
        filePath = path.normalize(path.join(DIST_DIR, relative));
        const root = DIST_DIR.endsWith(path.sep) ? DIST_DIR : DIST_DIR + path.sep;
        if (filePath !== DIST_DIR && !filePath.startsWith(root)) {
          return new Response('Forbidden', { status: 403 });
        }
      } catch {
        return new Response('Bad request', { status: 400 });
      }

      try {
        const data = await fsp.readFile(filePath);
        const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
        return new Response(data, {
          status: 200,
          headers: {
            'content-type': type,
            'cache-control': 'no-store',
          },
        });
      } catch {
        return new Response('Not found', { status: 404 });
      }
    });

    session.defaultSession.on('will-download', (_event, item) => {
      item.setSaveDialogOptions({
        title: 'Save VoxelForge export',
        defaultPath: path.join(app.getPath('downloads'), item.getFilename()),
      });
    });

    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

function isExternal(url) {
  return /^https?:\/\//i.test(url);
}

function openExternal(url) {
  if (isExternal(url)) void shell.openExternal(url);
}

function createWindow() {
  const options = {
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    backgroundColor: '#0b1017',
    title: 'VoxelForge',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  };
  if (fs.existsSync(ICON_PNG)) options.icon = ICON_PNG;

  mainWindow = new BrowserWindow(options);
  mainWindow.setMenuBarVisibility(false);

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  const devUrl = process.env.VOXELFORGE_DEV_URL;
  void mainWindow.loadURL(devUrl || APP_URL);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });

  const guardNavigation = (event, url) => {
    const allowed = devUrl ? url.startsWith(devUrl) : url.startsWith(`${APP_ORIGIN}/`);
    if (allowed) return;
    event.preventDefault();
    openExternal(url);
  };
  mainWindow.webContents.on('will-navigate', guardNavigation);
  mainWindow.webContents.on('will-redirect', guardNavigation);
  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !mainWindow) return;
    if (input.key === 'F11') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    }
    if (input.key === 'F12' && !app.isPackaged) {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}
