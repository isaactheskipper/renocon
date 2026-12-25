import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../lib/builderApi'
import { adminRequest } from '../../lib/adminApi'
import { QUOTATION_STATUSES } from '../../../shared/builder-schema.js'
import Icon from './icons.jsx'
import { Alert, EmptyState, Skeleton, StatusPill } from './ui.jsx'
import QuoteDetail from './QuoteDetail.jsx'
import {
  formatDate,
  quoteValueCompact,
  quoteValueText,
} from './format.js'

const PAGE_SIZE_FALLBACK = 20

function initialFilters(intent) {
  const status = intent?.status && QUOTATION_STATUSES.includes(intent.status) ? intent.status : ''
  return {
    search: intent?.search || '',
    status,
    quoteId: intent?.quoteId || null,
  }
}

export default function EnquiriesView({ intent, onUnauthorized, canManage }) {
  const initial = initialFilters(intent)
  const [searchInput, setSearchInput] = useState(initial.search)
  const [search, setSearch] = useState(initial.search)
  const [status, setStatus] = useState(initial.status)
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState(initial.quoteId)
  const [data, setData] = useState({ items: [], total: 0, page: 1, pageSize: PAGE_SIZE_FALLBACK, pages: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const intentNonceRef = useRef(intent?.nonce)

  // New intents arrive from the sidebar, top search bar and overview cards.
  // They replace the current search, status filter and open detail in one go.
  useEffect(() => {
    if (!intent || intent.nonce === intentNonceRef.current) return
    const next = initialFilters(intent)
    intentNonceRef.current = intent.nonce
    setSearchInput(next.search)
    setSearch(next.search)
    setStatus(next.status)
    setPage(1)
    setSelectedId(next.quoteId)
  }, [intent])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 280)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (status) params.set('status', status)
    params.set('page', String(page))
    adminRequest(`/quotes?${params.toString()}`)
      .then((result) => {
        if (!alive) return
        setData(result)
        if (result.pages > 0 && page > result.pages) setPage(result.pages)
      })
      .catch((err) => {
        if (!alive) return
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized()
          return
        }
        setError(err?.message || 'Could not load quotation requests.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [search, status, page, refreshKey, onUnauthorized])

  if (selectedId) {
    return (
      <QuoteDetail
        key={selectedId}
        id={selectedId}
        onBack={() => setSelectedId(null)}
        onChanged={() => setRefreshKey((key) => key + 1)}
        onUnauthorized={onUnauthorized}
        canManage={canManage}
      />
    )
  }

  const resetFilters = () => {
    setSearchInput('')
    setSearch('')
    setStatus('')
    setPage(1)
  }

  const pageSize = data.pageSize || PAGE_SIZE_FALLBACK
  const currentPage = data.page || page
  const totalPages = Math.max(1, data.pages || 1)
  const from = data.total === 0 ? 0 : (currentPage - 1) * pageSize + 1
  const to = data.total === 0 ? 0 : Math.min(data.total, from + data.items.length - 1)
  const hasFilters = Boolean(search || status)
  const emptyResult = !loading && !error && data.items.length === 0
  const fatalError = !loading && error && data.items.length === 0

  return (
    <div className="adm-page">
      <header className="adm-pagehead">
        <div className="adm-pagehead__text">
          <p className="adm-eyebrow">Quotations</p>
          <h1>Enquiries</h1>
          <p className="adm-pagehead__lede">
            Review every quotation request, update its status and open secure attachments.
          </p>
        </div>
        <div className="adm-pagehead__actions">
          <button
            type="button"
            className="adm-btn adm-btn--ghost adm-btn--sm"
            onClick={() => setRefreshKey((key) => key + 1)}
            disabled={loading}
          >
            <Icon name="refresh" size={15} className={loading ? 'is-spinning' : ''} />
            Refresh
          </button>
        </div>
      </header>

      <section className="adm-panel adm-enquiries" aria-label="Quotation requests">
        <div className="adm-toolbar">
          <div className="adm-field adm-toolbar__search">
            <label className="adm-label" htmlFor="admin-search-input">
              Search requests
            </label>
            <div className="adm-searchwrap">
              <Icon name="search" size={17} />
              <input
                id="admin-search-input"
                className="adm-input adm-input--search"
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Reference, customer name, email or company"
              />
              {searchInput ? (
                <button
                  type="button"
                  className="adm-searchwrap__clear"
                  onClick={() => {
                    setSearchInput('')
                    setSearch('')
                    setPage(1)
                  }}
                  aria-label="Clear search"
                >
                  <Icon name="close" size={14} />
                </button>
              ) : null}
            </div>
          </div>

          <div className="adm-field adm-toolbar__filter">
            <label className="adm-label" htmlFor="admin-status-filter">
              Filter by status
            </label>
            <div className="adm-selectwrap">
              <select
                id="admin-status-filter"
                className="adm-input adm-select"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value)
                  setPage(1)
                }}
              >
                <option value="">All statuses</option>
                {QUOTATION_STATUSES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <Icon name="chevronDown" size={15} />
            </div>
          </div>
        </div>

        <div className="adm-listbar">
          <p className="adm-listbar__count" role="status">
            {loading
              ? 'Loading requests…'
              : data.total === 0
                ? 'No requests found'
                : `Showing ${from}–${to} of ${data.total} ${data.total === 1 ? 'request' : 'requests'}`}
            {status && !loading ? (
              <span className="adm-listbar__filter">
                <Icon name="filter" size={12} />
                {status}
              </span>
            ) : null}
            {search && !loading ? (
              <span className="adm-listbar__filter">
                <Icon name="search" size={12} />
                “{search}”
              </span>
            ) : null}
          </p>
          {hasFilters ? (
            <button type="button" className="adm-inlinebtn" onClick={resetFilters}>
              Reset filters
            </button>
          ) : null}
        </div>

        {error && data.items.length > 0 ? (
          <Alert tone="error" className="adm-alert--inline">
            <p>
              {error}{' '}
              <button type="button" className="adm-inlinebtn" onClick={() => setRefreshKey((key) => key + 1)}>
                Retry
              </button>
            </p>
          </Alert>
        ) : null}

        {fatalError ? (
          <div className="adm-errorstate">
            <Alert tone="error">
              <p><strong>Requests could not be loaded.</strong></p>
              <p>{error}</p>
            </Alert>
            <button
              type="button"
              className="adm-btn adm-btn--primary"
              onClick={() => setRefreshKey((key) => key + 1)}
            >
              <Icon name="refresh" size={15} />
              Try again
            </button>
          </div>
        ) : null}

        {loading && data.items.length === 0 && !error ? (
          <div className="adm-quote-skeletons" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((item) => (
              <div className="adm-quote-skeleton" key={item}>
                <Skeleton className="adm-skeleton--cell" />
                <Skeleton className="adm-skeleton--cell" />
                <Skeleton className="adm-skeleton--cell" />
                <Skeleton className="adm-skeleton--cell adm-skeleton--short" />
                <Skeleton className="adm-skeleton--pill" />
              </div>
            ))}
          </div>
        ) : null}

        {emptyResult ? (
          <EmptyState
            icon={hasFilters ? 'search' : 'inbox'}
            title={hasFilters ? 'No quotation requests match your filters' : 'No quotation requests yet'}
            action={
              hasFilters ? (
                <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" onClick={resetFilters}>
                  Clear filters
                </button>
              ) : null
            }
          >
            {hasFilters
              ? 'Try a different search term or status, or clear the filters to see every request.'
              : 'New submissions from the Project Builder will appear here as soon as they arrive.'}
          </EmptyState>
        ) : null}

        {data.items.length > 0 ? (
          <>
            <div className="adm-quote-head" aria-hidden="true">
              <span>Request</span>
              <span>Customer</span>
              <span>Project</span>
              <span>Value</span>
              <span>Status</span>
              <span />
            </div>
            <ul className={`adm-quotes${loading ? ' is-loading' : ''}`} aria-busy={loading ? 'true' : undefined}>
              {data.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="adm-quote"
                    onClick={() => setSelectedId(item.id)}
                    aria-label={`Open enquiry ${item.reference} from ${item.customerName}`}
                  >
                    <span className="adm-quote__ref">
                      <span className="adm-quote__reference">{item.reference}</span>
                      <span className="adm-quote__date">{formatDate(item.createdAt)}</span>
                    </span>
                    <span className="adm-quote__customer">
                      <span className="adm-quote__name">{item.customerName}</span>
                      <span className="adm-quote__email">{item.customerEmail || 'No email on file'}</span>
                    </span>
                    <span className="adm-quote__project">
                      <span className="adm-quote__type">{item.projectTypeLabel}</span>
                      <span className="adm-quote__services">
                        {item.services?.length ? item.services.join(', ') : 'No services listed'}
                      </span>
                    </span>
                    <span
                      className={`adm-quote__value${item.manualAssessmentRequired ? ' is-manual' : ''}`}
                      title={quoteValueText(item)}
                    >
                      {quoteValueCompact(item)}
                    </span>
                    <span className="adm-quote__status">
                      <StatusPill status={item.status} />
                      {item.manualReviewRequired ? <span className="adm-flag">Manual review</span> : null}
                    </span>
                    <span className="adm-quote__chev" aria-hidden="true">
                      <Icon name="chevronRight" size={16} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            {data.pages > 1 ? (
              <nav className="adm-pagination" aria-label="Quotation request pages">
                <button
                  type="button"
                  className="adm-btn adm-btn--ghost adm-btn--sm"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={currentPage <= 1 || loading}
                >
                  <Icon name="chevronLeft" size={15} />
                  Previous
                </button>
                <span className="adm-pagination__info">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  className="adm-btn adm-btn--ghost adm-btn--sm"
                  onClick={() => setPage((current) => Math.min(data.pages, current + 1))}
                  disabled={currentPage >= data.pages || loading}
                >
                  Next
                  <Icon name="chevronRight" size={15} />
                </button>
              </nav>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  )
}
