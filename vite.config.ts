import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

import { cloudflare } from '@cloudflare/vite-plugin';
import viteCompression from 'vite-plugin-compression';

const isCloudflarePagesBuild = process.env.DEPLOY_TARGET === 'cloudflare-pages';

// The id of the build this bundle is. version.json publishes it so a running tab can tell that the
// server has moved on, and reload into the new build before a route asks for a chunk that is gone.
const buildId = (
  process.env.APP_BUILD_ID ||
  process.env.CF_PAGES_COMMIT_SHA ||
  process.env.GITHUB_SHA ||
  `local-${Date.now()}`
).slice(0, 12);

function emitBuildVersion(): Plugin {
  return {
    name: 'quizspace-build-version',
    apply: 'build',
    writeBundle(options) {
      const outDir = options.dir || 'dist';
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(
        path.join(outDir, 'version.json'),
        `${JSON.stringify({ buildId, builtAt: new Date().toISOString() })}\n`,
      );
    },
  };
}

export default defineConfig(({ command }) => ({
    base: command === 'serve' || isCloudflarePagesBuild ? '/' : '/quiz-space/',
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      tailwindcss(),
      cloudflare(),
      viteCompression({ algorithm: 'gzip', ext: '.gz' }),
      viteCompression({ algorithm: 'brotliCompress', ext: '.br' }),
      emitBuildVersion(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react/jsx-runtime'],
            motion: ['gsap', '@gsap/react'],
            icons: ['lucide-react'],
            charts: ['recharts'],
            pdf: ['jspdf'],
            supabase: ['@supabase/supabase-js'],
            three: ['three', '@react-three/fiber', '@react-three/drei'],
            'pdf-processing': ['pdfjs-dist', 'unpdf', 'pdf-lib'],
            documents: ['mammoth', 'jszip'],
            ai: ['openai'],
          },
        },
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      allowedHosts: ['.monkeycode-ai.live', '.manus.computer'],
      headers: {
        'Cache-Control': 'public, max-age=604800, immutable',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      },
      proxy: {
        '/api': {
          target: 'http://localhost:8787',
          changeOrigin: true,
        },
      },
    },
}));
