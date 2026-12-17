import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import { drizzle } from 'drizzle-orm/d1';
import { and, desc, eq, gt, gte, inArray, isNull, like, or, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { z } from 'zod';
import {
  registerInput, loginInput, animalInput, animalPatch, parseEid, memberInput, thresholdsInput, alertPatch, commandInput, ingestInput,
  DEFAULT_MODULES, METRICS, MODULES, isMetric,
  type Alert, type Animal, type Me, type Member, type ModuleId, type Overview, type Role, type Thresholds,
  type RegistryAnimal, type RfidRead, type GpsCollar, type Camera, type CameraEvent,
} from '@herdlink/shared';
import * as t from './db/schema';
import { hashPassword, verifyPassword, DUMMY_HASH, newToken, sha256, SESSION_COOKIE, SESSION_TTL_MS } from './auth';
import type { Env } from './env';
export { FarmHub } from './farmhub';

type Vars = { userId: string; farmId: string; role: Role };
type C = Context<{ Bindings: Env; Variables: Vars }>;
const app = new Hono<{ Bindings: Env; Variables: Vars }>().basePath('/api');
const db = (c: C) => drizzle(c.env.DB);
const hub = (c: C, farmId: string) => c.env.FARM.get(c.env.FARM.idFromName(farmId));
const isUnique = (e: unknown) => /UNIQUE constraint/.test(`${e} ${(e as { cause?: unknown })?.cause ?? ''}`);
const fail = (status: 400 | 401 | 403 | 404 | 409, message: string) => { throw new HTTPException(status, { message }); };

async function body<S extends z.ZodType>(c: C, schema: S): Promise<z.infer<S>> {
  const raw = await c.req.json().catch(() => fail(400, 'JSON буруу байна'));
  const r = schema.safeParse(raw);
  if (!r.success) fail(400, r.error.issues[0]?.message ?? 'Мэдээлэл буруу байна');
  return r.data as z.infer<S>;
}

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: 'Серверийн алдаа гарлаа' }, 500);
});

/* Mutations must be JSON: a cross-site form cannot send that without a CORS preflight, which we never allow. */
app.use('*', async (c, next) => {
  const m = c.req.method;
  if (m !== 'GET' && m !== 'HEAD' && !c.req.path.startsWith('/api/ingest')
    && !(c.req.header('content-type') ?? '').startsWith('application/json')) fail(400, 'Content-Type: application/json хэрэгтэй');
  await next();
});

/* ---------------- auth ---------------- */
async function startSession(c: C, userId: string) {
  const token = newToken();
  await db(c).insert(t.sessions).values({ id: await sha256(token), userId, expiresAt: Date.now() + SESSION_TTL_MS });
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: SESSION_TTL_MS / 1000 });
}

async function me(c: C, userId: string): Promise<Me> {
  const d = db(c);
  const [u] = await d.select().from(t.users).where(eq(t.users.id, userId));
  if (!u) fail(401, 'Нэвтрээгүй байна');
  const farms = await d.select({ id: t.farms.id, name: t.farms.name, role: t.farmMembers.role })
    .from(t.farmMembers).innerJoin(t.farms, eq(t.farms.id, t.farmMembers.farmId)).where(eq(t.farmMembers.userId, userId));
  return { id: u!.id, name: u!.name, phone: u!.phone, farms };
}

app.post('/auth/register', async (c) => {
  const inp = await body(c, registerInput);
  const d = db(c);
  const [dup] = await d.select({ id: t.users.id }).from(t.users).where(eq(t.users.phone, inp.phone));
  if (dup) fail(409, 'Энэ дугаар бүртгэлтэй байна');
  const now = Date.now(), userId = crypto.randomUUID(), farmId = crypto.randomUUID();
  await d.batch([
    d.insert(t.users).values({ id: userId, phone: inp.phone, name: inp.name, passwordHash: await hashPassword(inp.password), createdAt: now }),
    d.insert(t.farms).values({ id: farmId, name: inp.farmName, createdAt: now }),
    d.insert(t.farmMembers).values({ farmId, userId, role: 'owner' }),
    d.insert(t.farmModules).values(DEFAULT_MODULES.map((moduleId) => ({ farmId, moduleId, active: true }))),
  ]);
  await startSession(c, userId);
  return c.json(await me(c, userId), 201);
});

