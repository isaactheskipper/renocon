import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const ROOT = fileURLToPath(new URL('.', import.meta.url))
const PAGES_BASE = '/renocon/'

// Captured during `transformIndexHtml` so the route directory indexes can be
// written from memory (closeBundle) instead of reading `dist/index.html` off
// disk, which is unreliable on some CI runners.
let pagesIndexHtml = ''

// `/about/`, `/services/`, `/projects/` and `/contact/` (trailing slashes)
// would resolve the portable `./` asset URLs under `/about/assets/…` etc.
// Normalise them at the dev/preview server level so the redirect happens
// before any HTML or asset is served.
function normalisePageTrailingSlash() {
  const middleware = (req, res, next) => {
    if (req.url && /^\/(about|services|projects|contact)\/+(\?|$)/.test(req.url)) {
      res.statusCode = 301
      res.setHeader('Location', req.url.replace(/^\/(about|services|projects|contact)\/+/, '/$1'))
      res.end()
      return
    }
    next()
  }
  return {
    name: 'normalise-page-trailing-slash',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}

// Expose the resolved base to the inline trailing-slash guard in index.html so
// it only runs for portable relative builds (not the sub-path Pages build).
function htmlBaseToken(base) {
  return {
    name: 'html-base-token',
    transformIndexHtml(html) {
      pagesIndexHtml = html.replaceAll('__APP_BASE__', base)
      return pagesIndexHtml
    },
  }
}

// GitHub Pages has no SPA rewrite. Give each client-side route its own
// directory index (served with a 200 by Pages) plus a 404 fallback.
function githubPagesRoutes(outDir) {
  const routes = ['about', 'projects', 'services', 'contact', 'builder', 'quote', 'admin']
  return {
    name: 'github-pages-routes',
    apply: 'build',
    closeBundle() {
      if (!pagesIndexHtml) {
        this.error('github-pages-routes: index.html was not captured during the build')
        return
      }
      for (const route of routes) {
        mkdirSync(resolve(outDir, route), { recursive: true })
        writeFileSync(resolve(outDir, route, 'index.html'), pagesIndexHtml)
      }
      writeFileSync(resolve(outDir, '404.html'), pagesIndexHtml)
    },
  }
}

// Renocon website and administration dashboard. Base './' keeps local builds
// portable; `--mode pages` switches to the absolute '/renocon/' base used on
// GitHub Pages.
export default defineConfig(({ mode }) => {
  const isPages = mode === 'pages'
  const base = isPages ? PAGES_BASE : './'
  const outDir = resolve(ROOT, 'dist')
  return {
    plugins: [
      react(),
      htmlBaseToken(base),
      normalisePageTrailingSlash(),
      ...(isPages ? [githubPagesRoutes(outDir)] : []),
    ],
    base,
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        // Project Builder API, uploads and admin dashboard run in the Express
        // backend (npm run server). Same-origin in production.
        '/api': {
          target: process.env.VITE_API_PROXY || 'http://localhost:8787',
          changeOrigin: false,
        },
      },
    },
    preview: { port: 4173, strictPort: true },
  }
})
