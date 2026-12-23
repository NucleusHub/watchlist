import { defineConfig, mergeConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'
import svgLoader from 'vite-svg-loader'
import { shared, svg } from './core/vite.js'

export default defineConfig(({ mode }) => mergeConfig(shared(import.meta.url), {
  base: '/watchlist/',
  plugins: [vue(), mode !== 'production' && vueDevTools(), tailwindcss(), svgLoader(svg)].filter(Boolean),
  server: {
    proxy: {
      // Must precede the '/api' catch-all.
      '/api/pulse': {
        target: process.env.PULSE_TARGET || 'http://localhost:3004',
        changeOrigin: true,
      },
      '/api': {
        target: process.env.API_TARGET || 'http://localhost:3000',
        changeOrigin: true,
      },
      '/uploads': {
        target: process.env.API_TARGET || 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
}))
