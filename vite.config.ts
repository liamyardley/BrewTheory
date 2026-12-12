/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base './' + HashRouter means the build works from any sub-path. The app is
// built into dist/app/ and served at https://brewtheory.uk/app/; the website in
// site/ is copied to the root by scripts/build-site.mjs.
export default defineConfig({
  base: './',
  build: { outDir: 'dist/app', emptyOutDir: true },
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0'),
    // Shown in Settings, so you can tell whether a phone has picked up the latest build.
    __BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'favicon-32.png', 'apple-touch-icon.png'],
      manifest: {
        // A fixed identity for the installed app. Changing it makes Android treat
        // BrewTheory as a new app (used once to get past a broken first install).
        id: 'brewlab-app',
        name: 'BrewTheory',
        short_name: 'BrewTheory',
        description: 'Log coffee brews, beans and kit. Simple on top, detailed when you want it.',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f6f1ea',
        theme_color: '#3b2a20',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        // Only for link previews; no need to keep it on the phone.
        globIgnores: ['og-image.png'],
      },
    }),
  ],
  server: { port: 5180 },
  test: {
    environment: 'node',
    setupFiles: ['src/test/setup.ts'],
  },
});
