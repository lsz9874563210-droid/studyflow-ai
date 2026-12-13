const { app, BrowserWindow, protocol, net, shell, ipcMain } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

/** 开发模式：由 scripts/electron-dev.mjs 注入 Vite 开发服地址 */
const devServerUrl = process.env.VITE_DEV_SERVER_URL
const DIST_DIR = path.join(__dirname, '../dist')

/** 模型服务白名单：桌面端安全请求通道只允许访问这两家官方域名 */
const AI_HOST_ALLOWLIST = new Set(['api.deepseek.com', 'dashscope.aliyuncs.com'])
/** 单次请求体上限（约 12MB，足够容纳 1024px 压缩后的手写图，防止被恶意大包拖垮主进程） */
const AI_REQUEST_MAX_BYTES = 12 * 1024 * 1024

/**
 * 主进程安全请求通道（仅桌面端可用）。
 * 渲染进程在 Electron 的 app:// 协议下直连第三方接口易被 CORS 拦截，
 * 这里由主进程发起请求，并把状态码与原文返回，渲染层仍负责解析与中文提示。
 * 安全约束：仅允许 https + 白名单域名 + 只读 POST，且不记录任何 API Key 日志。
 */
ipcMain.handle('studyflow:ai-request', async (_event, payload) => {
  try {
    const url = new URL(String(payload?.url ?? ''))
    if (url.protocol !== 'https:' || !AI_HOST_ALLOWLIST.has(url.hostname)) {
      return { ok: false, status: 0, body: '安全通道已拒绝：该域名不在允许的模型服务清单内。' }
    }
    const body = String(payload?.body ?? '')
    if (body.length === 0 || body.length > AI_REQUEST_MAX_BYTES) {
      return { ok: false, status: 0, body: '请求体为空或超出大小限制，已阻止发送。' }
    }
    const timeoutMs = Math.min(Math.max(Number(payload?.timeoutMs) || 30000, 1000), 120000)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${String(payload?.apiKey ?? '')}`,
        },
        body,
        signal: controller.signal,
      })
      const text = await response.text()
      return { ok: response.ok, status: response.status, body: text }
    } finally {
      clearTimeout(timer)
    }
  } catch (err) {
    const message =
      err && err.name === 'AbortError'
        ? '请求超时'
        : String((err && err.message) || err || '未知网络错误')
    return { ok: false, status: 0, body: message }
  }
})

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
