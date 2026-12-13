import { FileImage, Wand2 } from 'lucide-react'
import { ComingSoon } from '@/components/ComingSoon'
import { MathText } from '@/components/Math'

export function Mistakes() {
  return (
    <div className="space-y-6">
      <ComingSoon
        module="模块 4 · 错题试卷分析与课堂总结"
        title="图片识别错因 + 课堂文本公式提炼"
        description="下阶段将支持：错题拍照/上传图片走阿里云百炼 Qwen-VL 识别（暂未充值时自动启用视觉演示模式，给出含标准 LaTeX 错因分析与知识点扣分的模拟结果）；字幕/讲义/视频文本走 DeepSeek 提炼知识大纲与重要公式速查卡。"
      />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <div className="flex items-center gap-2 text-text">
            <FileImage size={16} className="text-accent" />
            <span className="font-medium">错题图片识别（待实现）</span>
          </div>
          <p className="mt-1.5 text-xs text-text-muted">未配置 Qwen-VL Key 时，自动平滑降级为本地模拟批改，并温和提示待充值后切换实时识图。</p>
        </div>

        <div className="card">
          <div className="flex items-center gap-2 text-text">
            <Wand2 size={16} className="text-accent" />
            <span className="font-medium">公式渲染已就绪</span>
          </div>
          <p className="mt-1.5 text-xs text-text-muted">KaTeX 行内与块级公式均可渲染，异常公式优雅降级。示例：</p>
          <div className="mt-2 rounded-md bg-surface-2 p-3 text-sm text-text">
            <MathText text={'不定积分基本公式：$\\int x^n\\,dx = \\dfrac{x^{n+1}}{n+1} + C\\ (n\\neq -1)$，以及 $\\int \\dfrac{1}{x}\\,dx = \\ln|x| + C$。'} />
          </div>
        </div>
      </div>
    </div>
  )
}
