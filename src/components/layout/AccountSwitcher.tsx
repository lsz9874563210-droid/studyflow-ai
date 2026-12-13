import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ChevronDown,
  Cloud,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  UserRound,
  UserRoundX,
  Sparkles,
} from 'lucide-react'
import { useApp } from '@/store/appContext'
import { formatSyncLabel } from '@/services/cloudSync'
import { GRADE_LABELS } from '@/types/study'
import type { GradeLevel } from '@/types/study'

const GRADE_OPTIONS: GradeLevel[] = [
  'undergrad_1',
  'undergrad_2',
  'undergrad_3',
  'undergrad_4',
  'grad_1',
  'grad_2',
  'grad_3',
]

export function AccountSwitcher() {
  const {
    activeAccount,
    accounts,
    setActiveAccount,
    createNewAccount,
    deleteAccount,
    cloudUser,
    cloudStatus,
    lastSyncedAt,
    cloudError,
    cloudSignOut,
    syncNow,
    resetDemoProfile,
  } = useApp()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [nickname, setNickname] = useState('')
  const [grade, setGrade] = useState<GradeLevel>('undergrad_1')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  function handleCreate() {
    createNewAccount(nickname, grade)
    setNickname('')
    setGrade('undergrad_1')
    setCreating(false)
    setOpen(false)
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-md border border-border bg-white px-2.5 py-1.5 text-sm transition-colors hover:bg-surface-2"
      >
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-full text-xs text-white ${
            activeAccount.isGuest ? 'bg-text-muted' : 'bg-accent'
          }`}
        >
          {activeAccount.isGuest ? <Sparkles size={13} /> : <UserRound size={13} />}
        </span>
        <span className="max-w-[120px] truncate font-medium text-text">{activeAccount.nickname}</span>
        <span className="hidden text-xs text-text-muted sm:inline">{GRADE_LABELS[activeAccount.grade]}</span>
        <ChevronDown size={14} className="text-text-muted" />
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-1.5 w-72 rounded-lg border border-border bg-white p-2 shadow-md">
          <div className="px-2 py-1.5 text-xs font-medium uppercase tracking-wide text-text-subtle">
            切换账号
          </div>
          <ul className="max-h-64 overflow-y-auto">
            {accounts.map((a) => {
              const active = a.id === activeAccount.id
              return (
                <li key={a.id}>
                  <div className="group flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-surface-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveAccount(a.id)
                        setOpen(false)
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs text-white ${
                          a.isGuest ? 'bg-text-muted' : 'bg-accent'
                        }`}
                      >
                        {a.isGuest ? <Sparkles size={12} /> : <UserRound size={12} />}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm text-text">
                        {a.nickname}
                        {active && <span className="ml-1.5 text-xs text-accent">· 当前</span>}
                      </span>
                      <span className="shrink-0 text-xs text-text-muted">{GRADE_LABELS[a.grade]}</span>
                    </button>
                    {!a.isGuest && (
                      <button
                        type="button"
                        title="删除该账号"
                        onClick={() => deleteAccount(a.id)}
                        className="ml-1 rounded p-1 text-text-subtle opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger group-hover:opacity-100"
                      >
                        <UserRoundX size={13} />
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="my-1.5 h-px bg-border" />

          {activeAccount.isGuest ? (
            <button
              type="button"
              onClick={() => {
                resetDemoProfile()
                setOpen(false)
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs text-text-muted hover:bg-surface-2"
            >
              <RefreshCw size={13} /> 重置 7 天示例学习档案
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setActiveAccount('guest')
                setOpen(false)
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs text-accent hover:bg-accent-soft"
            >
              <Sparkles size={13} /> 体验 7 天示例学习档案
            </button>
          )}

          {!creating ? (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-2 text-sm font-medium text-accent hover:bg-accent-soft"
            >
              <Plus size={15} /> 新建我的学习账号
            </button>
          ) : (
            <div className="space-y-2 px-1 py-1">
              <input
                className="input"
                placeholder="昵称（如：小明）"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
              />
              <select className="input" value={grade} onChange={(e) => setGrade(e.target.value as GradeLevel)}>
                {GRADE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {GRADE_LABELS[g]}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button type="button" className="btn-primary flex-1" onClick={handleCreate}>
                  创建并切换
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setCreating(false)
                    setNickname('')
                  }}
                >
                  取消
                </button>
              </div>
            </div>
          )}

          <div className="my-1.5 h-px bg-border" />

          {/* 云端账号（跨端同步） */}
          <div className="px-1 pb-1">
            <div className="px-1 py-1 text-xs font-medium uppercase tracking-wide text-text-subtle">
              云端账号（跨端同步）
            </div>
            {activeAccount.isGuest && (
              <p className="px-1 pb-1.5 text-xs leading-relaxed text-text-subtle">
                云端同步仅对个人学习账号开放，请先创建并切换到个人账号后再登录。
              </p>
            )}
            {cloudUser ? (
              <div className="space-y-2 px-1 pt-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-sm text-text" title={cloudUser.email}>
                    {cloudUser.email}
                  </span>
                  <span
                    className={`chip shrink-0 ${
                      cloudStatus === 'error'
                        ? 'bg-danger-soft text-danger'
                        : cloudStatus === 'syncing'
                          ? 'bg-info-soft text-info'
                          : 'bg-success-soft text-success'
                    }`}
                  >
                    {cloudStatus === 'syncing'
                      ? '同步中…'
                      : cloudStatus === 'error'
                        ? '同步失败'
                        : `已同步 · ${formatSyncLabel(lastSyncedAt)}`}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn-secondary flex-1 px-2 py-1.5 text-xs"
                    onClick={() => void syncNow()}
                    disabled={cloudStatus === 'syncing'}
                  >
                    {cloudStatus === 'syncing' ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <RefreshCw size={13} />
                    )}
                    立即同步
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-2 py-1.5 text-xs"
                    onClick={() => void cloudSignOut()}
                  >
                    <LogOut size={13} /> 退出登录
                  </button>
                </div>
                {cloudError && <p className="text-xs leading-relaxed text-danger">{cloudError}</p>}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  navigate('/settings?section=cloud')
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-2 text-sm font-medium text-accent hover:bg-accent-soft"
              >
                <Cloud size={15} /> 登录 / 注册云端同步
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
