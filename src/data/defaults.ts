import type { AccountProfile, AIConfig, GradeLevel, ModelConfig } from '@/types/study'

/** DeepSeek 默认预设（OpenAI 兼容） */
export const DEEPSEEK_DEFAULT: ModelConfig = {
  provider: 'DeepSeek',
  baseUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  encryptedApiKey: '',
  enabled: true,
}

/** 阿里云百炼 Qwen-VL 默认预设（OpenAI 兼容视觉模型） */
export const QWEN_VISION_DEFAULT: ModelConfig = {
  provider: '通义千问 Qwen-VL（阿里云百炼）',
  baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  model: 'qwen-vl-plus',
  encryptedApiKey: '',
  enabled: true,
}

export function createDefaultAIConfig(): AIConfig {
  return {
    deepseek: { ...DEEPSEEK_DEFAULT },
    qwenVision: { ...QWEN_VISION_DEFAULT },
    // 未填写 Key 时默认启用视觉演示模式
    qwenVisionDemoMode: true,
  }
}

/** 生成唯一 id */
export function genId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

/** 新建一个我的学习账号（非游客） */
export function createAccount(nickname: string, grade: GradeLevel): AccountProfile {
  const now = new Date().toISOString()
  return {
    id: genId('acc'),
    nickname: nickname.trim() || '同学',
    isGuest: false,
    grade,
    aiConfig: createDefaultAIConfig(),
    createdAt: now,
    updatedAt: now,
  }
}

/** 游客体验账号（免登录，内置三大学科演示数据） */
export function createGuestAccount(): AccountProfile {
  const now = new Date().toISOString()
  return {
    id: 'guest',
    nickname: '游客体验模式',
    isGuest: true,
    grade: 'undergrad_2',
    aiConfig: createDefaultAIConfig(),
    createdAt: now,
    updatedAt: now,
  }
}

/** 模型是否已配置可用（有 Key 且启用） */
export function isModelConfigured(cfg: ModelConfig): boolean {
  return cfg.enabled === true && cfg.encryptedApiKey !== ''
}