app.post('/auth/login', async (c) => {
  const inp = await body(c, loginInput);
  const [u] = await db(c).select().from(t.users).where(eq(t.users.phone, inp.phone));
  const ok = await verifyPassword(inp.password, u?.passwordHash ?? DUMMY_HASH);
  if (!u || !ok) fail(401, 'Утасны дугаар эсвэл нууц үг буруу байна');
  await startSession(c, u!.id);
  return c.json(await me(c, u!.id));
});

app.post('/auth/logout', async (c) => {
  const tok = getCookie(c, SESSION_COOKIE);
  if (tok) await db(c).delete(t.sessions).where(eq(t.sessions.id, await sha256(tok)));
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

/* everything below needs a session, except the gateway endpoint */
app.use('*', async (c, next) => {
  if (c.req.path.startsWith('/api/auth/') || c.req.path.startsWith('/api/ingest')) return next();
  const tok = getCookie(c, SESSION_COOKIE);
  if (!tok) fail(401, 'Нэвтрээгүй байна');
  const [s] = await db(c).select({ userId: t.sessions.userId }).from(t.sessions)
    .where(and(eq(t.sessions.id, await sha256(tok!)), gt(t.sessions.expiresAt, Date.now())));
  if (!s) fail(401, 'Нэвтрэх хугацаа дууссан');
  c.set('userId', s!.userId);
  await next();
});

app.get('/me', async (c) => c.json(await me(c, c.var.userId)));

/* ---------------- farm scope ---------------- */
app.use('/farms/:farmId/*', async (c, next) => {
  const farmId = c.req.param('farmId')!;
  const [mem] = await db(c).select({ role: t.farmMembers.role }).from(t.farmMembers)
    .where(and(eq(t.farmMembers.farmId, farmId), eq(t.farmMembers.userId, c.var.userId)));
  if (!mem) fail(404, 'Аж ахуй олдсонгүй');
  c.set('farmId', farmId);
  c.set('role', mem!.role);
  await next();
});
const ownerOnly = (c: C) => { if (c.var.role !== 'owner') fail(403, 'Зөвхөн эзэн хийх боломжтой'); };

const toAlert = (a: typeof t.alerts.$inferSelect): Alert => ({
  id: a.id, metric: a.metric, module: a.module, level: a.level, title: a.title, detail: a.detail,
  action: a.actionKind && a.actionLabel ? { kind: a.actionKind as 'pump_on', label: a.actionLabel } : null,
  startedAt: a.startedAt, ackedBy: a.ackedBy, ackedAt: a.ackedAt, assignedTo: a.assignedTo,
});

async function members(c: C, farmId: string): Promise<Member[]> {
  return db(c).select({ id: t.users.id, name: t.users.name, phone: t.users.phone, role: t.farmMembers.role })
    .from(t.farmMembers).innerJoin(t.users, eq(t.users.id, t.farmMembers.userId)).where(eq(t.farmMembers.farmId, farmId));
}

app.get('/farms/:farmId/overview', async (c) => {
  const farmId = c.var.farmId, d = db(c);
  const [live, [farm], open, [cnt], mods, mem] = await Promise.all([
    hub(c, farmId).overview(farmId),
    d.select().from(t.farms).where(eq(t.farms.id, farmId)),
    d.select().from(t.alerts).where(and(eq(t.alerts.farmId, farmId), isNull(t.alerts.resolvedAt))),
    d.select({ n: sql<number>`count(*)` }).from(t.animals).where(and(eq(t.animals.farmId, farmId), isNull(t.animals.exitAt))),
    d.select({ id: t.farmModules.moduleId }).from(t.farmModules).where(and(eq(t.farmModules.farmId, farmId), eq(t.farmModules.active, true))),
    members(c, farmId),
  ]);
  const res: Overview & { pending: typeof live.pending } = {
    farm: { id: farm!.id, name: farm!.name }, role: c.var.role,
    state: live.state, gatewaySeen: live.gatewaySeen, pending: live.pending,
    alerts: open.map(toAlert), animals: cnt?.n ?? 0, modules: mods.map((m) => m.id as ModuleId), members: mem,
  };
  return c.json(res);
});

app.get('/farms/:farmId/live', async (c) => {
  if (c.req.header('Upgrade') !== 'websocket') fail(400, 'WebSocket хэрэгтэй');
  const url = new URL(c.req.url);
  url.searchParams.set('farm', c.var.farmId);
  return hub(c, c.var.farmId).fetch(new Request(url, c.req.raw));
});

app.patch('/farms/:farmId/alerts/:id', async (c) => {
  const inp = await body(c, alertPatch), farmId = c.var.farmId, id = c.req.param('id');
  const set: Partial<typeof t.alerts.$inferInsert> = {};
  if (inp.ack) { set.ackedBy = c.var.userId; set.ackedAt = Date.now(); }
  if (inp.assignTo !== undefined) {
    if (inp.assignTo && !(await members(c, farmId)).some((m) => m.id === inp.assignTo)) fail(400, 'Ийм гишүүн алга');
    set.assignedTo = inp.assignTo;
  }
  if (!Object.keys(set).length) fail(400, 'Өөрчлөх зүйл алга');
  const r = await db(c).update(t.alerts).set(set).where(and(eq(t.alerts.id, id), eq(t.alerts.farmId, farmId))).returning();
  if (!r[0]) fail(404, 'Дохиолол олдсонгүй');
  await hub(c, farmId).alertsChanged();
  return c.json(toAlert(r[0]!));
});

app.post('/farms/:farmId/commands', async (c) => {
  const inp = await body(c, commandInput);
  return c.json(await hub(c, c.var.farmId).command(c.var.farmId, inp.kind, c.var.userId), 202);
});

app.get('/farms/:farmId/readings', async (c) => {
  const metric = c.req.query('metric') ?? '';
  if (!isMetric(metric)) fail(400, 'Ийм үзүүлэлт алга');
  const hours = Math.max(1, Math.min(48, Number(c.req.query('hours') ?? 24) || 24));
  return c.json(await hub(c, c.var.farmId).readings(c.var.farmId, metric as keyof typeof METRICS, hours));
});

/* ---------------- registry ---------------- */
const toAnimal = (a: Pick<typeof t.animals.$inferSelect, 'id' | 'tag' | 'species' | 'sex' | 'birthYear' | 'name' | 'note' | 'createdAt'>): Animal => ({
  id: a.id, tag: a.tag, species: a.species, sex: a.sex, birthYear: a.birthYear, name: a.name, note: a.note, createdAt: a.createdAt,
});

app.get('/farms/:farmId/animals', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const where = q
    ? and(eq(t.animals.farmId, c.var.farmId), or(like(t.animals.tag, `%${q}%`), like(t.animals.name, `%${q}%`), like(t.animals.eid, `%${q.replace(/\D/g, '') || '-'}%`)))
    : eq(t.animals.farmId, c.var.farmId);
  const rows = await db(c).select().from(t.animals).where(where).orderBy(desc(t.animals.createdAt)).limit(200);
  return c.json(rows.map(toAnimal));
});

/* switch a module on (the owner, from the module's "Идэвхжүүлэх") */
app.post('/farms/:farmId/modules', async (c) => {
  ownerOnly(c);
  const { module } = (await c.req.json().catch(() => ({}))) as { module?: string };
  if (!module || !(module in MODULES)) fail(400, 'Ийм модуль алга');
  const d = db(c), farmId = c.var.farmId;
  await d.insert(t.farmModules).values({ farmId, moduleId: module!, active: true })
    .onConflictDoUpdate({ target: [t.farmModules.farmId, t.farmModules.moduleId], set: { active: true } });
  await hub(c, farmId).modulesChanged(farmId);
  return c.json({ ok: true });
});

const toRegistry = (a: typeof t.animals.$inferSelect): RegistryAnimal => ({
  ...toAnimal(a), breed: a.breed, color: a.color, eid: a.eid, birthDate: a.birthDate, damId: a.damId, sireId: a.sireId,
  castrated: a.castrated, origin: a.origin, exitAt: a.exitAt, exitReason: a.exitReason, exitNote: a.exitNote, exitBuyer: a.exitBuyer, exitPrice: a.exitPrice,
});
const uniqueMsg = (e: unknown) => /eid/i.test(String((e as { cause?: unknown })?.cause ?? e))
  ? 'Энэ RFID ээмэг өөр малд бүртгэлтэй байна' : 'Энэ ээмгийн дугаар бүртгэлтэй байна';
/** dam and sire must be animals of the same farm (and not the animal itself) */
async function checkParents(c: C, damId?: string | null, sireId?: string | null, self?: string) {
  const ids = [damId, sireId].filter((x): x is string => !!x);
  if (!ids.length) return;
  if (self && ids.includes(self)) fail(400, 'Мал өөрийнхөө эх, эцэг байж болохгүй');
  const found = await db(c).select({ id: t.animals.id }).from(t.animals).where(and(eq(t.animals.farmId, c.var.farmId), inArray(t.animals.id, ids)));
  if (found.length !== new Set(ids).size) fail(400, 'Эх эсвэл эцэг олдсонгүй');
}

/* ear tags seen by the farm's fixed readers since a time (the registry's count polls this) */
app.get('/farms/:farmId/rfid', async (c) => {
  const since = Math.max(Number(c.req.query('since')) || 0, Date.now() - 7 * 24 * 3600_000);
  const rows = await db(c).select().from(t.rfidReads).where(and(eq(t.rfidReads.farmId, c.var.farmId), gt(t.rfidReads.ts, since))).orderBy(t.rfidReads.ts).limit(5000);
  return c.json(rows.map((r): RfidRead => ({ eid: r.eid, ts: r.ts, source: r.source })));
});

/* everything the registry module needs, without the 200-row limit of the list above */
app.get('/farms/:farmId/registry', async (c) => {
  const rows = await db(c).select().from(t.animals).where(eq(t.animals.farmId, c.var.farmId)).orderBy(t.animals.tag).limit(5000);
  return c.json(rows.map(toRegistry));
});

/* GPS collars with the last 24 h of position fixes */
app.get('/farms/:farmId/gps', async (c) => {
  const d = db(c), since = Date.now() - 24 * 3600_000;
  const cols = await d.select({ c: t.collars, tag: t.animals.tag }).from(t.collars)
    .leftJoin(t.animals, eq(t.animals.id, t.collars.animalId)).where(eq(t.collars.farmId, c.var.farmId));
  const fixes = await d.select({ id: t.gpsFixes.collarId, ts: t.gpsFixes.ts, lat: t.gpsFixes.lat, lng: t.gpsFixes.lng }).from(t.gpsFixes)
    .innerJoin(t.collars, eq(t.collars.id, t.gpsFixes.collarId))
    .where(and(eq(t.collars.farmId, c.var.farmId), gte(t.gpsFixes.ts, since))).orderBy(t.gpsFixes.ts);
  const by = new Map<string, GpsCollar['fixes']>();
  for (const f of fixes) { const l = by.get(f.id) ?? []; l.push([f.ts, f.lat, f.lng]); by.set(f.id, l); }
  return c.json(cols.map(({ c: k, tag }): GpsCollar => ({ id: k.id, serial: k.serial, herd: k.herd, battery: k.battery, animalTag: tag, fixes: by.get(k.id) ?? [] })));
});

/* cameras and the last 24 h of detections */
app.get('/farms/:farmId/cameras', async (c) => {
  const d = db(c), since = Date.now() - 24 * 3600_000;
  const [cams, evs] = await Promise.all([
    d.select().from(t.cameras).where(eq(t.cameras.farmId, c.var.farmId)).orderBy(t.cameras.id),
    d.select().from(t.cameraEvents).where(and(eq(t.cameraEvents.farmId, c.var.farmId), gte(t.cameraEvents.ts, since))).orderBy(t.cameraEvents.ts),
  ]);
  return c.json({
    cameras: cams.map((k): Camera => ({ id: k.id, name: k.name, scene: k.scene, online: k.online })),
    events: evs.map((e): CameraEvent => ({ id: e.id, cameraId: e.cameraId, ts: e.ts, level: e.level, text: e.text, confidence: e.confidence })),
  });
});

app.post('/farms/:farmId/animals', async (c) => {
  const inp = await body(c, animalInput);
  await checkParents(c, inp.damId, inp.sireId);
  const row = { id: crypto.randomUUID(), farmId: c.var.farmId, tag: inp.tag, species: inp.species, sex: inp.sex,
    birthYear: inp.birthYear ?? (inp.birthDate ? new Date(inp.birthDate).getFullYear() : null), name: inp.name || null, note: inp.note || null,
    eid: inp.eid ?? null, breed: inp.breed || null, color: inp.color || null, birthDate: inp.birthDate ?? null,
    damId: inp.damId ?? null, sireId: inp.sireId ?? null, castrated: inp.castrated ?? false, origin: inp.origin || null, createdAt: Date.now() };
  try { await db(c).insert(t.animals).values(row); }
  catch (e) { if (isUnique(e)) fail(409, uniqueMsg(e)); throw e; }
  const [saved] = await db(c).select().from(t.animals).where(eq(t.animals.id, row.id));
  return c.json(toRegistry(saved!), 201);
});

app.patch('/farms/:farmId/animals/:id', async (c) => {
  const inp = await body(c, animalPatch);
  // only the fields that were sent change; '' clears a text field
  const set = Object.fromEntries(Object.entries(inp).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v === '' ? null : v]));
  if (!Object.keys(set).length) fail(400, 'Өөрчлөх зүйл алга');
  await checkParents(c, inp.damId, inp.sireId, c.req.param('id'));
  if ('exitAt' in set && set.exitAt === null) Object.assign(set, { exitReason: null, exitNote: null, exitBuyer: null, exitPrice: null });
  let r;
  try {
    r = await db(c).update(t.animals).set(set).where(and(eq(t.animals.id, c.req.param('id')), eq(t.animals.farmId, c.var.farmId))).returning();
  } catch (e) { if (isUnique(e)) fail(409, uniqueMsg(e)); throw e; }
  if (!r[0]) fail(404, 'Мал олдсонгүй');
  return c.json(toRegistry(r[0]!));
});

