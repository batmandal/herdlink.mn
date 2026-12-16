/* FarmHub: one Durable Object per farm.
 * Holds the live state, the last 48h of raw readings (its own SQLite), evaluates thresholds into alerts,
 * keeps the app WebSockets, queues commands for the gateway, and flushes 5-minute aggregates to D1. */
import { DurableObject } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/d1';
import { and, eq, isNull } from 'drizzle-orm';
import {
  METRICS, GATEWAY_OFFLINE_MS, isMetric, levelFor,
  type Command, type CommandKind, type IngestInput, type LiveMsg, type Metric, type Overview, type Thresholds,
} from '@herdlink/shared';
import * as t from './db/schema';
import type { Env } from './env';

const BUCKET = 5 * 60 * 1000;
const RAW_KEEP = 48 * 60 * 60 * 1000;
const COMMAND_TIMEOUT = 10 * 60 * 1000;

type OpenAlert = { id: string; level: 'warn' | 'alarm' };
type Meta = {
  farmId: string;
  state: Overview['state'];
  gatewaySeen: number | null;
  thresholds: Thresholds;
  open: Record<string, OpenAlert>; // metric (or 'gateway') -> open alert
  pending: Command[];
  flushedTo: number | null;
  modules: string[]; // active modules: readings of other modules are ignored
};

