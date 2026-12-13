/**
 * 6 大标准错因分类的配套配置：中文名、短描述、对应教学策略。
 * AI 识错、学生手改确认、针对性再练、知识画像统计共用同一枚举（见 src/types/study.ts）。
 */
import type { ErrorType } from '@/types/study'

export interface ErrorTypeMeta {
  /** 中文名 */
  label: string
  /** 一句话短描述 */
  short: string
  /** 对应教学策略 */
  strategy: string
}

/** 6 大错因的有序列表（UI 渲染下拉与胶囊顺序） */
export const ERROR_TYPES: ErrorType[] = [
  'concept_gap',
  'formula_error',
  'strategy_missing',
  'calculation_error',
  'reading_error',
  'prerequisite_gap',
]

export const ERROR_TYPE_CONFIG: Record<ErrorType, ErrorTypeMeta> = {
  concept_gap: {
    label: '概念不清',
    short: '核心概念理解有偏差',
    strategy: '重新讲解核心概念，配合正反例辨析，先做概念辨析小题再进阶。',
  },
  formula_error: {
    label: '公式记忆错误',
    short: '公式或适用条件记错',
    strategy: '回顾核心公式与适用条件，用对比表区分易混公式，针对性默写。',
  },
  strategy_missing: {
    label: '解题思路缺失',
    short: '不知道从何下手',
    strategy: '把解题路径拆成可执行的小步骤，先引导识别题型与突破口。',
  },
  calculation_error: {
    label: '计算错误',
    short: '思路对但算错',
    strategy: '做短计算专项训练，养成符号核查与回代验算的习惯。',
  },
  reading_error: {
    label: '审题错误',
    short: '看错条件或漏看限制',
    strategy: '训练提取题干关键条件与隐藏限制，圈画已知与所求再动笔。',
  },
  prerequisite_gap: {
    label: '知识前置不足',
    short: '前置知识点没掌握',
    strategy: '回归前置知识点夯实基础，补完先修内容再回到当前题。',
  },
}

/** 安全取值：无法识别或为空时返回“未分类” */
export function errorTypeLabel(errorType?: ErrorType | string | null): string {
  if (!errorType) return '未分类'
  return errorType in ERROR_TYPE_CONFIG ? ERROR_TYPE_CONFIG[errorType as ErrorType].label : '未分类'
}

/** 从任意字符串归一化为合法 ErrorType，无法识别时返回 undefined */
export function normalizeErrorType(value?: string | null): ErrorType | undefined {
  if (!value) return undefined
  return (ERROR_TYPES as string[]).includes(value) ? (value as ErrorType) : undefined
}
