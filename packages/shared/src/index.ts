import { z } from 'zod';

/* ---------- auth ---------- */
// Монгол дугаар: 8 оронтой. Олон улсын дугаарыг дараа нэмнэ.
export const phoneSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, '').replace(/^\+?976/, ''))
  .pipe(z.string().regex(/^\d{8}$/, 'Утасны дугаар 8 оронтой байх ёстой'));
export const passwordSchema = z.string().min(8, 'Нууц үг дор хаяж 8 тэмдэгт байна').max(128);

export const registerInput = z.object({
  name: z.string().trim().min(1, 'Нэрээ оруулна уу').max(80),
  phone: phoneSchema,
  password: passwordSchema,
  farmName: z.string().trim().min(1, 'Аж ахуйн нэрээ оруулна уу').max(80),
});
export const loginInput = z.object({ phone: phoneSchema, password: z.string().min(1).max(128) });
export type RegisterInput = z.input<typeof registerInput>;
export type LoginInput = z.input<typeof loginInput>;

/* ---------- roles & modules ---------- */
export const ROLES = ['owner', 'helper'] as const;
export type Role = (typeof ROLES)[number];

export const MODULES = {
  registry: { name: 'Малын бүртгэл' },
  water: { name: 'Усны сав' },
  fence: { name: 'Цахилгаан хашаа' },
  feed: { name: 'Өвс тэжээл' },
  gps: { name: 'Малын байршил' },
  camera: { name: 'Камер' },
  gate: { name: 'Хаалга' },
  env: { name: 'Хашааны орчин' },
  drone: { name: 'Дрон' },
} as const;
export type ModuleId = keyof typeof MODULES;
// a new farm starts with what works without devices (the registry, the feed journal); the rest turn on from the
// store or by themselves when a gateway first sends that module's data
export const DEFAULT_MODULES: ModuleId[] = ['registry', 'feed'];

/* ---------- metrics & rules ---------- */
export type Level = 'ok' | 'warn' | 'alarm';
export type CommandKind = 'pump_on' | 'pump_off';

type MetricDef = {
  module: ModuleId;
  label: string;
  unit: string;
  /** lower is worse: alert when value drops below the threshold */
  warn: number;
  alarm: number;
  title: Record<Exclude<Level, 'ok'>, string>;
  detail: (v: number) => string;
  action?: { kind: CommandKind; label: string };
};

export const METRICS = {
  water_level: {
    module: 'water', label: 'Ус', unit: '%', warn: 35, alarm: 12,
    title: { warn: 'Ус багассан', alarm: 'Ус дуусах дөхлөө' },
    detail: (v) => `Усны сав ${Math.round(v)}%`,
    action: { kind: 'pump_on', label: 'Насос асаах' },
  },
  fence_kv: {
    module: 'fence', label: 'Хашаа', unit: 'кВ', warn: 6, alarm: 4,
    title: { warn: 'Хашааны хүчдэл буурсан', alarm: 'Хашаа тасарсан байж магадгүй' },
    detail: (v) => `Хүчдэл ${v.toFixed(1)} кВ`,
  },
  hay_days: {
    module: 'feed', label: 'Өвс', unit: 'хоног', warn: 8, alarm: 4,
    title: { warn: 'Өвс багассан', alarm: 'Өвс дуусах дөхлөө' },
    detail: (v) => `${Math.round(v)} хоног хүрнэ`,
  },
} satisfies Record<string, MetricDef>;
export type Metric = keyof typeof METRICS;
export const isMetric = (m: string): m is Metric => m in METRICS;

export type Thresholds = Partial<Record<Metric, { warn: number; alarm: number }>>;

export function levelFor(metric: Metric, value: number, t?: Thresholds): Level {
  const def = METRICS[metric];
  const warn = t?.[metric]?.warn ?? def.warn;
  const alarm = t?.[metric]?.alarm ?? def.alarm;
  if (value < alarm) return 'alarm';
  if (value < warn) return 'warn';
  return 'ok';
}

export function formatValue(metric: Metric, v: number): string {
  const u = METRICS[metric].unit;
  if (metric === 'fence_kv') return `${v.toFixed(1)} ${u}`;
  return u === '%' ? `${Math.round(v)}%` : `${Math.round(v)} ${u}`;
}

export const GATEWAY_OFFLINE_MS = 15 * 60 * 1000;

