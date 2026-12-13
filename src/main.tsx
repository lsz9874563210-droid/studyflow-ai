import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import 'katex/dist/katex.min.css'
import './index.css'
import App from './App.tsx'
import { AppProvider } from './store/AppContext.tsx'
import { initPwaInstallTracking, registerServiceWorker } from './lib/pwa.ts'

// Electron 桌面端以非 http(s) 协议加载本地页面，必须使用 HashRouter，否则刷新或直接打开会 404 白屏
const isWebProtocol =
  window.location.protocol === 'http:' || window.location.protocol === 'https:'
const Router = isWebProtocol ? BrowserRouter : HashRouter

// PWA：网页端注册离线 Service Worker，桌面端自动跳过
initPwaInstallTracking()
registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <AppProvider>
        <App />
      </AppProvider>
    </Router>
  </StrictMode>,
)
