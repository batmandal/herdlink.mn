/* Test data for the env module ("Хашааны орчин") of the demo farm Bat-farm (Bayankhongor, December).
 * items:   site (farm location for the weather forecast), barn ×4
 * logs:    check (storm-prep ticks), command (curtain / heater requests)
 * sensors: env.temp|hum|o2|bat:<barnId>, env.temp|hum|wind:out, env.curtain, env.heater, env.fan — 7 days, 5-minute steps */
export function seed({ now, R }) {
  const STEP = 300_000, N = 2016, start = now - (N - 1) * STEP;
  const barns = [
    { id: 'b-sheep', name: 'Хонины хашаа', kind: 'Хашаа', serial: 'EN-2041', off: 4, hum: 0, o2k: 0.25, bat: 76 },
    { id: 'b-cattle', name: 'Үхрийн саравч', kind: 'Саравч', serial: 'EN-2042', off: 8, hum: 4, o2k: 0.7, bat: 82 },
    { id: 'b-horse', name: 'Адууны хашаа', kind: 'Хашаа', serial: 'EN-2043', off: 3, hum: -2, o2k: 0.2, bat: 18 },
    { id: 'b-young', name: 'Төлийн байр', kind: 'Байр', serial: 'EN-2044', off: 15, hum: 7, o2k: 1.1, bat: 91, heat: true },
  ];
  const items = [
    { id: 'site', kind: 'site', data: { lat: 45.43, lng: 100.58 } },
    ...barns.map((b) => ({ id: b.id, kind: 'barn', data: { name: b.name, kind: b.kind, serial: b.serial, heat: !!b.heat } })),
  ];
  // a slow random walk for weather on top of the daily cycle (coldest ~6:00, warmest ~15:00)
  let drift = 0, wd = 0;
  const outT = [], outH = [], wind = [];
  for (let i = 0; i < N; i++) {
    const ts = start + i * STEP, h = new Date(ts).getHours() + new Date(ts).getMinutes() / 60;
    drift = Math.max(-6, Math.min(6, drift + (R() - 0.5) * 0.25));
    wd = Math.max(-3, Math.min(6, wd + (R() - 0.5) * 0.3));
    outT.push(-15 + 7 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + drift + (R() - 0.5) * 0.4);
    outH.push(Math.min(95, 66 - 10 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + (R() - 0.5) * 3));
    wind.push(Math.max(0, 4 + wd + (h > 11 && h < 18 ? 2 : 0) + (R() - 0.5) * 1.5));
  }
  const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
  const pts = (f) => outT.map((_, i) => [start + i * STEP, f(i)]);
  // the curtain of the cattle shed is down at night (17:00–09:00), heater on in the young-stock room
  const curtainDown = (i) => { const h = new Date(start + i * STEP).getHours(); return h >= 17 || h < 9; };
  const sensors = [
    { key: 'env.temp:out', points: pts((i) => r1(outT[i])) },
    { key: 'env.hum:out', points: pts((i) => Math.round(outH[i])) },
    { key: 'env.wind:out', points: pts((i) => r1(wind[i])) },
    { key: 'env.curtain', points: pts((i) => (curtainDown(i) ? 1 : 0)).filter((_, i) => i % 3 === 0 || i === N - 1) },
    { key: 'env.heater', points: pts(() => 1).filter((_, i) => i % 3 === 0 || i === N - 1) },
    { key: 'env.fan', points: pts((i) => (curtainDown(i) ? 1 : 0)).filter((_, i) => i % 3 === 0 || i === N - 1) },
  ];
  for (const b of barns) {
    const closed = (i) => b.kind !== 'Хашаа' && curtainDown(i);
    sensors.push(
      { key: `env.temp:${b.id}`, points: pts((i) => r1(outT[i] + b.off + (closed(i) ? 3 : 0) + (b.heat ? 2.5 : 0) + (R() - 0.5) * 0.6)) },
      { key: `env.hum:${b.id}`, points: pts((i) => Math.round(Math.min(97, outH[i] + b.hum + (closed(i) ? 5 : 0) + (R() - 0.5) * 2))) },
      { key: `env.o2:${b.id}`, points: pts((i) => r2(20.9 - b.o2k * (closed(i) ? 1.9 : 1) - R() * 0.12)) },
      // battery: reported hourly, slowly draining
      { key: `env.bat:${b.id}`, points: pts((i) => Math.round(b.bat + ((N - 1 - i) / N) * 3)).filter((_, i) => i % 12 === 0 || i === N - 1) },
    );
  }
  const day = 864e5, at = (d, hh, mm) => { const x = new Date(now - d * day); x.setHours(hh, mm, 0, 0); return Math.min(x.getTime(), now - 60_000); };
  const logs = [
    { kind: 'command', item: null, ts: at(6, 17, 5), data: { target: 'heater', on: true }, by: 'Бат' },
    { kind: 'command', item: null, ts: at(1, 9, 2), data: { target: 'curtain', on: false }, by: 'Бат' },
    { kind: 'command', item: null, ts: at(1, 17, 10), data: { target: 'curtain', on: true }, by: 'Бат' },
    { kind: 'check', item: null, ts: at(1, 11, 40), data: { i: 0, t: 'Малаа үдээс өмнө хашаалах' }, by: 'Бат' },
    { kind: 'check', item: null, ts: at(1, 17, 12), data: { i: 1, t: 'Саравчны хаалтыг буулгах' }, by: 'Бат' },
    { kind: 'check', item: null, ts: at(12, 10, 0), data: { i: 3, t: '2 хоногийн өвс саравчинд оруулах' }, by: 'Бат' },
  ];
  return { items, logs, sensors };
}