app.delete('/farms/:farmId/animals/:id', async (c) => {
  ownerOnly(c);
  await db(c).delete(t.animals).where(and(eq(t.animals.id, c.req.param('id')), eq(t.animals.farmId, c.var.farmId)));
  return c.json({ ok: true });
});

/* ---------------- members ---------------- */
app.get('/farms/:farmId/members', async (c) => c.json(await members(c, c.var.farmId)));

app.post('/farms/:farmId/members', async (c) => {
  ownerOnly(c);
  const inp = await body(c, memberInput), d = db(c);
  let [u] = await d.select({ id: t.users.id }).from(t.users).where(eq(t.users.phone, inp.phone));
  if (!u) {
    u = { id: crypto.randomUUID() };
    await d.insert(t.users).values({ id: u.id, phone: inp.phone, name: inp.name, passwordHash: await hashPassword(inp.password), createdAt: Date.now() });
  }
  try { await d.insert(t.farmMembers).values({ farmId: c.var.farmId, userId: u.id, role: 'helper' }); }
  catch { fail(409, 'Энэ хүн аль хэдийн гишүүн байна'); }
  return c.json(await members(c, c.var.farmId), 201);
});

app.delete('/farms/:farmId/members/:userId', async (c) => {
  ownerOnly(c);
  const uid = c.req.param('userId');
  if (uid === c.var.userId) fail(400, 'Өөрийгөө хасах боломжгүй');
  await db(c).delete(t.farmMembers).where(and(eq(t.farmMembers.farmId, c.var.farmId), eq(t.farmMembers.userId, uid), eq(t.farmMembers.role, 'helper')));
  return c.json(await members(c, c.var.farmId));
});

