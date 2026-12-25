import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  describeProjectType,
  describeService,
} from '../_shared/domain/builder-summary.js'
import {
  normalisePricingConfig,
  validatePricingConfig,
} from '../_shared/domain/pricing-config.js'
import {
  ANALYTICS_RANGES,
  aggregateAnalytics,
} from '../_shared/domain/admin-analytics.js'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const ALLOWED_ORIGINS = new Set([
  'https://isaactheskipper.github.io',
  'http://localhost:5173',
])

const ALLOWED_STATUSES = [
  'New',
  'Under Review',
  'Awaiting More Information',
  'Quotation Prepared',
  'Sent to Customer',
  'Accepted',
  'Declined',
  'Closed',
]

const corsHeaders = (origin: string | null) => ({
  'Access-Control-Allow-Origin':
    origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://isaactheskipper.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
})

function respond(data: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(origin),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

function fail(message: string, status = 400, origin: string | null = null) {
  return respond({ error: message }, status, origin)
}

function asObject(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, any>
    : {}
}

function asArray(value: unknown): any[] {
  return Array.isArray(value) ? value : []
}

function jsonValue(value: unknown, fallback: unknown = {}) {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value)
    } catch {
      return fallback
    }
  }
  return value ?? fallback
}

function safeSearch(value: string) {
  return value.replace(/[,%()]/g, ' ').trim().slice(0, 100)
}

function money(value: unknown) {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

function mapLineItem(item: any) {
  const details = asObject(jsonValue(item.details_json, {}))
  return {
    key: item.item_key,
    label: item.label,
    quantity: item.quantity,
    unit: item.unit,
    unitRate: item.unit_rate,
    unitRateHigh: details.unitRateHigh ?? item.unit_rate,
    amount: item.amount,
    amountHigh: item.amount_high ?? item.amount,
    detail: details.detail ?? details.description ?? '',
  }
}

function mapService(row: any, estimateService: any, storedLineItems: any[]) {
  const estimate = asObject(estimateService)
  const specifications = jsonValue(row.specifications_json, {})
  const specificationRows = Array.isArray(specifications)
    ? specifications
    : Object.entries(asObject(specifications)).map(([label, value]) => ({
        label,
        value: typeof value === 'object' ? JSON.stringify(value) : String(value ?? ''),
      }))

  const rawItems = asArray(jsonValue(row.line_items_json, []))
  const lineItems = storedLineItems.length
    ? storedLineItems.map(mapLineItem)
    : rawItems.map((item: any) => ({
        key: item.key ?? item.item_key,
        label: item.label,
        quantity: item.quantity,
        unit: item.unit,
        unitRate: item.unitRate ?? item.unit_rate,
        unitRateHigh: item.unitRateHigh ?? item.unit_rate_high,
        amount: item.amount,
        amountHigh: item.amountHigh ?? item.amount_high,
        detail: item.detail ?? '',
      }))

  return {
    key: row.service_key,
    label: row.label || describeService(row.service_key),
    specifications: specificationRows,
    lineItems,
    unquotedItems: asArray(estimate.unquotedItems),
    incompleteReasons: asArray(estimate.incompleteReasons),
    reviewNotes: asArray(estimate.reviewNotes),
    subtotal: money(row.subtotal_low ?? row.subtotal),
    subtotalHigh: money(row.subtotal_high ?? row.subtotal),
    manualReviewRequired: Boolean(row.manual_review_required),
  }
}

function mapQuoteListItem(row: any, customer: any) {
  const estimate = asObject(jsonValue(row.estimate_json, {}))
  const total = money(row.total_low)
  const totalHigh = money(row.total_high ?? row.total_low)

  return {
    id: row.id,
    reference: row.reference,
    customerName: customer?.full_name ?? 'Unknown customer',
    customerEmail: customer?.email ?? '',
    customerCompany: customer?.company ?? '',
    projectType: row.project_type,
    projectTypeLabel: describeProjectType(row.project_type),
    services: asArray(estimate.services).map((service: any) =>
      service.label || describeService(service.key)
    ),
    status: row.status,
    total,
    totalHigh,
    hasRange: total !== totalHigh,
    manualAssessmentRequired: Boolean(estimate.manualAssessmentRequired),
    manualReviewRequired: Boolean(estimate.manualReviewRequired),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    pricingVersion: row.pricing_version,
  }
}

async function getCustomerMap(client: any, customerIds: string[]) {
  if (!customerIds.length) return new Map()
  const { data, error } = await client
    .from('customers')
    .select('id,full_name,email,phone,company')
    .in('id', customerIds)

  if (error) throw error
  return new Map((data ?? []).map((customer: any) => [customer.id, customer]))
}

async function authenticate(request: Request) {
  const authorization = request.headers.get('Authorization') || ''
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return { error: 'Authentication required.', status: 401 }

  const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: authData, error: authError } = await authClient.auth.getUser(token)
  if (authError || !authData.user) {
    return { error: 'Your session is invalid or has expired.', status: 401 }
  }

  const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: profile, error: profileError } = await serviceClient
    .from('admin_users')
    .select('user_id,email,name,role,is_active')
    .eq('user_id', authData.user.id)
    .maybeSingle()

  if (profileError) throw profileError
  if (!profile || !profile.is_active || !['admin', 'viewer'].includes(profile.role)) {
    return { error: 'You are not authorised to access the dashboard.', status: 403 }
  }

  const staffClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return {
    user: authData.user,
    profile,
    serviceClient,
    staffClient,
  }
}

