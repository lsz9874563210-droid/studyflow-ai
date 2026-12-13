import { NavLink } from 'react-router-dom'
import { GraduationCap } from 'lucide-react'
import { MAIN_NAV, SETTINGS_NAV } from './navConfig'

export function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface md:flex">
      <div className="flex items-center gap-2 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-white">
          <GraduationCap size={20} />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold text-text">StudyFlow AI</div>
          <div className="text-xs text-text-subtle">极简 AI 学习助手</div>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 px-3 py-2">
        {MAIN_NAV.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors ${
                isActive
                  ? 'bg-accent-soft font-medium text-accent'
                  : 'text-text-muted hover:bg-surface-2 hover:text-text'
              }`
            }
          >
            <item.icon size={17} />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-border p-3">
        <NavLink
          to={SETTINGS_NAV.path}
          className={({ isActive }) =>
            `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors ${
              isActive
                ? 'bg-accent-soft font-medium text-accent'
                : 'text-text-muted hover:bg-surface-2 hover:text-text'
            }`
          }
        >
          <SETTINGS_NAV.icon size={17} />
          {SETTINGS_NAV.label}
        </NavLink>
      </div>
    </aside>
  )
}
