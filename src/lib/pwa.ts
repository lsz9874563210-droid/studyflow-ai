/**
 * PWA 安装与离线能力（Web / PWA 生效，Electron 桌面端自动跳过注册 Service Worker）
 */
import { useEffect, useState } from 'react'

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export interface PwaInstallState {
  /** 浏览器已触发 beforeinstallprompt，可一键安装 */
  canInstall: boolean
  /** 已以独立窗口运行（含 iOS 添加到主屏幕） */
  installed: boolean
  /** 当前运行在 Electron 桌面客户端 */
  desktop: boolean
  /** 是否为 iOS Safari（不支持 beforeinstallprompt，需手动引导） */
  iosSafari: boolean
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let installTrackingReady = false
let serviceWorkerRegistered = false
const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

/** 是否运行在 Electron 桌面客户端 */
export function isDesktopApp(): boolean {
  return Boolean(window.studyflowDesktop?.isElectron)
}

/** 是否已处于独立安装形态 */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const navigatorWithStandalone = window.navigator as Navigator & { standalone?: boolean }
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    navigatorWithStandalone.standalone === true
  )
}

function detectIosSafari(): boolean {
  const ua = window.navigator.userAgent
  const isIos = /iPhone|iPad|iPod/i.test(ua)
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|Chrome/i.test(ua)
  return isIos && isSafari && !isStandalone()
}

export function getPwaInstallState(): PwaInstallState {
  return {
    canInstall: deferredPrompt !== null,
    installed: isStandalone(),
    desktop: isDesktopApp(),
    iosSafari: detectIosSafari(),
  }
}

/** 监听浏览器安装事件（应用启动调用一次即可） */
export function initPwaInstallTracking(): void {
  if (installTrackingReady) return
  installTrackingReady = true
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    emit()
  })
}

export function subscribePwaInstall(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 触发浏览器安装弹窗；不可用时返回 unavailable */
export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable'
  await deferredPrompt.prompt()
  const choice = await deferredPrompt.userChoice
  deferredPrompt = null
  emit()
  return choice.outcome
}

/** 设置页安装卡片使用的响应式安装状态 */
export function usePwaInstall() {
  const [state, setState] = useState<PwaInstallState>(() => getPwaInstallState())
  useEffect(() => subscribePwaInstall(() => setState(getPwaInstallState())), [])
  return { ...state, promptInstall: promptPwaInstall }
}

/** 仅在 http(s) 网页环境下注册 Service Worker，file:// 桌面端与不支持的环境静默跳过 */
export function registerServiceWorker(): void {
  if (serviceWorkerRegistered) return
  if (isDesktopApp()) return
  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return
  if (!('serviceWorker' in navigator)) return
  serviceWorkerRegistered = true
  const register = () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* 离线缓存注册失败不影响主流程 */
    })
  }
  if (document.readyState === 'complete') {
    register()
  } else {
    window.addEventListener('load', register)
  }
}