function requireAdmin(auth: any) {
  return auth.profile.role === 'admin'
}

async function listQuotes(auth: any, url: URL) {
  const search = safeSearch(url.searchParams.get('search') || '')
  const status = url.searchParams.get('status') || ''
  const requestedPage = Math.max(1, Number(url.searchParams.get('page')) || 1)
  const pageSize = 20
  const from = (requestedPage - 1) * pageSize

  let query = auth.staffClient
    .from('quotation_requests')
    .select(
      'id,reference,customer_id,project_type,pricing_version,estimate_json,status,total_low,total_high,created_at,updated_at',
      { count: 'exact' },
    )

  if (status && ALLOWED_STATUSES.includes(status)) query = query.eq('status', status)

  if (search) {
    const { data: customers, error: customerError } = await auth.staffClient
      .from('customers')
      .select('id')
      .or(
        `full_name.ilike.%${search}%,email.ilike.%${search}%,company.ilike.%${search}%`,
      )

    if (customerError) throw customerError

    const customerIds = (customers ?? []).map((item: any) => item.id)
    const { data: matchingRefs, error: refError } = await auth.staffClient
      .from('quotation_requests')
      .select('id')
      .ilike('reference', `%${search}%`)

    if (refError) throw refError

    const matchingIds = [
      ...(matchingRefs ?? []).map((item: any) => item.id),
    ]

    if (customerIds.length) {
      const { data: customerQuotes, error: quoteError } = await auth.staffClient
        .from('quotation_requests')
        .select('id')
        .in('customer_id', customerIds)

      if (quoteError) throw quoteError
      matchingIds.push(...(customerQuotes ?? []).map((item: any) => item.id))
    }

    const uniqueIds = [...new Set(matchingIds)]
    if (!uniqueIds.length) {
      return { items: [], total: 0, page: requestedPage, pageSize, pages: 0 }
    }

    query = query.in('id', uniqueIds)
  }

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, from + pageSize - 1)

  if (error) throw error

  const rows = data ?? []
  const customers = await getCustomerMap(
    auth.staffClient,
    [...new Set<string>(rows.map((row: any) => String(row.customer_id)))],
  )

  const total = count ?? 0
  return {
    items: rows.map((row: any) =>
      mapQuoteListItem(row, customers.get(row.customer_id))
    ),
    total,
    page: requestedPage,
    pageSize,
    pages: Math.ceil(total / pageSize),
  }
}

async function fetchAllRows(client: any, table: string, columns: string) {
  // PostgREST caps a single response; page through the full table so
  // aggregates never come from a truncated slice. Only the minimal columns
  // needed for aggregation are selected.
  const pageSize = 1000
  const rows: any[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client
      .from(table)
      .select(columns)
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1)

    if (error) throw error
    const batch = data ?? []
    rows.push(...batch)
    if (batch.length < pageSize) break
  }
  return rows
}

