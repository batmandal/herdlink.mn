#!/usr/bin/env node
/* Mock farm for demos: an owner and a helper, ~330 animals with pedigree, GPS collars with 24 h of fixes,
   cameras with today's detections. Writes SQL to stdout, run it with wrangler:
     node scripts/seed-mock.mjs > /tmp/seed.sql && npx wrangler d1 execute herdlink --remote --file /tmp/seed.sql
   Options: --phone 88001122 --helper 88001133 --password <pw> (required) --farm "Хүрэн толгойн өвөлжөө" */
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const PHONE = arg('phone', '88001122'), HELPER = arg('helper', '88001133'), PW = arg('password');
const FARM = arg('farm', 'Хүрэн толгойн өвөлжөө');
if (!PW || PW.length < 8) { console.error('--password (8+ тэмдэгт) өгнө үү'); process.exit(1); }

const hash = (pw) => { const salt = randomBytes(16); return `pbkdf2$100000$${salt.toString('base64')}$${pbkdf2Sync(pw, salt, 100000, 32, 'sha256').toString('base64')}`; };
const q = (v) => v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const out = [];
const insert = (table, cols, rows, chunk = 400) => {
  for (let i = 0; i < rows.length; i += chunk)
    out.push(`INSERT INTO ${table} (${cols.join(',')}) VALUES\n${rows.slice(i, i + chunk).map((r) => '(' + r.map(q).join(',') + ')').join(',\n')};`);
};
let seed = 20261217; const R = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = (a) => a[Math.floor(R() * a.length)], ri = (a, b) => a + Math.floor(R() * (b - a + 1));
const now = Date.now(), DAY = 864e5;

/* ---------- people & farm ---------- */
const owner = randomUUID(), helper = randomUUID(), farm = randomUUID();
insert('users', ['id', 'phone', 'name', 'password_hash', 'created_at'], [[owner, PHONE, 'Дорж', hash(PW), now], [helper, HELPER, 'Бат', hash(PW), now]]);
insert('farms', ['id', 'name', 'created_at'], [[farm, FARM, now]]);
insert('farm_members', ['farm_id', 'user_id', 'role'], [[farm, owner, 'owner'], [farm, helper, 'helper']]);
insert('farm_modules', ['farm_id', 'module_id', 'active'], ['registry', 'water', 'fence', 'feed', 'gps', 'camera'].map((m) => [farm, m, 1]));

/* ---------- herd with pedigree ---------- */
const SP = {
  хонь: { n: 180, pre: 'ХН', breeds: ['Халх', 'Баяд'], colors: ['Цагаан', 'Хар толгойт', 'Шар толгойт'], names: [] },
  ямаа: { n: 80, pre: 'ЯМ', breeds: ['Говийн гурван ирээдүй', 'Баяндэлгэр'], colors: ['Цагаан', 'Хар', 'Бор'], names: [] },
  үхэр: { n: 40, pre: 'ҮХ', breeds: ['Монгол', 'Сэлэнгэ'], colors: ['Хүрэн', 'Хар', 'Алаг'], names: ['Бор', 'Алаг', 'Хонгор', 'Шар'] },
  адуу: { n: 30, pre: 'АД', breeds: ['Монгол', 'Тэс'], colors: ['Хээр', 'Хул', 'Зээрд', 'Саарал', 'Хар'], names: ['Хурдан хээр', 'Хул морь', 'Зээрд', 'Саарал', 'Халзан'] },
};
const animals = []; const byTag = {};
for (const [sp, s] of Object.entries(SP)) {
  const founders = [];
  for (let i = 0; i < s.n; i++) {
    const year = i < s.n * 0.35 ? ri(2016, 2020) : ri(2021, 2026);
    const bd = new Date(year, ri(2, 4), ri(1, 28), ri(5, 20)).getTime();
    if (bd > now) continue;
    const sex = R() < 0.62 ? 'эм' : 'эр';
    const older = founders.filter((a) => a.birthYear <= year - 2);
    const dam = older.filter((a) => a.sex === 'эм'), sire = older.filter((a) => a.sex === 'эр');
    const a = {
      id: randomUUID(), tag: `${s.pre}-${String(i + 1).padStart(4, '0')}`, species: sp, sex, birthYear: year, birthDate: bd,
      name: s.names.length && R() < 0.5 ? pick(s.names) : null, breed: pick(s.breeds), color: pick(s.colors),
      eid: '4960001' + String(Math.floor(R() * 1e8)).padStart(8, '0'),
      damId: dam.length && R() < 0.85 ? pick(dam).id : null, sireId: sire.length && R() < 0.85 ? pick(sire).id : null,
      note: null,
    };
    founders.push(a); animals.push(a); byTag[a.tag] = a;
  }
}
insert('animals', ['id', 'farm_id', 'tag', 'species', 'sex', 'birth_year', 'name', 'note', 'breed', 'color', 'eid', 'birth_date', 'dam_id', 'sire_id', 'created_at'],
  // registered about two weeks after birth (older animals: when the farm started using the registry, May 2019)
  animals.map((a) => [a.id, farm, a.tag, a.species, a.sex, a.birthYear, a.name, a.note, a.breed, a.color, a.eid, a.birthDate, a.damId, a.sireId,
    Math.min(now, Math.max(new Date(2019, 4, 15).getTime(), a.birthDate + 14 * DAY))]));

