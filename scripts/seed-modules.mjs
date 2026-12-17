#!/usr/bin/env node
/* Test data for the module pages of ONE existing farm (set-up, journal, 7 days of sensor history), from
   scripts/seed-modules/<module>.mjs. Writes SQL to stdout:
     node scripts/seed-modules.mjs --farm-id <uuid> [--modules water,fence] > /tmp/mods.sql
     npx wrangler d1 execute herdlink --remote --file /tmp/mods.sql
   It REPLACES that farm's items, journal and sensor history of the chosen modules, and turns the modules on.
   Cameras, detections and GPS fixes are not module-store data: with --ingest-out <file> they are written as /api/ingest
   bodies, post them with: node scripts/post-ingest.mjs --url … --token-file … --file <file> */
import { readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const FARM = arg('farm-id');
if (!/^[0-9a-f-]{36}$/.test(FARM ?? '')) { console.error('--farm-id <uuid> өгнө үү'); process.exit(1); }
const dir = join(dirname(fileURLToPath(import.meta.url)), 'seed-modules');
const all = readdirSync(dir).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4));
const want = arg('modules') ? arg('modules').split(',') : all;
// --drop gps:collar,… leaves out items of those kinds (e.g. a farm whose collars already report)
const drop = new Set((arg('drop') ?? '').split(',').filter(Boolean));

const q = (v) => v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const out = [], now = Date.now();
const chunked = (head, rows, n = 300) => { for (let i = 0; i < rows.length; i += n) out.push(head + '\n' + rows.slice(i, i + n).join(',\n') + ';'); };
const KEY = /^(water|fence|gate|env|feed|drone|gps|camera)\.[a-z0-9_]{1,30}(:[A-Za-z0-9_-]{1,40})?$/, ID = /^[A-Za-z0-9_-]{1,40}$/;
const summary = [], ingests = [];
for (const m of want) {
  if (!all.includes(m)) { console.error('алга: ' + m); process.exit(1); }
  let s = 20261217 + m.length * 7919; const R = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const seeded = (await import(pathToFileURL(join(dir, m + '.mjs')).href)).seed({ now, R });
  const { logs = [], sensors = [], ingest } = seeded, items = (seeded.items ?? []).filter((i) => !drop.has(m + ':' + i.kind));
  for (const it of items) if (!ID.test(it.id) || !/^[a-z0-9_]{1,30}$/.test(it.kind) || JSON.stringify(it.data).length > 16000) throw new Error(`${m}: bad item ${it.id}`);
  out.push(`DELETE FROM mod_items WHERE farm_id = ${q(FARM)} AND module = ${q(m)};`,
    `DELETE FROM mod_logs WHERE farm_id = ${q(FARM)} AND module = ${q(m)};`,
    `DELETE FROM sensor_5m WHERE farm_id = ${q(FARM)} AND key LIKE ${q(m + '.%')};`,
    `INSERT INTO farm_modules (farm_id, module_id, active) VALUES (${q(FARM)}, ${q(m)}, 1) ON CONFLICT (farm_id, module_id) DO UPDATE SET active = 1;`);
  if (items.length) chunked('INSERT INTO mod_items (farm_id, module, id, kind, data, updated_at) VALUES',
    items.map((it) => `(${q(FARM)},${q(m)},${q(it.id)},${q(it.kind)},${q(JSON.stringify(it.data))},${now})`));
  const lg = logs.filter((l) => l.ts <= now && l.ts > now - 31 * 864e5);
  if (lg.length) chunked('INSERT INTO mod_logs (id, farm_id, module, kind, item, ts, data, by) VALUES',
    lg.map((l) => `(${q(randomUUID())},${q(FARM)},${q(m)},${q(l.kind)},${q(l.item ?? null)},${Math.round(l.ts)},${q(JSON.stringify(l.data ?? {}))},${q(l.by ?? null)})`));
  // sensor points → 5-minute buckets, as the ingest stores them
  const rows = [];
  for (const { key, points } of sensors) {
    if (!KEY.test(key) || !key.startsWith(m + '.')) throw new Error(`${m}: bad sensor key ${key}`);
    const b = new Map();
    for (const [ts, v] of points) {
      if (ts > now || ts < now - 8 * 864e5 || !Number.isFinite(v)) continue;
      // the last day at 5 minutes, older history at 30 minutes (keeps D1 row writes low)
      const k = ts > now - 864e5 ? Math.floor(ts / 300000) * 300000 : Math.floor(ts / 1800000) * 1800000, e = b.get(k);
      if (!e) b.set(k, { sum: v, n: 1, min: v, max: v, last: v, lastTs: ts });
      else { e.sum += v; e.n++; e.min = Math.min(e.min, v); e.max = Math.max(e.max, v); if (ts >= e.lastTs) { e.last = v; e.lastTs = ts; } }
    }
    for (const [k, e] of b) rows.push(`(${q(FARM)},${q(key)},${k},${e.sum},${e.n},${e.min},${e.max},${e.last},${Math.round(e.lastTs)})`);
  }
  if (rows.length) chunked('INSERT INTO sensor_5m (farm_id, key, bucket, sum, n, min, max, last, last_ts) VALUES', rows, 500);
  if (ingest) ingests.push(ingest);
  summary.push(`${m}: ${items.length} зүйл, ${lg.length} бичлэг, ${sensors.length} мэдрэгч (${rows.length} мөр)`);
}
process.stdout.write(out.join('\n') + '\n');
if (arg('ingest-out')) writeFileSync(arg('ingest-out'), JSON.stringify(ingests));
console.error(`farm ${FARM}\n  ` + summary.join('\n  '));
