import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingle = process.env.SINGLE_FILE === '1';

export default defineConfig({
  plugins: isSingle ? [react(), viteSingleFile()] : [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2020',
    outDir: isSingle ? 'dist-single' : 'dist',
    assetsInlineLimit: isSingle ? 100_000_000 : 4096,
    ...(isSingle
      ? {}
      : {
          rollupOptions: {
            output: {
              manualChunks(id) {
                if (!id.includes('node_modules')) return;
                if (id.includes('/three/') || id.includes('/topojson-client/') || id.includes('/world-atlas/')) {
                  return 'vendor-3d';
                }
                if (id.includes('/katex/') || id.includes('/dompurify/')) {
                  return 'vendor-papers';
                }
                if (id.includes('/firebase/') || id.includes('/@firebase/')) {
                  return 'vendor-firebase';
                }
                if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
                  return 'vendor-react';
                }
              },
            },
          },
        }),
  },
});
