/* Test data for the gate module (owner's demo farm "Bat-farm": ~120 sheep, 50 goats, 20 cattle, 20 horses, Bayankhongor).
 * items  gate      {name, type single|double|slide, width m, a, b (zones), loc, rfid, sensor, motor, alertMin, night, obst, installed, lat, lng}
 * logs   state     device: gate reached a position {pos 0..1, by app|manual|auto}
 *        pass      device: animals went through {dir 'in' (side a → b) | 'out', count, eids?}  (no eids here: tags come from the real registry)
 *        command   app: open/close request {pos}
 *        obstacle  device: closing stopped, animal in the way {}
 *        setup     app: gate added / changed / removed {text}
 * sensors gate.open:<id> (0 closed … 1 open, 5-minute), gate.battery:<id> (%) */
export function seed({ now, R }) {
  const M = 60_000, H = 60 * M, D = 24 * H, STEP = 5 * M;
  const start = now - 7 * D;
  const day0 = new Date(now); day0.setHours(0, 0, 0, 0);
  const at = (dayOff, h, m) => day0.getTime() - dayOff * D + (h * 60 + m) * M;
  const installed = (y, mo, d) => new Date(y, mo - 1, d).getTime();

  const items = [
    { id: 'gMain', kind: 'gate', data: { name: 'Бэлчээрийн гол хаалга', type: 'double', width: 1.6, a: 'camp', b: 'pasture', loc: 'S', rfid: true, sensor: true, motor: true,
      alertMin: 30, night: true, obst: true, installed: installed(2024, 5, 26), lat: 45.4312, lng: 100.5794 } },
    { id: 'gSheep', kind: 'gate', data: { name: 'Хонины хашааны хаалга', type: 'single', width: 1.0, a: 'camp', b: 'sheep', loc: 'SP', rfid: true, sensor: true, motor: true,
      alertMin: 20, night: true, obst: true, installed: installed(2024, 9, 3), lat: 45.4306, lng: 100.5788 } },
    { id: 'gCalf', kind: 'gate', data: { name: 'Тугалын хашааны хаалга', type: 'single', width: 1.2, a: 'camp', b: 'calf', loc: 'P', rfid: false, sensor: true, motor: false,
      alertMin: 20, night: true, obst: false, installed: installed(2025, 6, 2), lat: 45.4302, lng: 100.5801 } },
  ];

  // open periods per gate: [from, to, by]
  const open = { gMain: [], gSheep: [], gCalf: [] };
  const logs = [];
  const small = 170; // sheep + goats go out through the pen gate and the main gate
  for (let d = 7; d >= 0; d--) {
    const j = () => Math.floor(R() * 12) - 6;
    // morning: pen gate, then the main gate out to pasture
    const sO = at(d, 7, 45 + j()), mO = at(d, 8, 0 + j());
    open.gSheep.push([sO, sO + (14 + R() * 6) * M, 'app']);
    open.gMain.push([mO, mO + (20 + R() * 8) * M, 'app']);
    // evening: back from pasture, into the pen
    const mI = at(d, 18, 30 + j()), sI = mI + 22 * M;
    open.gMain.push([mI, mI + (24 + R() * 8) * M, 'app']);
    open.gSheep.push([sI, sI + (15 + R() * 5) * M, 'app']);
    // calf pen: opened by hand once or twice a day for milking
    const c1 = at(d, 9, 10 + j());
    open.gCalf.push([c1, c1 + (8 + R() * 10) * M, 'manual']);
    if (R() < 0.6) { const c2 = at(d, 17, 40 + j()); open.gCalf.push([c2, c2 + (6 + R() * 8) * M, 'manual']); }
    // passages: the gateway reports a batch every couple of minutes while the herd goes through
    const batches = (gate, t0, dir, total) => {
      let left = total, t = t0 + 3 * M;
      while (left > 0) { const n = Math.min(left, 25 + Math.floor(R() * 30)); left -= n; logs.push({ kind: 'pass', item: gate, ts: t, data: { dir, count: n }, by: null }); t += (2 + R() * 2) * M; }
    };
    const outToday = small - Math.floor(R() * 3);
    batches('gSheep', sO, 'out', outToday);
    batches('gMain', mO, 'in', outToday + 40); // cattle and horses go out too
    batches('gMain', mI, 'out', outToday + 38);
    batches('gSheep', sI, 'in', outToday);
  }
  // one obstacle stop two days ago in the evening
  const ob = open.gMain.find(([a]) => a > at(2, 17, 0) && a < at(2, 20, 0));
  if (ob) { logs.push({ kind: 'obstacle', item: 'gMain', ts: ob[1] - 2 * M, data: {}, by: null }); ob[1] += 4 * M; }

  // keep only what has already happened
  for (const k of Object.keys(open)) open[k] = open[k].filter(([a]) => a < now - STEP); // a period may still be open now
  const logsDone = logs.filter((l) => l.ts < now);

  for (const [gate, list] of Object.entries(open)) {
    for (const [a, b, by] of list) {
      if (by === 'app') logsDone.push({ kind: 'command', item: gate, ts: a - 40_000, data: { pos: 1 }, by: 'Бат' });
      logsDone.push({ kind: 'state', item: gate, ts: a, data: { pos: 1, by }, by: null });
      if (b >= now) continue;
      if (by === 'app') logsDone.push({ kind: 'command', item: gate, ts: b - 40_000, data: { pos: 0 }, by: 'Бат' });
      logsDone.push({ kind: 'state', item: gate, ts: b, data: { pos: 0, by }, by: null });
    }
  }
  logsDone.push({ kind: 'setup', item: 'gCalf', ts: at(6, 11, 20), data: { text: 'Тугалын хашааны хаалга шинэчлэгдлээ' }, by: 'Бат' });
  logsDone.forEach((l) => { l.ts = Math.round(l.ts); });
  logsDone.sort((p, q) => p.ts - q.ts);

  // sensors: 5-minute buckets, 7 days, ending at now
  const sensors = [];
  const t0 = Math.ceil(start / STEP) * STEP;
  for (const [gate, list] of Object.entries(open)) {
    const pts = [];
    for (let t = t0; t <= now; t += STEP) pts.push([t, list.some(([a, b]) => t + STEP > a && t <= b) ? 1 : 0]);
    sensors.push({ key: 'gate.open:' + gate, points: pts.slice(-2016) });
  }
  const batt = { gMain: 91, gSheep: 84, gCalf: 77 };
  for (const [gate, b0] of Object.entries(batt)) {
    const pts = [];
    for (let t = Math.ceil(start / (30 * M)) * 30 * M; t <= now; t += 30 * M) {
      const h = new Date(t).getHours() + new Date(t).getMinutes() / 60;
      const sun = h > 9 && h < 17 ? Math.sin(((h - 9) / 8) * Math.PI) * 4 : 0; // solar panel tops it up at midday
      pts.push([t, Math.round((b0 - ((t - start) / D) * 0.6 + sun + (R() - 0.5)) * 10) / 10]);
    }
    sensors.push({ key: 'gate.battery:' + gate, points: pts });
  }
  return { items, logs: logsDone, sensors };
}
