import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { api } from './worker.mjs';

export function apiMiddleware(database) {
  return async function handle(request, response, next) {
    if (!/^\/api\/(?:visit(?:$|\?)|admin\/)/.test(request.url)) return next();
    try {
      const authority = request.headers.host || 'localhost';
      const protocol = request.socket.encrypted ? 'https:' : 'http:';
      // A reverse proxy must overwrite X-Forwarded-Proto before this mode is enabled.
      const scheme = process.env.ANGELINA_TRUST_PROXY === '1' && request.headers['x-forwarded-proto'] === 'https' ? 'https:' : protocol;
      const url = new URL(request.url, scheme + '//' + authority);
      const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
      const incoming = new Request(url, { method:request.method,headers:request.headers,
        ...(hasBody ? { body:Readable.toWeb(request), duplex:'half' } : {}) });
      const result = await api(incoming,{DB:database,ANGELINA_ADMIN_KEY_SHA256:process.env.ANGELINA_ADMIN_KEY_SHA256});
      response.writeHead(result.status,Object.fromEntries(result.headers));
      if (result.body) await pipeline(Readable.fromWeb(result.body),response);
      else response.end();
    } catch {
      if (!response.headersSent) response.writeHead(503,{'Cache-Control':'no-store'});
      response.end();
    }
  };
}
