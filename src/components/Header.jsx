import { useCallback, useEffect, useRef, useState } from 'react'
import ArrowIcon from './ArrowIcon'
import { contact, CONTACT_PATH, HOME_PATH, navigationFor } from '../data/content'
import { logoSrc, logoSrcSet } from '../data/images'

export default function Header({ page = 'home', overlay = false, dark = false }) {
  const links = navigationFor(page)
  const isHome = page === 'home'
  const useWordmark = overlay || dark
  const isCurrent = (id) => (id === page ? 'page' : undefined)
  const homeHref = isHome ? '#top' : HOME_PATH
  const homeLabel = isHome ? 'Renocon Ltd — back to top' : 'Renocon Ltd — home'
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const toggleRef = useRef(null)
  const menuRef = useRef(null)
  const firstLinkRef = useRef(null)

  const closeMenu = useCallback((restoreFocus = true) => {
    setOpen(false)
    if (restoreFocus) {
      window.requestAnimationFrame(() => toggleRef.current?.focus())
    }
  }, [])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const menu = menuRef.current
    document.body.classList.add('menu-open')
    const focusTimer = window.setTimeout(() => firstLinkRef.current?.focus(), 80)

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeMenu(true)
        return
      }
      if (event.key !== 'Tab' || !menu) return
      const focusables = menu.querySelectorAll('a[href], button:not([disabled])')
      if (!focusables.length) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && (document.activeElement === first || !menu.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    const desktopQuery = window.matchMedia('(min-width: 900px)')
    const onBreakpoint = (event) => {
      if (event.matches) closeMenu(false)
    }

    document.addEventListener('keydown', onKeyDown)
    desktopQuery.addEventListener('change', onBreakpoint)
    return () => {
      window.clearTimeout(focusTimer)
      document.body.classList.remove('menu-open')
      document.removeEventListener('keydown', onKeyDown)
      desktopQuery.removeEventListener('change', onBreakpoint)
    }
  }, [open, closeMenu])

  return (
    <>
      <header
        className={`site-header${overlay ? ' site-header--overlay' : ''}${dark ? ' site-header--dark' : ''}${scrolled ? ' is-scrolled' : ''}`}
      >
        <div className="site-header__inner">
          {useWordmark ? (
            <a
              className="site-header__brand site-header__brand--wordmark"
              href={homeHref}
              aria-label={homeLabel}
            >
              <span className="brand-wordmark" aria-hidden="true">
                <span className="brand-wordmark__name">Renocon</span>
                <span className="brand-wordmark__sub">Interiors &amp; Joinery</span>
              </span>
            </a>
          ) : (
            <a className="site-header__brand" href={homeHref} aria-label={homeLabel}>
              <img
                src={logoSrc}
                srcSet={logoSrcSet}
                sizes="(max-width: 680px) 90px, 122px"
                alt="Renocon Ltd"
                width="480"
                height="282"
              />
            </a>
          )}

          <nav className="site-header__nav" aria-label="Primary">
            <ul>
              {links.map((item) => (
                <li key={item.id}>
                  <a href={item.href} aria-current={isCurrent(item.id)}>
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="site-header__end">
            {overlay ? <p className="site-header__locale">Nairobi, Kenya</p> : null}

            {useWordmark ? (
              <a className="site-header__enquire" href={CONTACT_PATH}>
                <span>Enquire</span>
                <span className="site-header__enquire-arrow" aria-hidden="true">
                  <ArrowIcon />
                </span>
              </a>
            ) : null}

            <button
              ref={toggleRef}
              type="button"
              className="menu-toggle"
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-haspopup="dialog"
              onClick={() => setOpen(true)}
            >
              <span className="menu-toggle__label">Menu</span>
              <span className="menu-toggle__icon" aria-hidden="true">
                <span />
                <span />
              </span>
            </button>
          </div>
        </div>
      </header>

      <div
        id="mobile-menu"
        ref={menuRef}
        className={`mobile-menu${open ? ' is-open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Site menu"
        inert={!open}
      >
        <div className="mobile-menu__bar">
          <a
            className="mobile-menu__brand"
            href={homeHref}
            onClick={() => closeMenu(false)}
            aria-label={homeLabel}
          >
            {dark ? (
              <span className="brand-wordmark" aria-hidden="true">
                <span className="brand-wordmark__name">Renocon</span>
                <span className="brand-wordmark__sub">Interiors &amp; Joinery</span>
              </span>
            ) : (
              <img
                src={logoSrc}
                srcSet={logoSrcSet}
                sizes="102px"
                alt=""
                width="480"
                height="282"
              />
            )}
          </a>
          <button type="button" className="mobile-menu__close" onClick={() => closeMenu(true)}>
            <span>Close</span>
            <span className="mobile-menu__close-icon" aria-hidden="true">
              <span />
              <span />
            </span>
          </button>
        </div>

        <nav className="mobile-menu__nav" aria-label="Mobile primary">
          <ul>
            {links.map((item, index) => (
              <li key={item.id} style={{ '--i': index }}>
                <a
                  href={item.href}
                  onClick={() => closeMenu(false)}
                  ref={index === 0 ? firstLinkRef : undefined}
                  aria-current={isCurrent(item.id)}
                >
                  <span className="mobile-menu__num">0{index + 1}</span>
                  <span className="mobile-menu__link-label">{item.label}</span>
                  <span className="mobile-menu__arrow" aria-hidden="true">
                    <ArrowIcon />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mobile-menu__foot">
          <div>
            <p className="mobile-menu__label">Enquiries</p>
            <a href={`mailto:${contact.email}`}>{contact.email}</a>
            <a href={contact.phones[0].href}>{contact.phones[0].display}</a>
          </div>
          <div>
            <p className="mobile-menu__label">Visit</p>
            <p>
              {contact.addressLines[0]}
              <br />
              {contact.addressLines[1]}
            </p>
          </div>
        </div>
      </div>
    </>
  )
}
