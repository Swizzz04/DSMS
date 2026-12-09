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
    // Split heavy libraries into separate chunks
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-charts': ['chart.js', 'react-chartjs-2'],
          'vendor-xlsx': ['xlsx'],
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