import { defineConfig } from 'vite'

// The public website is plain HTML/CSS/JS. Vite is only its development server.
//
// While developing, open it through the admin portal: http://localhost:5173/site/
// The admin dev server passes /site/ through to this server (port 5175), so the website and the
// admin portal share one address and one browser storage. That is how the enrollment form reaches
// Enrollments, and how the public catalog (campuses, levels, programs) reaches the form, until the
// backend API exists.
//
// Production: upload this folder's files as they are to the website's own host (no build step).
export default defineConfig({
  base: '/site/',
  appType: 'mpa',                       // separate pages, no single-page fallback
  server: { port: 5175, strictPort: true },
})
