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
  createdAt: ts('created_at').notNull(),
}, (t) => [uniqueIndex('animals_farm_tag').on(t.farmId, t.tag)]);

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
