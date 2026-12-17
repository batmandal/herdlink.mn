/* Water module test data for the demo farm "Bat-farm" (Bayankhongor, ~120 sheep, 50 goats, 20 cattle, 20 horses).
   Two water points: the winter well station KH-01 (tank + heated trough, full sensor set) and the summer well KH-02
   (tank + trough, level and pump only). 7 days of 5-minute sensor values from a small process model, 30 days of journal. */
export function seed({ now, R }) {
  const STEP = 5 * 60_000, DAYS = 7, MIN = 60_000;
  const P1 = 'w_kh01', P2 = 'w_kh02';
  const items = [
    { id: P1, kind: 'point', data: { name: 'Өвөлжөөний худаг', code: 'KH-01', rtu: 'RTU-01', fw: '1.4.2', tankCap: 5000, troughCap: 400, pumpRate: 30, heater: true,
      sp: { troughStart: 60, troughStop: 92, pumpStart: 30, pumpStop: 95, heaterSp: 4 }, lim: { tankL: 25, tankLL: 10, troughL: 20 } } },
    { id: P2, kind: 'point', data: { name: 'Хаваржааны худаг', code: 'KH-02', rtu: 'RTU-02', tankCap: 3000, troughCap: 300, pumpRate: 22, heater: false,
      sp: { troughStart: 55, troughStop: 90, pumpStart: 25, pumpStop: 95, heaterSp: 4 }, lim: { tankL: 25, tankLL: 10, troughL: 20 } } },
  ];
  const series = {}, put = (m, id, ts, v) => { (series[`water.${m}:${id}`] ??= []).push([ts, Math.round(v * 100) / 100]); };
  const logs = [];
  const herdProfile = (h) => { if (h < 6 || h >= 21.5) return 0.02; const g = (c, w) => Math.exp(-((h - c) ** 2) / (2 * w * w)); return Math.min(1, 0.12 + 0.88 * g(11.5, 1.7) + 0.75 * g(18, 1.2)); };

  /* one water point simulated minute by minute; every 5 minutes the averages are recorded like the gateway would send them */
  function run(id, o) {
    const s = { tank: o.tankCap * 0.62, trough: o.troughCap * 0.8, wt: 4.5, pump: false, fill: false, valve: 0, heater: false, total: o.total0, runH: o.runH0 };
    let acc = null;
    const start = Math.floor(now / STEP) * STEP - (DAYS * 288 - 1) * STEP; // 2016 buckets
    for (let t = start; t <= now; t += MIN) {
      const d = new Date(t), h = d.getHours() + d.getMinutes() / 60, day = Math.floor((t - start) / 864e5);
      const air = o.airMean + (day % 3 === 1 ? -4 : 0) + 7 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + (R() - 0.5) * 0.8;
      if (o.heater) { if (s.wt < 3) s.heater = true; else if (s.wt > 5) s.heater = false; }
      s.wt += ((air - s.wt) / 18 / 60 + (s.heater ? 2.5 / 60 : 0)) * (3000 / Math.max(600, s.tank));
      if (!o.heater) s.wt = Math.max(0.6, s.wt);
      const tp = (s.tank / o.tankCap) * 100, bp = (s.trough / o.troughCap) * 100;
      if (bp <= o.sp.troughStart) s.fill = true; if (bp >= o.sp.troughStop) s.fill = false;
      s.valve += Math.max(-5 * 60, Math.min(5 * 60, (s.fill ? 100 : 0) - s.valve));
      const wasPump = s.pump;
      if (tp <= o.sp.pumpStart) s.pump = true; if (tp >= o.sp.pumpStop) s.pump = false;
      if (wasPump !== s.pump) logs.push({ kind: s.pump ? 'pump_start' : 'pump_stop', item: id, ts: t, by: null,
        data: { level: Math.round(tp), msg: s.pump ? `Автомат дүүргэлт: P-101 асав, түвшин ${Math.round(tp)}%` : `Автомат дүүргэлт: P-101 зогсов, түвшин ${Math.round(tp)}%` } });
      const flow = s.tank > 0 && bp < 99 ? o.maxFlow * (s.valve / 100) * Math.sqrt((0.6 + 2.5 * s.tank / o.tankCap) / 3.1) : 0;
      const vol = Math.max(0, Math.min(flow, s.tank, o.troughCap - s.trough));
      s.tank -= vol; s.trough += vol; s.total += vol;
      const draw = Math.min(o.peak * herdProfile(h) * (0.85 + R() * 0.3), s.trough);
      s.trough -= draw;
      if (s.pump) { s.tank = Math.min(o.tankCap, s.tank + o.pumpRate); s.runH += 1 / 60; }
      const bucket = Math.floor(t / STEP) * STEP;
      if (!acc || acc.b !== bucket) {
        if (acc) flush(acc);
        acc = { b: bucket, n: 0, tank: 0, trough: 0, wt: 0, air: 0, flow: 0, draw: 0, pump: 0, valve: 0, heater: 0 };
      }
      acc.n++; acc.tank += (s.tank / o.tankCap) * 100; acc.trough += (s.trough / o.troughCap) * 100; acc.wt += s.wt; acc.air += air;
      acc.flow += vol; acc.draw += draw; acc.pump += s.pump ? 1 : 0; acc.valve += s.valve; acc.heater += s.heater ? 1 : 0;
      acc.last = { ...s, valveCmd: s.fill ? 100 : 0 };
    }
    flush(acc);
    function flush(a) {
      const ts = Math.min(now, a.b + STEP - MIN), n = a.n, L = a.last;
      put('tank', id, ts, a.tank / n); put('trough', id, ts, a.trough / n); put('pump', id, ts, L.pump ? 1 : 0);
      if (!o.full) return;
      put('temp', id, ts, a.wt / n); put('air', id, ts, a.air / n); put('flow', id, ts, a.flow / n); put('draw', id, ts, a.draw / n);
      put('valve', id, ts, L.valve); put('valve_cmd', id, ts, L.valveCmd); put('heater', id, ts, L.heater ? 1 : 0);
      put('mode', id, ts, 1); put('pump_auto', id, ts, 1); put('heater_mode', id, ts, 1); put('float', id, ts, L.trough / o.troughCap > 0.99 ? 1 : 0);
      put('pump_a', id, ts, L.pump ? 4.1 + (R() - 0.5) * 0.2 : 0); put('run_h', id, ts, L.runH); put('total', id, ts, L.total);
      const hh = new Date(ts).getHours() + new Date(ts).getMinutes() / 60;
      put('rssi', id, ts, -67 + Math.round((R() - 0.5) * 6)); put('batt', id, ts, 12.4 + 0.9 * Math.max(0, Math.sin(((hh - 6) / 12) * Math.PI)) - (L.pump ? 0.25 : 0));
    }
  }
  // herd: ~170 small stock × 5 л + 40 large × 35 л ≈ 2 250 л/day at KH-01; KH-02 serves a smaller group (lambs, a few cows)
  run(P1, { tankCap: 5000, troughCap: 400, pumpRate: 30, maxFlow: 40, peak: 6.2, airMean: -14, heater: true, full: true, total0: 184520, runH0: 1284, sp: items[0].data.sp });
  run(P2, { tankCap: 3000, troughCap: 300, pumpRate: 22, maxFlow: 30, peak: 2.2, airMean: -14, heater: false, full: false, total0: 0, runH0: 0, sp: items[1].data.sp });

  // the farmer's journal: notes, water hauled by truck, commands, alarm acknowledgements (last 30 days)
  const D = 864e5, at = (daysAgo, h, m = 0) => { const d = new Date(now - daysAgo * D); d.setHours(h, m, 0, 0); return Math.min(d.getTime(), now - 10 * MIN); };
  logs.push(
    { kind: 'note', item: P1, ts: at(27, 10, 20), by: 'Бат', data: { text: 'Онгоцны мөс цэвэрлэж, хөвүүрийг шалгасан' } },
    { kind: 'refill', item: P2, ts: at(21, 14, 5), by: 'Бат', data: { liters: 2000, text: 'Худгийн насос засвартай байхад машинаар ус зөөсөн' } },
    { kind: 'setting', item: P1, ts: at(18, 9, 40), by: 'Бат', data: { label: 'Сав бага дохиоллын хязгаар: 25%' } },
    { kind: 'note', item: P1, ts: at(12, 16, 0), by: 'Бат', data: { text: 'Халаагчийн утсыг сольсон' } },
    { kind: 'command', item: P1, ts: at(9, 8, 15), by: 'Бат', data: { cmd: 'pump', value: true, label: 'Насос P-101 асаах (гараар)' } },
    { kind: 'command', item: P1, ts: at(9, 8, 52), by: 'Бат', data: { cmd: 'pumpAuto', value: true, label: 'Насосны автомат дүүргэлт асаасан' } },
    { kind: 'alarm', item: P1, ts: at(4, 6, 10), by: null, data: { p: 2, tag: 'TT-101', msg: 'Ус хөлдөх дөхсөн: 1.8 °C' } },
    { kind: 'ack', item: P1, ts: at(4, 6, 25), by: 'Бат', data: { alarm: 'FREEZE', label: 'Хүлээн авсан TT-101 · Ус хөлдөх дөхсөн: 1.8 °C' } },
    { kind: 'note', item: P2, ts: at(2, 11, 30), by: 'Бат', data: { text: 'Хаваржааны онгоцыг будсан' } },
    { kind: 'refill', item: P1, ts: at(1, 13, 0), by: 'Бат', data: { liters: 1500, text: 'Цасаар хайлуулж нэмсэн' } },
  );
  const sensors = Object.entries(series).map(([key, points]) => ({ key, points }));
  return { items, logs: logs.filter((l) => l.ts > now - 30 * D && l.ts <= now).sort((a, b) => a.ts - b.ts), sensors };
}
