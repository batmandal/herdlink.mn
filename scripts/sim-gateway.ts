/* A fake gateway for testing: sends water / fence / hay readings, GPS collar positions and camera detections
 * to /api/ingest (the same API a real gateway uses), sensor values for everything set up in the module pages
 * (water points, fence lines, gates, barns, drones: read from /api/gateway/config), and obeys pump and module commands.
 *
 *   npm run sim -- --url http://localhost:8787 --token hlg_... [--every 10] [--scenario normal|water-low|fence-cut]
 *                  [--collars 20] [--cameras 6] [--backfill 24]   (--collars 0 / --cameras 0 to leave them out;
 *                  --backfill N first sends the last N hours of positions and detections)
 */
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:8787' },
    token: { type: 'string' },
    every: { type: 'string', default: '10' },
    scenario: { type: 'string', default: 'normal' },
    once: { type: 'boolean', default: false },
    collars: { type: 'string', default: '20' },
    cameras: { type: 'string', default: '6' },
    backfill: { type: 'string', default: '0' },
    'no-module-backfill': { type: 'boolean', default: false },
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

/* ---------- GPS collars: herds move between their night camp and the day pasture (same site as the GPS page) ---------- */
const LAT0 = 45.43, LNG0 = 100.58, MLAT = 111320, MLNG = 111320 * Math.cos(LAT0 * Math.PI / 180);
const LL = ([x, y]: number[]) => ({ lat: +(LAT0 - y! / MLAT).toFixed(6), lng: +(LNG0 + x! / MLNG).toFixed(6) });
type Herd = { id: 'sheep' | 'cattle' | 'horse' | 'horse2' | 'horse3'; share: number; day: number[]; night: number[]; spread: number; free?: boolean };
const HERDS: Herd[] = [
  { id: 'sheep', share: 0.4, day: [520, 360], night: [1228, 928], spread: 48 },
  { id: 'cattle', share: 0.2, day: [380, 780], night: [1090, 840], spread: 70 },
  { id: 'horse', share: 0.15, day: [1120, 330], night: [1000, 560], spread: 80, free: true },
  { id: 'horse2', share: 0.15, day: [760, 210], night: [640, 640], spread: 80, free: true },
  { id: 'horse3', share: 0.1, day: [330, 520], night: [860, 860], spread: 80, free: true },
];
const dayF = (t: number) => { const m = ((t % 1440) + 1440) % 1440; if (m < 450 || m > 1170) return 0; if (m < 600) return (m - 450) / 150; if (m > 1020) return 1 - (m - 1020) / 150; return 1; };
const ease = (x: number) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
type Collar = { serial: string; h: Herd; hi: number; a0: number; r: number; w: number; battery: number };
const collars: Collar[] = [];
{ const n = Number(o.collars); let k = 0;
  HERDS.forEach((h, hi) => { const c = hi === HERDS.length - 1 ? n - k : Math.round(n * h.share);
    for (let i = 0; i < c; i++, k++) collars.push({ serial: `GL-${String(100100 + k)}`, h, hi, a0: Math.random() * 6.28, r: 0.35 + Math.random() * 0.75, w: 0.6 + Math.random() * 0.8, battery: 60 + Math.floor(Math.random() * 40) }); }); }
function posAt(c: Collar, ts: number) {
  const mid = new Date(ts); mid.setHours(0, 0, 0, 0); const t = (ts - mid.getTime()) / 60000, h = c.h;
  const f = h.free ? 1 : ease(dayF(t));
  const dc = [h.day[0]! + Math.cos(t / 97 + c.hi) * 90, h.day[1]! + Math.sin(t / 131 + c.hi * 2) * 70];
  const night = h.free ? [h.night[0]! + Math.cos(t / 150) * 60, h.night[1]! + Math.sin(t / 170) * 50] : h.night;
  const k = h.free ? ease(dayF(t)) * 0.7 + 0.3 : f;
  const cx = night[0]! + (dc[0]! - night[0]!) * k, cy = night[1]! + (dc[1]! - night[1]!) * k;
  const sp = h.spread * (h.free ? 1 : 0.25 + 0.75 * f), ang = c.a0 + t / (260 * c.w);
  return LL([cx + Math.cos(ang) * sp * c.r + Math.sin(t / 23 * c.w + c.a0) * 6, cy + Math.sin(ang) * sp * c.r * 0.8 + Math.cos(t / 29 * c.w + c.a0) * 6]);
}
const gpsAt = (times: number[]) => collars.map((c) => ({ serial: c.serial, herd: c.h.id, battery: c.battery, fixes: times.map((ts) => ({ ts, ...posAt(c, ts) })) }));

