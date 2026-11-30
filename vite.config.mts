import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [{
    name: 'development-style-policy',
    apply: 'serve',
    transformIndexHtml: html => html.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
      .replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:*"),
  }],
  root: 'frontend',
  base: './',
  server: { host: '127.0.0.1', port: 5173, strictPort: false },
  build: { outDir: '../dist/frontend', emptyOutDir: true, assetsInlineLimit: 0 },
});
