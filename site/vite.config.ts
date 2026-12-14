import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// base './' so the built site works from any path, including a GitHub Pages
// project URL (aksimhal.github.io/CALM/) or a custom domain.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: { port: 5180 },
  // onnxruntime-web ships its own wasm; serve it from public/ort instead
  optimizeDeps: { exclude: ['onnxruntime-web'] },
});
