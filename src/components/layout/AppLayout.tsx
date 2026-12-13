import { useEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { RotateCcw, Sparkles, UserRoundPlus } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { BottomNav } from './BottomNav'
import { useApp } from '@/store/appContext'

export function AppLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const mainRef = useRef<HTMLElement>(null)
  const { quizFocusMode, setQuizFocusMode, activeAccount, resetDemoProfile } = useApp()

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
            {!focusMode && activeAccount.isGuest && (
              <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-accent/25 bg-accent-soft/60 px-4 py-2.5 text-xs leading-relaxed text-text-muted">
                <Sparkles size={14} className="shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  当前为<strong className="font-medium text-text">7 天示例学习档案</strong>
                  （7 天模拟学习记录，与真实个人账号完全隔离）：预置掌握度画像、错题、课堂总结与课表，全部仅保存在本机；创建自己的学习账号即可从零开始，两套数据互不干扰。
                </span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-white px-2 py-1 text-text-muted hover:bg-surface-2"
                  onClick={resetDemoProfile}
                >
                  <RotateCcw size={12} /> 重置示例状态
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border border-accent/30 bg-white px-2 py-1 text-accent hover:bg-accent-soft"
                  onClick={() => navigate('/settings')}
                >
                  <UserRoundPlus size={12} /> 创建我的真实账号
                </button>
              </div>
            )}
            <Outlet />
          </div>
        </main>
      </div>
      {!focusMode && <BottomNav />}
    </div>
  )
}
