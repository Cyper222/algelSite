import { ownerVerifier } from './owner-config.mjs';
import { mediaAssetPath, serveMedia } from './media.mjs';

const scenes = ['intro', 'name', 'quote', 'movie', 'message', 'bouquet'];
const kinds = new Set(['open', ...scenes, 'music_start', 'film_start', 'film_complete', 'film_skip', 'view_complete', 'end']);
const visitId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const sessionAge = 8 * 60 * 60 * 1000;
const pagesOrigin = 'https://cyper222.github.io';
const pagesVisitHeaders = {
  'Access-Control-Allow-Origin': pagesOrigin,
  'Access-Control-Allow-Credentials': 'true',
  'Vary': 'Origin',
};
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }
});
const integer = value => Number.isSafeInteger(value) && value >= 0;
async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
}
function sameDigest(value, expected) {
  if (value.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= value.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}
async function bodyOf(request, allowPlainBeacon = false) {
  const type = (request.headers.get('content-type') || '').trim();
  const jsonType = /^application\/json(?:\s*;|$)/i.test(type);
  const plainBeacon = allowPlainBeacon && /^text\/plain(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(type);
  if (!jsonType && !plainBeacon) return null;
  if (Number(request.headers.get('content-length')) > 32768 || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 32768) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(text + decoder.decode()); } catch { return null; }
}
async function recordVisit(request, db, allowPlainBeacon) {
  const sample = await bodyOf(request, allowPlainBeacon);
  if (!sample || !visitId.test(sample.id) || !integer(sample.openedAt) || !integer(sample.elapsedMs)
      || !integer(sample.activeMs) || sample.activeMs > sample.elapsedMs || typeof sample.ended !== 'boolean'
      || !Array.isArray(sample.events) || sample.events.length > 64) return json({}, 400);
  const now = Date.now();
  const updated = sample.openedAt + sample.elapsedMs;
  // A small clock skew is acceptable; negative or implausibly future timestamps are discarded.
  if (!Number.isSafeInteger(updated) || updated > now + 300000 || sample.openedAt < 1577836800000) return json({}, 400);
  for (const event of sample.events) {
    if (!event || !integer(event.seq) || !kinds.has(event.kind) || !integer(event.offset)
      || event.offset > sample.elapsedMs) return json({}, 400);
  }
  const commands = [db.prepare(`
    INSERT INTO visits(id, opened_at, updated_at, ended_at, active_ms)
    SELECT ?, ?, ?, ?, ? WHERE ? > COALESCE((SELECT deleted_through FROM collection_state WHERE id=1),0)
    ON CONFLICT(id) DO UPDATE SET
      updated_at=MAX(visits.updated_at, excluded.updated_at),
      active_ms=MAX(visits.active_ms, excluded.active_ms),
      ended_at=CASE WHEN excluded.ended_at IS NULL THEN visits.ended_at
        ELSE MAX(COALESCE(visits.ended_at,0),excluded.ended_at) END
    WHERE visits.opened_at=excluded.opened_at
  `).bind(sample.id, sample.openedAt, updated, sample.ended ? updated : null, sample.activeMs, sample.openedAt)];
  for (const event of sample.events) {
    commands.push(db.prepare(`INSERT OR IGNORE INTO visit_events(visit_id,sequence,kind,occurred_at)
      SELECT id, ?, ?, ? FROM visits WHERE id=? AND opened_at=?`)
      .bind(event.seq, event.kind, sample.openedAt + event.offset, sample.id, sample.openedAt));
  }
  await db.batch(commands);
  return json({ recorded: true });
}
const keyFrom = env => env.ANGELINA_ADMIN_KEY_SHA256 || ownerVerifier;
async function sessionHash(request, env) {
  const match = /(?:^|;\s*)angelina_owner=([a-f0-9]{64})(?:;|$)/.exec(request.headers.get('Cookie') || '');
  // Rotating the owner key invalidates all existing sessions.
  return match && digest(keyFrom(env) + '/' + match[1]);
}
function cookie(request, value, age) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `angelina_owner=${value}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${age}${secure}`;
}
async function login(request, env) {
  const body = await bodyOf(request);
  if (typeof body?.key !== 'string' || body.key.length > 128 || !sameDigest(await digest(body.key), keyFrom(env))) {
    return json({ error: 'Ключ не подошёл.' }, 401);
  }
  const value = Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2,'0')).join('');
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM owner_sessions WHERE expires_at <= ?').bind(now),
    env.DB.prepare('INSERT INTO owner_sessions(token_hash,expires_at) VALUES(?,?)')
      .bind(await digest(keyFrom(env) + '/' + value), now + sessionAge)
  ]);
  return json({ authenticated: true }, 200, { 'Set-Cookie': cookie(request, value, sessionAge / 1000) });
}
async function listVisits(db, rows) {
  if (!rows.length) return [];
  const bind = rows.map(() => '?').join(',');
  const { results } = await db.prepare(`SELECT visit_id,sequence,kind,occurred_at FROM visit_events
    WHERE visit_id IN (${bind}) ORDER BY sequence`).bind(...rows.map(row => row.id)).all();
  const grouped = new Map(rows.map(row => [row.id, { ...row, events: [] }]));
  for (const { visit_id, ...event } of results) grouped.get(visit_id).events.push(event);
  return [...grouped.values()];
}
async function statistics(url, db) {
  const page = Math.max(0, Math.min(1e6, Number.parseInt(url.searchParams.get('page'), 10) || 0));
  const size = 15;
  const [totals, data] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS count,COALESCE(SUM(active_ms),0) AS active_ms,
      MIN(opened_at) AS first,MAX(opened_at) AS latest,
      EXISTS(SELECT 1 FROM visit_events WHERE kind='bouquet') AS reached_final FROM visits`),
    db.prepare('SELECT * FROM visits ORDER BY opened_at DESC,id DESC LIMIT ? OFFSET ?').bind(size,page*size)
  ]);
  return json({ stats: totals.results[0], visits: await listVisits(db,data.results), page, pageSize:size });
}
async function exportHistory(db) {
  const encoder = new TextEncoder();
  const cutoff = Date.now();
  let cursor = null, first = true;
  const stream = new ReadableStream({
    async pull(controller) {
      if (first) controller.enqueue(encoder.encode('{"version":1,"exported_at":' + cutoff + ',"visits":['));
      const sql = cursor
        ? 'SELECT * FROM visits WHERE opened_at<=? AND (opened_at,id) < (?,?) ORDER BY opened_at DESC,id DESC LIMIT 50'
        : 'SELECT * FROM visits WHERE opened_at<=? ORDER BY opened_at DESC,id DESC LIMIT 50';
      const params = cursor ? [cutoff,cursor.opened_at,cursor.id] : [cutoff];
      const { results } = await db.prepare(sql).bind(...params).all();
      const visits = await listVisits(db, results);
      if (visits.length) {
        const chunk = visits.map(v => JSON.stringify(v)).join(',');
        controller.enqueue(encoder.encode((first ? '' : ',') + chunk));
        cursor = results.at(-1);
      }
      first = false;
      if (visits.length < 50) { controller.enqueue(encoder.encode(']}')); controller.close(); }
    }
  });
  return new Response(stream, {headers: {
    'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="angelina-visits.json"','Cache-Control':'no-store'
  }});
}
export async function api(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const pagesVisit = url.pathname === '/api/visit' && origin === pagesOrigin;
  if (pagesVisit && request.method === 'OPTIONS') {
    const requestedHeaders = request.headers.get('Access-Control-Request-Headers') || '';
    if (request.headers.get('Access-Control-Request-Method') !== 'POST' ||
        requestedHeaders.split(',').some(name => name.trim() && name.trim().toLowerCase() !== 'content-type')) return json({},403);
    return new Response(null, {status:204, headers: {
      ...pagesVisitHeaders,
      'Access-Control-Allow-Methods':'POST',
      'Access-Control-Allow-Headers':'Content-Type',
      'Access-Control-Max-Age':'600',
      'Vary':'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
    }});
  }
  if (!['GET','POST','DELETE'].includes(request.method)) return json({},405);
  const crossOrigin = (origin && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site';
  const pagesPost = pagesVisit && request.method === 'POST';
  if (crossOrigin && !pagesPost) return json({},403);
  const response = await dispatch(request, env, url, pagesPost);
  if (pagesPost) {
    for (const [name,value] of Object.entries(pagesVisitHeaders)) response.headers.set(name,value);
  }
  return response;
}
async function dispatch(request, env, url, pagesPost) {
  const path = url.pathname;
  try {
    if (!env.DB) return json({ error:'Статистика временно недоступна.' },503);
    if (path === '/api/visit' && request.method === 'POST') return await recordVisit(request, env.DB, pagesPost);
    if (!path.startsWith('/api/admin/')) return json({},404);
    if (path === '/api/admin/login' && request.method === 'POST') return await login(request,env);
    const hash = await sessionHash(request,env);
    const owner = hash && await env.DB.prepare('SELECT 1 AS ok FROM owner_sessions WHERE token_hash=? AND expires_at>?').bind(hash,Date.now()).first();
    if (path === '/api/admin/session' && request.method === 'GET') return json({ authenticated: !!owner });
    if (!owner) return json({ error:'Войдите в панель владельца.' },401);
    if (path === '/api/admin/stats' && request.method === 'GET') return await statistics(url,env.DB);
    if (path === '/api/admin/export' && request.method === 'GET') return await exportHistory(env.DB);
    if (path === '/api/admin/history' && request.method === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('INSERT OR REPLACE INTO collection_state (id,deleted_through) VALUES(1,?)').bind(Date.now()),
        env.DB.prepare('DELETE FROM visit_events'), env.DB.prepare('DELETE FROM visits')
      ]);
      return json({ deleted:true });
    }
    if (path === '/api/admin/logout' && request.method === 'POST') {
      await env.DB.prepare('DELETE FROM owner_sessions WHERE token_hash=?').bind(hash).run();
      return json({ authenticated:false },200,{'Set-Cookie':cookie(request,'',0)});
    }
    return json({},404);
  } catch {
    return json({ error:'Статистика временно недоступна.' },503);
  }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return api(request, env);
    if (!env.ASSETS) return new Response('Ресурс не найден.',{status:404});
    const asset = mediaAssetPath(url.pathname);
    if (asset) return serveMedia(request,env.ASSETS,asset);
    if (url.pathname === '/admin' || url.pathname === '/admin/' || url.pathname === '/') {
      // The assets binding canonicalizes /index.html to /. Requesting the
      // canonical directory avoids a redirect loop and preserves /admin in the browser.
      url.pathname = '/';
      const index = await env.ASSETS.fetch(new Request(url,request));
      if (index.status !== 404) return index;
      // Some unprocessed static stores expose only the literal filename.
      url.pathname = '/index.html';
      return env.ASSETS.fetch(new Request(url,request));
    }
    return env.ASSETS.fetch(request);
  }
};