export class FarmHub extends DurableObject<Env> {
  private m: Meta | null = null;
  private db;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.db = drizzle(env.DB);
    ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS raw(metric TEXT NOT NULL, ts INTEGER NOT NULL, value REAL NOT NULL);' +
      'CREATE INDEX IF NOT EXISTS raw_m_ts ON raw(metric, ts);',
    );
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /* ---------------- state ---------------- */
  private async load(farmId: string): Promise<Meta> {
    if (this.m) return this.m;
    const saved = await this.ctx.storage.get<Meta>('meta');
    if (saved) {
      saved.modules ??= await this.activeModules(farmId); // saved before module filtering existed
      // never keep values of modules the farm does not have
      for (const k of Object.keys(saved.state) as Metric[]) if (!saved.modules.includes(METRICS[k].module)) delete saved.state[k];
      return (this.m = saved);
    }
    const th = await this.db.select().from(t.thresholds).where(eq(t.thresholds.farmId, farmId));
    const open = await this.db.select({ id: t.alerts.id, metric: t.alerts.metric, level: t.alerts.level })
      .from(t.alerts).where(and(eq(t.alerts.farmId, farmId), isNull(t.alerts.resolvedAt)));
    this.m = {
      farmId, state: {}, gatewaySeen: null, pending: [], flushedTo: null, modules: await this.activeModules(farmId),
      thresholds: Object.fromEntries(th.map((r) => [r.metric, { warn: r.warn, alarm: r.alarm }])),
      open: Object.fromEntries(open.map((a) => [a.metric, { id: a.id, level: a.level }])),
    };
    await this.save();
    return this.m;
  }
  private async activeModules(farmId: string): Promise<string[]> {
    const rows = await this.db.select({ id: t.farmModules.moduleId }).from(t.farmModules)
      .where(and(eq(t.farmModules.farmId, farmId), eq(t.farmModules.active, true)));
    return rows.map((r) => r.id);
  }
  private save() { return this.ctx.storage.put('meta', this.m); }

  private broadcast(msg: LiveMsg) {
    const s = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(s); } catch { /* closed */ } }
  }

  private async ensureAlarm(now: number) {
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(now + BUCKET);
  }

  /* ---------------- alerts ---------------- */
  /** compare live values with thresholds; open, escalate or resolve alerts. returns true if anything changed */
  private async evaluate(m: Meta, now: number): Promise<boolean> {
    const writes: D1PreparedStatement[] = [];
    const d1 = this.env.DB;
    for (const [metric, live] of Object.entries(m.state) as [Metric, { value: number }][]) {
      const def = METRICS[metric];
      const lvl = levelFor(metric, live.value, m.thresholds);
      const open = m.open[metric];
      if (lvl === 'ok') {
        if (open) {
          writes.push(d1.prepare('UPDATE alerts SET resolved_at=? WHERE id=?').bind(now, open.id));
          delete m.open[metric];
        }
        continue;
      }
      if (!open) {
        const id = crypto.randomUUID();
        const action = 'action' in def ? def.action : null;
        writes.push(d1.prepare(
          'INSERT INTO alerts(id,farm_id,metric,module,level,title,detail,action_kind,action_label,started_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
        ).bind(id, m.farmId, metric, def.module, lvl, def.title[lvl], def.detail(live.value), action?.kind ?? null, action?.label ?? null, now));
        m.open[metric] = { id, level: lvl };
      } else if (open.level !== lvl) {
        // level changed: new title, and an escalation needs to be acknowledged again
        const reAck = lvl === 'alarm' ? ', acked_by=NULL, acked_at=NULL' : '';
        writes.push(d1.prepare(`UPDATE alerts SET level=?, title=?, detail=?${reAck} WHERE id=?`)
          .bind(lvl, def.title[lvl], def.detail(live.value), open.id));
        open.level = lvl;
      }
    }
    // alerts whose metric is no longer watched (module switched off)
    for (const [k, open] of Object.entries(m.open)) {
      if (k === 'gateway' || k in m.state) continue;
      writes.push(d1.prepare('UPDATE alerts SET resolved_at=? WHERE id=?').bind(now, open.id));
      delete m.open[k];
    }
    const gw = m.open.gateway;
    const offline = m.gatewaySeen != null && now - m.gatewaySeen > GATEWAY_OFFLINE_MS;
    if (gw && !offline) {
      writes.push(d1.prepare('UPDATE alerts SET resolved_at=? WHERE id=?').bind(now, gw.id));
      delete m.open.gateway;
    } else if (!gw && offline) {
      const id = crypto.randomUUID();
      writes.push(d1.prepare(
        'INSERT INTO alerts(id,farm_id,metric,module,level,title,detail,started_at) VALUES(?,?,?,?,?,?,?,?)',
      ).bind(id, m.farmId, 'gateway', 'gateway', 'alarm', 'Холболт тасарсан', 'Хот айлын төхөөрөмжөөс 15 минут мэдээлэл ирээгүй', now));
      m.open.gateway = { id, level: 'alarm' };
    }
    if (writes.length) await d1.batch(writes);
    return writes.length > 0;
  }

  /* ---------------- RPC: called by the Worker ---------------- */
  async ingest(farmId: string, input: IngestInput, now = Date.now()): Promise<{ commands: { id: string; kind: CommandKind }[] }> {
    const m = await this.load(farmId);
    m.gatewaySeen = now;
    const sqlx = this.ctx.storage.sql;
    for (const r of input.readings) {
      if (!isMetric(r.metric) || !m.modules.includes(METRICS[r.metric].module)) continue;
      const ts = Math.max(now - RAW_KEEP, Math.min(r.ts ?? now, now));
      sqlx.exec('INSERT INTO raw(metric,ts,value) VALUES(?,?,?)', r.metric, ts, r.value);
      const cur = m.state[r.metric];
      if (!cur || ts >= cur.ts) m.state[r.metric] = { value: r.value, ts };
      // late data from a gateway that was offline: re-aggregate those buckets
      if (m.flushedTo != null && ts < m.flushedTo) m.flushedTo = Math.floor(ts / BUCKET) * BUCKET;
    }

    const cmdWrites: D1PreparedStatement[] = [];
    for (const a of input.acks ?? []) {
      const c = m.pending.find((p) => p.id === a.id);
      if (!c) continue;
      c.status = a.ok ? 'done' : 'failed';
      cmdWrites.push(this.env.DB.prepare('UPDATE commands SET status=?, done_at=? WHERE id=?').bind(c.status, now, c.id));
      this.broadcast({ t: 'command', command: { ...c } });
    }
    m.pending = m.pending.filter((p) => p.status === 'queued' || p.status === 'sent');
    const out = m.pending.filter((p) => p.status === 'queued');
    for (const c of out) {
      c.status = 'sent';
      cmdWrites.push(this.env.DB.prepare('UPDATE commands SET status=? WHERE id=?').bind('sent', c.id));
      this.broadcast({ t: 'command', command: { ...c } });
    }
    if (cmdWrites.length) await this.env.DB.batch(cmdWrites);

    const changed = await this.evaluate(m, now);
    await this.save();
    await this.ensureAlarm(now);
    this.broadcast({ t: 'state', state: m.state, gatewaySeen: m.gatewaySeen });
    if (changed) this.broadcast({ t: 'alerts' });
    return { commands: out.map((c) => ({ id: c.id, kind: c.kind })) };
  }

  async overview(farmId: string): Promise<{ state: Overview['state']; gatewaySeen: number | null; pending: Command[] }> {
    const m = await this.load(farmId);
    return { state: m.state, gatewaySeen: m.gatewaySeen, pending: m.pending };
  }

  async command(farmId: string, kind: CommandKind, userId: string, now = Date.now()): Promise<Command> {
    const m = await this.load(farmId);
    const existing = m.pending.find((p) => p.kind === kind);
    if (existing) return existing; // do not queue the same command twice
    const c: Command = { id: crypto.randomUUID(), kind, status: 'queued', createdAt: now };
    await this.db.insert(t.commands).values({ id: c.id, farmId, kind, requestedBy: userId, status: 'queued', createdAt: now });
    m.pending.push(c);
    await this.save();
    await this.ensureAlarm(now);
    this.broadcast({ t: 'command', command: c });
    return c;
  }

  async setThresholds(farmId: string, th: Thresholds) {
    const m = await this.load(farmId);
    m.thresholds = th;
    const changed = await this.evaluate(m, Date.now());
    await this.save();
    if (changed) this.broadcast({ t: 'alerts' });
  }

  /** a module was switched on or off (store, later) */
  async modulesChanged(farmId: string) {
    const m = await this.load(farmId);
    m.modules = await this.activeModules(farmId);
    for (const k of Object.keys(m.state) as Metric[]) if (!m.modules.includes(METRICS[k].module)) delete m.state[k];
    const changed = await this.evaluate(m, Date.now());
    await this.save();
    if (changed) this.broadcast({ t: 'alerts' });
  }

  /** the Worker changed an alert (ack / assign): tell the open apps */
  alertsChanged() { this.broadcast({ t: 'alerts' }); }

  async readings(farmId: string, metric: Metric, hours: number, now = Date.now()) {
    await this.load(farmId);
    const since = now - Math.min(hours, 48) * 3600_000;
    const rows = this.ctx.storage.sql.exec<{ b: number; v: number }>(
      `SELECT ts - (ts % ${BUCKET}) AS b, avg(value) AS v FROM raw WHERE metric=? AND ts>=? GROUP BY b ORDER BY b`,
      metric, since,
    ).toArray();
    return rows.map((r) => ({ ts: r.b, value: r.v }));
  }

  /* ---------------- WebSocket for the app ---------------- */
  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const farmId = new URL(req.url).searchParams.get('farm') ?? '';
    const m = await this.load(farmId);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].send(JSON.stringify({ t: 'state', state: m.state, gatewaySeen: m.gatewaySeen } satisfies LiveMsg));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  async webSocketClose(ws: WebSocket, code: number) { try { ws.close(code, 'bye'); } catch { /* already closed */ } }

  /* ---------------- every 5 minutes ---------------- */
  async alarm() {
    // always go through load(): it also upgrades state saved by older versions
    const farmId = this.m?.farmId ?? (await this.ctx.storage.get<Meta>('meta'))?.farmId;
    if (!farmId) return;
    const m = await this.load(farmId);
    const now = Date.now();
    const upto = Math.floor(now / BUCKET) * BUCKET;
    const from = m.flushedTo ?? upto - RAW_KEEP;
    const sqlx = this.ctx.storage.sql;

    // 1. 5-minute aggregates -> D1 (only finished buckets)
    const rows = sqlx.exec<{ metric: string; b: number; avg: number; min: number; max: number; n: number }>(
      `SELECT metric, ts - (ts % ${BUCKET}) AS b, avg(value) AS avg, min(value) AS min, max(value) AS max, count(*) AS n FROM raw WHERE ts>=? AND ts<? GROUP BY metric, b`,
      from, upto,
    ).toArray();
    const writes = rows.map((r) => this.env.DB.prepare(
      'INSERT INTO readings_5m(farm_id,metric,bucket,avg,min,max,n) VALUES(?,?,?,?,?,?,?) ' +
      'ON CONFLICT(farm_id,metric,bucket) DO UPDATE SET avg=excluded.avg, min=excluded.min, max=excluded.max, n=excluded.n',
    ).bind(m.farmId, r.metric, r.b, r.avg, r.min, r.max, r.n));
    if (m.gatewaySeen) writes.push(this.env.DB.prepare('UPDATE devices SET last_seen=? WHERE farm_id=?').bind(m.gatewaySeen, m.farmId));

    // 2. commands the gateway never answered
    for (const c of m.pending) {
      if (now - c.createdAt > COMMAND_TIMEOUT) {
        c.status = 'failed';
        writes.push(this.env.DB.prepare('UPDATE commands SET status=?, done_at=? WHERE id=?').bind('failed', now, c.id));
        this.broadcast({ t: 'command', command: { ...c } });
      }
    }
    m.pending = m.pending.filter((p) => p.status === 'queued' || p.status === 'sent');
    if (writes.length) await this.env.DB.batch(writes);
    m.flushedTo = upto;

    // 3. keep 48h of raw data
    sqlx.exec('DELETE FROM raw WHERE ts < ?', now - RAW_KEEP);

    // 4. gateway silent for too long -> alert
    const changed = await this.evaluate(m, now);
    await this.save();
    if (changed) this.broadcast({ t: 'alerts' });

    // keep ticking while there is something to watch; the next ingest restarts it otherwise
    const quiet = m.open.gateway && m.pending.length === 0 && (!m.gatewaySeen || now - m.gatewaySeen > RAW_KEEP);
    if (!quiet) await this.ctx.storage.setAlarm(now + BUCKET);
  }
}

