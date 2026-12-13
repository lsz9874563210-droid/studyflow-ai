import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Download,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Info,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  UserPlus,
  Wand2,
  Zap,
} from 'lucide-react'
import { MathText } from '@/components/Math'
import { encryptApiKey, decryptApiKey } from '@/lib/crypto'
import { isModelConfigured } from '@/data/defaults'
import {
  getDemoPasscode,
  refreshPublicQuota,
  setDemoPasscode,
  useAiRunSource,
  usePublicQuota,
  type AiRunMode,
} from '@/lib/publicQuota'
import { getSupabaseRuntimeConfig, saveSupabaseRuntimeConfig } from '@/lib/supabase'
import { usePwaInstall } from '@/lib/pwa'
import { formatSyncLabel } from '@/services/cloudSync'
import { useApp } from '@/store/appContext'
import {
  mockVisionAnalysis,
  testDeepSeek,
  testQwenVision,
  type ConnectivityResult,
} from '@/services/aiClient'
import { GRADE_LABELS } from '@/types/study'
import type { AIConfig, GradeLevel, ModelConfig } from '@/types/study'

type TestState = { status: 'idle' | 'loading' | 'ok' | 'fail'; result: ConnectivityResult | null }

const IDLE: TestState = { status: 'idle', result: null }

const GRADE_OPTIONS: GradeLevel[] = [
  'undergrad_1', 'undergrad_2', 'undergrad_3', 'undergrad_4',
  'grad_1', 'grad_2', 'grad_3',
]

export function Settings() {
  const { activeAccount } = useApp()
  // 以 key 在切换账号时重建整个设置表单，天然重置输入状态，避免在 effect 内同步 setState
  return <SettingsPanel key={activeAccount.id} />
}

