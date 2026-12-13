import { useLocation } from 'react-router-dom'
import { GraduationCap, Sparkles } from 'lucide-react'
import { useApp } from '@/store/AppContext'
import { ALL_NAV } from './navConfig'
import { AccountSwitcher } from './AccountSwitcher'

export function TopBar() {
  const { pathname } = useLocation()
  const { activeAccount } = useApp()
  const current = ALL_NAV.find((n) => pathname.startsWith(n.path)) ?? ALL_NAV[0]

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-white/90 px-4 backdrop-blur md:px-6">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white md:hidden">
          <GraduationCap size={18} />
        </div>
        <h1 className="text-base font-semibold text-text md:text-lg">{current.label}</h1>
        {activeAccount.isGuest && (
          <span className="chip bg-warning-soft text-warning" title="免登录体验，数据为内置演示">
            <Sparkles size={11} /> 游客体验模式
          </span>
        )}
      </div>
      <AccountSwitcher />
    </header>
  )
}
