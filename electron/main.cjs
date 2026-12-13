const { app, BrowserWindow, protocol, net, shell } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

/** 开发模式：由 scripts/electron-dev.mjs 注入 Vite 开发服地址 */
const devServerUrl = process.env.VITE_DEV_SERVER_URL
const DIST_DIR = path.join(__dirname, '../dist')

// 使用 app:// 自定义协议承载构建产物，避免 file:// 下 ES Module 被 CORS 拦截导致白屏
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
])

function resolveAppFile(requestUrl) {
  const url = new URL(requestUrl)
  let pathname = decodeURIComponent(url.pathname)
  if (!pathname || pathname === '/') pathname = '/index.html'
  const target = path.normalize(path.join(DIST_DIR, pathname))
  // 防目录穿越：越界请求一律回退到首页
  if (!target.startsWith(DIST_DIR)) return path.join(DIST_DIR, 'index.html')
  return target
}

let mainWindow = null

// 单实例锁：重复双击只聚焦已有窗口，避免同时打开多个桌面窗
const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  function createWindow() {
    mainWindow = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 920,
      minHeight: 620,
      backgroundColor: '#ffffff',
      autoHideMenuBar: true,
      icon: path.join(__dirname, '../build/icon.png'),
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })

    // 仅允许 http(s) 外部链接交给系统默认浏览器打开，其余一律拦截
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) {
        void shell.openExternal(url)
      }
      return { action: 'deny' }
    })

    if (devServerUrl) {
      void mainWindow.loadURL(devServerUrl)
    } else {
      void mainWindow.loadURL('app://studyflow/index.html')
    }

    mainWindow.on('closed', () => {
      mainWindow = null
    })
  }

  app.whenReady().then(() => {
    protocol.handle('app', (request) => {
      return net.fetch(pathToFileURL(resolveAppFile(request.url)).toString())
    })
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