async function getAnalytics(auth: any, url: URL) {
  const requestedRange = url.searchParams.get('range') || '12m'
  const range = Object.prototype.hasOwnProperty.call(ANALYTICS_RANGES, requestedRange)
    ? requestedRange
    : '12m'

  // Both roles that can read /quotes may read the overview; RLS on the staff
  // client enforces is_staff() for every table involved.
  const [requests, services] = await Promise.all([
    fetchAllRows(
      auth.staffClient,
      'quotation_requests',
      'id,reference,customer_id,project_type,status,total_low,total_high,created_at',
    ),
    fetchAllRows(
      auth.staffClient,
      'quotation_services',
      'id,request_id,service_key',
    ),
  ])

  // Only the recent enquiries need a customer display name and the manual
  // assessment flag. No email, phone, company or address is fetched here.
  const recentRows = [...requests]
    .sort((a: any, b: any) => {
      const delta = new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      if (delta !== 0) return delta
      return String(b.reference || '').localeCompare(String(a.reference || ''))
    })
    .slice(0, 6)
  const recentIds = recentRows.map((row: any) => row.id)
  const customerIds = [
    ...new Set<string>(recentRows.map((row: any) => String(row.customer_id || '')).filter(Boolean)),
  ]

  const customersById: Record<string, any> = {}
  const recentMeta: Record<string, any> = {}

  if (recentIds.length) {
    const [customerResult, estimateResult] = await Promise.all([
      customerIds.length
        ? auth.staffClient
            .from('customers')
            .select('id,full_name')
            .in('id', customerIds)
        : Promise.resolve({ data: [], error: null }),
      auth.staffClient
        .from('quotation_requests')
        .select('id,estimate_json')
        .in('id', recentIds),
    ])

    if (customerResult.error) throw customerResult.error
    if (estimateResult.error) throw estimateResult.error

    for (const customer of customerResult.data ?? []) {
      customersById[customer.id] = customer
    }
    for (const row of estimateResult.data ?? []) {
      const estimate = asObject(jsonValue(row.estimate_json, {}))
      recentMeta[row.id] = {
        manualAssessmentRequired: Boolean(estimate.manualAssessmentRequired),
      }
    }
  }

  return aggregateAnalytics({
    requests,
    services,
    customers: customersById,
    recentMeta,
    range,
  })
}

async function getQuote(auth: any, id: string) {
  const { data: row, error } = await auth.staffClient
    .from('quotation_requests')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error) throw error
  if (!row) return null

  const [
    customerResult,
    servicesResult,
    lineItemsResult,
    historyResult,
    notificationsResult,
    attachmentsResult,
  ] = await Promise.all([
    auth.staffClient
      .from('customers')
      .select('id,full_name,email,phone,company')
      .eq('id', row.customer_id)
      .maybeSingle(),
    auth.staffClient
      .from('quotation_services')
      .select('*')
      .eq('request_id', id)
      .order('created_at', { ascending: true }),
    auth.staffClient
      .from('quotation_line_items')
      .select('*')
      .eq('request_id', id)
      .order('created_at', { ascending: true }),
    auth.staffClient
      .from('quotation_status_history')
      .select('id,status,note,changed_by,created_at')
      .eq('request_id', id)
      .order('created_at', { ascending: true }),
    auth.staffClient
      .from('email_notifications')
      .select('id,kind,recipient,status,error,created_at,sent_at,attempt_count')
      .eq('request_id', id)
      .order('created_at', { ascending: false }),
    auth.staffClient
      .from('quotation_attachments')
      .select('id,original_name,mime_type,kind,size_bytes,status,created_at,attached_at')
      .eq('request_id', id)
      .eq('status', 'attached')
      .order('created_at', { ascending: true }),
  ])

  for (const result of [
    customerResult,
    servicesResult,
    lineItemsResult,
    historyResult,
    notificationsResult,
    attachmentsResult,
  ]) {
    if (result.error) throw result.error
  }

  const customer = customerResult.data
  const estimate = asObject(jsonValue(row.estimate_json, {}))
  const pricingSnapshot = asObject(jsonValue(row.pricing_snapshot_json, {}))
  const details = asObject(jsonValue(row.specifications_json, {}))
  const estimateServices = asArray(estimate.services)

  const serviceRows = servicesResult.data ?? []
  const storedLineItems = lineItemsResult.data ?? []
  const services = serviceRows.map((service: any) => {
    const estimateService = estimateServices.find((item: any) =>
      item.key === service.service_key
    )
    const serviceItems = storedLineItems.filter(
      (item: any) => item.service_key === service.service_key,
    )
    return mapService(service, estimateService, serviceItems)
  })

  const history = historyResult.data ?? []
  const changedByIds = [...new Set(
    history.map((entry: any) => entry.changed_by).filter(Boolean),
  )]

  let staffNames = new Map()
  if (changedByIds.length) {
    const { data: staff, error: staffError } = await auth.staffClient
      .from('admin_users')
      .select('user_id,name,email')
      .in('user_id', changedByIds)

    if (staffError) throw staffError
    staffNames = new Map((staff ?? []).map((item: any) => [
      item.user_id,
      item.name || item.email,
    ]))
  }

  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    projectType: row.project_type,
    projectTypeLabel: describeProjectType(row.project_type),
    details: {
      location: details.location ?? details.projectLocation ?? '',
      address: details.address ?? details.area ?? '',
      budget: details.budget ?? '',
      notes: details.notes ?? details.projectNotes ?? '',
    },
    customer: {
      fullName: customer?.full_name ?? '',
      email: customer?.email ?? '',
      phone: customer?.phone ?? '',
      company: customer?.company ?? '',
    },
    pricingVersion: row.pricing_version,
    pricingSnapshot,
    estimate,
    manualReviewReasons: asArray(estimate.manualReviewReasons),
    services,
    attachments: (attachmentsResult.data ?? []).map((file: any) => ({
      id: file.id,
      originalName: file.original_name,
      mimeType: file.mime_type,
      kind: file.kind || (file.mime_type === 'application/pdf' ? 'pdf' : 'image'),
      sizeBytes: Number(file.size_bytes || 0),
      createdAt: file.created_at,
      downloadUrl: null,
    })),
    history: history.map((entry: any) => ({
      ...entry,
      changed_by: staffNames.get(entry.changed_by) || entry.changed_by,
    })),
    notifications: notificationsResult.data ?? [],
  }
}

