import {
  BookOpenCheck,
  CalendarDays,
  FileText,
  LayoutDashboard,
  PenLine,
  Settings,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  path: string
  label: string
  icon: LucideIcon
  /** 是否为设置项（桌面端放侧栏底部） */
  isSettings?: boolean
}

export const MAIN_NAV: NavItem[] = [
  { path: '/overview', label: '学习概览', icon: LayoutDashboard },
  { path: '/subject', label: '选学科测水平', icon: BookOpenCheck },
  { path: '/plan', label: '每日课表', icon: CalendarDays },
  { path: '/mistakes', label: '错题与课堂总结', icon: FileText },
  { path: '/quiz', label: '考考我', icon: PenLine },
]

export const SETTINGS_NAV: NavItem = {
  path: '/settings',
  label: '设置与 AI 服务',
  icon: Settings,
  isSettings: true,
}

export const ALL_NAV: NavItem[] = [...MAIN_NAV, SETTINGS_NAV]
