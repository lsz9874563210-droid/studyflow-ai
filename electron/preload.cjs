const { contextBridge } = require('electron')

// 仅暴露极简只读桌面端标识，不向页面注入任何 Node 能力
contextBridge.exposeInMainWorld('studyflowDesktop', {
  isElectron: true,
  platform: process.platform,
})
