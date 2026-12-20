import { useState, useCallback, useRef, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import Header from './Header'
import SessionTimeoutWarning from '../SessionTimeoutWarning'

export default function DashboardLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const toggleSidebar = useCallback(() => setSidebarOpen(open => !open), [])

  // The layout stays mounted between pages, so a new page would open at the old scroll
  // position: start each page at the top
  const { pathname } = useLocation()
  const mainRef = useRef(null)
  useEffect(() => { if (mainRef.current) mainRef.current.scrollTop = 0 }, [pathname])

  return (
    <div className="flex h-dvh overflow-hidden" style={{ backgroundColor: 'var(--color-bg-subtle)' }}>

      {/* Sidebar */}
      <Sidebar isOpen={sidebarOpen} toggleSidebar={toggleSidebar} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-h-0 min-w-0">

        {/* Header — sits above page content, below modals */}
        <div className="relative z-50 flex-shrink-0">
          <Header toggleSidebar={toggleSidebar} />
        </div>

        {/* Page Content - Scrollable — isolated scroll context, does NOT trap fixed children */}
        <main ref={mainRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 sm:p-4 lg:p-6">
          {children}
        </main>
      </div>

      {/* "Still there?" one minute before the automatic sign-out */}
      <SessionTimeoutWarning />
    </div>
  )
}