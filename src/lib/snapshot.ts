/**
 * 脱敏学习档案快照（云端 Supabase payload 与离线 .studyflow.json 共用同一结构）。
 * 安全红线：
 * - 快照内绝对不包含任何明文 / 密文 API Key；
 * - 构建时强制白名单 aiPreferences，并对 studyData 做递归密钥字段剥离；
 * - 从云端或文件恢复时，必须 100% 保留本机已加密的 API Key。
 */
import { getMediaImage, saveMediaImage } from '@/lib/mediaDb'
import { compressDataUrlThumbnail } from '@/lib/imageUtils'
import { sanitizeBilibiliVideoRef } from '@/lib/bilibili'
import { recomputeKnowledgeNodes } from '@/lib/mastery'
import { GRADE_LABELS } from '@/types/study'
import type {
  AccountProfile,
  AccountStudyData,
  AIConfig,
  AttemptRecord,
  EnglishDirection,
  GradeLevel,
  MistakeRecord,
  SubjectId,
} from '@/types/study'

export const SNAPSHOT_SCHEMA_VERSION = 1
export const SNAPSHOT_APP = 'studyflow-ai'
/** 云端快照内缩略图总预算（DataURL 字符数），超出后仅保留最近错题 */
const THUMBNAIL_BUDGET = 1.8 * 1024 * 1024
/** 任何情况下都不允许进入快照的字段名（API Key 与旧版大图字段） */
const FORBIDDEN_FIELDS = new Set(['apiKey', 'encryptedApiKey', 'imageDataUrl'])

export interface SnapshotModelPreference {
  provider: string
  baseUrl: string
  model: string
  enabled: boolean
}

export interface StudyArchiveSnapshot {
  schemaVersion: typeof SNAPSHOT_SCHEMA_VERSION
  app: typeof SNAPSHOT_APP
  updatedAt: string
  profile: {
    nickname: string
    grade: GradeLevel
  }
  aiPreferences: {
    deepseek: SnapshotModelPreference
    qwenVision: SnapshotModelPreference
    qwenVisionDemoMode: boolean
  }
  studyData: AccountStudyData
  /** imageKey -> 轻缩略图 DataURL（老错题超预算时仅同步文本与解析） */
  thumbnails: Record<string, string>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isGradeLevel(value: unknown): value is GradeLevel {
  return typeof value === 'string' && value in GRADE_LABELS
}

function normalizeIso(value: unknown): string {
  if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) return value
  return new Date().toISOString()
}

function toPreference(cfg: AIConfig['deepseek']): SnapshotModelPreference {
  // 白名单逐字段构造，物理杜绝 encryptedApiKey 混入
  return {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    enabled: cfg.enabled,
  }
}

/** 递归剥离禁入字段，作为构建快照的最后一道安全闸门 */
function stripSecrets<T>(input: T): T {
  return JSON.parse(
    JSON.stringify(input, (key, value) => (FORBIDDEN_FIELDS.has(key) ? undefined : value)),
  ) as T
}

/**
 * 构建可直接上传 / 导出的脱敏快照。
 * - 错题按时间倒序读取 IndexedDB 原图并按需压缩为轻量缩略图；
 * - 缩略图总预算 1.8MB，超出后老错题仅保留文本与解析，同步不中断。
 */
export async function buildSanitizedSnapshot(
  account: AccountProfile,
  studyData: AccountStudyData,
): Promise<StudyArchiveSnapshot> {
  const updatedAt = normalizeIso(studyData.updatedAt)
  const mistakes: MistakeRecord[] = (studyData.mistakes ?? [])
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const thumbnails: Record<string, string> = {}
  let usedSize = 0
  for (const mistake of mistakes) {
    const imageKey = mistake.imageKey
    if (!imageKey || thumbnails[imageKey]) continue
    if (usedSize >= THUMBNAIL_BUDGET) continue
    const original = await getMediaImage(imageKey)
    if (!original) continue
    const thumb = await compressDataUrlThumbnail(original)
    if (!thumb) continue
    if (usedSize + thumb.length > THUMBNAIL_BUDGET) continue
    thumbnails[imageKey] = thumb
    usedSize += thumb.length
  }

  const snapshot: StudyArchiveSnapshot = {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    app: SNAPSHOT_APP,
    updatedAt,
    profile: {
      nickname: account.nickname,
      grade: account.grade,
    },
    aiPreferences: {
      deepseek: toPreference(account.aiConfig.deepseek),
      qwenVision: toPreference(account.aiConfig.qwenVision),
      qwenVisionDemoMode: account.aiConfig.qwenVisionDemoMode === true,
    },
    studyData: {
      progressByKey: studyData.progressByKey ?? {},
      knowledgeByKey: studyData.knowledgeByKey ?? {},
      plansByKey: studyData.plansByKey ?? {},
      diagnostics: studyData.diagnostics ?? [],
      mistakes,
      lectureNotes: studyData.lectureNotes ?? [],
      attempts: studyData.attempts ?? [],
      quizHistory: studyData.quizHistory ?? [],
      updatedAt,
    },
    thumbnails,
  }

  return stripSecrets(snapshot)
}

