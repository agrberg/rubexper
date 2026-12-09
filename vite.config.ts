/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const NOTICES_NAME = 'third-party-notices.txt';
const NOTICES_PATH = fileURLToPath(new URL('../THIRD_PARTY_NOTICES.md', import.meta.resolve('ruby-onigmo-wasm')));

// The package ships the notices that its .wasm needs, so the site serves that file and keeps no copy.
function serveThirdPartyNotices(): Plugin {
  return {
    name: 'serve-third-party-notices',
    configureServer(server) {
      server.middlewares.use(`${server.config.base}${NOTICES_NAME}`, (_request, response) => {
        response.setHeader('Content-Type', 'text/plain; charset=utf-8');
        response.end(readFileSync(NOTICES_PATH));
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: NOTICES_NAME, source: readFileSync(NOTICES_PATH) });
    },
  };
}

export default defineConfig({
  base: '/rubexper/',
  plugins: [serveThirdPartyNotices()],
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        docs: fileURLToPath(new URL('docs.html', import.meta.url)),
      },
    },
  },
  worker: { format: 'es' },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
