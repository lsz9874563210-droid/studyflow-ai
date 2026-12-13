import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Info,
  KeyRound,
  Loader2,
  Save,
  Sparkles,
  Wand2,
  Zap,
} from 'lucide-react'
import { MathText } from '@/components/Math'
import { encryptApiKey, decryptApiKey } from '@/lib/crypto'
import { isModelConfigured } from '@/data/defaults'
import { useApp } from '@/store/AppContext'
import {
  mockVisionAnalysis,
  testDeepSeek,
  testQwenVision,
  type ConnectivityResult,
} from '@/services/aiClient'
import { GRADE_LABELS, GOAL_LABELS } from '@/types/study'
import type { AIConfig, GradeLevel, ModelConfig } from '@/types/study'

type TestState = { status: 'idle' | 'loading' | 'ok' | 'fail'; result: ConnectivityResult | null }

const IDLE: TestState = { status: 'idle', result: null }

const GRADE_OPTIONS: GradeLevel[] = [
  'undergrad_1', 'undergrad_2', 'undergrad_3', 'undergrad_4',
  'grad_1', 'grad_2', 'grad_3',
]

export function Settings() {
  const { activeAccount, updateActiveAIConfig, updateActiveAccount } = useApp()
  const ai = activeAccount.aiConfig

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
  const [showQwKey, setShowQwKey] = useState(false)
  const [qwTest, setQwTest] = useState<TestState>(IDLE)
  const [qwSaved, setQwSaved] = useState(false)
  const [mockOutput, setMockOutput] = useState<string | null>(null)

  // 账号资料
  const [nickname, setNickname] = useState(activeAccount.nickname)
  const [grade, setGrade] = useState<GradeLevel>(activeAccount.grade)
  const [profileSaved, setProfileSaved] = useState(false)

  // 切换账号时同步表单
  useEffect(() => {
    setDsBase(ai.deepseek.baseUrl)
    setDsModel(ai.deepseek.model)
    setDsKey(decryptApiKey(ai.deepseek.encryptedApiKey))
    setDsEnabled(ai.deepseek.enabled)
    setDsTest(IDLE)
    setDsSaved(false)

    setQwBase(ai.qwenVision.baseUrl)
    setQwModel(ai.qwenVision.model)
    setQwKey(decryptApiKey(ai.qwenVision.encryptedApiKey))
    setQwEnabled(ai.qwenVision.enabled)
    setQwDemo(ai.qwenVisionDemoMode || !isModelConfigured(ai.qwenVision))
    setQwTest(IDLE)
    setQwSaved(false)
    setMockOutput(null)

    setNickname(activeAccount.nickname)
    setGrade(activeAccount.grade)
    setProfileSaved(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAccount.id])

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
    updateActiveAIConfig(nextAIConfig(cfg, ai.qwenVision, qwDemo || !qwKey))
    setDsSaved(true)
    setTimeout(() => setDsSaved(false), 2000)
  }

  function saveQwen() {
    const hasKey = qwKey.trim() !== ''
    const demo = qwDemo || !hasKey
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

  function saveProfile() {
    updateActiveAccount({ nickname: nickname.trim() || '同学', grade })
    setProfileSaved(true)
    setTimeout(() => setProfileSaved(false), 2000)
  }

  return (
    <div className="space-y-6">
      {/* 账号资料 */}
      <section className="card">
        <h3 className="font-semibold text-text">账号资料</h3>
        <p className="mt-0.5 text-xs text-text-muted">
          {activeAccount.isGuest
            ? '当前为游客体验模式，档案为内置演示数据。可在顶部切换处新建「我的学习账号」，每个账号独立保存自己的模型配置。'
            : '每个账号独立关联并本地加密存储自己的 DeepSeek 与 Qwen-VL API Key。'}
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

      {/* DeepSeek */}
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <KeyRound size={17} />
            </div>
            <div>
              <h3 className="font-semibold text-text">文本推理模型 · DeepSeek</h3>
              <p className="text-xs text-text-muted">负责摸底出题、动态排课、自适应刷题、课堂文本与公式总结（约 80% 请求）</p>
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
          <button type="button" className="btn-secondary" onClick={handleTestDeepSeek} disabled={dsTest.status === 'loading' || !dsKey}>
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

      {/* Qwen-VL */}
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
        <div className={`mt-4 flex items-start gap-2 rounded-md px-3 py-2.5 text-sm ${qwDemo ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'}`}>
          {qwDemo ? <Sparkles size={16} /> : <Check size={16} />}
          <div>
            <div className="font-medium">
              {qwDemo ? '当前为「视觉演示模式（Mock Demo）」' : 'Qwen-VL 已配置，实时识图已就绪'}
            </div>
            <div className="mt-0.5 text-xs opacity-90">
              {qwDemo
                ? '未填写 Qwen-VL API Key（或已手动开启演示模式），错题/手写批改将走高质量本地模拟，含标准 LaTeX 错因分析与知识点扣分联动。待充值并配置通义千问 Key 后，自动切换为实时识图，无需改动代码。'
                : '当前已配置 API Key 且未启用演示模式，将调用真实视觉模型进行识图。'}
            </div>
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
            onChange={(e) => setQwDemo(e.target.checked)}
            className="h-4 w-4 accent-accent"
          />
          <label htmlFor="qw-demo" className="text-sm text-text">
            强制使用视觉演示模式（不消耗 Qwen-VL 额度）
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn-secondary"
            onClick={handleTestQwen}
            disabled={qwTest.status === 'loading' || !qwKey}
            title={!qwKey ? '未填写 Key，无法实测' : '测试 Qwen-VL 连通性'}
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

      {/* 安全说明 */}
      <section className="card">
        <div className="flex items-start gap-2">
          <Info size={16} className="mt-0.5 text-text-muted" />
          <div className="text-sm leading-relaxed text-text-muted">
            <p>所有 API Key 仅在本机浏览器内以轻量加密方式保存（IndexedDB / LocalStorage），不会上传到任何后端，也不会硬编码进源码或提交到 Git。</p>
            <p className="mt-1">若测试失败，请依次排查：Base URL 是否含 <span className="font-mono">/v1</span>、是否存在浏览器跨域（CORS）限制、Key 是否有效及账户余额是否充足。</p>
            <p className="mt-1">当前演示目标程度参考：{GOAL_LABELS.pass} / {GOAL_LABELS.proficient} / {GOAL_LABELS.master}。</p>
          </div>
        </div>
      </section>
    </div>
  )
}
