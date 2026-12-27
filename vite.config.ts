import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PRODUCTION_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none';";

function productionCspPlugin(): Plugin {
  return {
    name: 'leurn-production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
        `<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />`,
      );
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), productionCspPlugin()],
  resolve: {
    alias: {
      '@leurn/core': path.resolve(__dirname, 'src/vendor/core/index.ts'),
      '@leurn/catalog': path.resolve(__dirname, 'src/vendor/catalog/index.ts'),
      '@leurn/viewer-canvas/styles/priory-tokens.css': path.resolve(__dirname, 'src/vendor/viewer-canvas/styles/priory-tokens.css'),
      '@leurn/viewer-canvas': path.resolve(__dirname, 'src/vendor/viewer-canvas/index.ts'),
    },
  },
});
