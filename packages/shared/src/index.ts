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
} as const;
export type ModuleId = keyof typeof MODULES;
// no store yet: a new farm starts with these on
export const DEFAULT_MODULES: ModuleId[] = ['registry', 'water', 'fence', 'feed'];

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

/* ---------- gateway ingest ---------- */
export const ingestInput = z.object({
  readings: z
    .array(z.object({ metric: z.string(), value: z.number().finite(), ts: z.number().int().optional() }))
    .max(500)
    .default([]),
  acks: z.array(z.object({ id: z.string(), ok: z.boolean() })).max(50).optional(),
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
  detections: z.array(z.object({
    camera: z.number().int().min(1).max(99), ts: z.number().int(), level: z.enum(['info', 'warn', 'alarm']),
    text: z.string().trim().min(1).max(120), confidence: z.number().int().min(0).max(100),
  })).max(200).optional(),
});
export type IngestInput = z.infer<typeof ingestInput>;

/* ---------- registry ---------- */
export const SPECIES = ['хонь', 'ямаа', 'үхэр', 'адуу', 'тэмээ'] as const;
export const animalInput = z.object({
  tag: z.string().trim().min(1, 'Ээмгийн дугаар оруулна уу').max(40),
  species: z.enum(SPECIES),
  sex: z.enum(['эр', 'эм']),
  birthYear: z.number().int().min(1990).max(2100).nullable().optional(),
  name: z.string().trim().max(60).nullable().optional(),
  note: z.string().trim().max(400).nullable().optional(),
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
export type RegistryAnimal = Animal & { breed: string | null; color: string | null; eid: string | null; birthDate: number | null; damId: string | null; sireId: string | null };
export type GpsCollar = { id: string; serial: string; herd: string; battery: number; animalTag: string | null; fixes: [ts: number, lat: number, lng: number][] };
export type Camera = { id: number; name: string; scene: string; online: boolean };
export type CameraEvent = { id: string; cameraId: number; ts: number; level: 'info' | 'warn' | 'alarm'; text: string; confidence: number };
export type Command = { id: string; kind: CommandKind; status: 'queued' | 'sent' | 'done' | 'failed'; createdAt: number };
export type LiveMsg =
  | { t: 'state'; state: Overview['state']; gatewaySeen: number | null }
  | { t: 'alerts' }
  | { t: 'command'; command: Command };
