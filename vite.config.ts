import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps asset paths relative so the static build works from
// file:// inside Capacitor's WebView and from any sub-path host.
export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __BUILD__: JSON.stringify(`0.2 · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`) },
  build: { outDir: 'dist', sourcemap: false, target: 'es2020' },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
