const { contextBridge, ipcRenderer } = require('electron')

// 仅暴露极简桌面端标识与主进程安全请求通道，不向页面注入任何 Node 能力
contextBridge.exposeInMainWorld('studyflowDesktop', {
  isElectron: true,
  platform: process.platform,
  /** 由主进程发起模型请求，规避浏览器 CORS；主进程侧已做域名白名单与大小限制 */
  requestAI: (payload) => ipcRenderer.invoke('studyflow:ai-request', payload),
})
