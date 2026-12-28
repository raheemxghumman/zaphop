import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    target: 'chrome116',
    modulePreload: false,
    rollupOptions: {
      input: { popup: 'popup.html', offscreen: 'offscreen.html', sw: 'src/sw.ts' },
      output: { entryFileNames: '[name].js', chunkFileNames: 'chunks/[name].js', assetFileNames: 'assets/[name][extname]' },
    },
  },
});
