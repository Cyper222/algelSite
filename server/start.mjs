import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stat, realpath } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { openDatabase } from './sqlite.mjs';
import { apiMiddleware } from './node-api.mjs';
import { mediaAssetPath, mediaInterval } from './media.mjs';

const client = await realpath(fileURLToPath(new URL('../dist/client', import.meta.url)));
let database;
try { database = openDatabase(); } catch { console.warn('Хранилище статистики недоступно.'); }
const handle = apiMiddleware(database);
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.avif':'image/avif','.svg':'image/svg+xml',
  '.woff2':'font/woff2','.ico':'image/x-icon','.mp3':'audio/mpeg','.mp4':'video/mp4'};
async function assets(req,res) {
  if (!['GET','HEAD'].includes(req.method)) {res.writeHead(405);res.end();return;}
  try {
    let url = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    url = mediaAssetPath(url) || url;
    if (['/','/admin','/admin/'].includes(url)) url = '/index.html';
    const file = await realpath(path.resolve(client,'.' + url));
    if (!file.startsWith(client + path.sep)) throw new Error();
    const meta = await stat(file);
    if (!meta.isFile()) throw new Error();
    const headers = { 'Content-Type':types[path.extname(file)] || 'application/octet-stream',
      'X-Content-Type-Options':'nosniff', 'Accept-Ranges':'bytes','Content-Length':meta.size };
    let start = 0, end = meta.size - 1;
    const requestedRange = req.headers.range;
    if (requestedRange) {
      const interval = mediaInterval(requestedRange,meta.size);
      if (!interval) {
        res.writeHead(416,{'Content-Range':`bytes */${meta.size}`,'Accept-Ranges':'bytes','Content-Length':0});res.end();return;
      }
      [start,end] = interval;
      headers['Content-Range'] = `bytes ${start}-${end}/${meta.size}`;
      headers['Content-Length'] = end-start+1;
    }
    res.writeHead(requestedRange ? 206 : 200,headers);
    if (req.method === 'HEAD' || !meta.size) {res.end();return;}
    const source = createReadStream(file,{start,end});
    source.once('error',() => res.destroy());res.once('close',() => source.destroy());source.pipe(res);
  } catch { res.writeHead(404,{'Cache-Control':'no-store'});res.end(); }
}
const app = http.createServer((req,res) => handle(req,res,() => assets(req,res)));
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4173);
app.listen(port,host,() => console.log(`Angelina · http://${host}:${port}`));
app.once('close',() => database?.close());
