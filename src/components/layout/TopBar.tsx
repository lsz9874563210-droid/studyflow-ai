import { useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Check,
  Cloud,
  CloudOff,
  Loader2,
  Sparkles,
  Zap,
} from 'lucide-react'
import { useApp } from '@/store/appContext'
import { formatSyncLabel } from '@/services/cloudSync'
import { useAiRunSource } from '@/lib/publicQuota'
import { ALL_NAV } from './navConfig'
import { AccountSwitcher } from './AccountSwitcher'

/** 顶栏 AI 运行来源徽章：个人 API / 公共免费真 AI（今日余 X 次）/ 本地演示 */
function AiSourceBadge() {
  const navigate = useNavigate()
  const { activeAccount } = useApp()
  const source = useAiRunSource(activeAccount.aiConfig)

  const style =
    source.mode === 'personal'
      ? 'bg-success-soft text-success'
      : source.mode === 'public'
        ? source.passcodeUnlocked
          ? 'bg-accent-soft text-accent'
          : 'bg-info-soft text-info'
        : 'bg-surface-2 text-text-muted'

  return (
    <button
      type="button"
      onClick={() => navigate('/settings')}
      title={`${source.label}：${source.detail}（点击前往设置）`}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-opacity hover:opacity-80 ${style}`}
    >
      {source.mode === 'personal' ? <Zap size={13} /> : <Sparkles size={13} />}
      <span className="hidden whitespace-nowrap md:inline">{source.label}</span>
      <span className="whitespace-nowrap md:hidden">
        {source.mode === 'personal'
          ? '个人'
          : source.mode === 'public'
            ? source.passcodeUnlocked
              ? '无限次'
              : `余 ${source.remaining} 次`
            : '演示'}
      </span>
    </button>
  )
}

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
        <img src="./logo.png" alt="StudyFlow AI" className="h-8 w-8 rounded-lg object-cover md:hidden" />
        <h1 className="text-base font-semibold text-text md:text-lg">{current.label}</h1>
        {activeAccount.isGuest && (
          <span className="chip bg-warning-soft text-warning" title="免登录体验，数据为内置演示">
            <Sparkles size={11} /> 游客体验模式
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <AiSourceBadge />
        <CloudSyncBadge />
        <AccountSwitcher />
      </div>
    </header>
  )
}
