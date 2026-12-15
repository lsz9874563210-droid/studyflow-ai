import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { Overview } from '@/pages/Overview'
import { SubjectDiagnostic } from '@/pages/SubjectDiagnostic'
import { DailyPlan } from '@/pages/DailyPlan'
import { Mistakes } from '@/pages/Mistakes'
import { QuizMe } from '@/pages/QuizMe'
import { Settings } from '@/pages/Settings'
import { useApp } from '@/store/appContext'

function SubjectDiagnosticRoute() {
  const { activeAccount } = useApp()
  return <SubjectDiagnostic key={activeAccount.id} />
}

/**
 * B 站深链（bvid / p / t / chapter）变化时按新参数重新初始化课堂总结页，
 * 保证从知识地图、错题卡、答错解析等入口点进来都能直达对应视频。
 */
function MistakesRoute() {
  const location = useLocation()
  return <Mistakes key={location.search} />
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Navigate to="/overview" replace />} />
        <Route path="/overview" element={<Overview />} />
        <Route path="/subject" element={<SubjectDiagnosticRoute />} />
        <Route path="/plan" element={<DailyPlan />} />
        <Route path="/mistakes" element={<MistakesRoute />} />
        <Route path="/quiz" element={<QuizMe />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/overview" replace />} />
      </Route>
    </Routes>
  )
}
