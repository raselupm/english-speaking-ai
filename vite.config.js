import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The React app lives in client/. `npm run build:client` writes client/dist, which the Node server serves.
export default defineConfig({
  root: 'client',
  // Entry pages are listed in build.rollupOptions.input below.
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: { input: { index: 'client/index.html', login: 'client/login.html' } },
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
});
