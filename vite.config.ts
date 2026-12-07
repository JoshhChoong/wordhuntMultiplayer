import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: true, // 0.0.0.0 — reachable from phones on the same Wi‑Fi
    port: 5173,
    watch: {
      // wrangler dev writes its local state here; watching it reloads the page mid-game
      ignored: ['**/.wrangler/**'],
    },
  },
})
