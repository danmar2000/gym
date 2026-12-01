import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// BASE lets the same build run at a domain root (Node server) or a sub-path (GitHub Pages).
export default defineConfig({
  base: process.env.BASE ?? '/',
  plugins: [react()],
  build: { target: 'es2020', sourcemap: false },
  test: { globals: true, environment: 'node' },
});
