import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { openDatabase } from './sqlite.mjs';
import { api } from './worker.mjs';
import { ActiveClock } from '../src/analytics/clock.ts';

test('time stops exactly at inactivity cutoff, ignores hidden time and resumes without backfill', () => {
  const clock = new ActiveClock(0,true);
  assert.equal(clock.sample(15000).activeMs,15000);
  assert.equal(clock.sample(80000).activeMs,60000);
  clock.input(90000);
  clock.visibility(95000,false);
  clock.input(110000);
  assert.equal(clock.sample(160000).activeMs,65000);
  clock.visibility(175000,true);
  assert.equal(clock.sample(180000).activeMs,70000);
  assert.equal(clock.sample(300000).activeMs,125000);
  const hidden = new ActiveClock(0,false);
  assert.equal(hidden.sample(90000).activeMs,0);
});

test('only the Pages origin can submit cross-origin visits and UTF-8 beacons; the owner API stays private', async () => {
  const dir = mkdtempSync(join(tmpdir(),'angelina-cors-'));
  const db = openDatabase(dir);
  const pages = 'https://cyper222.github.io';
  const request = (path, method, headers = {}, body) => api(new Request('https://example.test/api/' + path,{
    method, headers:{Origin:pages, 'Sec-Fetch-Site':'cross-site', ...headers}, body,
  }),{DB:db});
  const options = {'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'};
  const sample = JSON.stringify({id:randomUUID(),openedAt:Date.now(),elapsedMs:0,activeMs:0,ended:false,events:[]});
  try {
    const preflight = await request('visit','OPTIONS',options);
    assert.equal(preflight.status,204);
    assert.equal(preflight.headers.get('access-control-allow-origin'),pages);
    assert.equal(preflight.headers.get('access-control-allow-credentials'),'true');
    assert.equal(preflight.headers.get('access-control-allow-methods'),'POST');
    assert.equal(preflight.headers.get('access-control-allow-headers'),'Content-Type');
    for (const type of ['application/json','text/plain;charset=UTF-8']) {
      const post = await request('visit','POST',{'Content-Type':type, Cookie:'angelina_owner=unused'},sample);
      assert.equal(post.status,200);
      assert.equal(post.headers.get('access-control-allow-origin'),pages);
      assert.equal(post.headers.get('access-control-allow-credentials'),'true');
      assert.deepEqual(await post.json(),{recorded:true});
    }
    assert.equal((await request('visit','POST',{'Content-Type':'text/plain;charset=windows-1251'},sample)).status,400);
    for (const [path,method,headers,body] of [
      ['visit','OPTIONS',{...options,Origin:'https://other.example'}],
      ['visit','OPTIONS',{...options,'Access-Control-Request-Method':'DELETE'}],
      ['visit','OPTIONS',{...options,'Access-Control-Request-Headers':'authorization'}],
      ['visit','POST',{Origin:'https://other.example','Content-Type':'text/plain'},sample],
      ['visit','POST',{Origin:'null','Content-Type':'text/plain'},sample],
      ['admin/login','OPTIONS',options], ['admin/login','POST',{'Content-Type':'application/json'},'{}'],
      ['admin/stats','GET',{}], ['admin/history','DELETE',{}],
    ]) {
      const denied = await request(path,method,headers,body);
      assert.ok([403,405].includes(denied.status));
      assert.equal(denied.headers.get('access-control-allow-origin'),null);
      assert.equal(denied.headers.get('access-control-allow-credentials'),null);
    }
  } finally { db.close(); rmSync(dir,{recursive:true,force:true}); }
});

test('persistent visits, retry and beacon ordering, private owner journal, export and erasure', async () => {
  const dir = mkdtempSync(join(tmpdir(),'angelina-test-'));
  let db = openDatabase(dir);
  const key = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(key).digest('hex');
  let session;
  const call = (path, method='GET', body, headers={}, authenticated=false) => {
    const req = new Request('https://example.test/api/' + path,{method,
      headers:{'Content-Type':'application/json',...(authenticated ? {Cookie:session} : {}), ...headers},
      ...(body === undefined ? {} : {body:JSON.stringify(body)})});
    return api(req, {DB:db,ANGELINA_ADMIN_KEY_SHA256:hash});
  };
  try {
    assert.equal((await call('admin/stats')).status,401);
    assert.equal((await call('admin/export')).status,401);
    assert.equal((await call('admin/history','DELETE')).status,401);
    assert.equal((await call('admin/login','POST',{key:'incorrect'})).status,401);
    const auth = await call('admin/login','POST',{key});
    assert.equal(auth.status,200);
    assert.match(auth.headers.get('set-cookie'),/HttpOnly.*SameSite=Strict.*Secure/);
    session = auth.headers.get('set-cookie').split(';')[0];
    const start = Date.now()-120000;
    const sample = {id:randomUUID(),openedAt:start,elapsedMs:1000,activeMs:1000,ended:false,
      events:[{seq:0,kind:'open',offset:0},{seq:1,kind:'intro',offset:0},{seq:2,kind:'music_start',offset:1000}]};
    assert.equal((await call('visit','POST',sample,{'Origin':'https://cross-origin.test'})).status,403);
    assert.equal((await call('visit','POST',sample)).status,200);
    const milestones = ['name','quote','movie','film_start','film_complete','message','bouquet','view_complete','end'];
    const end = {...sample,ended:true,activeMs:50000,elapsedMs:115000,
      events:milestones.map((kind,i) => ({seq:i+3,kind,offset:(i+2)*5000}))};
    assert.equal((await call('visit','POST',end)).status,200);
    assert.equal((await call('visit','POST',sample)).status,200);
    const repeat = {...sample,id:randomUUID(),openedAt:start+30_000};
    await call('visit','POST',repeat);
    db.close(); db = openDatabase(dir);
    const data = await (await call('admin/stats','GET',undefined,{},true)).json();
    assert.equal(data.stats.count,2);assert.equal(data.stats.active_ms,51000);assert.equal(data.stats.reached_final,1);
    assert.equal(data.stats.first,start);assert.equal(data.stats.latest,repeat.openedAt);
    const visit = data.visits.find(row => row.id === sample.id);
    assert.equal(visit.ended_at,start + 115000);assert.equal(visit.events.length,12);
    assert.deepEqual(visit.events.slice(3).map(e => e.kind),milestones);
    const exp = await call('admin/export','GET',undefined,{},true);
    assert.deepEqual((await exp.json()).visits,data.visits);
    await call('admin/history','DELETE',undefined,{},true);
    await call('visit','POST',end);
    assert.equal((await (await call('admin/stats','GET',undefined,{},true)).json()).stats.count,0);
    await call('admin/logout','POST',undefined,{},true);
    assert.equal((await call('admin/stats','GET',undefined,{},true)).status,401);
    assert.equal((await api(new Request('https://example.test/api/visit',{method:'POST'}),{})).status,503);
  } finally { db.close(); rmSync(dir,{recursive:true,force:true}); }
});
