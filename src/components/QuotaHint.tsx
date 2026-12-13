/**
 * 公共免费体验额度提示（扣前透明 + 零额度温和提示）。
 * 仅在“未填写个人 Key 且公共通道可用”时展示，个人 Key 用户完全无感。
 */
import { useEffect } from 'react'
import { Info, Sparkles } from 'lucide-react'
import { isModelConfigured } from '@/data/defaults'
import {
  refreshPublicQuota,
  usePublicQuota,
  type AiProvider,
} from '@/lib/publicQuota'
import type { ModelConfig } from '@/types/study'

export function QuotaCostHint({
  provider,
  config,
}: {
  provider: AiProvider
  config: ModelConfig
}) {
  const quota = usePublicQuota()
  useEffect(() => {
    if (quota.status === 'unknown') void refreshPublicQuota()
  }, [quota.status])

  if (isModelConfigured(config)) return null
  // V1.2.2：通行码解锁后扣前提示改为无限次 / 不消耗公共额度，且不依赖额度加载状态
  if (quota.passcodeUnlocked) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-accent">
        <Sparkles size={12} />
        通行码已解锁 · 无限次使用（不消耗公共额度）
      </span>
    )
  }
  if (quota.status !== 'available' || !quota.channels[provider]) return null
  const remaining = quota.quota[provider].remaining
  return (
    <span className="inline-flex items-center gap-1 text-xs text-text-subtle">
      <Info size={12} />
      {provider === 'qwen' ? '识图' : '预计消耗 1 次'} · 今日余 {remaining} 次
    </span>
  )
}

export function QuotaExhaustedBanner({
  provider,
  config,
}: {
  provider: AiProvider
  config: ModelConfig
}) {
  const quota = usePublicQuota()
  if (isModelConfigured(config)) return null
  // V1.2.2：通行码解锁后公共额度永不耗尽，不再显示耗尽横幅
  if (quota.passcodeUnlocked) return null
  const exhausted =
    quota.status === 'available' &&
    quota.channels[provider] &&
    quota.quota[provider].remaining <= 0
  if (!exhausted) return null
  return (
    <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
      <Sparkles size={16} className="mt-0.5 shrink-0" />
      <span>
        今日免费 AI 额度已用完，您仍可免费复盘历史错题、查看历史练习、使用本地课表与演示题库；
        或前往设置页填写个人 AI 服务 / 体验通行码。
      </span>
    </div>
  )
}

/** 免费复盘场景标识：明确告诉学生这次不花额度 */
export function FreeReviewBadge({ label = '免费复盘 · 不消耗 AI 额度' }: { label?: string }) {
  return (
    <span className="chip bg-info-soft text-info">
      <Info size={12} /> {label}
    </span>
  )
}
