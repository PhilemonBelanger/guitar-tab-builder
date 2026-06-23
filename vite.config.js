import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base: './' keeps asset paths relative so the build works both at the
// domain root and under a GitHub Pages project subpath (/repo-name/).
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    host: true,
    port: 5173,
    // Poll-based watch so file changes are picked up inside Docker on Windows.
    watch: { usePolling: true },
  },
})
