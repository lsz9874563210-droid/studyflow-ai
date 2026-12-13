import { useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Check,
  Cloud,
  CloudOff,
  GraduationCap,
  Loader2,
  Sparkles,
} from 'lucide-react'
import { useApp } from '@/store/AppContext'
import { formatSyncLabel } from '@/services/cloudSync'
import { ALL_NAV } from './navConfig'
import { AccountSwitcher } from './AccountSwitcher'

/** 顶栏云端同步状态胶囊：可点击直达设置页云同步卡片 */
function CloudSyncBadge() {
  const navigate = useNavigate()
  const { cloudConfigured, cloudUser, cloudStatus, lastSyncedAt, cloudError, syncNow } = useApp()

  const localOnly = !cloudConfigured || !cloudUser

  if (localOnly) {
    return (
      <button
        type="button"
        onClick={() => navigate('/settings?section=cloud')}
        title="未登录云端账号，当前仅保存在本机；点击前往设置开启跨端同步"
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-xs font-medium text-text-muted transition-colors hover:text-text"
      >
        <CloudOff size={13} />
        <span className="hidden whitespace-nowrap sm:inline">仅本地模式</span>
      </button>
    )
  }

  if (cloudStatus === 'syncing') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-info-soft px-2.5 py-1 text-xs font-medium text-info">
        <Loader2 size={13} className="animate-spin" />
        <span className="hidden whitespace-nowrap sm:inline">同步中…</span>
      </span>
    )
  }

  if (cloudStatus === 'error') {
    return (
      <button
        type="button"
        onClick={() => void syncNow()}
        title={cloudError ?? '云端同步失败'}
        className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-2.5 py-1 text-xs font-medium text-danger transition-opacity hover:opacity-80"
      >
        <AlertCircle size={13} />
        <span className="whitespace-nowrap">同步失败（点此重试）</span>
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={() => navigate('/settings?section=cloud')}
      title={lastSyncedAt ? `上次同步：${new Date(lastSyncedAt).toLocaleString('zh-CN')}` : '点击查看云端同步设置'}
      className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-medium text-success transition-opacity hover:opacity-80"
    >
      <Check size={13} />
      <span className="hidden whitespace-nowrap sm:inline">已同步 · {formatSyncLabel(lastSyncedAt)}</span>
      <Cloud size={13} className="sm:hidden" />
    </button>
  )
}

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
      <div className="flex items-center gap-2">
        <CloudSyncBadge />
        <AccountSwitcher />
      </div>
    </header>
  )
}
