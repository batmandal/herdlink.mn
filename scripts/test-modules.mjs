#!/usr/bin/env node
/* End-to-end checks of the module store (/farms/:id/mod/:module) and sensor/event ingest against a running server.
 *   node scripts/test-modules.mjs [--url http://localhost:8787]
 * Creates throwaway farms (random phones). Exits non-zero on the first failure. */
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL0 = arg('url', 'http://localhost:8787').replace(/\/$/, '');
let passed = 0;
const rnd = () => '8' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
function client() {
  let cookie = '';
  return async (path, method = 'GET', body, headers = {}) => {
    const r = await fetch(URL0 + '/api' + path, {
      method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { s: r.status, d: await r.json().catch(() => null) };
  };
}
async function check(name, fn) {
  try { await fn(); passed++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n    ', e.message); process.exit(1); }
}
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const ok = (v, m) => { if (!v) throw new Error(m); };
const J = { 'content-type': 'application/json' };

const own = client(), helper = client(), other = client();
const pw = 'test-' + Math.random().toString(36).slice(2, 10), helperPhone = rnd();
let farm, farm2, token;
console.log('module store @', URL0);
await check('setup: owner, helper, second farm', async () => {
  farm = (await own('/auth/register', 'POST', { name: 'Эзэн', phone: rnd(), password: pw, farmName: 'Тест ферм' })).d.farms[0].id;
  farm2 = (await other('/auth/register', 'POST', { name: 'Хөрш', phone: rnd(), password: pw, farmName: 'Хөрш ферм' })).d.farms[0].id;
  eq((await own(`/farms/${farm}/members`, 'POST', { name: 'Туслах', phone: helperPhone, password: pw })).s, 201);
  eq((await helper('/auth/login', 'POST', { phone: helperPhone, password: pw })).s, 200);
});
await check('new farm: every module store is empty', async () => {
  for (const m of ['water', 'fence', 'gate', 'env', 'feed', 'drone', 'gps', 'camera']) {
    const r = await own(`/farms/${farm}/mod/${m}`); eq(r.s, 200, m);
    eq([r.d.items.length, r.d.logs.length, Object.keys(r.d.sensors).length, r.d.gateway], [0, 0, 0, null], m);
  }
});
await check('unknown module → 404; other farm → 404; logged out → 401', async () => {
  eq((await own(`/farms/${farm}/mod/registry`)).s, 404);
  eq((await other(`/farms/${farm}/mod/water`)).s, 404);
  eq((await client()(`/farms/${farm}/mod/water`)).s, 401);
});
await check('save, replace, list items', async () => {
  eq((await own(`/farms/${farm}/mod/water/items/t1`, 'PUT', { kind: 'tank', data: { name: 'Худаг', cap: 5000 } })).s, 200);
  eq((await own(`/farms/${farm}/mod/water/items/t1`, 'PUT', { kind: 'tank', data: { name: 'Худаг 2', cap: 6000 } })).d.data, { name: 'Худаг 2', cap: 6000 });
  const r = await own(`/farms/${farm}/mod/water`); eq(r.d.items.map((i) => [i.id, i.data.name]), [['t1', 'Худаг 2']]);
  eq((await own(`/farms/${farm}/mod/fence`)).d.items.length, 0, 'modules are separate');
});
await check('bad item id / kind / huge data / not JSON → 400', async () => {
  eq((await own(`/farms/${farm}/mod/water/items/${encodeURIComponent('a b')}`, 'PUT', { kind: 'tank', data: {} })).s, 400);
  eq((await own(`/farms/${farm}/mod/water/items/t2`, 'PUT', { kind: 'Tank!', data: {} })).s, 400);
  eq((await own(`/farms/${farm}/mod/water/items/t2`, 'PUT', { kind: 'tank', data: { x: 'y'.repeat(17000) } })).s, 400);
  eq((await own(`/farms/${farm}/mod/water/items/t2`, 'PUT', { kind: 'tank', data: [1, 2] })).s, 400);
  eq((await own(`/farms/${farm}/mod/water/items/t2`, 'PUT', '{"kind":')).s, 400);
});
await check('XSS-looking text is stored as plain data', async () => {
  const name = '<img src=x onerror=alert(1)>';
  eq((await own(`/farms/${farm}/mod/gate/items/g1`, 'PUT', { kind: 'gate', data: { name } })).d.data.name, name);
});
await check('helper can save and log, cannot delete items', async () => {
  eq((await helper(`/farms/${farm}/mod/feed/items/f1`, 'PUT', { kind: 'feed', data: { name: 'Өвс' } })).s, 200);
  eq((await helper(`/farms/${farm}/mod/feed/items/f1`, 'DELETE', undefined, J)).s, 403);
  eq((await own(`/farms/${farm}/mod/feed/items/f1`, 'DELETE', undefined, J)).s, 200);
  eq((await own(`/farms/${farm}/mod/feed`)).d.items.length, 0);
});
await check('journal: add with author, order newest first, delete', async () => {
  const a = await helper(`/farms/${farm}/mod/feed/logs`, 'POST', { kind: 'feeding', data: { kg: 30 }, ts: Date.now() - 3600e3 });
  eq([a.s, a.d.by], [201, 'Туслах']);
  const b = await own(`/farms/${farm}/mod/feed/logs`, 'POST', { kind: 'delivery', item: 'f1', data: { t: 2 } });
  const l = (await own(`/farms/${farm}/mod/feed`)).d.logs; eq(l.map((x) => x.id), [b.d.id, a.d.id]);
  eq((await own(`/farms/${farm}/mod/feed/logs/${a.d.id}`, 'DELETE', undefined, J)).s, 200);
  eq((await own(`/farms/${farm}/mod/feed`)).d.logs.length, 1);
});
await check('journal: future or ancient date → 400', async () => {
  eq((await own(`/farms/${farm}/mod/feed/logs`, 'POST', { kind: 'feeding', ts: Date.now() + 3600e3 })).s, 400);
  eq((await own(`/farms/${farm}/mod/feed/logs`, 'POST', { kind: 'feeding', ts: Date.now() - 400 * 864e5 })).s, 400);
});
await check('cannot touch another farm\'s items or logs', async () => {
  await other(`/farms/${farm2}/mod/water/items/t1`, 'PUT', { kind: 'tank', data: { name: 'Хөрш' } });
  eq((await own(`/farms/${farm2}/mod/water/items/t1`, 'PUT', { kind: 'tank', data: {} })).s, 404);
  eq((await other(`/farms/${farm2}/mod/water`)).d.items[0].data.name, 'Хөрш');
  eq((await own(`/farms/${farm}/mod/water`)).d.items[0].data.name, 'Худаг 2');
});
await check('300 items per module limit', async () => {
  const puts = []; for (let i = 0; i < 299; i++) puts.push(own(`/farms/${farm}/mod/env/items/b${i}`, 'PUT', { kind: 'barn', data: { i } }));
  for (let i = 0; i < puts.length; i += 40) await Promise.all(puts.slice(i, i + 40));
  eq((await own(`/farms/${farm}/mod/env/items/b299`, 'PUT', { kind: 'barn', data: {} })).s, 200);
  eq((await own(`/farms/${farm}/mod/env/items/b300`, 'PUT', { kind: 'barn', data: {} })).s, 400);
  eq((await own(`/farms/${farm}/mod/env/items/b5`, 'PUT', { kind: 'barn', data: { x: 1 } })).s, 200, 'replace at the limit');
});

const ingest = (b, t = token) => fetch(URL0 + '/api/ingest', { method: 'POST', headers: { ...J, authorization: 'Bearer ' + t }, body: JSON.stringify(b) });
await check('gateway: sensors fold into 5-minute buckets (avg/min/max/last)', async () => {
  token = (await own(`/farms/${farm}/devices`, 'POST', { name: 'gw' })).d.token;
  const b0 = Math.floor(Date.now() / 300000) * 300000 - 600000;
  const r = await ingest({ sensors: [
    { key: 'water.level:t1', value: 60, ts: b0 + 1000 }, { key: 'water.level:t1', value: 70, ts: b0 + 2000 }, { key: 'water.level:t1', value: 65, ts: b0 + 3000 },
    { key: 'water.level:t1', value: 50, ts: b0 + 300000 + 10 }, { key: 'water.temp', value: 3.5, ts: b0 + 5 },
  ] });
  eq(r.status, 200, await r.text());
  const s = (await own(`/farms/${farm}/mod/water`)).d.sensors;
  eq(s['water.level:t1'].h.map((x) => x.slice(1)), [[65, 60, 70], [50, 50, 50]]);
  eq([s['water.level:t1'].v, s['water.level:t1'].ts], [50, b0 + 300010]);
  ok(s['water.temp'], 'key without item');
});
await check('gateway: a second post into the same bucket keeps averaging', async () => {
  const b0 = Math.floor(Date.now() / 300000) * 300000 - 600000;
  await ingest({ sensors: [{ key: 'water.level:t1', value: 85, ts: b0 + 4000 }] });
  eq((await own(`/farms/${farm}/mod/water`)).d.sensors['water.level:t1'].h[0].slice(1), [70, 60, 85]);
});
await check('gateway: bad keys, old and future values are refused or dropped', async () => {
  eq((await ingest({ sensors: [{ key: 'registry.x', value: 1 }] })).status, 400);
  eq((await ingest({ sensors: [{ key: 'water.Level', value: 1 }] })).status, 400);
  eq((await ingest({ sensors: [{ key: "water.x:1'; DROP TABLE x;--", value: 1 }] })).status, 400);
  eq((await ingest({ sensors: [{ key: 'water.level:t1', value: 'NaN' }] })).status, 400);
  await ingest({ sensors: [{ key: 'water.old', value: 1, ts: Date.now() - 3 * 864e5 }, { key: 'water.future', value: 1, ts: Date.now() + 3600e3 }] });
  const s = (await own(`/farms/${farm}/mod/water`)).d.sensors; ok(!s['water.old'] && !s['water.future'], 'dropped');
});
await check('gateway: events become journal entries, module turns on', async () => {
  const now = Date.now();
  eq((await ingest({ events: [{ module: 'gate', kind: 'pass', item: 'g1', ts: now, data: { dir: 'in', n: 4 } }] })).status, 200);
  const g = await own(`/farms/${farm}/mod/gate`); ok(g.d.logs.some((l) => l.kind === 'pass' && l.data.n === 4 && l.by === null), 'event logged');
  ok((await own(`/farms/${farm}/overview`)).d.modules.includes('gate'), 'gate on');
  eq((await ingest({ events: [{ module: 'registry', kind: 'x', ts: now }] })).status, 400);
});
await check('gateway: 500 events in one post', async () => {
  const now = Date.now();
  const r = await ingest({ events: Array.from({ length: 500 }, (_, i) => ({ module: 'feed', kind: 'weigh', ts: now - i * 1000, data: { tag: 'ХН-' + i, kg: 40 + (i % 9) } })) });
  eq(r.status, 200, await r.text());
  eq((await own(`/farms/${farm}/mod/feed`)).d.logs.filter((l) => l.kind === 'weigh').length, 500);
});
await check('gateway: 1000 sensor values in one post', async () => {
  const now = Date.now();
  const r = await ingest({ sensors: Array.from({ length: 1000 }, (_, i) => ({ key: `env.temp:b${i % 50}`, value: -10 + (i % 7), ts: now - (i % 20) * 60000 })) });
  eq(r.status, 200, await r.text());
  eq(Object.keys((await own(`/farms/${farm}/mod/env`)).d.sensors).length, 50);
});
await check('gateway: farmer commands are handed out once, config readable by token only', async () => {
  await own(`/farms/${farm}/mod/gate/logs`, 'POST', { kind: 'command', item: 'g1', data: { pos: 1 } });
  let r = await (await ingest({})).json(); eq(r.modCommands.map((x) => [x.module, x.item, x.data.pos]), [['gate', 'g1', 1]]);
  r = await (await ingest({})).json(); eq(r.modCommands.length, 0, 'second time');
  const cfg = await (await fetch(URL0 + '/api/gateway/config', { headers: { authorization: 'Bearer ' + token } })).json();
  ok(cfg.modules.gate.some((i) => i.id === 'g1'), 'gate item in config');
  eq((await fetch(URL0 + '/api/gateway/config', { headers: { authorization: 'Bearer hlg_x' } })).status, 401);
  eq((await fetch(URL0 + '/api/gateway/config')).status, 401);
});
await check('env history window up to 14 days', async () => {
  eq((await own(`/farms/${farm}/mod/env?hours=99999`)).s, 200);
});
console.log(`\n${passed} passed`);
