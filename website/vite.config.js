import { defineConfig } from 'vite'

// The public website is plain HTML/CSS/JS. Vite is only its development server.
//
// While developing, open it through the admin portal: http://localhost:5173/site/
// The admin dev server passes /site/ through to this server (port 5175), so the website and the
// admin portal share one address and one browser storage. That is how the enrollment form reaches
// Enrollments, how the public catalog (campuses, levels, programs) reaches the form, and how
// Settings (goals, website colours, …) reach the website, until the backend API exists.
//
// Production: upload this folder's files as they are to the website's own host (no build step).

const SITE_PORT = 5175
const ADMIN_PORT = 5173

// A browser treats localhost:5175 and localhost:5173 as two separate sites with separate storage,
// so the website opened on 5175 never sees what the admin saves. This sends any direct visit to
// 5175 over to the same page on 5173. Visits that come through the admin keep the address
// localhost:5173 (the admin's proxy does not change it), so they are served as normal.
function sendDirectVisitsToAdminPort() {
  return {
    name: 'almirene-site-same-address',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const host = req.headers.host || ''
        const m = host.match(/^(.+):(\d+)$/)
        if (!m || Number(m[2]) !== SITE_PORT) return next()
        const path = req.url && req.url.startsWith('/site') ? req.url : '/site/'
        res.statusCode = 302
        res.setHeader('Location', `http://${m[1]}:${ADMIN_PORT}${path}`)
        res.end()
      })
      server.httpServer?.once('listening', () => {
        setTimeout(() => console.log(`\n  Open the website at http://localhost:${ADMIN_PORT}/site/ (it shares storage with the admin)\n`), 50)
      })
    },
  }
}

export default defineConfig({
  base: '/site/',
  appType: 'mpa',                       // separate pages, no single-page fallback
  server: { port: SITE_PORT, strictPort: true },
  // The website is plain CSS. An empty PostCSS setup stops Vite from picking up the admin's Tailwind
  // setup in the DSMS folder above (which only printed a 'content option is missing' warning).
  css: { postcss: {} },
  plugins: [sendDirectVisitsToAdminPort()],
})