async function signedAttachment(auth: any, attachmentId: string) {
  const { data: file, error } = await auth.staffClient
    .from('quotation_attachments')
    .select('id,request_id,storage_path,original_name,mime_type,status')
    .eq('id', attachmentId)
    .maybeSingle()

  if (error) throw error
  if (!file || !file.request_id || file.status !== 'attached') return null

  const allowedTypes = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ]
  if (!allowedTypes.includes(file.mime_type)) {
    throw new Error('This file type cannot be downloaded.')
  }

  const { data, error: signedError } = await auth.serviceClient.storage
    .from('quotation-attachments')
    .createSignedUrl(file.storage_path, 90, {
      download: file.original_name,
    })

  if (signedError) throw signedError
  return { url: data.signedUrl, expiresIn: 90 }
}

async function getPricing(auth: any) {
  const { data, error } = await auth.staffClient
    .from('pricing_configs')
    .select('id,version,label,status,source,created_by,created_at,is_active,config_json')
    .order('created_at', { ascending: false })

  if (error) throw error

  const rows = data ?? []
  const activeRow = rows.find((row: any) => row.is_active) ?? null
  const staffIds = [...new Set(rows.map((row: any) => row.created_by).filter(Boolean))]
  let staffNames = new Map()

  if (staffIds.length) {
    const { data: staff, error: staffError } = await auth.staffClient
      .from('admin_users')
      .select('user_id,name,email')
      .in('user_id', staffIds)

    if (staffError) throw staffError
    staffNames = new Map((staff ?? []).map((item: any) => [
      item.user_id,
      item.name || item.email,
    ]))
  }

  const mapVersion = (row: any) => ({
    id: row.id,
    version: row.version,
    label: row.label,
    status: row.status,
    source: row.source,
    createdBy: staffNames.get(row.created_by) || row.created_by || 'system',
    createdAt: row.created_at,
    isActive: Boolean(row.is_active),
  })

  return {
    active: activeRow
      ? {
          ...mapVersion(activeRow),
          config: normalisePricingConfig(activeRow.config_json),
        }
      : null,
    versions: rows.map(mapVersion),
  }
}

