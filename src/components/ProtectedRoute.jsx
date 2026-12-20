import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getUserPermissions } from '../config/appConfig'
import DashboardLayout from './dashboard/DashboardLayout'
import AccessDenied from '../pages/AccessDenied'

/**
 * ProtectedRoute — enforces both authentication AND page-level permission.
 *
 * requiredPage must match a page id from ALL_PAGES / DEFAULT_PERMISSIONS
 * (e.g. 'settings', 'payments', 'clearance'). This reuses the exact same
 * getUserPermissions() resolution Sidebar.jsx uses to decide what to show
 * in nav — so a page hidden from nav is now also blocked at the route level,
 * closing the "any authenticated user can reach any route by typing the URL"
 * gap (Rev.13 Section 20.1).
 *
 * requiredPage is optional on purpose — routes with no page-gating concept
 * (none currently, but kept for flexibility) simply require login.
 */
export default function ProtectedRoute({ children, requiredPage }) {
  const { isAuthenticated, user } = useAuth()

  // Not logged in - redirect to login
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  // Logged in but this role's resolved permissions don't include this page
  if (requiredPage) {
    const { pages } = getUserPermissions(user)
    if (!pages.includes(requiredPage)) {
      // Inside the normal layout, so the sidebar and a way back stay available
      return <DashboardLayout><AccessDenied /></DashboardLayout>
    }
  }

  // Has permission - render the page
  return children
}