/* ---------- GPS collars: herds move between their night camp and day pasture, one fix every 5 min ---------- */
// same site geometry as the GPS module (Жинст, Баянхонгор)
const LAT0 = 45.43, LNG0 = 100.58, MLAT = 111320, MLNG = 111320 * Math.cos(LAT0 * Math.PI / 180);
const LL = ([x, y]) => [+(LAT0 - y / MLAT).toFixed(6), +(LNG0 + x / MLNG).toFixed(6)];
const CAMPC = [1228, 928];
const HERDS = [
  { id: 'sheep', sp: 'хонь', n: 8, day: [520, 360], night: CAMPC, spread: 48 },
  { id: 'cattle', sp: 'үхэр', n: 4, day: [380, 780], night: [1090, 840], spread: 70 },
  { id: 'horse', sp: 'адуу', n: 3, day: [1120, 330], night: [1000, 560], spread: 80, free: true },
  { id: 'horse2', sp: 'адуу', n: 3, day: [760, 210], night: [640, 640], spread: 80, free: true },
  { id: 'horse3', sp: 'адуу', n: 2, day: [330, 520], night: [860, 860], spread: 80, free: true },
];
const dayF = (t) => { const m = ((t % 1440) + 1440) % 1440; if (m < 450 || m > 1170) return 0; if (m < 600) return (m - 450) / 150; if (m > 1020) return 1 - (m - 1020) / 150; return 1; };
const ease = (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
function pos(h, hi, a, t) {
  const f = h.free ? 1 : ease(dayF(t));
  const dc = [h.day[0] + Math.cos(t / 97 + hi) * 90, h.day[1] + Math.sin(t / 131 + hi * 2) * 70];
  const night = h.free ? [h.night[0] + Math.cos(t / 150) * 60, h.night[1] + Math.sin(t / 170) * 50] : h.night;
  const k = h.free ? ease(dayF(t)) * 0.7 + 0.3 : f;
  const cx = night[0] + (dc[0] - night[0]) * k, cy = night[1] + (dc[1] - night[1]) * k;
  const sp = h.spread * (h.free ? 1 : 0.25 + 0.75 * f), ang = a.a0 + t / (260 * a.w);
  return [cx + Math.cos(ang) * sp * a.r + Math.sin(t / 23 * a.w + a.a0) * 6, cy + Math.sin(ang) * sp * a.r * 0.8 + Math.cos(t / 29 * a.w + a.a0) * 6];
}
const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
const collars = [], fixes = [];
HERDS.forEach((h, hi) => {
  const pool = animals.filter((a) => a.species === h.sp && a.birthYear <= 2024 && !collars.some((c) => c.animalId === a.id));
  for (let k = 0; k < h.n; k++) {
    const an = pool.splice(Math.floor(R() * pool.length), 1)[0];
    const c = { id: randomUUID(), animalId: an?.id ?? null, serial: 'GL-' + ri(100000, 999999), herd: h.id, battery: ri(42, 98), a0: R() * Math.PI * 2, r: 0.35 + R() * 0.75, w: 0.6 + R() * 0.8 };
    collars.push(c);
    const last = Math.floor(now / 300000) * 300000;
    for (let ts = last - DAY; ts <= last; ts += 300000) fixes.push([c.id, ts, ...LL(pos(h, hi, c, (ts - midnight.getTime()) / 60000))]);
  }
});
insert('collars', ['id', 'farm_id', 'animal_id', 'serial', 'herd', 'battery', 'created_at'], collars.map((c) => [c.id, farm, c.animalId, c.serial, c.herd, c.battery, now]));
insert('gps_fixes', ['collar_id', 'ts', 'lat', 'lng'], fixes, 500);

/* ---------- cameras and today's detections ---------- */
const CAMS = [[1, 'Хашаа', 'pen', 1], [2, 'Баруун тал', 'steppe', 1], [3, 'Худаг', 'well', 1], [4, 'Гол хаалга', 'gate', 1],
  [5, 'Өвөлжөөний зам', 'road', 1], [6, 'Тэжээлийн агуулах', 'barn', 1], [7, 'Хаваржааны хашаа', 'pen', 0], [8, 'Хаваржааны худаг', 'well', 0]];
insert('cameras', ['id', 'farm_id', 'name', 'scene', 'online'], CAMS.map(([id, n, s, o]) => [id, farm, n, s, o]));
const at = (h, m) => midnight.getTime() + (h * 60 + m) * 60000;
const EV = [[6, 42, 4, 'info', 'Хүн илэрлээ', 97], [7, 55, 1, 'info', 'Мал хашаанаас гарлаа', 92], [9, 20, 2, 'info', 'Сүрэг бэлчээрт гарлаа', 89],
  [11, 25, 3, 'info', 'Мал усалж байна', 88], [13, 2, 6, 'info', 'Хүн илэрлээ', 95], [14, 48, 1, 'warn', 'Төллөх шинжтэй хонь', 81],
  [16, 10, 5, 'info', 'Машин илэрлээ', 93], [18, 40, 4, 'info', 'Мал хашаанд орлоо', 90]];
const evRows = [];
for (const back of [DAY, 0]) for (const [h, m, cam, l, x, c] of EV) { const ts = at(h, m) - back; if (ts <= now && ts > now - DAY) evRows.push([randomUUID(), farm, cam, ts, l, x, c]); }
insert('camera_events', ['id', 'farm_id', 'camera_id', 'ts', 'level', 'text', 'confidence'], evRows);

console.log(out.join('\n'));
console.error(`farm ${farm}: ${animals.length} мал, ${collars.length} хүзүүвч, ${fixes.length} байршил, ${evRows.length} камерын үйл явдал`);
