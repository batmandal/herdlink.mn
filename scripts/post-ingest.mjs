#!/usr/bin/env node
/* Posts the ingest bodies written by seed-modules.mjs --ingest-out, split to fit the ingest limits.
     node scripts/post-ingest.mjs --url https://… --token-file ~/gw-token.txt --file /tmp/ingest.json */
import { readFileSync } from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://localhost:8787').replace(/\/$/, ''), token = readFileSync(arg('token-file'), 'utf8').trim();
const only = arg('only') ? new Set(arg('only').split(',')) : null; // e.g. --only cameras,detections
const bodies = JSON.parse(readFileSync(arg('file'), 'utf8')).map((b) => only ? Object.fromEntries(Object.entries(b).filter(([k]) => only.has(k))) : b), now = Date.now();
const fresh = (ts) => ts > now - 47 * 3600e3 && ts < now + 60e3;
const post = async (b) => { const r = await fetch(url + '/api/ingest', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(b) });
  if (!r.ok) throw new Error(r.status + ' ' + await r.text()); };
let n = 0;
for (const b of bodies) {
  if (b.cameras?.length) { await post({ cameras: b.cameras }); n++; }
  for (let i = 0; i < (b.detections ?? []).length; i += 200) { await post({ detections: b.detections.slice(i, i + 200).filter((d) => fresh(d.ts)) }); n++; }
  for (const g of b.gps ?? []) {
    const fx = g.fixes.filter((f) => fresh(f.ts));
    for (let i = 0; i < Math.max(1, fx.length); i += 400) { await post({ gps: [{ ...g, fixes: fx.slice(i, i + 400) }] }); n++; }
  }
  for (const k of ['sensors', 'events', 'rfid']) for (let i = 0; i < (b[k] ?? []).length; i += 500) { await post({ [k]: b[k].slice(i, i + 500).filter((x) => fresh(x.ts ?? now)) }); n++; }
}
console.error(`${n} илгээлт`);
