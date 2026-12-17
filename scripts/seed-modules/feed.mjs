/* Test data for the feed module ("Өвс тэжээл") of the demo farm Bat-farm (~120 sheep, 50 goats, 20 cattle, 20 horses).
   items: feed types (kind 'feed'); logs: deliveries ('delivery'), hand-recorded feedings ('feeding') and scale weighings ('weigh').
   Weighings name registry ear tags (ХН-0001…, ЯМ-0001…, ҮХ-0001…), as registered by scripts/seed-herd.mjs. */
export function seed({ now, R }) {
  const DAY = 864e5, pad = (n) => String(n).padStart(2, '0');
  const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const noon = (k) => { const d = new Date(now - k * DAY); d.setHours(12, 0, 0, 0); return Math.min(d.getTime(), now - 60_000); };
  const day = (k) => ymd(now - k * DAY);
  const by = 'Бат';

  const items = [
    { id: 'fhay', kind: 'feed', data: { name: 'Өвс', unit: 'боодол', total: 520, daily: 15, start: day(24), used0: 0, cut: day(24) } },
    { id: 'fbran', kind: 'feed', data: { name: 'Хивэг', unit: 'кг', total: 1500, daily: 0, start: day(20), used0: 0, cut: day(20) } },
    { id: 'fconc', kind: 'feed', data: { name: 'Баяжмал тэжээл', unit: 'шуудай', total: 30, daily: 0, start: day(18), used0: 0, cut: day(18) } },
    { id: 'fsalt', kind: 'feed', data: { name: 'Давс', unit: 'кг', total: 200, daily: 2, start: day(28), used0: 0, cut: day(28) } },
  ];
  const logs = [];
  // deliveries (purchases) after the start
  logs.push({ kind: 'delivery', item: 'fhay', ts: noon(10), data: { d: day(10), a: 50 }, by });
  logs.push({ kind: 'delivery', item: 'fconc', ts: noon(6), data: { d: day(6), a: 10 }, by });
  // bran given by hand most days, concentrate every second or third day
  for (let k = 20; k >= 0; k--) {
    if (k > 0 && R() < 0.15) continue;
    logs.push({ kind: 'feeding', item: 'fbran', ts: noon(k), data: { d: day(k), a: 35 + Math.round(R() * 15) }, by });
  }
  for (let k = 18; k >= 1; k -= 2 + Math.floor(R() * 2)) logs.push({ kind: 'feeding', item: 'fconc', ts: noon(k), data: { d: day(k), a: 1 + Math.floor(R() * 2) }, by });
  // one stormy day the herd got extra hay instead of the fixed amount
  logs.push({ kind: 'feeding', item: 'fhay', ts: noon(3), data: { d: day(3), a: 22 }, by });

  // weekly weighings on the scale at the gate (by: null = device event), 5 sessions in the last 4 weeks
  const gauss = () => { let s = 0; for (let k = 0; k < 6; k++) s += R(); return (s - 3) / 1.2; };
  const herd = [];
  for (let i = 1; i <= 40; i++) herd.push({ tag: 'ХН-' + pad(0) + pad(i), sp: 'sheep', w: 44 + gauss() * 5, g: 0.35 + R() * 0.3 });
  for (let i = 1; i <= 15; i++) herd.push({ tag: 'ЯМ-' + pad(0) + pad(i), sp: 'goat', w: 34 + gauss() * 4, g: 0.25 + R() * 0.25 });
  for (let i = 1; i <= 6; i++) herd.push({ tag: 'ҮХ-' + pad(0) + pad(i), sp: 'cattle', w: 340 + gauss() * 35, g: 2 + R() * 2 });
  // three animals losing weight over the last two weeks
  const losing = new Set(['ХН-0007', 'ХН-0023', 'ЯМ-0004']);
  [28, 21, 14, 7, 0].forEach((k, s) => {
    const start = k === 0 ? Math.min(now - 2.5 * 3600_000, new Date(new Date(now).setHours(8, 30, 0, 0)).getTime()) : new Date(new Date(now - k * DAY).setHours(8, 30, 0, 0)).getTime();
    const end = k === 0 ? now - 60_000 : start + 3 * 3600_000;
    herd.forEach((a, j) => {
      if (k === 0 && j % 3 === 2) return; // not everyone today yet
      let w = a.w + a.g * s + gauss() * (a.sp === 'cattle' ? 3 : 0.5);
      if (losing.has(a.tag) && s >= 3) w = a.w + a.g * 2 - (s - 2) * (a.sp === 'cattle' ? 15 : a.sp === 'goat' ? 2.2 : 3);
      const ts = Math.round(start + (end - start) * (j + R() * 0.5) / herd.length);
      logs.push({ kind: 'weigh', item: null, ts, data: { tag: a.tag, kg: Math.round(w * 10) / 10 }, by: null });
    });
  });
  return { items, logs, sensors: [] };
}