/* ---------- cameras ---------- */
const CAMS = [[1, 'Хашаа', 'pen'], [2, 'Баруун тал', 'steppe'], [3, 'Худаг', 'well'], [4, 'Гол хаалга', 'gate'], [5, 'Өвөлжөөний зам', 'road'], [6, 'Тэжээлийн агуулах', 'barn']]
  .slice(0, Number(o.cameras)).map(([id, name, scene]) => ({ id: id as number, name: name as string, scene: scene as string, online: true }));
const DET = [['info', 'Хүн илэрлээ', 4], ['info', 'Мал хашаанаас гарлаа', 1], ['info', 'Мал усалж байна', 3], ['info', 'Машин илэрлээ', 5], ['info', 'Мал хашаанд орлоо', 1], ['warn', 'Төллөх шинжтэй хонь', 1]] as const;
const detection = (ts: number) => { const [level, text, cam] = DET[Math.floor(Math.random() * DET.length)]!;
  return { camera: CAMS.length ? (CAMS.find((c) => c.id === cam) ?? CAMS[0]!).id : 1, ts, level, text, confidence: 80 + Math.floor(Math.random() * 19) }; };

async function post(body: unknown) {
  const res = await fetch(`${o.url}/api/ingest`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${o.token}` }, body: JSON.stringify(body) });
  const data = (await res.json()) as { commands?: { id: string; kind: string }[]; error?: string };
  if (!res.ok) throw new Error(`${res.status} ${data.error ?? ''}`);
  return data;
}

/* the last N hours, so the map has tracks and the camera page has events right away */
async function backfill(hours: number) {
  const now = Date.now(), step = 5 * 60_000, times: number[] = [];
  for (let ts = Math.floor((now - hours * 3600_000) / step) * step; ts < now; ts += step) times.push(ts);
  for (let i = 0; i < times.length; i += 96) {
    const chunk = times.slice(i, i + 96);
    await post({ gps: collars.length ? gpsAt(chunk) : undefined, cameras: i === 0 && CAMS.length ? CAMS : undefined,
      detections: CAMS.length ? chunk.filter(() => Math.random() < 0.04).map(detection) : undefined });
  }
  if (o['no-module-backfill']) { console.log(`↺ сүүлийн ${hours} цагийн байршил, камер илгээлээ`); return; }
  await loadCfg().catch(() => {});
  const mt = times.filter((_, i) => i % 1 === 0);
  for (let i = 0; i < mt.length; i += 12) {
    const sens = mt.slice(i, i + 12).flatMap(moduleSensors);
    for (let j = 0; j < sens.length; j += 1000) await post({ sensors: sens.slice(j, j + 1000) });
  }
  console.log(`↺ сүүлийн ${hours} цагийг илгээлээ: ${collars.length} хүзүүвч, ${times.length} цэг тус бүр`);
}

function step() {
  if (s.pumping > 0) { s.water = Math.min(100, s.water + 6); s.pumping--; }
  else s.water = Math.max(0, s.water - (o.scenario === 'water-low' ? 2.5 : 0.2) + (Math.random() - 0.5) * 0.3);
  s.fence = o.scenario === 'fence-cut' ? 1.2 + Math.random() * 0.3 : 8.2 + (Math.random() - 0.5) * 0.2;
}

/* ---------- module sensors: for what the farmer set up in the module pages (GET /api/gateway/config) ---------- */
type Item = { id: string; kind: string; data: Record<string, any> };
let cfg: Record<string, Item[]> = {}, cfgAt = 0, lastMod = 0;
const gateOpen: Record<string, number> = {}, devState: Record<string, number> = {};
const outdoor = (ts: number) => { const h = new Date(ts).getHours() + new Date(ts).getMinutes() / 60; return -14 + 8 * Math.sin(((h - 9) / 24) * 2 * Math.PI); };
const jit = (v: number, a: number) => +(v + (Math.random() - 0.5) * a).toFixed(2);
async function loadCfg() {
  if (Date.now() - cfgAt < 10 * 60_000) return;
  const r = await fetch(`${o.url}/api/gateway/config`, { headers: { authorization: `Bearer ${o.token}` } });
  if (r.ok) { cfg = ((await r.json()) as { modules: Record<string, Item[]> }).modules; cfgAt = Date.now(); }
}
function moduleSensors(ts: number) {
  const out: { key: string; value: number; ts: number }[] = [], put = (key: string, value: number) => out.push({ key, value, ts });
  const sun = Math.max(0, Math.sin(((new Date(ts).getHours() - 6) / 12) * Math.PI));
  for (const p of (cfg.water ?? []).filter((i) => i.kind === 'point')) {
    const on = s.pumping > 0 ? 1 : 0;
    put(`water.tank:${p.id}`, jit(s.water, 0.4)); put(`water.trough:${p.id}`, jit(70, 6)); put(`water.temp:${p.id}`, jit(3.5, 0.4));
    put(`water.air:${p.id}`, jit(outdoor(ts), 0.5)); put(`water.pump:${p.id}`, on); put(`water.flow:${p.id}`, on ? jit(30, 2) : 0);
    put(`water.draw:${p.id}`, jit(4 + 6 * sun, 1.5)); put(`water.float:${p.id}`, 1); put(`water.batt:${p.id}`, jit(12.7, 0.1)); put(`water.rssi:${p.id}`, Math.round(jit(-71, 4)));
  }
  for (const e of (cfg.fence ?? []).filter((i) => i.kind === 'energizer')) {
    put(`fence.out:${e.id}`, jit(s.fence, 0.15)); put(`fence.batt:${e.id}`, jit(12.8, 0.1)); put(`fence.batt_pct:${e.id}`, Math.round(jit(86, 2)));
    put(`fence.solar:${e.id}`, Math.round(60 * sun)); put(`fence.ground:${e.id}`, jit(0.12, 0.04)); put(`fence.power:${e.id}`, Number(e.data.power ?? 80));
  }
  for (const l of (cfg.fence ?? []).filter((i) => i.kind === 'line')) {
    const n = Number(l.data.nmon ?? 2);
    for (let k = 1; k <= n; k++) put(`fence.kv:${l.id}-${k}`, jit(s.fence * (1 - 0.06 * k), 0.15));
  }
  for (const g of (cfg.gate ?? []).filter((i) => i.kind === 'gate')) { put(`gate.open:${g.id}`, gateOpen[g.id] ?? 0); put(`gate.battery:${g.id}`, Math.round(jit(90, 2))); }
  const barns = (cfg.env ?? []).filter((i) => i.kind === 'barn');
  for (const b of barns) {
    const off = b.data.kind === 'Байр' ? 18 : b.data.kind === 'Саравч' ? 7 : 2.5;
    put(`env.temp:${b.id}`, jit(outdoor(ts) + off + (devState.heater ? 4 : 0), 0.6)); put(`env.hum:${b.id}`, Math.round(jit(68, 6))); put(`env.bat:${b.id}`, Math.round(jit(80, 2)));
  }
  if (barns.length) { put('env.temp:out', jit(outdoor(ts), 0.5)); put('env.hum:out', Math.round(jit(60, 6))); put('env.wind:out', jit(4, 2));
    put('env.curtain', devState.curtain ?? 0); put('env.heater', devState.heater ?? 0); }
  const home = (cfg.drone ?? []).find((i) => i.kind === 'home');
  for (const d of (cfg.drone ?? []).filter((i) => i.kind === 'drone')) {
    put(`drone.batt:${d.id}`, Math.round(jit(96, 1))); put(`drone.state:${d.id}`, 0); put(`drone.sats:${d.id}`, 14);
    if (home) { put(`drone.lat:${d.id}`, Number(home.data.lat)); put(`drone.lng:${d.id}`, Number(home.data.lng)); put(`drone.alt:${d.id}`, 0); }
  }
  if ((cfg.drone ?? []).length) put('drone.wind', jit(4, 2));
  return out;
}
/* commands from the module pages: confirm them the way a device would */
function obey(cmds: { module: string; item: string | null; data: Record<string, any> }[]) {
  const events: { module: string; kind: string; item?: string; ts: number; data?: Record<string, unknown> }[] = [];
  for (const c of cmds) {
    console.log(`→ ${c.module} тушаал`, c.item ?? '', JSON.stringify(c.data));
    if (c.module === 'gate' && c.item && c.data.pos != null) { gateOpen[c.item] = Number(c.data.pos); events.push({ module: 'gate', kind: 'state', item: c.item, ts: Date.now(), data: { pos: Number(c.data.pos), by: 'app' } }); }
    if (c.module === 'env' && c.data.target) devState[c.data.target] = c.data.on ? 1 : 0;
    if (c.module === 'water' && /pump/.test(JSON.stringify(c.data))) s.pumping = /off|stop|false/.test(JSON.stringify(c.data)) ? 0 : 8;
  }
  return events;
}

let first = true, lastGps = 0;
const pendingEvents: ReturnType<typeof obey> = [];
async function tick() {
  step();
  const body = {
    readings: [
      { metric: 'water_level', value: +s.water.toFixed(1) },
      { metric: 'fence_kv', value: +s.fence.toFixed(2) },
      { metric: 'hay_days', value: s.hay },
    ],
    acks,
    // a collar reports every 5 minutes (also keeps D1 writes low: 20 collars ≈ 5 800 rows a day)
    gps: collars.length && Date.now() - lastGps >= 5 * 60_000 ? (lastGps = Date.now(), gpsAt([Date.now()])) : undefined,
    cameras: CAMS.length && first ? CAMS : undefined,
    detections: CAMS.length && Math.random() < 0.05 ? [detection(Date.now())] : undefined,
    sensors: undefined as ReturnType<typeof moduleSensors> | undefined,
    events: pendingEvents.length ? pendingEvents.splice(0) : undefined,
  };
  // module sensors every 5 minutes (one D1 row per sensor per 5-minute bucket either way)
  if (Date.now() - lastMod >= 5 * 60_000) { await loadCfg().catch(() => {}); lastMod = Date.now(); const m = moduleSensors(Date.now()); if (m.length) body.sensors = m; }
  first = false;
  try {
    const res = await fetch(`${o.url}/api/ingest`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${o.token}` }, body: JSON.stringify(body),
    });
    const data = (await res.json()) as { commands?: { id: string; kind: string }[]; error?: string };
    if (!res.ok) { console.error(`✗ ${res.status} ${data.error ?? ''}`); return; }
    acks = [];
    pendingEvents.push(...obey((data as { modCommands?: { module: string; item: string | null; data: Record<string, any> }[] }).modCommands ?? []));
    for (const c of data.commands ?? []) {
      if (c.kind === 'pump_on') { s.pumping = 8; console.log('→ насос асаалаа'); }
      acks.push({ id: c.id, ok: true });
    }
    console.log(`ус ${s.water.toFixed(1)}%  хашаа ${s.fence.toFixed(1)} кВ  өвс ${s.hay} хоног`);
  } catch (e) {
    console.error('✗ сүлжээ:', (e as Error).message);
  }
}

if (Number(o.backfill) > 0) await backfill(Number(o.backfill)).catch((e) => console.error('✗ backfill:', (e as Error).message));
await tick();
if (!o.once) setInterval(tick, Number(o.every) * 1000);
