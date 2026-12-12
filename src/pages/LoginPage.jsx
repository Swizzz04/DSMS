import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Login from '../components/Login'

export default function LoginPage() {
  const navigate = useNavigate()
  const { login, isAuthenticated, takeReturnPath } = useAuth()
  const [error,   setError]   = useState('')
  const [loading, setLoading] = useState(false)

  // Show session-expired message if auto-logout occurred
  useEffect(() => {
    if (sessionStorage.getItem('almirene_expired')) {
      setError('Your session has expired. Please sign in again.')
      sessionStorage.removeItem('almirene_expired')
    }
  }, [])

  // Redirect if already authenticated: back to the page an expired session was on (same
  // account only), else the dashboard
  useEffect(() => {
    if (isAuthenticated) navigate(takeReturnPath(), { replace: true })
  }, [isAuthenticated, navigate]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoginSuccess = async (email, password) => {
    setError('')
    setLoading(true)
    const result = await login(email, password)
    setLoading(false)
    if (!result.success) setError(result.error)
    // on success, useEffect above handles redirect
  }

  if (isAuthenticated) return null

  return (
    <Login
      onLoginSuccess={handleLoginSuccess}
      error={error}
      loading={loading}
    />
  )
}