import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// The Bangla explainer site. Source lives here; `npm run build:site` writes the built page into ../site/
// (site/index.html + site/assets/*). emptyOutDir is false so the hand-kept files in site/ (images, favicon,
// robots.txt, sitemap.xml, _headers, 404.html, wrangler.jsonc, .assetsignore) are never removed.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: false,
  plugins: [react(), tailwindcss()],
  build: {
    outDir: fileURLToPath(new URL('../site', import.meta.url)),
    emptyOutDir: false,
    assetsDir: 'assets',
  },
});
