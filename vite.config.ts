import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';

function excludeTempAistudioAssets(): Plugin {
  return {
    name: 'exclude-temp-aistudio-assets',
    apply: 'build',
    closeBundle() {
      const tempDir = path.resolve(__dirname, 'dist', 'assets', 'aistudio');
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const resolvedApiUrl = (env.VITE_API_URL || process.env.VITE_API_URL || '')
    .trim()
    .replace(/\/+$/, '');

  return {
    // مسار نسبي إجباري لضمان تحميل الأصول داخل حزمة Capacitor / Android WebView (APK)
    base: './',
    plugins: [react(), tailwindcss(), excludeTempAistudioAssets()],
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(resolvedApiUrl),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'lucide-react',
        'motion/react',
      ],
    },
    esbuild: {
      drop: mode === 'production' ? ['debugger'] : [],
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: false,
      // توافقية عالية مع محركات Android System WebView في مختلف إصدارات أندرويد
      target: ['es2020', 'chrome87'],
      cssCodeSplit: true,
      assetsInlineLimit: 4096,
      chunkSizeWarningLimit: 800,
      reportCompressedSize: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            const norm = id.replace(/\\/g, '/');
            if (norm.includes('node_modules')) {
              if (norm.includes('firebase')) return 'vendor-firebase';
              if (norm.includes('motion') || norm.includes('framer-motion')) return 'vendor-motion';
              if (norm.includes('lucide-react')) return 'vendor-icons';
              if (norm.includes('hls.js')) return 'vendor-hls';
              if (norm.includes('/three/') || norm.includes('three/build')) return 'vendor-three';
              return 'vendor-core';
            }
            if (norm.includes('/src/services/downloadManagerService') || norm.includes('/src/utils/deviceDownloadStorage')) {
              return 'app-downloads';
            }
            if (norm.includes('/src/services/scraperService') || norm.includes('/src/services/cloudCatalogService')) {
              return 'app-catalog';
            }
            if (norm.includes('/src/services/mangaService')) {
              return 'app-manga-api';
            }
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      // تعطيل HMR عند تمرير DISABLE_HMR=true
      hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      ...(resolvedApiUrl
        ? {
            proxy: {
              '/api': {
                target: resolvedApiUrl,
                changeOrigin: true,
                secure: resolvedApiUrl.startsWith('https://'),
              },
            },
          }
        : {}),
    },
  };
});
