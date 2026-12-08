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
    // The public website lives in its own folder (website/) with its own dev server on port 5175.
    // During development it is opened through this server at http://localhost:5173/site/ so both
    // share one address and one browser storage (the enrollment form and the public catalog depend
    // on that until the backend API exists). Start both with: npm run dev:all
    proxy: {
      '/site': { target: 'http://localhost:5175', changeOrigin: false, ws: true },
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