/**
 * 校验并规范化导入文件或云端 payload。
 * 结构非法时抛出清晰中文错误；缺省字段自动补齐为空对象 / 空数组。
 */
export function validateSnapshot(raw: unknown): StudyArchiveSnapshot {
  if (!isRecord(raw)) throw new Error('文件内容不是有效的学习档案（应为 JSON 对象）。')
  if (raw.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    throw new Error('学习档案版本不受支持，请使用本应用导出的 .studyflow.json 文件。')
  }
  if (raw.app !== SNAPSHOT_APP) {
    throw new Error('这不是 StudyFlow AI 的学习档案文件。')
  }

  const profile = isRecord(raw.profile) ? raw.profile : {}
  if (!isGradeLevel(profile.grade)) {
    throw new Error('学习档案中的学段年级不合法（仅支持本科大一~大四 / 研一~研三）。')
  }

  const prefs = isRecord(raw.aiPreferences) ? raw.aiPreferences : {}
  const prefsDeepseek = isRecord(prefs.deepseek) ? prefs.deepseek : {}
  const prefsQwen = isRecord(prefs.qwenVision) ? prefs.qwenVision : {}

  const studyRaw = isRecord(raw.studyData) ? raw.studyData : {}
  const mistakesRaw = Array.isArray(studyRaw.mistakes) ? studyRaw.mistakes : []
  // 课堂总结随快照完整保留 B 站视频引用（旧快照无该字段时自然缺失，完全向后兼容）
  const lectureNotesRaw = Array.isArray(studyRaw.lectureNotes) ? studyRaw.lectureNotes : []

  const thumbnailsRaw = isRecord(raw.thumbnails) ? raw.thumbnails : {}
  const thumbnails: Record<string, string> = {}
  for (const [key, value] of Object.entries(thumbnailsRaw)) {
    if (typeof value === 'string' && value.startsWith('data:image/')) thumbnails[key] = value
  }

  const preference = (
    source: Record<string, unknown>,
    fallback: SnapshotModelPreference,
  ): SnapshotModelPreference => ({
    provider: typeof source.provider === 'string' ? source.provider : fallback.provider,
    baseUrl: typeof source.baseUrl === 'string' ? source.baseUrl : fallback.baseUrl,
    model: typeof source.model === 'string' ? source.model : fallback.model,
    enabled: typeof source.enabled === 'boolean' ? source.enabled : fallback.enabled,
  })

  const updatedAt = normalizeIso(raw.updatedAt)
  const nickname = typeof profile.nickname === 'string' && profile.nickname.trim() ? profile.nickname.trim() : '同学'

  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    app: SNAPSHOT_APP,
    updatedAt,
    profile: { nickname, grade: profile.grade },
    aiPreferences: {
      deepseek: preference(prefsDeepseek, {
        provider: 'DeepSeek',
        baseUrl: 'https://api.deepseek.com/v1',
        model: 'deepseek-chat',
        enabled: true,
      }),
      qwenVision: preference(prefsQwen, {
        provider: '通义千问 Qwen-VL（阿里云百炼）',
        baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        model: 'qwen-vl-plus',
        enabled: true,
      }),
      qwenVisionDemoMode: prefs.qwenVisionDemoMode === true,
    },
    studyData: {
      progressByKey: isRecord(studyRaw.progressByKey)
        ? (studyRaw.progressByKey as AccountStudyData['progressByKey'])
        : {},
      knowledgeByKey: isRecord(studyRaw.knowledgeByKey)
        ? (studyRaw.knowledgeByKey as AccountStudyData['knowledgeByKey'])
        : {},
      plansByKey: isRecord(studyRaw.plansByKey)
        ? (studyRaw.plansByKey as AccountStudyData['plansByKey'])
        : {},
      diagnostics: Array.isArray(studyRaw.diagnostics)
        ? (studyRaw.diagnostics as AccountStudyData['diagnostics'])
        : [],
      mistakes: mistakesRaw.filter(
        (item): item is MistakeRecord => isRecord(item) && typeof item.id === 'string',
      ),
      lectureNotes: lectureNotesRaw.filter(isRecord).map((note) => {
        const video = sanitizeBilibiliVideoRef(note.bilibiliVideo)
        const normalized = { ...note } as unknown as AccountStudyData['lectureNotes'][number]
        if (video) normalized.bilibiliVideo = video
        else delete normalized.bilibiliVideo
        return normalized
      }),
      attempts: Array.isArray(studyRaw.attempts)
        ? (studyRaw.attempts as AccountStudyData['attempts'])
        : [],
      quizHistory: Array.isArray(studyRaw.quizHistory)
        ? (studyRaw.quizHistory as AccountStudyData['quizHistory'])
        : [],
      updatedAt: normalizeIso(studyRaw.updatedAt ?? updatedAt),
    },
    thumbnails,
  }
}

