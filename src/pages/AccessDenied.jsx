/**
 * AccessDenied.jsx — shown when a signed-in user opens a page their role can't use.
 * Rendered inside DashboardLayout (see ProtectedRoute), so the sidebar and header stay and
 * there is always a way back.
 */
import { useNavigate, Link } from 'react-router-dom'
import { ShieldOff, ArrowLeft, Home } from 'lucide-react'
import StatusPage from '../components/StatusPage'

export default function AccessDenied() {
  const navigate = useNavigate()
  const goBack = () => {
    // history.state.idx > 0 means there is an earlier in-app entry to return to
    if (window.history.state?.idx > 0) navigate(-1)
    else navigate('/dashboard', { replace: true })
  }

  return (
    <StatusPage
      icon={ShieldOff}
      code="403"
      title="You don't have access to this page"
      message="Your role can't open this page. If you need it for your work, ask your System Admin to give your role access."
    >
      <button type="button" onClick={goBack} className="btn btn-ghost gap-1.5">
        <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Go back
      </button>
      <Link to="/dashboard" className="btn btn-primary gap-1.5">
        <Home className="w-4 h-4" aria-hidden="true" /> Go to dashboard
      </Link>
    </StatusPage>
  )
}
