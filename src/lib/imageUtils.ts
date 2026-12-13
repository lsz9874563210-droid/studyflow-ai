/**
 * 浏览器端图片处理：
 * - compressImageFile：等比缩放 + JPEG 压缩，兼顾清晰度与体积；
 * - createDemoMistakeImage：离屏 Canvas 实时绘制示例错题图，方便零准备体验完整识图闭环。
 */
import type { EnglishDirection, SubjectId } from '@/types/study'

/** 把用户上传的图片等比缩放并压缩为 DataURL（默认最长边 1024px，控制识图 Token 成本） */
export function compressImageFile(file: File, maxEdge = 1024, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('请上传图片文件（JPG / PNG / WebP）。'))
      return
    }
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
        const width = Math.max(1, Math.round(img.width * scale))
        const height = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('当前浏览器不支持 Canvas，无法压缩图片。')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      } catch (err) {
        reject(err instanceof Error ? err : new Error('图片压缩失败，请换一张图片重试。'))
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('图片读取失败，请换一张图片重试。'))
    }
    img.src = objectUrl
  })
}

/**
 * 把已存在的图片 DataURL 压缩为轻量缩略图（用于云端 JSONB 快照与离线档案）。
 * - 原图不超过 180KB 且宽高不超过 maxEdge 时原样返回，避免无意义重编码；
 * - 读取失败返回空字符串，由调用方跳过该图，不阻塞整体同步。
 */
export function compressDataUrlThumbnail(
  dataUrl: string,
  maxEdge = 800,
  quality = 0.72,
): Promise<string> {
  return new Promise((resolve) => {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      resolve('')
      return
    }
    const img = new Image()
    img.onload = () => {
      try {
        const needResize = Math.max(img.width, img.height) > maxEdge
        const needCompress = dataUrl.length > 180 * 1024
        if (!needResize && !needCompress) {
          resolve(dataUrl)
          return
        }
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
        const width = Math.max(1, Math.round(img.width * scale))
        const height = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve('')
          return
        }
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      } catch {
        resolve('')
      }
    }
    img.onerror = () => resolve('')
    img.src = dataUrl
  })
}

/**
 * 送给视觉模型前的标准预处理：
 * - 铺纯白底（画板导出 PNG 透明背景在部分服务商侧会发灰，白底可提升对比度）；
 * - 等比缩放到最长边不超过 1024px，并转 JPEG 压掉冗余体积，降低识图耗时与 Token 成本；
 * - 任何失败都返回空字符串，由调用方给出中文提示，绝不把坏图发给模型。
 */
export function prepareVisionDataUrl(
  dataUrl: string,
  maxEdge = 1024,
  quality = 0.86,
): Promise<string> {
  return new Promise((resolve) => {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      resolve('')
      return
    }
    const img = new Image()
    img.onload = () => {
      try {
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
        const width = Math.max(1, Math.round(img.width * scale))
        const height = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve('')
          return
        }
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      } catch {
        resolve('')
      }
    }
    img.onerror = () => resolve('')
    img.src = dataUrl
  })
}

interface DemoSheet {
  header: string
  title: string
  lines: string[]
  handwritten: string[]
  annotation: string
}

const MATH_SHEET: DemoSheet = {
  header: '2026 秋季学期 · 随堂测验（第 4 章）',
  title: '高等数学 · 不定积分',
  lines: [
    '3. 求下列不定积分：',
    '    ∫ x·cos x dx',
    '',
    '4. 计算定积分：',
    '    ∫₀¹ x·eˣ dx',
  ],
  handwritten: [
    '解：原式 = x·sin x − ∫ sin x dx',
    '     = x·sin x + cos x + C',
  ],
  annotation: '✗ 符号整理有误，分部积分方向也需再核对',
}

const FINANCE_SHEET: DemoSheet = {
  header: '2026 秋季学期 · 期中试卷（A 卷）',
  title: '金融学 · 债券定价与久期',
  lines: [
    '2. 某债券面值 100 元，票面利率 6%，期限 3 年，',
    '    每年付息一次，当前市场利率 8%。',
    '    求债券价格与修正久期。',
  ],
  handwritten: [
    '解：P = 6/1.08 + 6/1.08² + 106/1.08³',
    '     ≈ 94.76 元',
    '    D = 2.78 年',
  ],
  annotation: '✗ 修正久期漏除以 (1+y)',
}

