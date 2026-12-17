/* Test data for the camera module (owner's demo farm "Bat-farm").
 * The cameras themselves and their detections are not module-store data: the gateway reports them through
 * POST /api/ingest { cameras, detections } (ingest keeps only the last 48 h, the page shows the last 24 h).
 * They are returned here as `ingest` so the seeder can post them with a device token.
 * Store data: items camsettings (id cam<N>), view, zone, prefs; logs ack (detection acknowledged), command (snapshot request). */
export function seed({ now, R }) {
  const H = 3600_000, M = 60_000;
  const cameras = [
    { id: 1, name: 'Хашаа', scene: 'pen', online: true },
    { id: 2, name: 'Баруун тал', scene: 'steppe', online: true },
    { id: 3, name: 'Худаг', scene: 'well', online: true },
    { id: 4, name: 'Гол хаалга', scene: 'gate', online: true },
    { id: 5, name: 'Өвөлжөөний зам', scene: 'road', online: true },
    { id: 6, name: 'Тэжээлийн агуулах', scene: 'barn', online: true },
    { id: 7, name: 'Хаваржааны хашаа', scene: 'pen', online: false },
  ];
  // detections over the last ~30 h (local farm routine: out to pasture in the morning, water at noon, back at dusk)
  const day0 = new Date(now); day0.setHours(0, 0, 0, 0);
  const at = (dayOff, h, m) => day0.getTime() - dayOff * 24 * H + (h * 60 + m) * M;
  const plan = [
    [1, 18, 35, 4, 'info', 'Мал хашаанд орлоо'], [1, 21, 10, 1, 'info', 'Хүн илэрлээ'], [1, 23, 48, 2, 'warn', 'Үл таних амьтан'],
    [0, 3, 12, 2, 'alarm', 'Чоно илэрлээ'], [0, 6, 42, 4, 'info', 'Хүн илэрлээ'], [0, 8, 10, 1, 'info', 'Мал хашаанаас гарлаа'],
    [0, 9, 5, 5, 'info', 'Машин илэрлээ'], [0, 11, 25, 3, 'info', 'Мал усалж байна'], [0, 13, 2, 6, 'info', 'Хүн илэрлээ'],
    [0, 14, 48, 1, 'warn', 'Төллөх шинжтэй хонь'], [0, 16, 20, 3, 'info', 'Мал усалж байна'], [0, 18, 40, 4, 'info', 'Мал хашаанд орлоо'],
    [0, 20, 15, 2, 'warn', 'Хүн илэрлээ (шөнө)'],
  ];
  const detections = plan.map(([d, h, m, camera, level, text]) => ({ camera, ts: at(d, h, m) + Math.floor(R() * 50) * 1000, level, text,
    confidence: level === 'info' ? 85 + Math.floor(R() * 13) : 78 + Math.floor(R() * 18) }))
    .filter((e) => e.ts <= now - 2 * M && e.ts > now - 47 * H);
  // the most recent alarm: a wolf on the west steppe a few minutes ago (left unacknowledged so the banner shows)
  detections.push({ camera: 2, ts: now - 6 * M, level: 'alarm', text: 'Чоно илэрлээ', confidence: 94 });

  const items = [
    { id: 'cam1', kind: 'camsettings', data: { label: 'Хашаа', place: 'Өвөлжөө', alert: 'warn', note: 'Хашааны баруун тулгуур дээр' } },
    { id: 'cam2', kind: 'camsettings', data: { label: 'Баруун тал', place: 'Өвөлжөө', alert: 'alarm', note: 'Нарны хавтантай, баруун тийш харсан' } },
    { id: 'cam4', kind: 'camsettings', data: { label: 'Гол хаалга', place: 'Өвөлжөө', alert: 'alarm', note: '' } },
    { id: 'cam7', kind: 'camsettings', data: { label: 'Хаваржааны хашаа', place: 'Хаваржаа', alert: 'off', note: 'Хавар хүртэл унтраалттай' } },
    { id: 'vOvol', kind: 'view', data: { name: 'Өвөлжөө', cams: [1, 2, 4, 5, 6], order: 1 } },
    { id: 'vUs', kind: 'view', data: { name: 'Ус ба хаалга', cams: [3, 4], order: 2 } },
    { id: 'zPen1', kind: 'zone', data: { cam: 1, name: 'Хашааны үүд', type: 'watch', r: [0.38, 0.52, 0.3, 0.4] } },
    { id: 'zSteppe1', kind: 'zone', data: { cam: 2, name: 'Баруун жалга', type: 'watch', r: [0.02, 0.45, 0.45, 0.5] } },
    { id: 'zSteppe2', kind: 'zone', data: { cam: 2, name: 'Зам', type: 'ignore', r: [0.6, 0.4, 0.38, 0.15] } },
    { id: 'zGate1', kind: 'zone', data: { cam: 4, name: 'Хаалганы гарц', type: 'watch', r: [0.33, 0.35, 0.36, 0.6] } },
    { id: 'prefs', kind: 'prefs', data: { view: 'all', layout: 'single', cam: 2 } },
  ];

  // acknowledgements of older warnings/alarms (matched to the detection by camera + time)
  const logs = detections.filter((e) => e.level !== 'info' && e.ts < now - 3 * H).map((e) => ({
    kind: 'ack', item: 'cam' + e.camera, ts: e.ts + (10 + Math.floor(R() * 40)) * M, data: { ts: e.ts, level: e.level, text: e.text }, by: 'Бат',
  }));
  logs.push({ kind: 'command', item: 'cam2', ts: now - 5 * M, data: { cam: 2, action: 'snapshot' }, by: 'Бат' });
  logs.push({ kind: 'command', item: 'cam1', ts: now - 20 * H, data: { cam: 1, action: 'snapshot' }, by: 'Бат' });

  return { items, logs, sensors: [], ingest: { cameras, detections } };
}
