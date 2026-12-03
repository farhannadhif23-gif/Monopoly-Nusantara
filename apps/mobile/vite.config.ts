import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@monopoli/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    host: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('/three/') || id.includes('\\three\\')) return 'vendor-three';
          if (
            id.includes('@react-three') ||
            id.includes('three-stdlib') ||
            id.includes('react-reconciler') ||
            id.includes('suspend-react') ||
            id.includes('its-fine') ||
            id.includes('react-use-measure')
          ) {
            return 'vendor-r3f';
          }
          if (
            id.includes('/react/') ||
            id.includes('\\react\\') ||
            id.includes('/react-dom/') ||
            id.includes('\\react-dom\\') ||
            id.includes('/scheduler/') ||
            id.includes('\\scheduler\\')
          ) {
            return 'vendor-react';
          }
          if (
            id.includes('socket.io-client') ||
            id.includes('socket.io-parser') ||
            id.includes('engine.io-client') ||
            id.includes('engine.io-parser') ||
            id.includes('@socket.io')
          ) {
            return 'vendor-socket';
          }
          if (id.includes('lucide-react') || id.includes('zustand')) {
            return 'vendor-ui';
          }
        },
      },
    },
  },
});
