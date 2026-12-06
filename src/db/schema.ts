import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { AttachmentPayload, GroundingSource } from '../shared/types.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  externalId: text('external_id').unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const personas = pgTable('personas', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  systemInstruction: text('system_instruction').notNull(),
  defaultUseSearch: boolean('default_use_search').notNull().default(false),
  defaultThinkingLevel: text('default_thinking_level').notNull().default('MEDIUM'),
  isStarter: boolean('is_starter').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const conversations = pgTable('conversations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  personaId: integer('persona_id').references(() => personas.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  systemInstruction: text('system_instruction').notNull().default(''),
  useSearch: boolean('use_search').notNull().default(false),
  thinkingLevel: text('thinking_level').notNull().default('MEDIUM'),
  isPinned: boolean('is_pinned').notNull().default(false),
  contextWindowSize: integer('context_window_size').notNull().default(20),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  conversationId: integer('conversation_id')
    .references(() => conversations.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(),
  content: text('content').notNull(),
  attachments: jsonb('attachments').$type<AttachmentPayload[]>().notNull().default([]),
  groundingChunks: jsonb('grounding_chunks').$type<GroundingSource[]>().notNull().default([]),
  modelUsed: text('model_used').notNull().default('gemini-4-hydrogen'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  personas: many(personas),
  conversations: many(conversations),
}));

export const personasRelations = relations(personas, ({ one, many }) => ({
  owner: one(users, {
    fields: [personas.userId],
    references: [users.id],
  }),
  conversations: many(conversations),
}));

export const conversationsRelations = relations(conversations, ({ one, many }) => ({
  owner: one(users, {
    fields: [conversations.userId],
    references: [users.id],
  }),
  persona: one(personas, {
    fields: [conversations.personaId],
    references: [personas.id],
  }),
  messages: many(messages),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
}));
