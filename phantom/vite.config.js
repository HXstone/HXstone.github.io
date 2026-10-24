import { defineConfig } from 'vite';

// Relative base keeps the build portable on GitHub Pages and any static host
// under an arbitrary sub-path (for example /phantom/dist/).
export default defineConfig({
  base: './',
  server: {
    port: 5178,
    strictPort: true,
    watch: {
      // Editor / agent temp files can be locked on Windows while the watcher
      // opens them. They are never build inputs.
      ignored: [
        '**/*.tmpdir/**',
        '**/*.tmp',
        '**/*.TMP',
        '**/*~RF*',
        '**/*.swp',
        '**/.dsh-test/**',
      ],
    },
  },
  build: {
    target: 'es2020',
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 900,
  },
});