/* ---------------- thresholds ---------------- */
async function thresholdsOf(c: C, farmId: string): Promise<Required<Thresholds>> {
  const rows = await db(c).select().from(t.thresholds).where(eq(t.thresholds.farmId, farmId));
  const out = Object.fromEntries(Object.entries(METRICS).map(([k, d]) => [k, { warn: d.warn, alarm: d.alarm }])) as Required<Thresholds>;
  for (const r of rows) if (isMetric(r.metric)) out[r.metric] = { warn: r.warn, alarm: r.alarm };
  return out;
}

app.get('/farms/:farmId/thresholds', async (c) => c.json(await thresholdsOf(c, c.var.farmId)));

app.put('/farms/:farmId/thresholds', async (c) => {
  ownerOnly(c);
  const inp = await body(c, thresholdsInput), d = db(c), farmId = c.var.farmId;
  const ups = [];
  for (const [metric, v] of Object.entries(inp)) {
    if (!isMetric(metric)) fail(400, `Ийм үзүүлэлт алга: ${metric}`);
    if (!(v.alarm < v.warn)) fail(400, `${METRICS[metric as keyof typeof METRICS].label}: аюулын босго анхааруулгынхаас бага байх ёстой`);
    ups.push(d.insert(t.thresholds).values({ farmId, metric, warn: v.warn, alarm: v.alarm })
      .onConflictDoUpdate({ target: [t.thresholds.farmId, t.thresholds.metric], set: { warn: v.warn, alarm: v.alarm } }));
  }
  if (ups.length) await d.batch(ups as [typeof ups[0], ...typeof ups]);
  const all = await thresholdsOf(c, farmId);
  await hub(c, farmId).setThresholds(farmId, all);
  return c.json(all);
});

