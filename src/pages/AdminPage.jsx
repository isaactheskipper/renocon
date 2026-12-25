import { useCallback, useEffect, useRef, useState } from 'react'
import { adminRequest } from '../lib/adminApi'
import { supabase } from '../lib/supabaseClient'
import AdminLogin from '../components/admin/AdminLogin.jsx'
import AdminShell from '../components/admin/AdminShell.jsx'
import OverviewView from '../components/admin/OverviewView.jsx'
import EnquiriesView from '../components/admin/EnquiriesView.jsx'
import PricingView from '../components/admin/PricingView.jsx'
import { BrandMark, Spinner } from '../components/admin/ui.jsx'

function AdminDashboard({ admin, onSignedOut }) {
  const [section, setSection] = useState('overview')
  const [enquiryIntent, setEnquiryIntent] = useState({
    nonce: 0,
    status: '',
    search: '',
    quoteId: null,
  })

  const onUnauthorized = useCallback(() => {
    supabase.auth.signOut()
    onSignedOut()
  }, [onSignedOut])

  const logout = async () => {
    await supabase.auth.signOut()
    onSignedOut()
  }

  const openEnquiries = useCallback((intent = {}) => {
    setSection('enquiries')
    setEnquiryIntent((previous) => ({
      nonce: previous.nonce + 1,
      status: intent.status || '',
      search: intent.search || '',
      quoteId: intent.quoteId || null,
    }))
  }, [])

  const navigate = useCallback((next) => {
    if (next === 'enquiries') {
      openEnquiries({})
      return
    }
    setSection(next)
  }, [openEnquiries])

  const searchEnquiries = useCallback((query) => {
    openEnquiries({ search: query || '' })
  }, [openEnquiries])

  const openQuote = useCallback((id) => {
    openEnquiries({ quoteId: id })
  }, [openEnquiries])

  const filterStatus = useCallback((status) => {
    openEnquiries({ status })
  }, [openEnquiries])

  const viewAllEnquiries = useCallback(() => {
    openEnquiries({})
  }, [openEnquiries])

  return (
    <AdminShell
      admin={admin}
      section={section}
      onNavigate={navigate}
      onSearch={searchEnquiries}
      onSignOut={logout}
    >
      {section === 'overview' ? (
        <OverviewView
          onUnauthorized={onUnauthorized}
          onOpenEnquiry={openQuote}
          onFilterStatus={filterStatus}
          onViewAllEnquiries={viewAllEnquiries}
        />
      ) : null}
      {section === 'enquiries' ? (
        <EnquiriesView
          intent={enquiryIntent}
          onUnauthorized={onUnauthorized}
          canManage={admin.canManage}
        />
      ) : null}
      {section === 'pricing' ? (
        <PricingView onUnauthorized={onUnauthorized} canManage={admin.canManage} />
      ) : null}
    </AdminShell>
  )
}

export default function AdminPage() {
  const [authState, setAuthState] = useState('checking')
  const [recoveryMode, setRecoveryMode] = useState(false)
  const [admin, setAdmin] = useState(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true

    const loadAdmin = async () => {
      try {
        const { data } = await supabase.auth.getSession()
        if (!data.session) {
          if (mountedRef.current) setAuthState('anon')
          return
        }

        const profile = await adminRequest('/me')
        if (!mountedRef.current) return
        setAdmin(profile.admin)
        setAuthState('authed')
      } catch {
        await supabase.auth.signOut()
        if (mountedRef.current) {
          setAdmin(null)
          setAuthState('anon')
        }
      }
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' && mountedRef.current) {
        setRecoveryMode(true)
      }

      if (event === 'SIGNED_OUT' && mountedRef.current) {
        setAdmin(null)
        setAuthState('anon')
      }
    })

    loadAdmin()

    return () => {
      mountedRef.current = false
      authListener.subscription.unsubscribe()
    }
  }, [])

  const handleSignedOut = useCallback(() => {
    setAdmin(null)
    setAuthState('anon')
  }, [])

  if (recoveryMode) {
    return (
      <div className="admin adm-app adm-app--login">
        <AdminLogin
          initialMode="reset"
          onSuccess={(adminUser) => {
            setRecoveryMode(false)
            setAdmin(adminUser)
            setAuthState('authed')
          }}
        />
      </div>
    )
  }

  if (authState === 'checking') {
    return (
      <div className="admin adm-app adm-splash">
        <div className="adm-splash__inner">
          <BrandMark />
          <p className="adm-splash__status" role="status">
            <Spinner size={16} />
            Checking admin session…
          </p>
        </div>
      </div>
    )
  }

  if (authState !== 'authed') {
    return (
      <div className="admin adm-app adm-app--login">
        <AdminLogin
          onSuccess={(adminUser) => {
            setAdmin(adminUser)
            setAuthState('authed')
          }}
        />
      </div>
    )
  }

  return (
    <div className="admin adm-app">
      <AdminDashboard admin={admin} onSignedOut={handleSignedOut} />
    </div>
  )
}