/** 按 attemptId 幂等去重，保证云端 / 导入快照绝不会重复计分 */
export function dedupeAttempts(attempts: AttemptRecord[] | undefined): AttemptRecord[] {
  const map = new Map<string, AttemptRecord>()
  for (const attempt of attempts ?? []) {
    if (!attempt?.attemptId) continue
    if (!map.has(attempt.attemptId)) map.set(attempt.attemptId, attempt)
  }
  return Array.from(map.values())
}

/**
 * 应用云端 / 导入档案前统一规范化学习数据：
 * attempts 去重后重新派生 knowledgeByKey，保证跨端掌握度一致。
 */
export function normalizeEvidence(data: AccountStudyData): AccountStudyData {
  const attempts = dedupeAttempts(data.attempts)
  const knowledgeByKey: AccountStudyData['knowledgeByKey'] = {}
  for (const [key, nodes] of Object.entries(data.knowledgeByKey ?? {})) {
    const [subjectPart, directionPart] = key.split(':')
    const subjectId = subjectPart as SubjectId
    const direction = (directionPart || undefined) as EnglishDirection | undefined
    const scoped = attempts.filter(
      (attempt) =>
        attempt.subjectId === subjectId &&
        (attempt.direction ?? undefined) === (direction ?? undefined),
    )
    knowledgeByKey[key] = recomputeKnowledgeNodes(nodes, scoped)
  }
  return { ...data, attempts, knowledgeByKey }
}

/**
 * 把云端 / 离线文件中的缩略图写回本机 IndexedDB。
 * 本地已存在高清原图时不覆盖，兼顾本地清晰度与跨端可见性。
 */
export async function restoreThumbnailsToMediaDb(
  accountId: string,
  thumbnails: Record<string, string>,
): Promise<number> {
  let restored = 0
  for (const [imageKey, dataUrl] of Object.entries(thumbnails)) {
    const existing = await getMediaImage(imageKey)
    if (existing) continue
    await saveMediaImage(imageKey, accountId, dataUrl)
    restored += 1
  }
  return restored
}

/**
 * 恢复模型偏好（Base URL / Model / enabled / 演示模式），
 * 并强制原封不动保留本机已加密的 API Key。
 */
export function mergeAiPreferencesKeepKeys(
  localConfig: AIConfig,
  prefs: StudyArchiveSnapshot['aiPreferences'],
): AIConfig {
  return {
    deepseek: {
      ...localConfig.deepseek,
      provider: prefs.deepseek.provider,
      baseUrl: prefs.deepseek.baseUrl,
      model: prefs.deepseek.model,
      enabled: prefs.deepseek.enabled,
      encryptedApiKey: localConfig.deepseek.encryptedApiKey,
    },
    qwenVision: {
      ...localConfig.qwenVision,
      provider: prefs.qwenVision.provider,
      baseUrl: prefs.qwenVision.baseUrl,
      model: prefs.qwenVision.model,
      enabled: prefs.qwenVision.enabled,
      encryptedApiKey: localConfig.qwenVision.encryptedApiKey,
    },
    qwenVisionDemoMode: prefs.qwenVisionDemoMode,
  }
}
