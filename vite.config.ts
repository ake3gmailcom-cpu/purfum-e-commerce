import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  root: 'frontend',
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['**/*.{test,spec}.{ts,tsx}', '../backend/**/*.{test,spec}.ts'],
    exclude: ['../dist-server/**', '**/node_modules/**', '**/.git/**', '**/dist/**'],
  },
})