function SettingsPanel() {
  const {
    activeAccount,
    updateActiveAIConfig,
    updateActiveAccount,
    cloudConfigured,
    cloudUser,
    cloudStatus,
    lastSyncedAt,
    cloudError,
    cloudSignIn,
    cloudSignUp,
    cloudSignOut,
    syncNow,
    refreshSupabaseConfig,
    exportStudyArchive,
    importStudyArchive,
  } = useApp()
  const ai = activeAccount.aiConfig
  const [searchParams] = useSearchParams()
  const pwa = usePwaInstall()

  // DeepSeek 表单
  const [dsBase, setDsBase] = useState(ai.deepseek.baseUrl)
  const [dsModel, setDsModel] = useState(ai.deepseek.model)
  const [dsKey, setDsKey] = useState(decryptApiKey(ai.deepseek.encryptedApiKey))
  const [dsEnabled, setDsEnabled] = useState(ai.deepseek.enabled)
  const [showDsKey, setShowDsKey] = useState(false)
  const [dsTest, setDsTest] = useState<TestState>(IDLE)
  const [dsSaved, setDsSaved] = useState(false)

  // Qwen-VL 表单
  const [qwBase, setQwBase] = useState(ai.qwenVision.baseUrl)
  const [qwModel, setQwModel] = useState(ai.qwenVision.model)
  const [qwKey, setQwKey] = useState(decryptApiKey(ai.qwenVision.encryptedApiKey))
  const [qwEnabled, setQwEnabled] = useState(ai.qwenVision.enabled)
  const [qwDemo, setQwDemo] = useState(ai.qwenVisionDemoMode || !isModelConfigured(ai.qwenVision))
  const [qwDemoTouched, setQwDemoTouched] = useState(false)
  const [showQwKey, setShowQwKey] = useState(false)
  const [qwTest, setQwTest] = useState<TestState>(IDLE)
  const [qwSaved, setQwSaved] = useState(false)
  const [qwNotice, setQwNotice] = useState<string | null>(null)
  const [mockOutput, setMockOutput] = useState<string | null>(null)

  // 账号资料
  const [nickname, setNickname] = useState(activeAccount.nickname)
  const [grade, setGrade] = useState<GradeLevel>(activeAccount.grade)
  const [profileSaved, setProfileSaved] = useState(false)
  /** 高级设置折叠状态：API Key 表单、自定义服务器、离线备份与本地数据维护 */
  const [advancedOpen, setAdvancedOpen] = useState(false)

  // AI 运行来源与路演通行码
  const aiSource = useAiRunSource(ai)
  const quota = usePublicQuota()
  const [passcode, setPasscode] = useState(getDemoPasscode())
  const [passcodeOpen, setPasscodeOpen] = useState(false)
  const [showPasscode, setShowPasscode] = useState(false)
  const [passcodeNotice, setPasscodeNotice] = useState<string | null>(null)
  const [passcodeNoticeTone, setPasscodeNoticeTone] = useState<'success' | 'error' | 'info'>('info')
  const [passcodeSaving, setPasscodeSaving] = useState(false)

  // 云端账号（Supabase）
  const initialCloudCfg = getSupabaseRuntimeConfig()
  const supabaseSource = getSupabaseRuntimeConfig().source
  const [cfOpen, setCfOpen] = useState(false)
  const [supabaseAdvancedOpen, setSupabaseAdvancedOpen] = useState(false)
  const [supabaseUrl, setSupabaseUrl] = useState(initialCloudCfg.url)
  const [supabaseKey, setSupabaseKey] = useState(initialCloudCfg.anonKey)
  const [showSupabaseKey, setShowSupabaseKey] = useState(false)
  const [cfSaved, setCfSaved] = useState<string | null>(null)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authLoading, setAuthLoading] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [authMessage, setAuthMessage] = useState<string | null>(null)

  // 离线学习档案
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [exporting, setExporting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [backupMessage, setBackupMessage] = useState<string | null>(null)
  const [backupError, setBackupError] = useState<string | null>(null)

  // 从顶栏 / 账号菜单跳转 ?section=cloud 时定位到云端同步卡片
  useEffect(() => {
    if (searchParams.get('section') === 'cloud') {
      window.setTimeout(() => {
        document.getElementById('cloud-sync')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 80)
    }
  }, [searchParams])

  function nextAIConfig(deep: ModelConfig, vision: ModelConfig, demo: boolean): AIConfig {
    return { deepseek: deep, qwenVision: vision, qwenVisionDemoMode: demo }
  }

  function saveDeepSeek() {
    const cfg: ModelConfig = {
      ...ai.deepseek,
      baseUrl: dsBase.trim(),
      model: dsModel.trim(),
      encryptedApiKey: encryptApiKey(dsKey),
      enabled: dsEnabled,
    }
    updateActiveAIConfig(nextAIConfig(cfg, ai.qwenVision, ai.qwenVisionDemoMode))
    setDsSaved(true)
    setTimeout(() => setDsSaved(false), 2000)
  }

  function saveQwen() {
    const hasKey = qwKey.trim() !== ''
    // 填入 Key 后保存时自动关闭“强制视觉演示模式”，避免填完 Key 仍停留在 Mock；
    // 若用户本次手动勾选过该开关，则尊重手动选择。
    const demo = hasKey ? (qwDemoTouched ? qwDemo : false) : true
    const cfg: ModelConfig = {
      ...ai.qwenVision,
      baseUrl: qwBase.trim(),
      model: qwModel.trim(),
      encryptedApiKey: encryptApiKey(qwKey),
      enabled: qwEnabled,
    }
    updateActiveAIConfig(nextAIConfig(ai.deepseek, cfg, demo))
    setQwDemo(demo)
    setQwSaved(true)
    setQwNotice(
      hasKey && !demo
        ? '已保存：已自动关闭视觉演示模式，错题识图与手写批改将真实调用 Qwen-VL。'
        : hasKey
          ? '已保存：当前仍强制使用视觉演示模式，如需真实识图请取消勾选后再次保存。'
          : '已保存：尚未填写 Qwen-VL API Key，继续使用视觉演示模式。',
    )
    setTimeout(() => setQwSaved(false), 2000)
  }

  function buildDsConfig(): ModelConfig {
    return {
      ...ai.deepseek,
      baseUrl: dsBase.trim(),
      model: dsModel.trim(),
      encryptedApiKey: encryptApiKey(dsKey),
      enabled: dsEnabled,
    }
  }
  function buildQwConfig(): ModelConfig {
    return {
      ...ai.qwenVision,
      baseUrl: qwBase.trim(),
      model: qwModel.trim(),
      encryptedApiKey: encryptApiKey(qwKey),
      enabled: qwEnabled,
    }
  }

  async function handleTestDeepSeek() {
    setDsTest({ status: 'loading', result: null })
    const res = await testDeepSeek(buildDsConfig())
    setDsTest({ status: res.ok ? 'ok' : 'fail', result: res })
  }

  async function handleTestQwen() {
    setQwTest({ status: 'loading', result: null })
    const res = await testQwenVision(buildQwConfig())
    setQwTest({ status: res.ok ? 'ok' : 'fail', result: res })
  }

  function runMockDemo() {
    setMockOutput(mockVisionAnalysis('', '演示：批改一道手写高数错题'))
  }

  function modeText(mode: AiRunMode, remaining: number): string {
    if (mode === 'personal') return '个人 API 实时（不限次）'
    if (mode === 'public') {
      return quota.passcodeUnlocked
        ? '通行码已解锁 · 无限次使用（不消耗公共额度）'
        : `公共免费真 AI（今日余 ${remaining} 次）`
    }
    return '本地演示模式'
  }

  /** 保存通行码并等待服务端真实校验结果，杜绝“假绿勾” */
  async function savePasscode() {
    if (passcodeSaving) return
    const trimmed = passcode.trim()
    setPasscodeSaving(true)
    setDemoPasscode(trimmed)
    if (!trimmed) {
      setPasscodeNoticeTone('info')
      setPasscodeNotice('已清空通行码，将按普通访客额度计数。')
      setPasscodeSaving(false)
      void refreshPublicQuota(true)
      return
    }
    const latest = await refreshPublicQuota(true)
    if (latest.passcodeUnlocked) {
      setPasscodeNoticeTone('success')
      setPasscodeNotice('通行码校验通过！已解锁无限次使用（不消耗公共额度）。')
    } else if (latest.status !== 'available') {
      setPasscodeNoticeTone('info')
      setPasscodeNotice('通行码已保存在本机，当前未能连接公共服务，联网后将自动校验。')
    } else if (!latest.passcodeConfigured) {
      setPasscodeNoticeTone('error')
      setPasscodeNotice('服务端尚未配置路演通行码（DEMO_PASSCODE），当前仍按普通访客额度计数。')
    } else {
      setPasscodeNoticeTone('error')
      setPasscodeNotice(
        `通行码校验未通过，当前仍按普通访客额度计数（你输入了 ${trimmed.length} 位，服务端配置为 ${latest.passcodeExpectedLength} 位，请点击小眼睛核对字符后重试）。`,
      )
    }
    setPasscodeSaving(false)
  }

  function saveProfile() {
    updateActiveAccount({ nickname: nickname.trim() || '同学', grade })
    setProfileSaved(true)
    setTimeout(() => setProfileSaved(false), 2000)
  }

  /* ---------- 云端账号与离线档案 ---------- */

  function saveCloudConnection() {
    saveSupabaseRuntimeConfig(supabaseUrl, supabaseKey)
    refreshSupabaseConfig()
    const configured = getSupabaseRuntimeConfig().source !== 'none'
    setCfSaved(
      configured
        ? '连接信息已保存至本机（仅保存在当前浏览器，不会上传或提交 Git）。'
        : '已保存，但连接仍不可用：URL 需以 http(s):// 开头，Anon Key 至少 20 位。',
    )
    setTimeout(() => setCfSaved(null), 5000)
  }

  /** 清空本机自定义连接，回到环境变量内置的官方云同步服务 */
  function resetCloudConnection() {
    saveSupabaseRuntimeConfig('', '')
    setSupabaseUrl(getSupabaseRuntimeConfig().url)
    setSupabaseKey('')
    refreshSupabaseConfig()
    setCfSaved('已恢复内置官方云同步服务。')
    setTimeout(() => setCfSaved(null), 5000)
  }

  async function handleCloudAuth(event: FormEvent) {
    event.preventDefault()
    setAuthLoading(true)
    setAuthError(null)
    setAuthMessage(null)
    try {
      if (authMode === 'signin') {
        await cloudSignIn(authEmail, authPassword)
        setAuthMessage('登录成功，已开始同步学习数据。')
      } else {
        const { needsEmailConfirm } = await cloudSignUp(authEmail, authPassword)
        setAuthMessage(
          needsEmailConfirm
            ? '注册成功，请到邮箱点击确认链接后再登录（也可在 Supabase 控制台关闭 Confirm email）。'
            : '注册成功并已登录，已开始同步学习数据。',
        )
      }
      setAuthPassword('')
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '操作失败，请稍后重试。')
    } finally {
      setAuthLoading(false)
    }
  }

  async function handleExportArchive() {
    setExporting(true)
    setBackupError(null)
    setBackupMessage(null)
    try {
      const snapshot = await exportStudyArchive()
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const now = new Date()
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `studyflow-backup-${stamp}.studyflow.json`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
      setBackupMessage('学习档案已导出，已自动剥离模型 API Key，可安全跨设备迁移。')
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : '导出失败，请稍后重试。')
    } finally {
      setExporting(false)
    }
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImporting(true)
    setBackupError(null)
    setBackupMessage(null)
    try {
      const { summary } = await importStudyArchive(file)
      setBackupMessage(summary)
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : '导入失败，请检查文件是否为本应用导出的学习档案。')
    } finally {
      setImporting(false)
    }
  }

  const cloudStatusText =
    cloudStatus === 'syncing'
      ? '同步中…'
      : cloudStatus === 'error'
        ? '同步失败'
        : cloudStatus === 'synced'
          ? `已同步 · ${formatSyncLabel(lastSyncedAt)}`
          : '仅本地模式'

  // 视觉通道状态提示：个人 Key 强制演示 / 公共体验兜底 / 纯本地演示 三种情形
  const hasPersonalQwen = isModelConfigured(ai.qwenVision) && qwKey.trim() !== ''
  const visionPublicReady = quota.channels.qwen && (quota.passcodeUnlocked || quota.quota.qwen.remaining > 0)
  const visionBanner = qwDemo
    ? hasPersonalQwen
      ? {
          tone: 'warning' as const,
          icon: 'sparkles' as const,
          title: '已开启“强制使用演示批改”',
          desc: '你已填写 Qwen-VL Key，但勾选了强制演示开关：错题识图与手写批改会走本地高保真模拟，不消耗个人额度。取消勾选并保存后立即恢复真实识图。',
        }
      : visionPublicReady
        ? {
            tone: quota.passcodeUnlocked ? ('success' as const) : ('info' as const),
            icon: 'sparkles' as const,
            title: quota.passcodeUnlocked
              ? '通行码已解锁 · 文本与识图无限次使用'
              : '未填个人 Key，将使用公共免费真 AI 识图',
            desc: quota.passcodeUnlocked
              ? '通行码已解锁，文本与识图均无限次使用，不消耗公共额度。'
              : `公共体验通道当前可用，今日剩余识图 ${quota.quota.qwen.remaining} 次；额度用完后会自动降级为本地演示，也可在此填入个人 Qwen-VL Key 无限畅用。`,
          }
        : {
            tone: 'warning' as const,
            icon: 'sparkles' as const,
            title: '当前为“演示批改（示例数据）”',
            desc: '尚未填写 AI 图片识别服务 Key，且公共识图体验额度不可用，错题识别与手写批改将走含标准公式错因分析与知识点扣分联动的本地模拟。',
          }
    : {
        tone: 'success' as const,
        icon: 'check' as const,
        title: 'AI 图片识别已配置，实时批改已就绪',
        desc: '当前已配置个人 API Key 且未启用演示批改，将调用真实视觉模型进行识图。',
      }

  const bannerClass =
    visionBanner.tone === 'success'
      ? 'bg-success-soft text-success'
      : visionBanner.tone === 'info'
        ? 'bg-info-soft text-info'
        : 'bg-warning-soft text-warning'

  return (
    <div className="space-y-6">
      {/* 账号资料 */}
      <section className="card">
        <h3 className="font-semibold text-text">账号资料</h3>
        <p className="mt-0.5 text-xs text-text-muted">
          {activeAccount.isGuest
            ? '当前为游客体验模式，档案为内置演示数据。可在顶部切换处新建“我的学习账号”，每个账号独立保存自己的 AI 服务配置。'
            : '每个账号独立关联并本地加密存储自己的 AI 服务配置。'}
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">昵称</label>
            <input
              className="input"
              value={nickname}
              disabled={activeAccount.isGuest}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="给自己起个昵称"
            />
          </div>
          <div>
            <label className="label">学段与年级</label>
            <select
              className="input"
              value={grade}
              disabled={activeAccount.isGuest}
              onChange={(e) => setGrade(e.target.value as GradeLevel)}
            >
              {GRADE_OPTIONS.map((g) => (
                <option key={g} value={g}>{GRADE_LABELS[g]}</option>
              ))}
            </select>
          </div>
        </div>
        {!activeAccount.isGuest && (
          <div className="mt-3 flex items-center gap-3">
            <button type="button" className="btn-primary" onClick={saveProfile}>
              <Save size={15} /> 保存资料
            </button>
            {profileSaved && (
              <span className="inline-flex items-center gap-1 text-sm text-success">
                <Check size={14} /> 已保存
              </span>
            )}
          </div>
        )}
      </section>

      {/* AI 运行来源（三层调用架构） */}
      <section className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-text">AI 运行来源</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
              三层优先级：个人 AI 服务（不限次）→ 公共免费真 AI 体验（每日限额）→ 本地演示模式。
              公共通道的密钥只保存在服务端，前端无法读取，也绝不写入代码。
            </p>
          </div>
          <span
            className={`chip ${
              aiSource.mode === 'personal'
                ? 'bg-success-soft text-success'
                : aiSource.mode === 'public'
                  ? 'bg-info-soft text-info'
                  : 'bg-surface-2 text-text-muted'
            }`}
          >
            {aiSource.mode === 'personal' ? <Zap size={12} /> : <Sparkles size={12} />}
            {aiSource.label}
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-md bg-surface-2 px-3 py-2 text-xs text-text-muted">
            <span className="font-medium text-text">文本推理</span>
            <div className="mt-0.5">{modeText(aiSource.textMode, quota.quota.deepseek.remaining)}</div>
          </div>
          <div className="rounded-md bg-surface-2 px-3 py-2 text-xs text-text-muted">
            <span className="font-medium text-text">视觉识图</span>
            <div className="mt-0.5">{modeText(aiSource.visionMode, quota.quota.qwen.remaining)}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() => void refreshPublicQuota()}
            disabled={quota.status === 'checking'}
          >
            {quota.status === 'checking' ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            刷新公共体验额度
          </button>
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() => setPasscodeOpen((open) => !open)}
          >
            {passcodeOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            路演 / 评委通行码
          </button>
          <span className="text-xs text-text-subtle">
            {quota.passcodeUnlocked
              ? '通行码已解锁：文本与识图均无限次使用，不消耗公共额度'
              : quota.status === 'available'
                ? `今日普通访客额度：文本 ${quota.quota.deepseek.limit} 次 / 识图 ${quota.quota.qwen.limit} 次`
                : quota.status === 'checking'
                  ? '正在检测公共体验通道…'
                  : '未接入公共体验通道，当前按个人 AI 服务或本地演示运行'}
          </span>
        </div>

        {passcodeOpen && (
          <div className="rounded-md border border-border bg-surface-2/60 p-3">
            <label className="label">通行码（本地保存，随公共体验请求发送给服务端校验）</label>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-0 flex-1">
                <input
                  type={showPasscode ? 'text' : 'password'}
                  className="input w-full pr-10 font-mono text-xs"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void savePasscode()
                    }
                  }}
                  placeholder="留空表示按普通访客额度计数"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-text-subtle hover:text-text"
                  tabIndex={-1}
                  aria-label={showPasscode ? '隐藏通行码' : '显示通行码'}
                >
                  {showPasscode ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <button
                type="button"
                className="btn-primary text-xs"
                onClick={() => void savePasscode()}
                disabled={passcodeSaving}
              >
                {passcodeSaving ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Save size={14} />
                )}
                保存并校验
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
              与活动通行码一致时，公共免费真 AI 不限次调用且不占用普通访客额度，
              适合线下路演与评委复核；通行码只保存在本机浏览器，不会上传云端。
            </p>
            {passcodeNotice && (
              <p
                className={`mt-2 flex items-start gap-1.5 rounded-md px-2 py-1.5 text-xs leading-relaxed ${
                  passcodeNoticeTone === 'success'
                    ? 'bg-success-soft text-success'
                    : passcodeNoticeTone === 'error'
                      ? 'bg-danger-soft text-danger'
                      : 'bg-info-soft text-info'
                }`}
              >
                {passcodeNoticeTone === 'success' ? (
                  <Check size={13} className="mt-0.5 shrink-0" />
                ) : passcodeNoticeTone === 'error' ? (
                  <AlertCircle size={13} className="mt-0.5 shrink-0" />
                ) : (
                  <Info size={13} className="mt-0.5 shrink-0" />
                )}
                <span>{passcodeNotice}</span>
              </p>
            )}
          </div>
        )}
      </section>

      {/* 高级设置折叠入口：API Key、自定义服务器、离线备份与本地数据维护 */}
      <section className="card">
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 text-left"
          onClick={() => setAdvancedOpen((value) => !value)}
          aria-expanded={advancedOpen}
        >
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-text">
              高级设置
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-normal text-text-subtle">
                普通学习无需修改
              </span>
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
              填写自己的 API Key、自定义云端服务器、离线备份与本地数据维护。日常演示无需展开，公共免费通道与演示模式即可体验全部功能。
            </p>
          </div>
          <span className="shrink-0 text-text-muted">
            {advancedOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </span>
        </button>
      </section>

      {/* DeepSeek（高级设置） */}
      {advancedOpen && (
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <KeyRound size={17} />
            </div>
            <div>
              <h3 className="font-semibold text-text">文本推理模型 · DeepSeek</h3>
              <p className="text-xs text-text-muted">负责水平测评出题、动态排课、自适应刷题、课堂文本与公式总结（约 80% 请求）</p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-text-muted">
            启用
            <input type="checkbox" checked={dsEnabled} onChange={(e) => setDsEnabled(e.target.checked)} className="h-4 w-4 accent-accent" />
          </label>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Base URL</label>
            <input className="input font-mono text-xs" value={dsBase} onChange={(e) => setDsBase(e.target.value)} />
          </div>
          <div>
            <label className="label">模型</label>
            <input className="input font-mono text-xs" value={dsModel} onChange={(e) => setDsModel(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className="label">API Key（本地加密存储，绝不硬编码）</label>
            <div className="relative">
              <input
                type={showDsKey ? 'text' : 'password'}
                className="input pr-10 font-mono text-xs"
                value={dsKey}
                onChange={(e) => setDsKey(e.target.value)}
                placeholder="sk-..."
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => setShowDsKey((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-text-subtle hover:text-text"
                tabIndex={-1}
              >
                {showDsKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn-secondary"
            onClick={handleTestDeepSeek}
            disabled={dsTest.status === 'loading'}
            title="已填个人 Key 时测个人通道，否则自动测公共免费体验通道"
          >
            {dsTest.status === 'loading' ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />}
            一键测试连通性
          </button>
          <button type="button" className="btn-primary" onClick={saveDeepSeek}>
            <Save size={15} /> 保存配置
          </button>
          {dsSaved && (
            <span className="inline-flex items-center gap-1 text-sm text-success">
              <Check size={14} /> 已保存（Key 已加密写入本地）
            </span>
          )}
        </div>

        {dsTest.result && (
          <div className={`mt-3 flex items-start gap-2 rounded-md px-3 py-2 text-sm ${dsTest.status === 'ok' ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
            {dsTest.status === 'ok' ? <Check size={16} /> : <AlertCircle size={16} />}
            <div>
              <div className="font-medium">{dsTest.result.message}</div>
              {dsTest.result.reply && <div className="mt-0.5 text-xs opacity-80">模型回复：{dsTest.result.reply}</div>}
            </div>
          </div>
        )}
      </section>
      )}

      {/* Qwen-VL（高级设置） */}
      {advancedOpen && (
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <ImageIcon size={17} />
            </div>
            <div>
              <h3 className="font-semibold text-text">多模态视觉模型 · 阿里云百炼 Qwen-VL</h3>
              <p className="text-xs text-text-muted">负责错题试卷图片识别与平板手写画板逐行批改（约 20% 请求）</p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-text-muted">
            启用
            <input type="checkbox" checked={qwEnabled} onChange={(e) => setQwEnabled(e.target.checked)} className="h-4 w-4 accent-accent" />
          </label>
        </div>

        {/* 视觉演示模式提示 */}
        <div className={`mt-4 flex items-start gap-2 rounded-md px-3 py-2.5 text-sm ${bannerClass}`}>
          {visionBanner.icon === 'check' ? <Check size={16} /> : <Sparkles size={16} />}
          <div>
            <div className="font-medium">{visionBanner.title}</div>
            <div className="mt-0.5 text-xs leading-relaxed opacity-90">{visionBanner.desc}</div>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Base URL</label>
            <input className="input font-mono text-xs" value={qwBase} onChange={(e) => setQwBase(e.target.value)} />
          </div>
          <div>
            <label className="label">模型（qwen-vl-plus / qwen-vl-max）</label>
            <input className="input font-mono text-xs" value={qwModel} onChange={(e) => setQwModel(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className="label">API Key（本地加密存储）</label>
            <div className="relative">
              <input
                type={showQwKey ? 'text' : 'password'}
                className="input pr-10 font-mono text-xs"
                value={qwKey}
                onChange={(e) => setQwKey(e.target.value)}
                placeholder="sk-..."
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => setShowQwKey((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-text-subtle hover:text-text"
                tabIndex={-1}
              >
                {showQwKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-md bg-surface-2 px-3 py-2">
          <input
            id="qw-demo"
            type="checkbox"
            checked={qwDemo}
            onChange={(e) => {
              setQwDemo(e.target.checked)
              setQwDemoTouched(true)
            }}
            className="h-4 w-4 accent-accent"
          />
          <label htmlFor="qw-demo" className="text-sm text-text">
            强制使用视觉演示模式（不消耗 Qwen-VL 额度）
          </label>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
          填写 Qwen-VL API Key 并点击“保存配置”时会自动关闭该开关，直接进入真实识图；如需临时省额度，可再次手动勾选并保存。
          未填写个人 Key 时，识别请求会优先消耗公共免费体验额度，额度用尽后自动降级为演示模式。
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn-secondary"
            onClick={handleTestQwen}
            disabled={qwTest.status === 'loading'}
            title="已填个人 Key 时测个人通道，否则自动测公共免费体验通道"
          >
            {qwTest.status === 'loading' ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />}
            测试 Qwen-VL 连通性
          </button>
          <button type="button" className="btn-secondary" onClick={runMockDemo}>
            <Wand2 size={15} /> 预览视觉演示输出
          </button>
          <button type="button" className="btn-primary" onClick={saveQwen}>
            <Save size={15} /> 保存配置
          </button>
          {qwSaved && (
            <span className="inline-flex items-center gap-1 text-sm text-success">
              <Check size={14} /> 已保存
            </span>
          )}
        </div>

        {qwNotice && (
          <div className="mt-3 flex items-start gap-2 rounded-md bg-info-soft px-3 py-2 text-sm text-info">
            <Info size={16} className="mt-0.5 shrink-0" />
            <span>{qwNotice}</span>
          </div>
        )}

        {qwTest.result && (
          <div className={`mt-3 flex items-start gap-2 rounded-md px-3 py-2 text-sm ${qwTest.status === 'ok' ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
            {qwTest.status === 'ok' ? <Check size={16} /> : <AlertCircle size={16} />}
            <div>
              <div className="font-medium">{qwTest.result.message}</div>
              {qwTest.result.reply && <div className="mt-0.5 text-xs opacity-80">模型回复：{qwTest.result.reply}</div>}
            </div>
          </div>
        )}

        {mockOutput && (
          <div className="mt-4 rounded-md border border-border bg-surface-2 p-4">
            <div className="mb-2 flex items-center gap-1.5 text-sm font-medium text-text">
              <Sparkles size={14} className="text-warning" /> 视觉演示模式输出示例
            </div>
            <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-text">
              <MathText text={mockOutput} />
            </pre>
          </div>
        )}
      </section>
      )}

      {/* 云端账号与跨端同步（Supabase） */}
      <section className="card scroll-mt-20" id="cloud-sync">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Cloud size={17} />
            </div>
            <div>
              <h3 className="font-semibold text-text">云端账号与跨端同步</h3>
              <p className="text-xs text-text-muted">
                用邮箱 + 密码登录后，电脑排课与平板批改之间自动同步；不登录也不影响本地使用
              </p>
            </div>
          </div>
          <span
            className={`chip ${
              cloudStatus === 'error'
                ? 'bg-danger-soft text-danger'
                : cloudStatus === 'syncing'
                  ? 'bg-info-soft text-info'
                  : cloudStatus === 'synced'
                    ? 'bg-success-soft text-success'
                    : 'bg-surface-2 text-text-muted'
            }`}
          >
            {cloudStatusText}
          </span>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-md bg-info-soft px-3 py-2.5 text-xs leading-relaxed text-info">
          <ShieldCheck size={15} className="mt-0.5 shrink-0" />
          <span>
            仅同步学习进度、学习情况、课表、错题与课堂总结；AI 服务的密钥仅加密保存在本机，绝不上传云端。
          </span>
        </div>

        {activeAccount.isGuest && (
          <div className="mt-3 rounded-md bg-warning-soft px-3 py-2.5 text-xs leading-relaxed text-warning">
            当前处于 7 天示例学习档案：云端同步仅对个人学习账号开放，示例数据不会上传。请先在顶部切换处创建并切换到个人账号后再登录同步。
          </div>
        )}

        {!cloudConfigured ? (
          <>
            <div className="mt-3 flex items-start gap-2 rounded-md bg-surface-2 px-3 py-2.5 text-sm">
              <CloudOff size={16} className="mt-0.5 shrink-0 text-text-muted" />
              <div>
                <div className="font-medium text-text">
                  未配置云端同步服务，当前使用本地存储模式
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                  不影响全部功能使用；配置免费的云端同步服务后即可跨设备自动同步。
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary mt-3"
              onClick={() => setCfOpen((value) => !value)}
            >
              {cfOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              配置 Supabase 连接（可选）
            </button>
            {cfOpen && (
              <div className="mt-3 space-y-3 rounded-md border border-border bg-surface-2 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label">Project URL</label>
                    <input
                      className="input font-mono text-xs"
                      placeholder="https://xxxx.supabase.co"
                      value={supabaseUrl}
                      onChange={(e) => setSupabaseUrl(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label">Anon / Publishable Key</label>
                    <div className="relative">
                      <input
                        type={showSupabaseKey ? 'text' : 'password'}
                        className="input pr-10 font-mono text-xs"
                        placeholder="粘贴 Supabase 的 anon public key"
                        value={supabaseKey}
                        onChange={(e) => setSupabaseKey(e.target.value)}
                        autoComplete="off"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSupabaseKey((value) => !value)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-text-subtle hover:text-text"
                        tabIndex={-1}
                      >
                        {showSupabaseKey ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-text-muted">
                  也可复制根目录 <span className="font-mono">.env.example</span> 为{' '}
                  <span className="font-mono">.env.local</span> 填写环境变量；并在 Supabase SQL
                  Editor 执行 <span className="font-mono">docs/supabase_schema.sql</span>{' '}
                  创建数据表与 RLS 策略。
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className="btn-primary" onClick={saveCloudConnection}>
                    <Save size={15} /> 保存连接
                  </button>
                  {cfSaved && (
                    <span className="inline-flex items-center gap-1 text-xs text-success">
                      <Check size={13} /> {cfSaved}
                    </span>
                  )}
                </div>
              </div>
            )}
          </>
        ) : !cloudUser ? (
          <form className="mt-3 space-y-3" onSubmit={handleCloudAuth}>
            <div className="inline-flex rounded-md border border-border p-0.5">
              <button
                type="button"
                onClick={() => setAuthMode('signin')}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                  authMode === 'signin' ? 'bg-accent text-white' : 'text-text-muted hover:text-text'
                }`}
              >
                登录
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('signup')}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                  authMode === 'signup' ? 'bg-accent text-white' : 'text-text-muted hover:text-text'
                }`}
              >
                注册
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">邮箱</label>
                <input
                  type="email"
                  className="input text-sm"
                  placeholder="you@example.com"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
              <div>
                <label className="label">密码（至少 6 位）</label>
                <input
                  type="password"
                  className="input text-sm"
                  placeholder="••••••"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="btn-primary" disabled={authLoading}>
                {authLoading ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : authMode === 'signin' ? (
                  <LogIn size={15} />
                ) : (
                  <UserPlus size={15} />
                )}
                {authMode === 'signin' ? '登录云端账号' : '注册云端账号'}
              </button>
              <span className="text-xs text-text-muted">
                免登录游客模式依然可用，登录仅用于跨设备同步。
              </span>
            </div>
            {authError && (
              <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <span>{authError}</span>
              </div>
            )}
            {authMessage && (
              <div className="flex items-start gap-2 rounded-md bg-success-soft px-3 py-2 text-sm text-success">
                <Check size={16} className="mt-0.5 shrink-0" />
                <span>{authMessage}</span>
              </div>
            )}
          </form>
        ) : (
          <div className="mt-3 rounded-md border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-text">{cloudUser.email}</div>
                <div className="mt-0.5 text-xs text-text-muted">
                  上次同步：
                  {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString('zh-CN') : '尚未同步'}
                </div>
              </div>
              <span
                className={`chip ${
                  cloudStatus === 'error'
                    ? 'bg-danger-soft text-danger'
                    : cloudStatus === 'syncing'
                      ? 'bg-info-soft text-info'
                      : 'bg-success-soft text-success'
                }`}
              >
                {cloudStatusText}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void syncNow()}
                disabled={cloudStatus === 'syncing'}
              >
                {cloudStatus === 'syncing' ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <RefreshCw size={15} />
                )}
                立即同步
              </button>
              <button type="button" className="btn-ghost" onClick={() => void cloudSignOut()}>
                <LogOut size={15} /> 退出登录
              </button>
            </div>
          </div>
        )}

        {cloudError && (
          <div className="mt-3 flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{cloudError}</span>
          </div>
        )}

        {cloudConfigured && (
          <div className="mt-4 border-t border-border pt-3">
            <button
              type="button"
              onClick={() => setSupabaseAdvancedOpen((value) => !value)}
              className="inline-flex items-center gap-1 text-xs text-text-subtle transition-colors hover:text-text"
            >
              {supabaseAdvancedOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              高级选项：切换自定义 Supabase 服务器
            </button>
            {supabaseAdvancedOpen && (
              <div className="mt-2 space-y-3 rounded-md border border-border bg-surface-2 p-3">
                <p className="text-xs leading-relaxed text-text-muted">
                  当前连接来源：
                  {supabaseSource === 'env' ? '内置官方云同步服务（无需配置）' : '本机自定义服务器'}。
                  一般无需修改；若你有自己的 Supabase 项目，可在此覆盖，保存后立即生效，清空并保存即恢复内置官方服务。
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label">Project URL</label>
                    <input
                      className="input font-mono text-xs"
                      placeholder="https://xxxx.supabase.co"
                      value={supabaseUrl}
                      onChange={(e) => setSupabaseUrl(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label">Anon / Publishable Key</label>
                    <input
                      type={showSupabaseKey ? 'text' : 'password'}
                      className="input font-mono text-xs"
                      placeholder="粘贴 Supabase 的 anon public key"
                      value={supabaseKey}
                      onChange={(e) => setSupabaseKey(e.target.value)}
                      autoComplete="off"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={saveCloudConnection}>
                    <Save size={13} /> 保存并切换
                  </button>
                  <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={resetCloudConnection}>
                    <RefreshCw size={13} /> 恢复内置官方服务
                  </button>
                  {cfSaved && (
                    <span className="inline-flex items-center gap-1 text-xs text-success">
                      <Check size={12} /> {cfSaved}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 离线学习档案备份与迁移（高级设置） */}
      {advancedOpen && (
      <section className="card">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Download size={17} />
          </div>
          <div>
            <h3 className="font-semibold text-text">离线学习档案备份与迁移（.studyflow.json）</h3>
            <p className="text-xs text-text-muted">
              不登录云端也能一键备份全部学习数据，换设备时导入即可恢复
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleExportArchive()}
            disabled={exporting}
          >
            {exporting ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Download size={15} />
            )}
            导出学习档案
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
          >
            {importing ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Upload size={15} />
            )}
            导入学习档案
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => void handleImportFile(event)}
          />
        </div>

        <p className="mt-3 text-xs leading-relaxed text-text-muted">
          导出文件会自动剥离全部模型 API Key，可安全跨设备迁移；导入时会完整保留本机已保存的
          API Key，不会被档案中的空值覆盖。
        </p>
        {activeAccount.isGuest && (
          <p className="mt-2 text-xs text-warning">
            当前为游客账号，导入将写入游客账号；建议先在顶部切换处新建“我的学习账号”再导入。
          </p>
        )}
        {backupMessage && (
          <div className="mt-3 flex items-start gap-2 rounded-md bg-success-soft px-3 py-2 text-sm text-success">
            <Check size={16} className="mt-0.5 shrink-0" />
            <span>{backupMessage}</span>
          </div>
        )}
        {backupError && (
          <div className="mt-3 flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{backupError}</span>
          </div>
        )}
      </section>
      )}

      {/* 多端安装与桌面版 */}
      <section className="card">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <MonitorSmartphone size={17} />
          </div>
          <div>
            <h3 className="font-semibold text-text">多端安装与桌面版</h3>
            <p className="text-xs text-text-muted">
              手机 / 平板可添加到主屏幕全屏使用，电脑可安装 Windows 桌面客户端
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-md border border-border p-4 text-sm">
          {pwa.desktop ? (
            <div className="flex items-start gap-2">
              <MonitorSmartphone size={16} className="mt-0.5 shrink-0 text-success" />
              <div>
                <div className="font-medium text-text">当前运行在 StudyFlow AI 桌面客户端</div>
                <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                  触屏笔、离线本地存储与全部学习闭环功能均可在桌面端使用。
                </p>
              </div>
            </div>
          ) : pwa.installed ? (
            <div className="flex items-start gap-2">
              <Check size={16} className="mt-0.5 shrink-0 text-success" />
              <div>
                <div className="font-medium text-text">已安装到当前设备</div>
                <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                  当前以独立窗口运行，断网时仍可打开已缓存的应用界面。
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-start gap-2">
                <Smartphone size={16} className="mt-0.5 shrink-0 text-accent" />
                <p className="text-xs leading-relaxed text-text-muted">
                  {pwa.canInstall
                    ? '当前浏览器支持一键安装，安装后可从桌面或主屏幕直接全屏打开。'
                    : pwa.iosSafari
                      ? '在 Safari 底部点击分享按钮，选择“添加到主屏幕”即可全屏使用。'
                      : '可通过浏览器地址栏或菜单中的“安装应用 / 添加到主屏幕”，把本应用固定到桌面。'}
                </p>
              </div>
              {pwa.canInstall && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void pwa.promptInstall()}
                >
                  <Download size={15} /> 安装到主屏幕 / 桌面（PWA）
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 安全说明与本地存储维护 */}
      {advancedOpen && (
      <section className="card">
        <div className="flex items-start gap-2">
          <Info size={16} className="mt-0.5 text-text-muted" />
          <div className="text-sm leading-relaxed text-text-muted">
            <p>所有 API Key 仅在本机浏览器内以轻量加密方式保存（本地存储），不会上传到任何后端，也不会硬编码进源码或提交到 Git；云端同步与离线导出会自动剥离双模型 Key。</p>
            <p className="mt-1">若测试失败，请依次排查：Base URL 是否含 <span className="font-mono">/v1</span>、是否存在浏览器跨域（CORS）限制、Key 是否有效及账户余额是否充足。</p>
            <p className="mt-1">浏览器 / PWA 直连若被服务商 CORS 拦截，Windows 桌面客户端会自动改走主进程安全请求通道（仅放行 DeepSeek 与阿里云百炼官方域名），无需关闭任何浏览器安全策略。</p>
          </div>
        </div>
      </section>
      )}
    </div>
  )
}
