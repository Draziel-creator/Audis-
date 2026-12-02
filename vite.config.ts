import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR WebSocket is disabled in AI Studio preview iframe
      hmr: false,
      watch: null,
    },
    optimizeDeps: {
      exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
    },
    define: {
      'process.env.AUDIS_CALL_WORKER_URL': JSON.stringify('https://audiscall.jokajoko141.workers.dev'),
      'process.env.AUDIS_MEDIA_WORKER_URL': JSON.stringify('https://audisfile2.jokajoko141.workers.dev'),
      'process.env.AUDIS_AI_WORKER_URL': JSON.stringify('https://groq.jokajoko141.workers.dev/'),
    },
  };
});
