import { openDatabase } from './sqlite.mjs';
import { apiMiddleware } from './node-api.mjs';

export function analyticsPlugin() {
  const install = server => {
    let database;
    try { database = openDatabase(); } catch { /* The postcard can run without storage. */ }
    server.middlewares.use(apiMiddleware(database));
    server.httpServer?.once('close', () => database?.close());
  };
  return {
    name:'angelina-visit-database',
    configureServer:install,
    configurePreviewServer:install
  };
}
