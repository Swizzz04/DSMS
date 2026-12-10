import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      'lucide-react',
    ],
    exclude: [
      'xlsx',
      'jspdf',
      'html2canvas',
      'chart.js',
      'react-chartjs-2',
    ],
  },
  build: {
    // ExcelJS (~940 kB) is the only chunk over Vite's 500 kB note. It is downloaded only when someone
    // exports or fills a form template (dynamic import in utils/sfTemplateFill.js), never at sign-in,
    // so the note is raised to 1000 kB. Anything that would load at start-up still stays far below it.
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        // Libraries in their own files, so a new version of the app does not make browsers download
        // React again. A function (not a list): the list form left react-dom inside the app's own file.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return 'vendor-react'
          if (/node_modules\/(chart\.js|react-chartjs-2|@kurkle)\//.test(id)) return 'vendor-charts'
          if (/node_modules\/xlsx\//.test(id)) return 'vendor-xlsx'
          return undefined
        },
      },
    },
  },
  server: {
    // The public website (website/, port 5175) and the student portal (../DSSP/portal, port 5174)
    // each have their own dev server. During development they are opened through this server, at
    // http://localhost:5173/site/ and http://localhost:5173/portal/ , so all three share one address
    // and one browser storage (the enrollment form, the public catalog and the portal's logins
    // depend on that until the backend API exists). Start all three with: npm run dev:all
    proxy: {
      '/site':   { target: 'http://localhost:5175', changeOrigin: false, ws: true },
      '/portal': { target: 'http://localhost:5174', changeOrigin: false, ws: true },
    },
    // Warm up frequently used files
    warmup: {
      clientFiles: [
        './src/App.jsx',
        './src/components/dashboard/DashboardLayout.jsx',
        './src/components/dashboard/Sidebar.jsx',
        './src/components/dashboard/Header.jsx',
        './src/context/AuthContext.jsx',
        './src/config/appConfig.js',
      ],
    },
  },
})