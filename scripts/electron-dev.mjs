/**
 * Electron 桌面预览：先启动 Vite 开发服，再以开发地址打开 Electron 窗口
 * 用法：npm run electron:dev
 */
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DEV_URL = 'http://localhost:5173'

const vite = spawn(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')], {
  cwd: ROOT,
  stdio: 'inherit',
})

let electron = null
let stopping = false

function stop(code = 0) {
  if (stopping) return
  stopping = true
  if (electron && !electron.killed) electron.kill()
  if (!vite.killed) vite.kill()
  process.exit(code)
}

async function waitForServer(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(DEV_URL)
      if (response.ok) return true
    } catch {
      /* 开发服尚未就绪，继续等待 */
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return false
}

const ready = await waitForServer()
if (!ready) {
  console.error('Vite 开发服启动超时，请先手动执行 npm run dev 再运行 electron:dev')
  stop(1)
} else {
  electron = spawn(electronPath, [ROOT], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, VITE_DEV_SERVER_URL: DEV_URL },
  })
  electron.on('close', () => stop(0))
}

vite.on('close', (code) => {
  if (!stopping) {
    console.error(`Vite 开发服已退出（code ${code}）`)
    stop(code ?? 0)
  }
})

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
