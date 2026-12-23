import { sqliteTable, text, integer, real, primaryKey, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

const ts = (n: string) => integer(n, { mode: 'number' });

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  phone: text('phone').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: ts('created_at').notNull(),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(), // sha-256 of the cookie token
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: ts('expires_at').notNull(),
}, (t) => [index('sessions_user').on(t.userId)]);

export const farms = sqliteTable('farms', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: ts('created_at').notNull(),
});

export const farmMembers = sqliteTable('farm_members', {
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role', { enum: ['owner', 'helper'] }).notNull(),
}, (t) => [primaryKey({ columns: [t.farmId, t.userId] }), index('members_user').on(t.userId)]);

export const farmModules = sqliteTable('farm_modules', {
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  moduleId: text('module_id').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
}, (t) => [primaryKey({ columns: [t.farmId, t.moduleId] })]);

export const thresholds = sqliteTable('thresholds', {
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  metric: text('metric').notNull(),
  warn: real('warn').notNull(),
  alarm: real('alarm').notNull(),
}, (t) => [primaryKey({ columns: [t.farmId, t.metric] })]);

export const animals = sqliteTable('animals', {
  id: text('id').primaryKey(),
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  tag: text('tag').notNull(),
  species: text('species').notNull(),
  sex: text('sex').notNull(),
  birthYear: integer('birth_year'),
  name: text('name'),
  note: text('note'),
  breed: text('breed'),
  color: text('color'),
  eid: text('eid'),
  birthDate: ts('birth_date'),
  damId: text('dam_id'),
  sireId: text('sire_id'),
  castrated: integer('castrated', { mode: 'boolean' }).notNull().default(false),
  origin: text('origin'),
  exitAt: ts('exit_at'),
  exitReason: text('exit_reason'),
  exitNote: text('exit_note'),
  exitBuyer: text('exit_buyer'),
  exitPrice: integer('exit_price'),
  // the farm's own registration number (HL-00001…): given once, never reused or changed, independent of tags and chips
  regNo: integer('reg_no'),
  createdAt: ts('created_at').notNull(),
}, (t) => [uniqueIndex('animals_farm_tag').on(t.farmId, t.tag), uniqueIndex('animals_farm_eid').on(t.farmId, t.eid),
  uniqueIndex('animals_farm_regno').on(t.farmId, t.regNo)]);

/* every ear tag a fixed reader saw (counts at the pen entrance) */
export const rfidReads = sqliteTable('rfid_reads', {
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  eid: text('eid').notNull(),
  ts: ts('ts').notNull(),
  source: text('source').notNull(),
}, (t) => [primaryKey({ columns: [t.farmId, t.eid, t.ts] })]);

/* GPS collars and their position fixes */
export const collars = sqliteTable('collars', {
  id: text('id').primaryKey(),
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  animalId: text('animal_id').references(() => animals.id, { onDelete: 'set null' }),
  serial: text('serial').notNull(),
  herd: text('herd').notNull(),
  battery: integer('battery').notNull(),
  createdAt: ts('created_at').notNull(),
}, (t) => [uniqueIndex('collars_farm_serial').on(t.farmId, t.serial)]);

export const gpsFixes = sqliteTable('gps_fixes', {
  collarId: text('collar_id').notNull().references(() => collars.id, { onDelete: 'cascade' }),
  ts: ts('ts').notNull(),
  lat: real('lat').notNull(),
  lng: real('lng').notNull(),
}, (t) => [primaryKey({ columns: [t.collarId, t.ts] })]);

/* cameras and what they detected */
export const cameras = sqliteTable('cameras', {
  id: integer('id').notNull(),
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  scene: text('scene').notNull(),
  online: integer('online', { mode: 'boolean' }).notNull().default(true),
}, (t) => [primaryKey({ columns: [t.farmId, t.id] })]);

export const cameraEvents = sqliteTable('camera_events', {
  id: text('id').primaryKey(),
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  cameraId: integer('camera_id').notNull(),
  ts: ts('ts').notNull(),
  level: text('level', { enum: ['info', 'warn', 'alarm'] }).notNull(),
  text: text('text').notNull(),
  confidence: integer('confidence').notNull(),
}, (t) => [index('camera_events_farm').on(t.farmId, t.ts)]);

export const devices = sqliteTable('devices', {
  id: text('id').primaryKey(),
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  lastSeen: ts('last_seen'),
  createdAt: ts('created_at').notNull(),
}, (t) => [index('devices_farm').on(t.farmId)]);

export const alerts = sqliteTable('alerts', {
  id: text('id').primaryKey(),
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  metric: text('metric').notNull(),
  module: text('module').notNull(),
  level: text('level', { enum: ['warn', 'alarm'] }).notNull(),
  title: text('title').notNull(),
  detail: text('detail').notNull(),
  actionKind: text('action_kind'),
  actionLabel: text('action_label'),
  startedAt: ts('started_at').notNull(),
  ackedBy: text('acked_by'),
  ackedAt: ts('acked_at'),
  assignedTo: text('assigned_to'),
  resolvedAt: ts('resolved_at'),
}, (t) => [index('alerts_open').on(t.farmId, t.resolvedAt)]);

export const commands = sqliteTable('commands', {
  id: text('id').primaryKey(),
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  requestedBy: text('requested_by').notNull(),
  status: text('status', { enum: ['queued', 'sent', 'done', 'failed'] }).notNull(),
  createdAt: ts('created_at').notNull(),
  doneAt: ts('done_at'),
}, (t) => [index('commands_farm').on(t.farmId, t.createdAt)]);

export const readings5m = sqliteTable('readings_5m', {
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  metric: text('metric').notNull(),
  bucket: ts('bucket').notNull(),
  avg: real('avg').notNull(),
  min: real('min').notNull(),
  max: real('max').notNull(),
  n: integer('n').notNull(),
}, (t) => [primaryKey({ columns: [t.farmId, t.metric, t.bucket] })]);

/* module pages: the farmer's set-up (tanks, fence lines, gates, barns, feeds…), a journal, sensor aggregates */
export const modItems = sqliteTable('mod_items', {
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  module: text('module').notNull(),
  id: text('id').notNull(),
  kind: text('kind').notNull(),
  data: text('data').notNull(),
  updatedAt: ts('updated_at').notNull(),
}, (t) => [primaryKey({ columns: [t.farmId, t.module, t.id] })]);

export const modLogs = sqliteTable('mod_logs', {
  id: text('id').primaryKey(),
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  module: text('module').notNull(),
  kind: text('kind').notNull(),
  item: text('item'),
  ts: ts('ts').notNull(),
  data: text('data').notNull(),
  by: text('by'),
}, (t) => [index('mod_logs_farm').on(t.farmId, t.module, t.ts)]);

export const sensor5m = sqliteTable('sensor_5m', {
  farmId: text('farm_id').notNull().references(() => farms.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  bucket: ts('bucket').notNull(),
  sum: real('sum').notNull(),
  n: integer('n').notNull(),
  min: real('min').notNull(),
  max: real('max').notNull(),
  last: real('last').notNull(),
  lastTs: ts('last_ts').notNull(),
}, (t) => [primaryKey({ columns: [t.farmId, t.key, t.bucket] })]);
