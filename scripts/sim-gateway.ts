/* A fake gateway for testing: sends water / fence / hay readings to /api/ingest and obeys pump commands.
 *
 *   npm run sim -- --url http://localhost:8787 --token hlg_... [--every 10] [--scenario normal|water-low|fence-cut]
 */
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:8787' },
    token: { type: 'string' },
    every: { type: 'string', default: '10' },
    scenario: { type: 'string', default: 'normal' },
    once: { type: 'boolean', default: false },
  },
});
if (!o.token) { console.error('--token хэрэгтэй (Тохиргоо → Шинэ gateway холбох)'); process.exit(1); }

const s = {
  water: o.scenario === 'water-low' ? 30 : 74,
  fence: o.scenario === 'fence-cut' ? 1.2 : 8.2,
  hay: 18,
  pumping: 0, // ticks left with the pump running
};
let acks: { id: string; ok: boolean }[] = [];

function step() {
  if (s.pumping > 0) { s.water = Math.min(100, s.water + 6); s.pumping--; }
  else s.water = Math.max(0, s.water - (o.scenario === 'water-low' ? 2.5 : 0.2) + (Math.random() - 0.5) * 0.3);
  s.fence = o.scenario === 'fence-cut' ? 1.2 + Math.random() * 0.3 : 8.2 + (Math.random() - 0.5) * 0.2;
}

async function tick() {
  step();
  const body = {
    readings: [
      { metric: 'water_level', value: +s.water.toFixed(1) },
      { metric: 'fence_kv', value: +s.fence.toFixed(2) },
      { metric: 'hay_days', value: s.hay },
    ],
    acks,
  };
  try {
    const res = await fetch(`${o.url}/api/ingest`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${o.token}` }, body: JSON.stringify(body),
    });
    const data = (await res.json()) as { commands?: { id: string; kind: string }[]; error?: string };
    if (!res.ok) { console.error(`✗ ${res.status} ${data.error ?? ''}`); return; }
    acks = [];
    for (const c of data.commands ?? []) {
      if (c.kind === 'pump_on') { s.pumping = 8; console.log('→ насос асаалаа'); }
      acks.push({ id: c.id, ok: true });
    }
    console.log(`ус ${s.water.toFixed(1)}%  хашаа ${s.fence.toFixed(1)} кВ  өвс ${s.hay} хоног`);
  } catch (e) {
    console.error('✗ сүлжээ:', (e as Error).message);
  }
}

await tick();
if (!o.once) setInterval(tick, Number(o.every) * 1000);
