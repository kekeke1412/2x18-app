import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { createDevApi } from './server/devApi.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), {
    name: 'local-ai-api',
    configureServer(server) {
      // Server-only values never enter Vite's client define/import.meta.env.
      server.middlewares.use(createDevApi({ ...loadEnv(mode, process.cwd(), ''), ...process.env }));
    },
  }],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-firebase', test: /node_modules[\\/](firebase|@firebase)[\\/]/ },
            { name: 'vendor-motion', test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/ },
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            { name: 'vendor-recharts', test: /node_modules[\\/](recharts|d3-.*|victory-vendor)[\\/]/ },
          ],
        },
      },
    },
  },
}))
