import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// During development the console calls /api/v1 on its own origin and Vite
// forwards those calls to the admin backend, which passes them to the Samo API.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.ADMIN_API_PROXY || 'http://127.0.0.1:8001'
  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api/v1': { target, changeOrigin: true },
      },
    },
  }
})
