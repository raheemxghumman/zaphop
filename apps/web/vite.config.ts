import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Desktop and Android load the app from a local origin, so paths stay relative there.
  base: mode === 'embedded' ? './' : '/',
  build: {
    outDir: mode === 'embedded' ? 'dist-embedded' : 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
  worker: { format: 'es' },
  server: { port: 5173, strictPort: true },
}));
