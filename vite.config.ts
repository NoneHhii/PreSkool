import https from 'node:https';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const vercelAgent = new https.Agent({
  keepAlive: false,
  family: 4,
});

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'https://pre-skool-be.vercel.app',
        changeOrigin: true,
        secure: true,
        agent: vercelAgent,
        timeout: 30000,
        proxyTimeout: 30000,
        headers: {
          origin: 'http://localhost:5173',
          referer: 'http://localhost:5173/',
        },
      },
    },
  },
});
