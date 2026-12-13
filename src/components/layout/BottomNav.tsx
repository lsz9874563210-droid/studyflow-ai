import { NavLink } from 'react-router-dom'
import { ALL_NAV } from './navConfig'

export function BottomNav() {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-border bg-white/95 backdrop-blur md:hidden">
      {ALL_NAV.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] transition-colors ${
              isActive ? 'text-accent' : 'text-text-muted'
            }`
          }
        >
          <item.icon size={18} />
          <span className="max-w-full truncate px-0.5">{item.label.replace('与模型配置', '配置')}</span>
        </NavLink>
      ))}
    </nav>
  )
}
