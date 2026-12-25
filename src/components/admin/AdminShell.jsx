import { useEffect, useRef, useState } from 'react'
import { HOME_PATH } from '../../data/content'
import Icon from './icons.jsx'
import { Avatar, BrandMark } from './ui.jsx'

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: 'overview', group: 'main' },
  { id: 'enquiries', label: 'Enquiries', icon: 'inbox', group: 'main' },
  { id: 'pricing', label: 'Pricing Configuration', icon: 'sliders', group: 'settings' },
]

export default function AdminShell({
  admin,
  section,
  onNavigate,
  onSearch,
  onSignOut,
  children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchRef = useRef(null)
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '')

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
      if (event.key === 'Escape' && drawerOpen) setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawerOpen])

  useEffect(() => {
    if (!drawerOpen) return undefined
    const onResize = () => {
      if (window.innerWidth > 1024) setDrawerOpen(false)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [drawerOpen])

  const go = (next) => {
    setDrawerOpen(false)
    onNavigate(next)
  }

  const submitSearch = (event) => {
    event.preventDefault()
    onSearch(query.trim())
  }

  const roleLabel = admin.role === 'admin' ? 'Administrator' : 'Read-only viewer'
  const roleBadge = admin.role === 'admin' ? 'Admin' : 'Viewer'

  return (
    <div className="adm-shell">
      <div
        className={`adm-scrim${drawerOpen ? ' is-open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside
        id="adm-sidebar"
        className={`adm-sidebar${drawerOpen ? ' is-open' : ''}`}
        aria-label="Admin navigation"
      >
        <div className="adm-sidebar__user">
          <Avatar name={admin.name || admin.email} />
          <div className="adm-sidebar__who">
            <span className="adm-sidebar__role">
              {roleBadge}
              <span className="adm-sidebar__role-dot" aria-hidden="true" />
            </span>
            <span className="adm-sidebar__name">{admin.name || 'Administrator'}</span>
            <span className="adm-sidebar__email" title={admin.email}>{admin.email}</span>
          </div>
          <button
            type="button"
            className="adm-iconbtn adm-sidebar__close"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <nav className="adm-nav" aria-label="Dashboard sections">
          <p className="adm-nav__label">Main</p>
          <ul className="adm-nav__list">
            {NAV_ITEMS.filter((item) => item.group === 'main').map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`adm-nav__item${section === item.id ? ' is-active' : ''}`}
                  aria-current={section === item.id ? 'page' : undefined}
                  onClick={() => go(item.id)}
                >
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                </button>
              </li>
            ))}
          </ul>

          <p className="adm-nav__label">Settings</p>
          <ul className="adm-nav__list">
            {NAV_ITEMS.filter((item) => item.group === 'settings').map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`adm-nav__item${section === item.id ? ' is-active' : ''}`}
                  aria-current={section === item.id ? 'page' : undefined}
                  onClick={() => go(item.id)}
                >
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="adm-sidebar__foot">
          <div className="adm-sidebar__brand">
            <BrandMark compact />
            <span>Staff dashboard</span>
          </div>
          <a className="adm-sidebar__link" href={HOME_PATH}>
            <Icon name="external" size={17} />
            <span>View public website</span>
          </a>
          <button type="button" className="adm-sidebar__link adm-sidebar__link--logout" onClick={onSignOut}>
            <Icon name="logout" size={17} />
            <span>Logout account</span>
          </button>
        </div>
      </aside>

      <div className="adm-main">
        <header className="adm-topbar">
          <button
            type="button"
            className="adm-iconbtn adm-topbar__menu"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            aria-controls="adm-sidebar"
            aria-expanded={drawerOpen}
          >
            <Icon name="menu" size={19} />
          </button>

          <form className="adm-topsearch" role="search" onSubmit={submitSearch}>
            <Icon name="search" size={17} />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search enquiries, customers or references"
              aria-label="Search enquiries"
              enterKeyHint="search"
            />
            {query ? (
              <button
                type="button"
                className="adm-topsearch__clear"
                onClick={() => {
                  setQuery('')
                  searchRef.current?.focus()
                }}
                aria-label="Clear search"
              >
                <Icon name="close" size={14} />
              </button>
            ) : (
              <kbd className="adm-topsearch__kbd">{isMac ? '⌘F' : 'Ctrl F'}</kbd>
            )}
          </form>

          <div className="adm-topbar__actions">
            <a
              className="adm-iconbtn adm-topbar__site"
              href={HOME_PATH}
              aria-label="View public website"
              title="View public website"
            >
              <Icon name="external" size={18} />
            </a>
            <div className="adm-topbar__account" title={`${admin.name || 'Administrator'} · ${roleLabel}`}>
              <Avatar name={admin.name || admin.email} size="sm" />
              <div className="adm-topbar__who">
                <span className="adm-topbar__name">{admin.name || 'Administrator'}</span>
                <span className="adm-topbar__role">{roleLabel}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="adm-content">{children}</main>
      </div>
    </div>
  )
}
