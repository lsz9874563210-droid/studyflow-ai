import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { BottomNav } from './BottomNav'
import { useApp } from '@/store/appContext'

export function AppLayout() {
  const location = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const { quizFocusMode, setQuizFocusMode } = useApp()

  /** 路由切换后滚动复位，避免带着上一页滚动位置进入新页面 */
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
    if (location.pathname !== '/quiz' && quizFocusMode) {
      setQuizFocusMode(false)
    }
  }, [location.pathname, quizFocusMode, setQuizFocusMode])

  const focusMode = quizFocusMode && location.pathname === '/quiz'

  return (
    <div className="flex h-screen overflow-hidden bg-bg">
      {!focusMode && <Sidebar />}
      <div className="flex min-w-0 flex-1 flex-col">
        {!focusMode && <TopBar />}
        <main
          ref={mainRef}
          className={`flex-1 overflow-y-auto ${focusMode ? 'pb-24' : 'pb-20 md:pb-0'}`}
        >
          <div
            className={
              focusMode
                ? 'mx-auto max-w-3xl px-3 py-4 md:px-6'
                : 'mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8'
            }
          >
            <Outlet />
          </div>
        </main>
      </div>
      {!focusMode && <BottomNav />}
    </div>
  )
}