/* ---------------- gateway devices ---------------- */
app.get('/farms/:farmId/devices', async (c) => {
  ownerOnly(c);
  return c.json(await db(c).select({ id: t.devices.id, name: t.devices.name, lastSeen: t.devices.lastSeen, createdAt: t.devices.createdAt })
    .from(t.devices).where(eq(t.devices.farmId, c.var.farmId)));
});

app.post('/farms/:farmId/devices', async (c) => {
  ownerOnly(c);
  const inp = await c.req.json().catch(() => ({})) as { name?: string };
  const token = `hlg_${newToken()}`, id = crypto.randomUUID();
  await db(c).insert(t.devices).values({ id, farmId: c.var.farmId, name: (inp.name ?? 'Gateway').slice(0, 60), tokenHash: await sha256(token), createdAt: Date.now() });
  return c.json({ id, token }, 201); // the token is shown once
});

app.delete('/farms/:farmId/devices/:id', async (c) => {
  ownerOnly(c);
  await db(c).delete(t.devices).where(and(eq(t.devices.id, c.req.param('id')), eq(t.devices.farmId, c.var.farmId)));
  return c.json({ ok: true });
});

/* ---------------- gateway ingest ---------------- */

/* GPS fixes and camera detections go straight to D1 (FarmHub only tracks threshold metrics).
   Sending them switches the module on for the farm, so a newly connected collar or camera shows up by itself. */
