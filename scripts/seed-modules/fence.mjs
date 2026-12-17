/* Test data for the fence module ("Цахилгаан хашаа") of the demo farm Bat-farm (Bayankhongor, December).
 * items:   energizer e1 · line ×4 (south, east, north = one chain from the energizer; round calf pen on poly wire) · place ×4
 * logs:    fault / fault_clear (gateway), ack, repair, switch, settings, command (farmer)
 * sensors: fence.out|batt|batt_pct|solar|ground|power|pulse|joule:e1, fence.kv:<line>-<n> — 7 days, 5-minute steps */
export function seed({ now, R }) {
  const STEP = 300_000, N = 2016, start = now - (N - 1) * STEP;
  // drawn geometry: metres east (x) / south (y) of 45.43 N, 100.58 E → lat/lng
  const LAT0 = 45.43, LNG0 = 100.58, MLAT = 111320, MLNG = 111320 * Math.cos((LAT0 * Math.PI) / 180);
  const ll = ([x, y]) => [+(LAT0 - y / MLAT).toFixed(6), +(LNG0 + x / MLNG).toFixed(6)];
  const circle = (cx, cy, r, n) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  const len = (p, closed) => { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (closed) L += Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]); return L; };
  const lines = [
    { id: 'l-south', name: 'Урд хашаа', parent: null, closed: false, wire: 'steel', wires: 4, spacing: 12, nmon: 2, installed: '2024-05-18', base: 8.3, drop: 0.25, pts: [[205, 1012], [520, 1030], [860, 1022], [1350, 1040]] },
    { id: 'l-east', name: 'Зүүн хашаа', parent: 'l-south', closed: false, wire: 'steel', wires: 4, spacing: 12, nmon: 2, installed: '2024-05-20', base: 7.9, drop: 0.25, pts: [[1350, 1040], [1372, 700], [1365, 380], [1392, 92]] },
    { id: 'l-north', name: 'Хойд хашаа', parent: 'l-east', closed: false, wire: 'steel', wires: 4, spacing: 12, nmon: 3, installed: '2024-05-24', base: 7.5, drop: 0.2, pts: [[1392, 92], [1000, 70], [560, 96], [95, 80]] },
    { id: 'l-calf', name: 'Тугалын дугуй хашаа', parent: null, closed: true, wire: 'poly', wires: 3, spacing: 5, nmon: 1, installed: '2025-06-02', base: 6.9, drop: 0, pts: circle(330, 1188, 26, 16) },
  ];
  const t0 = Date.parse('2026-01-01');
  const items = [
    { id: 'e1', kind: 'energizer', data: { name: 'Тэжээгч Т-1', note: 'нарны, 12 V, нэг гаралттай', ...(([lat, lng]) => ({ lat, lng }))(ll([176, 1046])), power: 80 } },
    ...lines.map((l, i) => ({ id: l.id, kind: 'line', data: {
      name: l.name, parent: l.parent, closed: l.closed, wire: l.wire, wires: l.wires, spacing: l.spacing, nmon: l.nmon, installed: l.installed,
      warn: l.wire === 'poly' ? 4 : 5, danger: l.wire === 'poly' ? 2.5 : 3, on: true, created: t0 + i * 1000, posts: l.pts.map(ll) } })),
    ...[['pl-camp', 'Өвөлжөө', 'camp', [96, 1020]], ['pl-pen', 'Хонины хашаа', 'pen', [38, 1118]], ['pl-well', 'Худаг', 'well', [470, 1150]], ['pl-hay', 'Өвсний хашаа', 'hay', [610, 1170]]]
      .map(([id, name, type, p]) => { const [lat, lng] = ll(p); return { id, kind: 'place', data: { name, type, lat, lng } }; }),
  ];

  // events: north line shorted to ground by frost/snow 11 h ago for ~4 h; south wire broke 6 days ago (repaired in 5 h)
  const H = 3600_000, north = lines[2], south = lines[0];
  const shortA = now - 11.3 * H, shortB = now - 7.1 * H, brkA = now - 6 * 24 * H - 3 * H, brkB = brkA + 5 * H;
  const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
  const logs = [
    { kind: 'fault', item: 'l-north', ts: shortA, data: { type: 'short', at: Math.round(len(north.pts) * 0.55) }, by: null },
    { kind: 'ack', item: 'l-north', ts: shortA + 25 * 60_000, data: {}, by: 'Бат' },
    { kind: 'fault_clear', item: 'l-north', ts: shortB, data: { kv: 7.2 }, by: null },
    { kind: 'fault', item: 'l-south', ts: brkA, data: { type: 'break', at: Math.round(len(south.pts) * 0.62) }, by: null },
    { kind: 'ack', item: 'l-south', ts: brkA + 15 * 60_000, data: {}, by: 'Бат' },
    { kind: 'repair', item: 'l-south', ts: brkB, data: { note: 'Утсыг залгаж, шонг сольсон' }, by: 'Бат' },
    { kind: 'switch', item: 'l-calf', ts: now - 4 * 24 * H, data: { on: false }, by: 'Бат' },
    { kind: 'switch', item: 'l-calf', ts: now - 4 * 24 * H + 2 * H, data: { on: true }, by: 'Бат' },
    { kind: 'settings', item: 'l-calf', ts: now - 9 * 24 * H, data: { warn: 4, danger: 2.5 }, by: 'Бат' },
    { kind: 'command', item: 'e1', ts: now - 18 * 60_000, data: { action: 'power', value: 80 }, by: 'Бат' },
    { kind: 'command', item: 'e1', ts: now - 2 * 24 * H, data: { action: 'power', value: 70 }, by: 'Бат' },
  ];

  // sensors
  const ser = {};
  const push = (k, ts, v) => (ser[k] ??= []).push([ts, v]);
  let leak = 0;
  for (let i = 0; i < N; i++) {
    const ts = start + i * STEP, d = new Date(ts), h = d.getHours() + d.getMinutes() / 60;
    leak = Math.max(-0.3, Math.min(0.3, leak + (R() - 0.5) * 0.04));
    const night = h > 1 && h < 8 ? 0.5 * Math.sin(((h - 1) / 7) * Math.PI) : 0; // frost lowers the voltage before dawn
    const pw = ts < now - 2 * 24 * H ? 80 : ts < now - 18 * 60_000 ? 70 : 80;
    const short = ts >= shortA && ts < shortB, brk = ts >= brkA && ts < brkB;
    const k = (6 + 4 * pw / 100) / 9.2;
    const out = short ? 4.9 + (R() - 0.5) * 0.3 : (8.9 - night * 0.6 + leak) * k + (R() - 0.5) * 0.1;
    push('fence.out:e1', ts, r1(out));
    push('fence.power:e1', ts, pw);
    // battery: solar charges 10:00–17:00 (December), slow discharge at night
    const sun = h > 9.5 && h < 17 ? Math.sin(((h - 9.5) / 7.5) * Math.PI) : 0;
    push('fence.solar:e1', ts, Math.round(Math.max(0, sun * 68 + (R() - 0.5) * 4)));
    const batt = 12.35 + sun * 0.75 - (h < 9.5 ? (h + 7) / 16.5 * 0.25 : 0) + (R() - 0.5) * 0.03;
    push('fence.batt:e1', ts, r2(batt));
    push('fence.batt_pct:e1', ts, Math.round(Math.max(40, Math.min(100, (batt - 11.4) / 1.6 * 100))));
    push('fence.ground:e1', ts, r2(0.12 + (short ? 0.5 : 0) + (R() - 0.5) * 0.03));
    if (i % 12 === 0) { push('fence.pulse:e1', ts, 1.2); push('fence.joule:e1', ts, r1(2.5 * pw / 100)); }
    // monitors along the chain: each further point a bit lower; north collapses during the short, east/north lose power during the break
    for (const l of lines) for (let m = 1; m <= l.nmon; m++) {
      let v = (l.base - night * 0.7 + leak - l.drop * (m - 1)) * k + (R() - 0.5) * 0.12;
      if (short) v = l.id === 'l-north' ? 1.6 + (R() - 0.5) * 0.3 : l.id === 'l-calf' ? v * 0.6 : v * 0.58;
      if (brk && l.id !== 'l-calf' && !(l.id === 'l-south' && m === 1)) v = 0;
      push(`fence.kv:${l.id}-${m}`, ts, r1(Math.max(0, v)));
    }
  }
  const sensors = Object.entries(ser).map(([key, points]) => ({ key, points }));
  return { items, logs, sensors };
}
