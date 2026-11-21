import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// The portal calls /api/v1 on its own origin. In development Vite forwards those
// calls to the hosted Samo API, so this port needs no CORS entry on the API.
// Point PARTNER_API_PROXY at the partner backend (port 8002) or a local API instead.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.PARTNER_API_PROXY || 'https://samo-backend-production.up.railway.app'
  return {
    plugins: [react()],
    server: {
      port: 5174,
      strictPort: true,
      proxy: {
        '/api/v1': { target, changeOrigin: true },
      },
    },
  }
})
