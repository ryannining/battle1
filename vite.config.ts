import tailwindcss from '@tailwindcss/vite';
import purr from '@purrnet/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      purr({
        tickRate: 30,
        maxPlayers: 2,
        prediction: 'delay',
      }),
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // Ryan 27 Des: pisahkan HMR dari watcher. HMR (auto-refresh browser)
      // selalu OFF supaya testing tidak ke-reset saat agen edit file, tapi
      // watcher tetap ON supaya cache compile vite selalu segar — hard refresh
      // (Ctrl+Shift+R) dijamin dapat kode terbaru tanpa restart server.
      // (Dulu: DISABLE_HMR mematikan watch juga -> server sajikan kode lama.)
      hmr: false,
      watch: {},
    },
  };
});
