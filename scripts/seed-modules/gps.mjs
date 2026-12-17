/* Test data for the GPS module (owner's demo farm "Bat-farm", Bayankhongor, around 45.43 N 100.58 E).
 * Store data: items area (pasture boundary = geofence), place (camp, well, gate), collar (registered collars),
 * note (map notes), config 'cfg' (report interval); logs command (interval sent to the collars).
 * Collar positions are not module-store data: the gateway reports them through POST /api/ingest { gps }
 * (collars are created on first report; ingest keeps only the last 48 h, the page shows the last 24 h).
 * They are returned here as `ingest` so the seeder can post them with a device token. */
export function seed({ now, R }) {
  const M = 60_000, H = 60 * M;
  const LAT0 = 45.43, LNG0 = 100.58, MLAT = 111320, MLNG = 111320 * Math.cos(LAT0 * Math.PI / 180);
  // metres (x east, y south) → [lat, lng]
  const LL = ([x, y]) => [+(LAT0 - y / MLAT).toFixed(6), +(LNG0 + x / MLNG).toFixed(6)];

  // pasture boundary (about 1.3 × 1 km, west side follows the river bank)
  const AREA = [[95, 80], [560, 96], [1000, 70], [1392, 92], [1365, 380], [1372, 700], [1350, 1040], [860, 1022], [520, 1030], [205, 1012], [150, 760], [118, 420]];
  const CAMP = [1228, 928], WELL = [690, 560], GATE = [1080, 1031];
  const items = [
    { id: 'aPasture', kind: 'area', data: { name: 'Өвөлжөөний бэлчээр', pts: AREA.map(LL) } },
    { id: 'pCamp', kind: 'place', data: { name: 'Өвөлжөө', ic: 'camp', ...ll(CAMP) } },
    { id: 'pWell', kind: 'place', data: { name: 'Худаг', ic: 'well', ...ll(WELL) } },
    { id: 'pGate', kind: 'place', data: { name: 'Гол хаалга', ic: 'gate', ...ll(GATE) } },
    { id: 'n1', kind: 'note', data: { ...ll([1380, 520]), text: 'Зүүн хашааны шон эвдэрсэн', t: now - 3 * 24 * H } },
    { id: 'n2', kind: 'note', data: { ...ll([300, 640]), text: 'Хортой өвстэй хэсэг', t: now - 9 * 24 * H } },
    { id: 'cfg', kind: 'config', data: { interval: 5 } },
  ];
  function ll(p) { const [lat, lng] = LL(p); return { lat, lng }; }

  // herds: day pasture centre, night place (sheep and cattle come back to the camp; horses roam)
  const HERDS = {
    sheep: { day: [520, 360], night: CAMP, spread: 48, tag: 'ХН' },
    cattle: { day: [380, 780], night: [1090, 840], spread: 70, tag: 'ҮХ' },
    horse: { day: [1120, 330], night: [1000, 560], spread: 80, free: true, tag: 'АД' },
    horse2: { day: [760, 210], night: [640, 640], spread: 80, free: true, tag: 'АД' },
  };
  const plan = [['sheep', 8], ['cattle', 4], ['horse', 3], ['horse2', 3]];
  const collars = [];
  let n = 0;
  for (const [herd, cnt] of plan) for (let k = 0; k < cnt; k++) {
    n++;
    collars.push({ herd, serial: 'GL-' + String(204100 + n * 37), tag: `${HERDS[herd].tag}-${String(100 + Math.floor(R() * 900)).padStart(4, '0')}`,
      a0: R() * Math.PI * 2, r: 0.35 + R() * 0.75, w: 0.6 + R() * 0.8, battery: 40 + Math.floor(R() * 58) });
  }
  // stories: one cow left the pasture over the north fence 3 h ago and is still out; one horse collar went silent 2 h ago;
  // one sheep collar's battery is nearly flat; one newly registered collar has not reported yet
  const out = collars.find((c) => c.herd === 'cattle'), lost = collars.find((c) => c.herd === 'horse');
  collars.filter((c) => c.herd === 'sheep')[3].battery = 9;
  const waiting = { herd: 'cattle', serial: 'GL-204999', tag: 'ҮХ-0815' };

  const dayF = (m) => (m < 450 || m > 1170 ? 0 : m < 600 ? (m - 450) / 150 : m > 1020 ? 1 - (m - 1020) / 150 : 1);
  const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  function pos(c, ts) {
    const h = HERDS[c.herd], t = ts / M, m = (((t + 8 * 60) % 1440) + 1440) % 1440; // farm local time (UTC+8)
    const f = ease(dayF(m)), g = h.free ? f * 0.7 + 0.3 : f;
    const dc = [h.day[0] + Math.cos(t / 97) * 90, h.day[1] + Math.sin(t / 131) * 70];
    const night = h.free ? [h.night[0] + Math.cos(t / 150) * 60, h.night[1] + Math.sin(t / 170) * 50] : h.night;
    const cx = night[0] + (dc[0] - night[0]) * g, cy = night[1] + (dc[1] - night[1]) * g;
    const sp = h.spread * (h.free ? 1 : 0.25 + 0.75 * f), ang = c.a0 + t / (260 * c.w);
    return [cx + Math.cos(ang) * sp * c.r + Math.sin(t / 23 * c.w + c.a0) * 6, cy + Math.sin(ang) * sp * c.r * 0.8 + Math.cos(t / 29 * c.w + c.a0) * 6];
  }
  const OUT = [640, -260], outAt = now - 3 * H;
  const STEP = 5 * M, start = Math.ceil((now - 24 * H) / STEP) * STEP;
  const gps = collars.map((c) => {
    const fixes = [];
    for (let ts = start; ts <= now; ts += STEP) {
      if (c === lost && ts > now - 2 * H) break;
      let p = pos(c, ts);
      if (c === out && ts >= outAt) { const k = ease(Math.min(1, (ts - outAt) / (40 * M))), s = pos(c, outAt);
        p = [s[0] + (OUT[0] - s[0]) * k + Math.sin(ts / 7e5) * 25, s[1] + (OUT[1] - s[1]) * k + Math.cos(ts / 9e5) * 20]; }
      const j = () => (R() - 0.5) * 6; // GPS noise, metres
      const [lat, lng] = LL([p[0] + j(), p[1] + j()]);
      fixes.push({ ts, lat, lng });
    }
    return { serial: c.serial, herd: c.herd, battery: c.battery, fixes };
  });
  for (const c of [...collars, waiting]) items.push({ id: 'c' + c.serial.replace(/\D/g, ''), kind: 'collar', data: { serial: c.serial, herd: c.herd, tag: c.tag } });

  const logs = [{ kind: 'command', item: null, ts: now - 6 * 24 * H, data: { action: 'interval', minutes: 5 }, by: 'Бат' }];
  return { items, logs, sensors: [], ingest: { gps } };
}
