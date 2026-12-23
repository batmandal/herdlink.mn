#!/usr/bin/env node
/* End-to-end checks of the animal registry API and RFID ingest against a running server.
 *   node scripts/test-registry.mjs [--url http://localhost:8787]
 * Creates a throwaway farm (random phone) each run; it tries to break things: bad and duplicate EIDs, other farms'
 * animals as parents, helper rights, exits and restores, reader reads. Exits non-zero on the first failure. */
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL0 = arg('url', 'http://localhost:8787').replace(/\/$/, '');
let passed = 0;
const rnd = () => '8' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const eidRnd = () => '496' + String(Math.floor(Math.random() * 1e12)).padStart(12, '0');

function client() {
  let cookie = '';
  return async (path, method = 'GET', body, headers = {}) => {
    const r = await fetch(URL0 + '/api' + path, {
      method, redirect: 'manual',
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const d = await r.json().catch(() => null);
    return { s: r.status, d };
  };
}
async function check(name, fn) {
  try { await fn(); passed++; console.log('  ✓', name); }
  catch (e) { console.error('  ✗', name, '\n    ', e.message); process.exit(1); }
}
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const ok = (v, m) => { if (!v) throw new Error(m); };

const own = client(), other = client(), helper = client(), anon = client();
const pw = 'test-' + Math.random().toString(36).slice(2, 10);
const ownerPhone = rnd(), helperPhone = rnd();
let farm, farm2, dam, sire, lamb;

console.log('registry API @', URL0);
await check('register owner and a second farm', async () => {
  const r = await own('/auth/register', 'POST', { name: 'Тест', phone: ownerPhone, password: pw, farmName: 'Тест ферм' });
  eq(r.s, 201, JSON.stringify(r.d)); farm = r.d.farms[0].id;
  const r2 = await other('/auth/register', 'POST', { name: 'Хөрш', phone: rnd(), password: pw, farmName: 'Хөрш ферм' });
  eq(r2.s, 201); farm2 = r2.d.farms[0].id;
});
await check('add a helper', async () => {
  eq((await own(`/farms/${farm}/members`, 'POST', { name: 'Туслах', phone: helperPhone, password: pw })).s, 201);
  eq((await helper('/auth/login', 'POST', { phone: helperPhone, password: pw })).s, 200);
});
await check('not logged in → 401', async () => eq((await anon(`/farms/${farm}/registry`)).s, 401));
await check('other farm → 404 (does not reveal it exists)', async () => eq((await other(`/farms/${farm}/registry`)).s, 404));
await check('form post without JSON content type is refused (CSRF)', async () => {
  const r = await own(`/farms/${farm}/animals`, 'POST', 'tag=x', { 'content-type': 'application/x-www-form-urlencoded' });
  ok(r.s >= 400 && r.s < 500, 'status ' + r.s);
});

const eidD = eidRnd(), eidS = eidRnd(), eidL = eidRnd();
await check('create dam with full record; EID with spaces is normalised', async () => {
  const r = await own(`/farms/${farm}/animals`, 'POST', { tag: 'ХН-0001', species: 'хонь', sex: 'эм', eid: `${eidD.slice(0, 3)} ${eidD.slice(3)}`,
    birthDate: Date.UTC(2022, 3, 2), breed: 'Халх', color: 'Цагаан', origin: 'Худалдаж авсан, Баянхонгор', note: 'Зүүн чих сэтэрхий' });
  eq(r.s, 201, JSON.stringify(r.d)); dam = r.d;
  eq([dam.eid, dam.birthYear, dam.breed, dam.color, dam.castrated, dam.exitAt], [eidD, 2022, 'Халх', 'Цагаан', false, null]);
});
await check('create sire (castrated flag stays false for a breeding ram)', async () => {
  const r = await own(`/farms/${farm}/animals`, 'POST', { tag: 'ХН-0002', species: 'хонь', sex: 'эр', eid: eidS, birthDate: Date.UTC(2021, 2, 1), breed: 'Халх', color: 'Хар толгойт' });
  eq(r.s, 201); sire = r.d;
});
await check('lamb with dam and sire', async () => {
  const r = await own(`/farms/${farm}/animals`, 'POST', { tag: 'ХН-0003', species: 'хонь', sex: 'эм', eid: eidL, birthDate: Date.UTC(2026, 3, 10), damId: dam.id, sireId: sire.id, origin: 'Манайд төрсөн' });
  eq(r.s, 201); lamb = r.d; eq([lamb.damId, lamb.sireId], [dam.id, sire.id]);
});
await check('duplicate tag → 409', async () => {
  const r = await own(`/farms/${farm}/animals`, 'POST', { tag: 'ХН-0001', species: 'хонь', sex: 'эм', eid: eidRnd() });
  eq(r.s, 409); ok(/ээмгийн дугаар/.test(r.d.error), r.d.error);
});
await check('duplicate EID (other spelling) → 409 naming the RFID', async () => {
  const r = await own(`/farms/${farm}/animals`, 'POST', { tag: 'ХН-0099', species: 'хонь', sex: 'эм', eid: `0${eidD}` });
  eq(r.s, 409); ok(/RFID/.test(r.d.error), r.d.error);
});
await check('same EID on another farm is allowed (tags are per farm)', async () => {
  eq((await other(`/farms/${farm2}/animals`, 'POST', { tag: 'ХН-0001', species: 'хонь', sex: 'эм', eid: eidD })).s, 201);
});
await check('bad EID → 400', async () => {
  for (const eid of ['12345', '98200012345678', 'abc', '1'.repeat(16)]) eq((await own(`/farms/${farm}/animals`, 'POST', { tag: 'X' + eid, species: 'хонь', sex: 'эм', eid })).s, 400, eid);
});
await check('bad species / sex / empty tag / huge note → 400', async () => {
  eq((await own(`/farms/${farm}/animals`, 'POST', { tag: 'A1', species: 'гахай', sex: 'эм' })).s, 400);
  eq((await own(`/farms/${farm}/animals`, 'POST', { tag: 'A2', species: 'хонь', sex: 'x' })).s, 400);
  eq((await own(`/farms/${farm}/animals`, 'POST', { tag: '  ', species: 'хонь', sex: 'эм' })).s, 400);
  eq((await own(`/farms/${farm}/animals`, 'POST', { tag: 'A3', species: 'хонь', sex: 'эм', note: 'x'.repeat(401) })).s, 400);
});
await check('broken JSON → 400, not 500', async () => {
  ok((await own(`/farms/${farm}/animals`, 'POST', '{"tag":')).s === 400, 'expected 400');
});
await check('parent from another farm → 400', async () => {
  const r2 = await other(`/farms/${farm2}/animals`, 'POST', { tag: 'ХН-0777', species: 'хонь', sex: 'эм' });
  eq((await own(`/farms/${farm}/animals`, 'POST', { tag: 'ХН-0004', species: 'хонь', sex: 'эм', damId: r2.d.id })).s, 400);
});
await check('animal cannot be its own dam', async () => eq((await own(`/farms/${farm}/animals/${dam.id}`, 'PATCH', { damId: dam.id })).s, 400));
await check('edit: breed, colour, castrated; other fields stay', async () => {
  const r = await own(`/farms/${farm}/animals/${sire.id}`, 'PATCH', { color: 'Шар толгойт', castrated: true });
  eq(r.s, 200); eq([r.d.color, r.d.castrated, r.d.breed, r.d.eid], ['Шар толгойт', true, 'Халх', eidS]);
});
await check('replace a lost ear tag (new EID); taking another animal\'s EID → 409', async () => {
  const neu = eidRnd();
  eq((await own(`/farms/${farm}/animals/${lamb.id}`, 'PATCH', { eid: neu })).d.eid, neu);
  eq((await own(`/farms/${farm}/animals/${lamb.id}`, 'PATCH', { eid: eidD })).s, 409);
});
await check('empty patch → 400; unknown animal → 404; other farm\'s animal → 404', async () => {
  eq((await own(`/farms/${farm}/animals/${dam.id}`, 'PATCH', {})).s, 400);
  eq((await own(`/farms/${farm}/animals/nope`, 'PATCH', { color: 'Хар' })).s, 404);
  const r2 = await other(`/farms/${farm2}/animals`, 'POST', { tag: 'ХН-0888', species: 'хонь', sex: 'эм' });
  eq((await own(`/farms/${farm}/animals/${r2.d.id}`, 'PATCH', { color: 'Хар' })).s, 404);
});
await check('exit (sold) drops the herd count; registry keeps it; restore brings it back', async () => {
  const before = (await own(`/farms/${farm}/overview`)).d.animals;
  const r = await own(`/farms/${farm}/animals/${sire.id}`, 'PATCH', { exitAt: Date.now(), exitReason: 'Зарсан', exitBuyer: 'Болд 99112233', exitPrice: 450000 });
  eq(r.s, 200); eq([r.d.exitReason, r.d.exitPrice], ['Зарсан', 450000]);
  eq((await own(`/farms/${farm}/overview`)).d.animals, before - 1, 'count after exit');
  ok((await own(`/farms/${farm}/registry`)).d.some((a) => a.id === sire.id && a.exitAt), 'kept in registry');
  const back = await own(`/farms/${farm}/animals/${sire.id}`, 'PATCH', { exitAt: null });
  eq([back.d.exitAt, back.d.exitReason, back.d.exitBuyer, back.d.exitPrice], [null, null, null, null]);
  eq((await own(`/farms/${farm}/overview`)).d.animals, before, 'count after restore');
});
await check('bad exit reason / negative price → 400', async () => {
  eq((await own(`/farms/${farm}/animals/${dam.id}`, 'PATCH', { exitAt: Date.now(), exitReason: 'Бэлэг' })).s, 400);
  eq((await own(`/farms/${farm}/animals/${dam.id}`, 'PATCH', { exitAt: Date.now(), exitReason: 'Зарсан', exitPrice: -1 })).s, 400);
});
await check('helper can register and edit, cannot delete', async () => {
  const r = await helper(`/farms/${farm}/animals`, 'POST', { tag: 'ХН-0010', species: 'хонь', sex: 'эр', eid: eidRnd() });
  eq(r.s, 201);
  eq((await helper(`/farms/${farm}/animals/${r.d.id}`, 'PATCH', { color: 'Хар' })).s, 200);
  const J = { 'content-type': 'application/json' };
  eq((await helper(`/farms/${farm}/animals/${r.d.id}`, 'DELETE', undefined, J)).s, 403);
  eq((await own(`/farms/${farm}/animals/${r.d.id}`, 'DELETE', undefined, J)).s, 200);
});
await check('search finds by tag and by EID digits', async () => {
  ok((await own(`/farms/${farm}/animals?q=0001`)).d.some((a) => a.id === dam.id), 'tag');
  ok((await own(`/farms/${farm}/animals?q=${eidD.slice(-6)}`)).d.some((a) => a.id === dam.id), 'eid');
});
await check('registry lists every field', async () => {
  const a = (await own(`/farms/${farm}/registry`)).d.find((x) => x.id === lamb.id);
  for (const k of ['eid', 'breed', 'color', 'birthDate', 'damId', 'sireId', 'castrated', 'origin', 'exitAt']) ok(k in a, 'missing ' + k);
});

/* fixed reader at the pen entrance → gateway → /api/ingest */
let token;
await check('gateway token (owner only)', async () => {
  eq((await helper(`/farms/${farm}/devices`, 'POST', { name: 'x' })).s, 403);
  const r = await own(`/farms/${farm}/devices`, 'POST', { name: 'Хашааны уншигч' }); eq(r.s, 201); token = r.d.token;
});
const ingest = (b, t = token) => fetch(URL0 + '/api/ingest', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: JSON.stringify(b) });
await check('reader reads: formats normalised, repeats and junk dropped, old reads dropped', async () => {
  const t0 = Date.now();
  const r = await ingest({ rfid: [
    { eid: eidD, ts: t0, reader: 'pen' }, { eid: eidD, ts: t0, reader: 'pen' },       // exact repeat
    { eid: `${eidS.slice(0, 3)} ${eidS.slice(3)}\r\n`, ts: t0 + 1 },                   // spaced + CRLF
    { eid: 'garbage', ts: t0 + 2 }, { eid: eidRnd(), ts: t0 - 3 * 864e5 },             // junk, too old
  ] });
  eq(r.status, 200, await r.text());
  const reads = (await own(`/farms/${farm}/rfid?since=${t0 - 1}`)).d;
  eq(reads.map((x) => x.eid).sort(), [eidD, eidS].sort());
  eq(reads.find((x) => x.eid === eidD).source, 'pen');
});
await check('reads switch the registry module on', async () => ok((await own(`/farms/${farm}/overview`)).d.modules.includes('registry'), 'module off'));
await check('bad token → 401; other farm cannot see the reads', async () => {
  eq((await ingest({ rfid: [] }, 'hlg_nope')).status, 401);
  eq((await other(`/farms/${farm}/rfid`)).s, 404);
});
await check('2001 reads in one post → 400', async () => {
  eq((await ingest({ rfid: Array.from({ length: 2001 }, (_, i) => ({ eid: eidD, ts: Date.now() - i })) })).status, 400);
});
await check('a large count (1500 reads) is stored in one post', async () => {
  const t0 = Date.now();
  const r = await ingest({ rfid: Array.from({ length: 1500 }, (_, i) => ({ eid: '496' + String(i).padStart(12, '0'), ts: t0 - i })) });
  eq(r.status, 200, await r.text());
  eq((await own(`/farms/${farm}/rfid?since=${t0 - 2000}`)).d.filter((x) => x.eid.startsWith('496000')).length, 1500);
});
await check('UHF chip (24-hex EPC) registers, and the same chip cannot go on a second animal', async () => {
  const epc = '0000000000000000' + Math.floor(Math.random() * 0xffffffff).toString(16).toUpperCase().padStart(8, '0');
  const a = await own(`/farms/${farm}/animals`, 'POST', { tag: 'UHF-1', species: 'хонь', sex: 'эм', eid: epc.toLowerCase() });
  eq(a.s, 201, JSON.stringify(a.d)); eq(a.d.eid, epc);
  const b = await own(`/farms/${farm}/animals`, 'POST', { tag: 'UHF-2', species: 'хонь', sex: 'эм', eid: epc });
  eq(b.s, 409); ok(/RFID/.test(b.d.error), b.d.error);
  eq((await own(`/farms/${farm}/animals`, 'POST', { tag: 'UHF-3', species: 'хонь', sex: 'эм', eid: '0000000000000000000000000000000B28' })).s, 400);
});
await check('every animal gets the next registration number, and keeps it', async () => {
  const x = await own(`/farms/${farm}/animals`, 'POST', { tag: 'REG-1', species: 'ямаа', sex: 'эм' });
  const y = await own(`/farms/${farm}/animals`, 'POST', { tag: 'REG-2', species: 'ямаа', sex: 'эр' });
  ok(x.d.regNo > 0, 'regNo ' + x.d.regNo); eq(y.d.regNo, x.d.regNo + 1);
  const p = await own(`/farms/${farm}/animals/${x.d.id}`, 'PATCH', { tag: 'REG-1b', eid: null });
  eq(p.s, 200); eq((await own(`/farms/${farm}/registry`)).d.find((a) => a.id === x.d.id).regNo, x.d.regNo);
  const top2 = Math.max(0, ...(await other(`/farms/${farm2}/registry`)).d.map((a) => a.regNo || 0));
  const n2 = await other(`/farms/${farm2}/animals`, 'POST', { tag: 'N-1', species: 'хонь', sex: 'эм' });
  eq(n2.d.regNo, top2 + 1, 'numbers are per farm');
});
await check('a UHF gate reader repeating a tag is stored once per 30 s', async () => {
  const t0 = Date.now() - 120_000, epc = 'E28011700000020' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
  const rf = Array.from({ length: 200 }, (_, i) => ({ eid: epc, ts: t0 + i * 10, reader: 'gate' }))   // 2 s in range
    .concat([{ eid: epc, ts: t0 + 45_000, reader: 'gate' }]);                                       // back 45 s later
  eq((await ingest({ rfid: rf })).status, 200);
  eq((await own(`/farms/${farm}/rfid?since=${t0 - 1}`)).d.filter((x) => x.eid === epc).length, 2);
});
console.log(`\n${passed} passed`);
