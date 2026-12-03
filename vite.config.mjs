import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createReadStream, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { analyticsPlugin } from './server/vite-plugin.mjs';

const mediaDirectory = fileURLToPath(new URL('./public/assets/', import.meta.url));
const mediaId = 'virtual:postcard-media';
// Keep mobile playback endpoints identical across Vite, Node and the hosted Worker.
function mapMediaRequests(request, _response, next) {
  const match = /^\/media\/(movie-scene\.mp4|piano\.mp3)(\?.*)?$/.exec(request.url || '');
  if (match) request.url = '/assets/' + match[1] + (match[2] || '');
  next();
}

function optionalMedia(mediaBase) {
  return {
    name: 'postcard-local-media',
    resolveId(id) { return id === mediaId ? '\0' + mediaId : null; },
    async load(id) {
      if (id !== '\0' + mediaId) return null;
      const movieFile = mediaDirectory + 'movie-scene.mp4';
      const available = { piano: existsSync(mediaDirectory + 'piano.mp3'), movie: existsSync(movieFile) };
      const pianoSrc = mediaBase + 'piano.mp3';
      let movieSrc = mediaBase + 'movie-scene.mp4';
      if (available.movie) {
        const hash = createHash('sha256');
        for await (const chunk of createReadStream(movieFile)) hash.update(chunk);
        movieSrc += '?v=' + hash.digest('hex').slice(0, 16);
      }
      return [
        'export default ' + JSON.stringify(available),
        'export const movieSrc = ' + JSON.stringify(movieSrc),
        'export const pianoSrc = ' + JSON.stringify(pianoSrc),
      ].join(';\n');
    },
    configurePreviewServer(server) { server.middlewares.use(mapMediaRequests); },
    configureServer(server) {
      server.middlewares.use(mapMediaRequests);
      const reload = (path) => {
        if (![mediaDirectory + 'piano.mp3', mediaDirectory + 'movie-scene.mp4'].includes(path)) return;
        const mod = server.moduleGraph.getModuleById('\0' + mediaId);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', reload).on('change', reload).on('unlink', reload);
    },
  };
}

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages';
  const base = pages ? '/algelSite/' : '/';
  return {
    base,
    plugins: [react(), optionalMedia(pages ? base + 'assets/' : '/media/'), !pages && analyticsPlugin()],
    build: { outDir: 'dist/client', emptyOutDir: true },
    server: { fs: { deny: ['.env', '.env.*', '**/.local/**', '**/server/**', '**/drizzle/**', '**/.git/**', '**/.openai/**', '**/scripts/**','**/*.{crt,pem}','**/*.sqlite*'] } },
  };
});
