/* A fake gateway for testing: sends water / fence / hay readings, GPS collar positions and camera detections
 * to /api/ingest (the same API a real gateway uses) and obeys pump commands.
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
  console.log(`↺ сүүлийн ${hours} цагийг илгээлээ: ${collars.length} хүзүүвч, ${times.length} цэг тус бүр`);
}

function step() {
  if (s.pumping > 0) { s.water = Math.min(100, s.water + 6); s.pumping--; }
  else s.water = Math.max(0, s.water - (o.scenario === 'water-low' ? 2.5 : 0.2) + (Math.random() - 0.5) * 0.3);
  s.fence = o.scenario === 'fence-cut' ? 1.2 + Math.random() * 0.3 : 8.2 + (Math.random() - 0.5) * 0.2;
}

let first = true, lastGps = 0;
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
  };
  first = false;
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

if (Number(o.backfill) > 0) await backfill(Number(o.backfill)).catch((e) => console.error('✗ backfill:', (e as Error).message));
await tick();
if (!o.once) setInterval(tick, Number(o.every) * 1000);
