import { sqliteTable, text, integer, primaryKey } from 'drizzle-orm/sqlite-core';
export const posState = sqliteTable('pos_state', {
  userId: text('user_id').primaryKey(),
  revision: integer('revision').notNull().default(0),
  payload: text('payload').notNull(),
  updatedAt: text('updated_at').notNull(),
});
export const loggroImports = sqliteTable('loggro_imports', {
  batchId: text('batch_id').primaryKey(),
  payload: text('payload').notNull(),
  importedAt: text('imported_at').notNull(),
});
export const posUsers=sqliteTable('pos_users',{owner:text('owner').notNull(),username:text('username').notNull(),role:text('role').notNull(),salt:text('salt').notNull(),hash:text('hash').notNull(),mustChange:integer('must_change').notNull().default(1)},t=>[primaryKey({columns:[t.owner,t.username]})]);
export const posSessions=sqliteTable('pos_sessions',{token:text('token').primaryKey(),owner:text('owner').notNull(),username:text('username').notNull(),expires:integer('expires').notNull()});
export const posLoginAttempts=sqliteTable('pos_login_attempts',{owner:text('owner').notNull(),username:text('username').notNull(),count:integer('count').notNull(),untilAt:integer('until_at').notNull()},t=>[primaryKey({columns:[t.owner,t.username]})]);
