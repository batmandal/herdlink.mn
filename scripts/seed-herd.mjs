#!/usr/bin/env node
/* Registers a starter herd on an EXISTING farm (pedigree, RFID ear tags) and puts the farm's GPS collars on
   some of the animals. Writes SQL to stdout:
     node scripts/seed-herd.mjs --farm-id <uuid> > /tmp/herd.sql && npx wrangler d1 execute herdlink --remote --file /tmp/herd.sql
   Options: --sheep 120 --goat 50 --cattle 20 --horse 20 --seed 1
   Run it only on a farm without animals: tags would collide otherwise (the insert then fails as a whole). */
import { randomUUID } from 'node:crypto';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const FARM = arg('farm-id');
if (!/^[0-9a-f-]{36}$/.test(FARM ?? '')) { console.error('--farm-id <uuid> өгнө үү'); process.exit(1); }
const N = { хонь: +arg('sheep', 120), ямаа: +arg('goat', 50), үхэр: +arg('cattle', 20), адуу: +arg('horse', 20) };

const q = (v) => v == null ? 'NULL' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? '1' : '0') : `'${String(v).replace(/'/g, "''")}'`;
let seed = +arg('seed', 1) * 7919 + 20261217; const R = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = (a) => a[Math.floor(R() * a.length)], ri = (a, b) => a + Math.floor(R() * (b - a + 1));
const now = Date.now(), DAY = 864e5;

const SP = {
  хонь: { pre: 'ХН', breeds: ['Халх', 'Баяд'], colors: ['Цагаан', 'Хар толгойт', 'Шар толгойт'], names: [], breedAge: 2 },
  ямаа: { pre: 'ЯМ', breeds: ['Говийн гурван сайхан', 'Монгол ямаа'], colors: ['Цагаан', 'Хар', 'Бор', 'Алаг'], names: [], breedAge: 2 },
  үхэр: { pre: 'ҮХ', breeds: ['Монгол', 'Сэлэнгэ'], colors: ['Хүрэн', 'Хар', 'Алаг', 'Шар'], names: ['Бор', 'Алаг', 'Хонгор', 'Шар'], breedAge: 3 },
  адуу: { pre: 'АД', breeds: ['Монгол', 'Тэс'], colors: ['Хээр', 'Хул', 'Зээрд', 'Саарал', 'Хар'], names: ['Хурдан хээр', 'Хул морь', 'Зээрд', 'Саарал', 'Халзан'], breedAge: 4 },
};
const eids = new Set();
const newEid = () => { let e; do e = '496' + String(1e11 + Math.floor(R() * 9e11)).padStart(12, '0'); while (eids.has(e)); eids.add(e); return e; };

const animals = [];
for (const [sp, s] of Object.entries(SP)) {
  const herd = [];
  for (let i = 0; i < N[sp]; i++) {
    // founders first (bought), then animals born on the farm to them
    const founder = i < Math.max(4, Math.round(N[sp] * 0.3));
    const year = founder ? ri(2017, 2021) : ri(2022, 2026);
    let bd = new Date(year, ri(2, 4), ri(1, 28), 9).getTime();
    if (bd > now - 30 * DAY) bd = new Date(year - 1, ri(2, 4), ri(1, 28), 9).getTime();
    const by = new Date(bd).getFullYear();
    const sex = R() < 0.65 ? 'эм' : 'эр';
    const dams = herd.filter((a) => a.sex === 'эм' && a.birthYear <= by - s.breedAge);
    const sires = herd.filter((a) => a.sex === 'эр' && !a.castrated && a.birthYear <= by - s.breedAge);
    const born = !founder && dams.length > 0;
    const a = {
      id: randomUUID(), tag: `${s.pre}-${String(i + 1).padStart(4, '0')}`, species: sp, sex, birthYear: by, birthDate: bd,
      name: s.names.length && R() < 0.5 ? pick(s.names) : null, breed: pick(s.breeds), color: pick(s.colors), eid: newEid(),
      damId: born ? pick(dams).id : null, sireId: born && sires.length ? pick(sires).id : null,
      castrated: false, origin: born ? 'Манайд төрсөн' : 'Худалдаж авсан, ' + pick(['Баянхонгор', 'Өвөрхангай', 'Архангай', 'Дундговь']),
      createdAt: Math.min(now, bd + 14 * DAY),
    };
    herd.push(a); animals.push(a);
  }
  // most males past breeding age are castrated; one or two breeders stay
  const males = herd.filter((a) => a.sex === 'эр' && a.birthYear <= new Date().getFullYear() - 2);
  const breeders = new Set(males.filter((m) => animals.some((x) => x.sireId === m.id)).slice(0, 2).map((m) => m.id));
  males.forEach((m) => { if (!breeders.has(m.id) && R() < 0.8) m.castrated = true; });
}

const out = [];
const cols = ['id', 'farm_id', 'tag', 'species', 'sex', 'birth_year', 'name', 'note', 'breed', 'color', 'eid', 'birth_date', 'dam_id', 'sire_id', 'castrated', 'origin', 'created_at'];
for (let i = 0; i < animals.length; i += 200)
  out.push(`INSERT INTO animals (${cols.join(',')}) VALUES\n` + animals.slice(i, i + 200).map((a) =>
    '(' + [a.id, FARM, a.tag, a.species, a.sex, a.birthYear, a.name, null, a.breed, a.color, a.eid, a.birthDate, a.damId, a.sireId, a.castrated, a.origin, a.createdAt].map(q).join(',') + ')').join(',\n') + ';');

// collars go on adult animals of the collar's herd (horse herds → horses, sheep → sheep, cattle → cattle)
const HERD = { sheep: 'хонь', cattle: 'үхэр', horse: 'адуу', horse2: 'адуу', horse3: 'адуу' };
out.push(`/* registration numbers (HL-00001…) for the animals just added, after the farm's last one */`);
out.push(`UPDATE animals SET reg_no = x.n FROM (SELECT id, (SELECT coalesce(max(m.reg_no), 0) FROM animals m WHERE m.farm_id = a.farm_id)
  + ROW_NUMBER() OVER (ORDER BY created_at, id) AS n FROM animals a WHERE farm_id = ${q(FARM)} AND reg_no IS NULL) AS x WHERE animals.id = x.id;`);
out.push(`/* collars: put each on an adult animal of its herd, in serial order */`);
for (const [herd, sp] of Object.entries(HERD)) {
  const pool = animals.filter((a) => a.species === sp && a.birthYear <= 2024).map((a) => a.id);
  out.push(`WITH c AS (SELECT id, ROW_NUMBER() OVER (ORDER BY serial) - 1 AS n FROM collars WHERE farm_id = ${q(FARM)} AND herd = ${q(herd)} AND animal_id IS NULL),
  p AS (SELECT value AS animal_id, key AS n FROM json_each(${q(JSON.stringify(pool.slice(herd === 'horse2' ? 6 : herd === 'horse3' ? 12 : 0)))}))
UPDATE collars SET animal_id = (SELECT p.animal_id FROM c JOIN p ON p.n = c.n WHERE c.id = collars.id)
WHERE farm_id = ${q(FARM)} AND herd = ${q(herd)} AND animal_id IS NULL;`);
}
process.stdout.write(out.join('\n') + '\n');
const by = Object.fromEntries(Object.keys(SP).map((k) => [k, animals.filter((a) => a.species === k).length]));
console.error(`farm ${FARM}: ${animals.length} мал ${JSON.stringify(by)}, удамтай ${animals.filter((a) => a.damId).length}`);
