import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // Only the port is read from the root .env; nothing from it reaches the bundle.
  const { APP_PORT } = loadEnv(mode, new URL('..', import.meta.url).pathname, 'APP_PORT')
  const target = `http://127.0.0.1:${APP_PORT || 3000}`

  return {
    plugins: [react()],
    // Small fonts of KaTeX would become `data:` URLs, which the security policy forbids.
    build: { assetsInlineLimit: (file: string) => (/\.(woff2?|ttf)$/.test(file) ? false : undefined) },
    server: {
      port: 5173,
      // Takes the role Caddy has in production. `changeOrigin` stays off so the
      // backend sees the real Host next to the Origin header.
      proxy: {
        '/api': { target },
        '/uploads': { target },
        '/socket.io': { target, ws: true },
      },
    },
  }
})