/* ---------- module pages: what the farmer set up (items), what happened (logs), what sensors measured ---------- */
/** modules whose page keeps its set-up and journal in the generic store */
export const STORE_MODULES = ['water', 'fence', 'gate', 'env', 'feed', 'drone', 'gps', 'camera'] as const;
export type StoreModule = (typeof STORE_MODULES)[number];
const ident = z.string().trim().regex(/^[A-Za-z0-9_-]{1,40}$/, 'Буруу дугаар');
/** a sensor: "<module>.<measure>" or "<module>.<measure>:<item id>", e.g. water.level:t1, env.temp:b2 */
export const SENSOR_KEY = /^(water|fence|gate|env|feed|drone|gps|camera)\.[a-z0-9_]{1,30}(:[A-Za-z0-9_-]{1,40})?$/;
const jsonData = z.record(z.string(), z.unknown()).refine((d) => JSON.stringify(d).length <= 16_000, 'Өгөгдөл хэт том байна');
export const modItemInput = z.object({ kind: z.string().trim().regex(/^[a-z0-9_]{1,30}$/), data: jsonData });
export const modLogInput = z.object({
  kind: z.string().trim().regex(/^[a-z0-9_]{1,30}$/), item: ident.nullable().optional(),
  ts: z.number().int().optional(), data: jsonData.default({}),
});
export type ModItem = { id: string; kind: string; data: Record<string, unknown>; updatedAt: number };
export type ModLog = { id: string; kind: string; item: string | null; ts: number; data: Record<string, unknown>; by: string | null };
/** last value and 5-minute history ([bucket, avg, min, max]) per sensor */
export type ModSensor = { v: number; ts: number; h: [number, number, number, number][] };
export type ModData = { module: StoreModule; items: ModItem[]; logs: ModLog[]; sensors: Record<string, ModSensor>; gateway: number | null };

/* ---------- gateway ingest ---------- */
export const ingestInput = z.object({
  readings: z
    .array(z.object({ metric: z.string(), value: z.number().finite(), ts: z.number().int().optional() }))
    .max(500)
    .default([]),
  acks: z.array(z.object({ id: z.string(), ok: z.boolean() })).max(50).optional(),
  /** any module sensor, see SENSOR_KEY; kept as 5-minute aggregates */
  sensors: z.array(z.object({ key: z.string().regex(SENSOR_KEY), value: z.number().finite(), ts: z.number().int().optional() })).max(1000).optional(),
  /** module events from devices (gate passages, drone flights, pump runs…) */
  events: z.array(z.object({ module: z.enum(STORE_MODULES), kind: z.string().regex(/^[a-z0-9_]{1,30}$/), item: z.string().max(40).optional(),
    ts: z.number().int(), data: z.record(z.string(), z.unknown()).optional() })).max(500).optional(),
  /** GPS collars: position fixes, collars are created on first report */
  gps: z.array(z.object({
    serial: z.string().trim().min(1).max(40),
    herd: z.enum(['sheep', 'cattle', 'horse', 'horse2', 'horse3']).optional(),
    battery: z.number().int().min(0).max(100).optional(),
    fixes: z.array(z.object({ ts: z.number().int(), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })).max(400),
  })).max(200).optional(),
  /** cameras (created/renamed on report) and what they detected */
  cameras: z.array(z.object({
    id: z.number().int().min(1).max(99), name: z.string().trim().min(1).max(60), scene: z.string().max(20).optional(), online: z.boolean().optional(),
  })).max(32).optional(),
  /** ear tags read by a fixed reader (pen entrance, crush) */
  rfid: z.array(z.object({ eid: z.string().max(40), ts: z.number().int(), reader: z.string().max(40).optional() })).max(2000).optional(),
  detections: z.array(z.object({
    camera: z.number().int().min(1).max(99), ts: z.number().int(), level: z.enum(['info', 'warn', 'alarm']),
    text: z.string().trim().min(1).max(120), confidence: z.number().int().min(0).max(100),
  })).max(200).optional(),
});
export type IngestInput = z.infer<typeof ingestInput>;

/* ---------- registry ---------- */
export const SPECIES = ['хонь', 'ямаа', 'үхэр', 'адуу', 'тэмээ'] as const;
/* ---------- RFID ear tags (ISO 11784/11785 FDX-B / HDX: 3-digit country or maker code + 12-digit national id) ---------- */
/** Pull a 15-digit animal EID out of whatever a reader sends:
 *  "982000123456789", "982 000123456789", "982_000123456789", "LA 982 000123456789", "0982000123456789\r\n", "A00000982000123456789"… */
/**
 * The chip number a reader sends, normalised; null when it is not one.
 * - ISO 11784/11785 FDX-B / HDX animal tags (134.2 kHz): 15 digits, e.g. 496000012345678. Readers add spaces, dashes,
 *   prefixes or leading zeros.
 * - UHF EPC Gen2 tags (860–960 MHz, fixed gate readers): 24 or 32 hex characters, kept as upper-case hex.
 * A line that is neither (two reads run together, a cut-off read) is rejected.
 */
