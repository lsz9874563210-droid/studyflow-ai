import { Navigate, Route, Routes } from 'react-router-dom'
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

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Navigate to="/overview" replace />} />
        <Route path="/overview" element={<Overview />} />
        <Route path="/subject" element={<SubjectDiagnosticRoute />} />
        <Route path="/plan" element={<DailyPlan />} />
        <Route path="/mistakes" element={<Mistakes />} />
        <Route path="/quiz" element={<QuizMe />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/overview" replace />} />
      </Route>
    </Routes>
  )
}