async function savePricing(auth: any, body: any) {
  if (!requireAdmin(auth)) return { error: 'Administrator access is required.', status: 403 }

  const config = asObject(body.config)
  const label = String(body.label || '').trim()
  const version = String(config.version || '').trim()

  if (!label || !version) {
    return { error: 'A pricing version and change label are required.', status: 400 }
  }

  const normalised = normalisePricingConfig(config)
  const validationErrors = validatePricingConfig(normalised)

  if (validationErrors.length > 0) {
    return {
      error: 'The pricing configuration is invalid.',
      details: validationErrors,
      status: 422,
    }
  }

  const { data, error } = await auth.staffClient.rpc('admin_save_pricing_config', {
    p_config: { ...normalised, version },
    p_label: label,
  })

  if (error) throw error
  return { data }
}

async function activatePricing(auth: any, id: string) {
  if (!requireAdmin(auth)) return { error: 'Administrator access is required.', status: 403 }

  const { data, error } = await auth.staffClient.rpc('admin_activate_pricing_config', {
    p_config_id: id,
  })

  if (error) throw error
  return { data }
}

serve(async (request) => {
  const origin = request.headers.get('Origin')

  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(origin) })
  }

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return fail('Origin not allowed.', 403, origin)
  }

  try {
    const auth: any = await authenticate(request)

    if (auth.error) return fail(auth.error, auth.status, origin)

    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '').replace(/^\/admin/, '') || '/'
    const method = request.method

    if (method === 'GET' && path === '/me') {
      return respond({
        admin: {
          id: auth.profile.user_id,
          email: auth.profile.email,
          name: auth.profile.name,
          role: auth.profile.role,
          canManage: auth.profile.role === 'admin',
        },
      }, 200, origin)
    }

    if (method === 'GET' && path === '/quotes') {
      return respond(await listQuotes(auth, url), 200, origin)
    }

    if (method === 'GET' && path === '/analytics') {
      return respond(await getAnalytics(auth, url), 200, origin)
    }

    const quoteMatch = path.match(/^\/quotes\/([0-9a-f-]+)$/i)
    if (method === 'GET' && quoteMatch) {
      const requestDetail = await getQuote(auth, quoteMatch[1])
      if (!requestDetail) return fail('Quotation request not found.', 404, origin)
      return respond({ request: requestDetail }, 200, origin)
    }

    const statusMatch = path.match(/^\/quotes\/([0-9a-f-]+)\/status$/i)
    if (method === 'PATCH' && statusMatch) {
      if (!requireAdmin(auth)) return fail('Administrator access is required.', 403, origin)

      const body = await request.json()
      const status = String(body.status || '')
      const note = String(body.note || '').trim()

      if (!ALLOWED_STATUSES.includes(status)) {
        return fail('Choose a valid quotation status.', 422, origin)
      }
      if (note.length > 1000) return fail('The internal note is too long.', 422, origin)

      const { data, error } = await auth.staffClient.rpc('admin_update_quotation_status', {
        p_request_id: statusMatch[1],
        p_status: status,
        p_note: note || null,
      })

      if (error) throw error
      return respond({ success: true, data }, 200, origin)
    }

    const attachmentMatch = path.match(/^\/attachments\/([0-9a-f-]+)$/i)
    if (method === 'GET' && attachmentMatch) {
      const result = await signedAttachment(auth, attachmentMatch[1])
      if (!result) return fail('Attachment not found or no longer available.', 404, origin)
      return respond(result, 200, origin)
    }

    if (method === 'GET' && path === '/pricing') {
      return respond(await getPricing(auth), 200, origin)
    }

    if (method === 'POST' && path === '/pricing') {
      const body = await request.json()
      const result = await savePricing(auth, body)
      if (result.error) {
        return respond(
          { error: result.error, details: result.details },
          result.status,
          origin,
        )
      }
      return respond(result, 201, origin)
    }

    const activateMatch = path.match(/^\/pricing\/([0-9a-f-]+)\/activate$/i)
    if (method === 'POST' && activateMatch) {
      const result = await activatePricing(auth, activateMatch[1])
      if (result.error) return fail(result.error, result.status, origin)
      return respond({ success: true, data: result.data }, 200, origin)
    }

    return fail('Admin endpoint not found.', 404, origin)
  } catch (error) {
    console.error('Admin function error:', error)
    return fail(
      error instanceof Error ? error.message : 'An unexpected server error occurred.',
      500,
      origin,
    )
  }
})
