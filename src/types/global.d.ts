/** Electron 预加载脚本通过 contextBridge 暴露的桌面端安全桥 */
export interface DesktopAiRequestPayload {
  url: string
  apiKey: string
  body: string
  timeoutMs?: number
}

export interface DesktopAiResponse {
  ok: boolean
  status: number
  body: string
}

export interface StudyFlowDesktopBridge {
  isElectron: boolean
  platform: string
  /** 主进程安全请求通道：由主进程发起 HTTP 请求，彻底规避浏览器 CORS 限制 */
  requestAI: (payload: DesktopAiRequestPayload) => Promise<DesktopAiResponse>
}

declare global {
  interface Window {
    studyflowDesktop?: StudyFlowDesktopBridge
  }
}

export {}
