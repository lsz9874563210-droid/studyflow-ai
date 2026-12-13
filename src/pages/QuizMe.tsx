import { PenLine } from 'lucide-react'
import { ComingSoon } from '@/components/ComingSoon'

export function QuizMe() {
  return (
    <div className="space-y-6">
      <ComingSoon
        module="模块 5 · 出题考考我与平板手写批改"
        title="按薄弱点自适应出题 + 触屏笔逐行批改"
        description="下阶段将支持：DeepSeek 按薄弱点 / 已学章节与 3 档难度出题；基于原生 HTML5 Canvas + Pointer Events 的触屏笔防误触草稿答题画板（支持笔锋、颜色、橡皮、撤销重做、网格/横线底纸、导出 PNG）；一键导出图片交给 Qwen-VL 逐行批改（未充值时走视觉演示模式）。"
      >
        <div className="flex items-center gap-2 rounded-md bg-accent-soft px-3 py-2 text-sm text-accent">
          <PenLine size={15} /> 当前阶段已完成画板底层依赖准备，Canvas 组件将在模块 5 实现。
        </div>
      </ComingSoon>
    </div>
  )
}
