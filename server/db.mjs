// SQLite persistence layer for the Renocon Project Builder backend.
// Uses Node 22's built-in node:sqlite module so no native build step or second
// database service is introduced.

import { mkdirSync, unlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { DEFAULT_PRICING_CONFIG, clonePricingConfig } from '../shared/pricing-config.js'

export function nowIso() {
  return new Date().toISOString()
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS pricing_configs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT NOT NULL UNIQUE,
  label TEXT,
  status TEXT NOT NULL DEFAULT 'UNAPPROVED',
  config_json TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'admin',
  created_by TEXT,
  created_at TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT NOT NULL,
  company TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quotation_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_company TEXT,
  project_type TEXT NOT NULL,
  location TEXT NOT NULL,
  address TEXT NOT NULL,
  budget_range TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'New',
  pricing_version TEXT NOT NULL,
  pricing_snapshot_json TEXT NOT NULL,
  specifications_json TEXT NOT NULL,
  estimate_json TEXT NOT NULL,
  base_cost INTEGER NOT NULL DEFAULT 0,
  base_cost_high INTEGER NOT NULL DEFAULT 0,
  contingency_rate REAL NOT NULL DEFAULT 0,
  contingency_amount INTEGER NOT NULL DEFAULT 0,
  contingency_amount_high INTEGER NOT NULL DEFAULT 0,
  subtotal INTEGER NOT NULL DEFAULT 0,
  subtotal_high INTEGER NOT NULL DEFAULT 0,
  vat_enabled INTEGER NOT NULL DEFAULT 0,
  vat_rate REAL NOT NULL DEFAULT 0,
  vat_amount INTEGER NOT NULL DEFAULT 0,
  vat_amount_high INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  total_high INTEGER NOT NULL DEFAULT 0,
  vat_treatment TEXT,
  manual_assessment_required INTEGER NOT NULL DEFAULT 0,
  manual_review_required INTEGER NOT NULL DEFAULT 0,
  manual_review_reasons_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quotation_requests_status ON quotation_requests(status);
CREATE INDEX IF NOT EXISTS idx_quotation_requests_created ON quotation_requests(created_at);
CREATE INDEX IF NOT EXISTS idx_quotation_requests_customer ON quotation_requests(customer_id);

CREATE TABLE IF NOT EXISTS quotation_services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES quotation_requests(id) ON DELETE CASCADE,
  service_key TEXT NOT NULL,
  label TEXT NOT NULL,
  specifications_json TEXT NOT NULL,
  line_items_json TEXT NOT NULL,
  unquoted_items_json TEXT NOT NULL DEFAULT '[]',
  incomplete_reasons_json TEXT NOT NULL DEFAULT '[]',
  subtotal INTEGER NOT NULL DEFAULT 0,
  subtotal_high INTEGER NOT NULL DEFAULT 0,
  manual_review_required INTEGER NOT NULL DEFAULT 0,
  UNIQUE(request_id, service_key)
);

CREATE TABLE IF NOT EXISTS quotation_line_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES quotation_requests(id) ON DELETE CASCADE,
  service_key TEXT NOT NULL,
  item_key TEXT NOT NULL,
  label TEXT NOT NULL,
  detail TEXT,
  quantity REAL,
  unit TEXT,
  unit_rate INTEGER,
  unit_rate_high INTEGER,
  amount INTEGER NOT NULL,
  amount_high INTEGER NOT NULL,
  note TEXT,
  UNIQUE(request_id, service_key, item_key)
);

CREATE TABLE IF NOT EXISTS quotation_attachments (
  id TEXT PRIMARY KEY,
  request_id INTEGER REFERENCES quotation_requests(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('image','pdf')),
  size_bytes INTEGER NOT NULL,
  checksum TEXT NOT NULL,
  upload_token_hash TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  linked_at TEXT,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attachments_request ON quotation_attachments(request_id);

CREATE TABLE IF NOT EXISTS quotation_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES quotation_requests(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT,
  changed_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reference_sequences (
  year INTEGER PRIMARY KEY,
  last_value INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  admin_user_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES quotation_requests(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  message_id TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
`

export function createDatabase({ dataDir, dbPath, pricingConfig = DEFAULT_PRICING_CONFIG } = {}) {
  const resolvedDataDir = resolve(dataDir || process.env.DATA_DIR || 'data')
  mkdirSync(resolvedDataDir, { recursive: true, mode: 0o700 })
  const uploadsDir = resolve(resolvedDataDir, 'uploads')
  mkdirSync(uploadsDir, { recursive: true, mode: 0o700 })
  const resolvedDbPath = dbPath || resolve(resolvedDataDir, 'renocon.sqlite')

  const db = new DatabaseSync(resolvedDbPath)
  try {
    db.exec('PRAGMA journal_mode = WAL;')
  } catch {
    // In-memory DBs do not support WAL; safe to ignore.
  }
  db.exec('PRAGMA foreign_keys = ON;')
  db.exec('PRAGMA busy_timeout = 5000;')
  db.exec(SCHEMA)

  const existing = db.prepare('SELECT COUNT(*) AS count FROM pricing_configs').get()
  if (Number(existing.count) === 0) {
    const config = clonePricingConfig(pricingConfig)
    config.version = config.version || DEFAULT_PRICING_CONFIG.version
    db.prepare(
      `INSERT INTO pricing_configs (version, label, status, config_json, source, created_by, created_at, is_active)
       VALUES (?, ?, ?, ?, 'seed', 'system', ?, 1)`,
    ).run(
      config.version,
      'Initial provisional configuration',
      config.status || 'UNAPPROVED',
      JSON.stringify(config),
      nowIso(),
    )
  }

  let closed = false
  return {
    db,
    dataDir: resolvedDataDir,
    uploadsDir,
    close() {
      if (closed) return
      closed = true
      try {
        db.close()
      } catch {
        // Already closed.
      }
    },
  }
}

export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    try {
      db.exec('ROLLBACK')
    } catch {
      // Ignore rollback failure.
    }
    throw error
  }
}

export function getActivePricingRow(db) {
  const row = db
    .prepare('SELECT * FROM pricing_configs WHERE is_active = 1 ORDER BY id DESC LIMIT 1')
    .get()
  if (row) return row
  const fallback = db.prepare('SELECT * FROM pricing_configs ORDER BY id DESC LIMIT 1').get()
  return fallback ?? null
}

export function getActivePricingConfig(db) {
  const row = getActivePricingRow(db)
  if (!row) return clonePricingConfig(DEFAULT_PRICING_CONFIG)
  try {
    return JSON.parse(row.config_json)
  } catch {
    return clonePricingConfig(DEFAULT_PRICING_CONFIG)
  }
}

export function cleanExpiredPendingUploads(context, now = new Date()) {
  const { db, uploadsDir } = context
  const iso = now.toISOString()
  const rows = db
    .prepare("SELECT id, stored_name FROM quotation_attachments WHERE status = 'pending' AND expires_at < ?")
    .all(iso)
  for (const row of rows) {
    try {
      unlinkSync(resolve(uploadsDir, row.stored_name))
    } catch {
      // File may already be gone.
    }
    db.prepare("DELETE FROM quotation_attachments WHERE id = ? AND status = 'pending'").run(row.id)
  }
  // Expire stale admin sessions as well.
  db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(iso)
  return rows.length
}
