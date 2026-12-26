import { defineConfig } from 'vite';

// Relative base keeps the build portable on GitHub Pages and any static host
// under an arbitrary sub-path (for example /phantom/dist/).
export default defineConfig({
  base: './',
  plugins: [{
    name: 'production-content-policy',
    apply: 'build',
    transformIndexHtml(html) {
      // Keep dev-server hot reload separate from the published policy.
      const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'";
      return html.replace('<meta name="viewport"', `<meta http-equiv="Content-Security-Policy" content="${policy}">
  <meta name="referrer" content="no-referrer">
  <meta name="viewport"`);
    },
  }],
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
    rollupOptions: {
      output: { manualChunks: { three: ['three'] } },
    },
  },
});