const CET4_SHEET: DemoSheet = {
  header: 'College English Test Band 4 · Translation',
  title: 'CET-4 · 段落翻译',
  lines: [
    'Translate the following paragraph into English.',
    '中国传统文化源远流长，对世界文明产生了深远影响。',
  ],
  handwritten: [
    'Chinese traditional culture has a long history,',
    'it has a deep influence on world civilization.',
  ],
  annotation: '✗ 逗号粘连（run-on sentence），需用从句合并',
}

const CET6_SHEET: DemoSheet = {
  header: 'College English Test Band 6 · Translation',
  title: 'CET-6 · 段落翻译',
  lines: [
    'Translate the following paragraph into English.',
    '保护环境不仅关乎当代人的福祉，也决定着子孙后代的未来。',
  ],
  handwritten: [
    'Protect environment not only concerns people welfare,',
    'also decide the future of next generations.',
  ],
  annotation: '✗ 主语缺失、词性误用，且 not only 结构不完整',
}

const IELTS_SHEET: DemoSheet = {
  header: 'IELTS Academic · Writing Task 2',
  title: 'IELTS · Task 2 议论文',
  lines: [
    'Some people believe that universities should only offer',
    'courses that lead to well-paid jobs.',
    'To what extent do you agree or disagree?',
  ],
  handwritten: [
    'I partly agree. Good job is important,',
    'but art and history also important for society.',
  ],
  annotation: '✗ 立场模糊，主体段缺少因果解释',
}

function pickSheet(subjectId: SubjectId, direction?: EnglishDirection): DemoSheet {
  if (subjectId === 'finance') return FINANCE_SHEET
  if (subjectId === 'advanced_math') return MATH_SHEET
  if (direction === 'cet6') return CET6_SHEET
  if (direction === 'ielts') return IELTS_SHEET
  return CET4_SHEET
}

const CJK_FONT = '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif'
const HAND_FONT = '"Kaiti SC", "STKaiti", "KaiTi", "Microsoft YaHei", cursive'

/** 用离屏 Canvas 生成一张极简白底黑字示例错题图（DataURL） */
export function createDemoMistakeImage(subjectId: SubjectId, direction?: EnglishDirection): string {
  const sheet = pickSheet(subjectId, direction)
  const width = 900
  const height = 640
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  // 纸张底色与内边框
  ctx.fillStyle = '#fdfdfb'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#e5e7eb'
  ctx.lineWidth = 2
  ctx.strokeRect(24, 24, width - 48, height - 48)

  // 页眉
  ctx.fillStyle = '#9ca3af'
  ctx.font = `600 17px ${CJK_FONT}`
  ctx.fillText(sheet.header, 56, 76)

  // 标题
  ctx.fillStyle = '#111827'
  ctx.font = `bold 26px ${CJK_FONT}`
  ctx.fillText(sheet.title, 56, 116)

  // 分隔线
  ctx.strokeStyle = '#d1d5db'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(56, 136)
  ctx.lineTo(width - 56, 136)
  ctx.stroke()

  // 印刷体题干
  let y = 180
  ctx.fillStyle = '#1f2937'
  ctx.font = `21px ${CJK_FONT}`
  for (const line of sheet.lines) {
    if (line) ctx.fillText(line, 56, y)
    y += 38
  }

  // 手写作答（刻意保留轻微倾斜，模拟真实纸面）
  ctx.save()
  ctx.translate(62, y + 22)
  ctx.rotate(-0.012)
  ctx.fillStyle = '#1d4ed8'
  ctx.font = `italic 24px ${HAND_FONT}`
  let handY = 0
  for (const line of sheet.handwritten) {
    ctx.fillText(line, 0, handY)
    handY += 42
  }
  ctx.restore()

  // 红笔批注
  ctx.fillStyle = '#dc2626'
  ctx.font = `19px ${CJK_FONT}`
  ctx.fillText(sheet.annotation, 56, height - 62)
  ctx.strokeStyle = '#dc2626'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(56, height - 48)
  ctx.lineTo(56 + ctx.measureText(sheet.annotation).width, height - 48)
  ctx.stroke()

  return canvas.toDataURL('image/jpeg', 0.9)
}
