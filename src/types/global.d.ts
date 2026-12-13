/** Electron 预加载脚本通过 contextBridge 暴露的只读桌面端标识 */
export interface StudyFlowDesktopBridge {
  isElectron: boolean
  platform: string
}

declare global {
  interface Window {
    studyflowDesktop?: StudyFlowDesktopBridge
  }
}

export {}
