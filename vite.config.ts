import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base: './' 讓專案可以直接部署在 GitHub Pages 的子路徑（例如 /ultimate-werewolf/）
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
  },
})
