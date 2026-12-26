import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

const basePath = process.env.VITE_BASE_PATH || '/'

// https://vite.dev/config/
export default defineConfig({
  base: basePath,
  publicDir: 'public',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'MyBudget',
        short_name: 'MyBudget',
        description: 'Personal expense management with private cloud accounts.',
        theme_color: '#142a36',
        background_color: '#f5f7f8',
        display: 'standalone',
        start_url: basePath,
        scope: basePath,
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        navigateFallbackDenylist: [/^\/data\//],
      },
    }),
  ],
})