const ACCEPT_PAST_MS = 48 * 3600_000, ACCEPT_FUTURE_MS = 5 * 60_000, KEEP_FIXES_MS = 30 * 24 * 3600_000;
async function ingestModules(c: C, farmId: string, inp: z.output<typeof ingestInput>) {
  const d = db(c), now = Date.now(), ok = (ts: number) => ts > now - ACCEPT_PAST_MS && ts < now + ACCEPT_FUTURE_MS;
  const stmts: BatchItem<'sqlite'>[] = [];
  const fixStmts: D1PreparedStatement[] = []; // after the collars exist
  const turnOn: ModuleId[] = [];
  if (inp.gps?.length) {
    turnOn.push('gps');
    const known = new Map((await d.select({ id: t.collars.id, serial: t.collars.serial }).from(t.collars).where(eq(t.collars.farmId, farmId))).map((k) => [k.serial, k.id]));
    for (const g of inp.gps) {
      let id = known.get(g.serial);
      if (!id) {
        id = crypto.randomUUID(); known.set(g.serial, id);
        stmts.push(d.insert(t.collars).values({ id, farmId, serial: g.serial, herd: g.herd ?? 'sheep', battery: g.battery ?? 100, createdAt: now }));
      } else if (g.battery != null || g.herd) {
        stmts.push(d.update(t.collars).set({ ...(g.battery != null && { battery: g.battery }), ...(g.herd && { herd: g.herd }) }).where(eq(t.collars.id, id)));
      }
      // one statement for all of a collar's fixes (D1 allows 100 bound values per statement, a JSON array is one)
      const fx = g.fixes.filter((f) => ok(f.ts)).map((f) => [f.ts, f.lat, f.lng]);
      if (fx.length) fixStmts.push(c.env.DB.prepare(`INSERT OR IGNORE INTO gps_fixes (collar_id, ts, lat, lng)
        SELECT ?1, value->>0, value->>1, value->>2 FROM json_each(?2)`).bind(id, JSON.stringify(fx)));
    }
    // keep 30 days of positions
    fixStmts.push(c.env.DB.prepare('DELETE FROM gps_fixes WHERE ts < ?1 AND collar_id IN (SELECT id FROM collars WHERE farm_id = ?2)').bind(now - KEEP_FIXES_MS, farmId));
  }
  if (inp.cameras?.length || inp.detections?.length) turnOn.push('camera');
  for (const k of inp.cameras ?? [])
    stmts.push(d.insert(t.cameras).values({ farmId, id: k.id, name: k.name, scene: k.scene ?? 'pen', online: k.online ?? true })
      .onConflictDoUpdate({ target: [t.cameras.farmId, t.cameras.id], set: { name: k.name, online: k.online ?? true, ...(k.scene && { scene: k.scene }) } }));
  const reads = (inp.rfid ?? []).map((r) => ({ eid: parseEid(r.eid), ts: r.ts, source: r.reader ?? 'gateway' })).filter((r) => r.eid && ok(r.ts));
  if (reads.length) {
    turnOn.push('registry');
    fixStmts.push(c.env.DB.prepare(`INSERT OR IGNORE INTO rfid_reads (farm_id, eid, ts, source) SELECT ?1, value->>0, value->>1, value->>2 FROM json_each(?2)`)
      .bind(farmId, JSON.stringify(reads.map((r) => [r.eid, r.ts, r.source]))));
    fixStmts.push(c.env.DB.prepare('DELETE FROM rfid_reads WHERE farm_id = ?1 AND ts < ?2').bind(farmId, now - KEEP_FIXES_MS));
  }
  const det = (inp.detections ?? []).filter((e) => ok(e.ts));
  if (det.length) stmts.push(d.insert(t.cameraEvents).values(det.map((e) => ({ id: crypto.randomUUID(), farmId, cameraId: e.camera, ts: e.ts, level: e.level, text: e.text, confidence: e.confidence }))));
  const active = new Set((await d.select({ m: t.farmModules.moduleId }).from(t.farmModules).where(and(eq(t.farmModules.farmId, farmId), eq(t.farmModules.active, true)))).map((r) => r.m));
  const add = turnOn.filter((m) => !active.has(m));
  for (const m of add) stmts.push(d.insert(t.farmModules).values({ farmId, moduleId: m, active: true }).onConflictDoUpdate({ target: [t.farmModules.farmId, t.farmModules.moduleId], set: { active: true } }));
  if (stmts.length) await d.batch(stmts as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  if (fixStmts.length) await c.env.DB.batch(fixStmts);
  if (add.length) await hub(c, farmId).modulesChanged(farmId);
}

app.post('/ingest', async (c) => {
  const auth = c.req.header('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) fail(401, 'Төхөөрөмжийн токен алга');
  const [dev] = await db(c).select({ farmId: t.devices.farmId }).from(t.devices).where(eq(t.devices.tokenHash, await sha256(token)));
  if (!dev) fail(401, 'Токен буруу');
  const inp = await body(c, ingestInput);
  const farmId = dev!.farmId;
  if (inp.gps?.length || inp.cameras?.length || inp.detections?.length || inp.rfid?.length) await ingestModules(c, farmId, inp);
  return c.json(await hub(c, farmId).ingest(farmId, inp));
});

app.notFound((c) => c.json({ error: 'Олдсонгүй' }, 404));

export default { fetch: app.fetch } satisfies ExportedHandler<Env>;