export function parseEid(raw: string): string | null {
  const s = String(raw), h = s.trim().replace(/^EPC[:\s]*/i, '').replace(/[\s_-]/g, '');
  const fdxPadded = (d: string) => d.length > 15 && /^0+$/.test(d.slice(0, d.length - 15)) && !d.slice(-15).startsWith('000');
  if (/^(?:[0-9A-Fa-f]{24}|[0-9A-Fa-f]{32})$/.test(h)) return /^\d+$/.test(h) && fdxPadded(h) ? h.slice(-15) : h.toUpperCase();
  for (const g of s.match(/\d[\d _-]*\d/g) ?? []) {
    const d = g.replace(/[ _-]/g, '');
    if (d.length === 15 && !/^0+$/.test(d)) return d; // all zeros: a reader glitch, not a tag
    if (fdxPadded(d)) return d.slice(-15);
  }
  return null;
}
export const isEpc = (eid: string) => !/^\d{15}$/.test(eid);
export const EID_FORMAT_MSG = 'RFID дугаар буруу байна: 15 оронтой (FDX-B) эсвэл 24 тэмдэгттэй (UHF) байна';
export const eidSchema = z.string().trim().transform((v, ctx) => {
  const e = parseEid(v);
  if (!e) { ctx.addIssue({ code: 'custom', message: EID_FORMAT_MSG }); return z.NEVER; }
  return e;
});

export const EXIT_REASONS = ['Зарсан', 'Нядалсан', 'Хорогдсон', 'Алдсан'] as const;
const opt = <T extends z.ZodTypeAny>(t: T) => t.nullable().optional();
export const animalInput = z.object({
  tag: z.string().trim().min(1, 'Ээмгийн дугаар оруулна уу').max(40),
  species: z.enum(SPECIES),
  sex: z.enum(['эр', 'эм']),
  birthYear: z.number().int().min(1990).max(2100).nullable().optional(),
  name: z.string().trim().max(60).nullable().optional(),
  note: z.string().trim().max(400).nullable().optional(),
  eid: opt(eidSchema),
  breed: opt(z.string().trim().max(60)),
  color: opt(z.string().trim().max(60)),
  birthDate: opt(z.number().int()),
  damId: opt(z.string().max(40)),
  sireId: opt(z.string().max(40)),
  castrated: z.boolean().optional(),
  origin: opt(z.string().trim().max(120)),
});
/** edit, or take out of / back into the herd */
export const animalPatch = animalInput.partial().extend({
  exitAt: opt(z.number().int()),
  exitReason: opt(z.enum(EXIT_REASONS)),
  exitNote: opt(z.string().trim().max(400)),
  exitBuyer: opt(z.string().trim().max(120)),
  exitPrice: opt(z.number().int().min(0).max(1_000_000_000)),
});
export type AnimalInput = z.input<typeof animalInput>;

/* ---------- members & settings ---------- */
export const memberInput = z.object({ name: z.string().trim().min(1).max(80), phone: phoneSchema, password: passwordSchema });
export const thresholdsInput = z.record(z.string(), z.object({ warn: z.number(), alarm: z.number() }));
export const alertPatch = z.object({ ack: z.boolean().optional(), assignTo: z.string().nullable().optional() });
export const commandInput = z.object({ kind: z.enum(['pump_on', 'pump_off']) });

/* ---------- API shapes ---------- */
export type Me = { id: string; name: string; phone: string; farms: { id: string; name: string; role: Role }[] };
export type Member = { id: string; name: string; phone: string; role: Role };
export type Alert = {
  id: string; metric: string; level: Exclude<Level, 'ok'>; title: string; detail: string;
  module: string; action: { kind: CommandKind; label: string } | null;
  startedAt: number; ackedBy: string | null; ackedAt: number | null; assignedTo: string | null;
};
export type LiveValue = { value: number; ts: number };
export type Overview = {
  farm: { id: string; name: string }; role: Role;
  state: Partial<Record<Metric, LiveValue>>; gatewaySeen: number | null;
  alerts: Alert[]; animals: number; modules: ModuleId[]; members: Member[];
};
export type Animal = { id: string; tag: string; species: string; sex: string; birthYear: number | null; name: string | null; note: string | null; createdAt: number };
/** full registry record, for the registry module */
export type RegistryAnimal = Animal & {
  breed: string | null; color: string | null; eid: string | null; birthDate: number | null; damId: string | null; sireId: string | null;
  castrated: boolean; origin: string | null;
  exitAt: number | null; exitReason: string | null; exitNote: string | null; exitBuyer: string | null; exitPrice: number | null;
  /** the farm's own registration number, shown as HL-00001 */
  regNo: number | null;
};
export type RfidRead = { eid: string; ts: number; source: string };
export type GpsCollar = { id: string; serial: string; herd: string; battery: number; animalTag: string | null; fixes: [ts: number, lat: number, lng: number][] };
export type Camera = { id: number; name: string; scene: string; online: boolean };
export type CameraEvent = { id: string; cameraId: number; ts: number; level: 'info' | 'warn' | 'alarm'; text: string; confidence: number };
export type Command = { id: string; kind: CommandKind; status: 'queued' | 'sent' | 'done' | 'failed'; createdAt: number };
export type LiveMsg =
  | { t: 'state'; state: Overview['state']; gatewaySeen: number | null }
  | { t: 'alerts' }
  | { t: 'command'; command: Command };
