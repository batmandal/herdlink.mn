/* Test data for the drone module page (apps/web/public/mod/drone.html) — one demo farm "Bat-farm", Bayankhongor.
   seed({ now, R }) → { items, logs, sensors }; R() is a seeded 0..1 random. */
const HOME = [45.43, 100.58];
const KLAT = 111320, KLNG = KLAT * Math.cos(HOME[0] * Math.PI / 180);
/* metres east / south of the base → [lat, lng] */
const ll = (x, y) => [+(HOME[0] - y / KLAT).toFixed(6), +(HOME[1] + x / KLNG).toFixed(6)];
/* pasture outline (metres from the base, x east, y south) */
const POLY = [[-1133,-770],[-668,-754],[-228,-780],[164,-758],[137,-470],[144,-150],[122,190],[-368,172],[-708,180],[-1023,162],[-1108,-50],[-1158,-250],[-1118,-450],[-1168,-610]];
const inPoly = (x, y) => { let c = false; for (let i = 0, j = POLY.length - 1; i < POLY.length; j = i++) { const [xi, yi] = POLY[i], [xj, yj] = POLY[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
const HEADS = { sheep: 120, goat: 50, cattle: 20, horse: 20 };
const MISSIONS = { count: 'Сүрэг тоолох', search: 'Мал хайх', fence: 'Хашаа шалгах', pasture: 'Бэлчээр үнэлэх' };

export function seed({ now, R }) {
  const DAY = 864e5, D = 'd1';
  const items = [
    { id: D, kind: 'drone', data: { name: 'HL-Дрон 1', serial: 'M3T-4821', windMax: 12, endurance: 40 } },
    { id: 'home', kind: 'home', data: { name: 'Өвөлжөөний бааз', lat: HOME[0], lng: HOME[1] } },
    { id: 'area', kind: 'area', data: { name: 'Хаваржааны бэлчээр', pts: POLY.map(([x, y]) => ll(x, y)) } },
    { id: 'p_well1', kind: 'place', data: { type: 'well', name: 'Их худаг', ...(([lat, lng]) => ({ lat, lng }))(ll(-538, -290)) } },
    { id: 'p_camp1', kind: 'place', data: { type: 'camp', name: 'Хот айл', ...(([lat, lng]) => ({ lat, lng }))(ll(-20, 60)) } },
    { id: 's_count', kind: 'sched', data: { name: 'Өглөө бүр сүрэг тоолох', mission: 'count', days: [1, 2, 3, 4, 5, 6, 0], time: '08:30', alt: 60, on: true } },
    { id: 's_fence', kind: 'sched', data: { name: 'Хашаа шалгах', mission: 'fence', days: [1, 4], time: '10:00', alt: 50, on: true } },
    { id: 's_past', kind: 'sched', data: { name: 'Бэлчээр үнэлэх', mission: 'pasture', days: [6], time: '11:00', alt: 90, on: false } },
  ];

  /* flights over the last 30 days: the 08:30 count most days, fence checks Mon/Thu, a few searches and pasture surveys */
  const logs = [], flights = [];
  const at = (d, h, m) => { const t = new Date(now - d * DAY); t.setHours(h, m, 0, 0); return t.getTime(); };
  for (let d = 29; d >= 0; d--) {
    const day = new Date(now - d * DAY).getDay();
    const windy = R() < 0.12;
    const t1 = at(d, 8, 30 + Math.floor(R() * 4));
    if (t1 < now - 30 * 60e3) {
      if (windy) logs.push({ kind: 'flight', item: D, ts: t1, by: null, data: { mission: 'count', dist: 0, dur: 0, alt: 60, result: 'Салхи хүчтэй тул хойшлуулсан' } });
      else {
        const counts = { ...HEADS }, finds = [];
        if (R() < 0.3) { const k = R() < 0.6 ? 'sheep' : 'goat', miss = 1 + Math.floor(R() * 3); counts[k] -= miss;
          finds.push({ l: 'warn', x: `${miss} толгой илрээгүй`, sub: '«Мал хайх» даалгавар өгөхийг зөвлөж байна' }); }
        const seen = Object.values(counts).reduce((a, n) => a + n, 0), reg = Object.values(HEADS).reduce((a, n) => a + n, 0);
        flights.push([t1, 'count', 60]);
        logs.push({ kind: 'flight', item: D, ts: t1 + 16 * 60e3, by: null, data: { mission: 'count', alt: 60, dist: 9000 + Math.round(R() * 900), dur: 15 + Math.round(R() * 3), result: `${seen} / ${reg} толгой`, counts, finds } });
      }
    }
    if ((day === 1 || day === 4) && !windy) {
      const t2 = at(d, 10, 0);
      if (t2 < now - 30 * 60e3) {
        const bad = R() < 0.25; flights.push([t2, 'fence', 50]);
        logs.push({ kind: 'flight', item: D, ts: t2 + 8 * 60e3, by: null, data: { mission: 'fence', alt: 50, dist: 5700, dur: 8,
          result: bad ? 'Шон хазайсан' : 'Гэмтэлгүй',
          finds: bad ? [{ l: 'warn', x: 'Баруун хойд буланд шон хазайсан', sub: 'Зураг авлаа', ...(([lat, lng]) => ({ lat, lng }))(ll(-1150, -560)) }] : [{ l: 'ok', x: 'Хашаа бүтэн, гэмтэл илрээгүй', sub: '5.7 км шалгав' }] } });
      }
    }
  }
  /* a lost goat search, started from the page by the owner (command → flight) */
  const ts3 = at(5, 17, 40);
  logs.push({ kind: 'command', item: D, ts: ts3, by: 'Бат', data: { action: 'start', mission: 'search', alt: 50, km: 2.4, min: 6, at: ll(-500, -980) } });
  logs.push({ kind: 'flight', item: D, ts: ts3 + 9 * 60e3, by: null, data: { mission: 'search', alt: 50, dist: 2400, dur: 7, result: 'Я-1187 олдлоо',
    finds: [{ l: 'warn', x: 'Я-1187 олдлоо', sub: 'Хойд хилээс 190 м гадна, бэлчиж байна', ...(([lat, lng]) => ({ lat, lng }))(ll(-480, -950)) }] } });
  flights.push([ts3 + 60e3, 'search', 50]);
  /* pasture survey 3 days ago with a coarse 80 m grass-density grid */
  const ts4 = at(3, 11, 0), cells = [];
  for (let x = -1150; x < 160; x += 80) for (let y = -770; y < 180; y += 80) {
    if (!inPoly(x + 40, y + 40)) continue;
    const v = 0.5 + 0.45 * Math.sin((x + 1228) / 260 + 1) * Math.cos((y + 850) / 300) + (R() - 0.5) * 0.1;
    cells.push([...ll(x + 40, y + 40), +Math.max(0, Math.min(1, v)).toFixed(2)]);
  }
  logs.push({ kind: 'command', item: D, ts: ts4 - 60e3, by: 'Бат', data: { action: 'start', mission: 'pasture', alt: 90, km: 11.2, min: 17 } });
  logs.push({ kind: 'flight', item: D, ts: ts4 + 18 * 60e3, by: null, data: { mission: 'pasture', alt: 90, dist: 11200, dur: 18, result: 'Зураглал бэлэн', cell: 80, cells,
    finds: [{ l: 'info', x: 'Бэлчээрийн зураглал бэлэн', sub: 'Баруун хойд хэсэг их идэгдсэн. Сүргийг зүүн тийш шилжүүлэхийг зөвлөж байна' }] } });
  flights.push([ts4, 'pasture', 90]);
  logs.sort((a, b) => b.ts - a.ts);

  /* sensors: last 7 days at 5 minutes; flying during the flight windows above */
  const STEP = 300_000, t0 = Math.floor((now - 7 * DAY) / STEP) * STEP + STEP;
  const S = { batt: [], lat: [], lng: [], alt: [], speed: [], dist: [], sats: [], state: [], wind: [] };
  let batt = 100;
  for (let t = t0; t <= now; t += STEP) {
    const f = flights.find(([s, , ]) => t >= s && t < s + 18 * 60e3);
    let x = 0, y = 0, st = 0, alt = 0, sp = 0, dist = 0;
    if (f) {
      const k = (t - f[0]) / (18 * 60e3), a = k * Math.PI * 2;
      x = -500 + Math.cos(a) * 520 ; y = -300 + Math.sin(a) * 380; // loop over the pasture
      if (k < 0.05 || k > 0.92) { x = 0; y = 0; }
      st = k > 0.85 ? 2 : 1; alt = f[2]; sp = 12; dist = Math.round(k * 9000); batt = Math.max(20, batt - 9);
    } else { batt = Math.min(100, batt + 4); st = batt < 100 ? 3 : 0; }
    const [lat, lng] = ll(x + (R() - 0.5) * 2, y + (R() - 0.5) * 2);
    const hr = new Date(t).getHours();
    S.batt.push([t, Math.round(batt)]); S.lat.push([t, lat]); S.lng.push([t, lng]); S.alt.push([t, alt]); S.speed.push([t, sp]);
    S.dist.push([t, dist]); S.sats.push([t, 15 + Math.floor(R() * 6)]); S.state.push([t, st]);
    S.wind.push([t, +Math.max(0, 3 + 4 * Math.sin((hr - 9) / 24 * Math.PI * 2) + (R() - 0.5) * 3).toFixed(1)]);
  }
  const sensors = Object.entries(S).map(([m, points]) => ({ key: m === 'wind' ? 'drone.wind' : `drone.${m}:${D}`, points }));
  return { items, logs, sensors };
}
