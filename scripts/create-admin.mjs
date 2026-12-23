// Create an admin user for the Project Builder dashboard.
//
// Usage:
//   node scripts/create-admin.mjs <email> <password> [name]
//
// Or via environment variables: ADMIN_BOOTSTRAP_EMAIL / ADMIN_BOOTSTRAP_PASSWORD
// (the server also bootstraps the first admin automatically from those env
// vars when the admin_users table is empty).

import { createDatabase } from '../server/db.mjs'
import { createAdminUser } from '../server/auth.mjs'

const [emailArg, passwordArg, nameArg] = process.argv.slice(2)
const email = emailArg || process.env.ADMIN_BOOTSTRAP_EMAIL
const password = passwordArg || process.env.ADMIN_BOOTSTRAP_PASSWORD
const name = nameArg || process.env.ADMIN_BOOTSTRAP_NAME || 'Administrator'

if (!email || !password) {
  console.error('Usage: node scripts/create-admin.mjs <email> <password> [name]')
  console.error('Passwords must be at least 12 characters. No default credentials are created.')
  process.exit(1)
}

const context = createDatabase()
try {
  const admin = createAdminUser(context.db, { email, password, name })
  console.log(`Created admin user ${admin.email} (id ${admin.id}, role ${admin.role}).`)
} catch (error) {
  console.error(`Could not create admin user: ${error.message}`)
  process.exitCode = 1
} finally {
  context.close()
}
