import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { Pool } from 'pg';
import * as schema from './schema.ts';

type PgDrizzle = ReturnType<typeof drizzlePg<typeof schema>>;

declare global {
  var _localPgPool: Pool | undefined;
  var _localPglite: PGlite | undefined;
  var _localDbInstance: PgDrizzle | undefined;
  var _localDbInitPromise: Promise<void> | undefined;
  var _localDbMode: 'postgres' | 'pglite' | undefined;
}

const BOOTSTRAP_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    external_id TEXT UNIQUE,
    email TEXT NOT NULL,
    display_name TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS personas (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    system_instruction TEXT NOT NULL,
    default_use_search BOOLEAN NOT NULL DEFAULT FALSE,
    default_thinking_level TEXT NOT NULL DEFAULT 'MEDIUM',
    is_starter BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS conversations (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    persona_id INTEGER REFERENCES personas(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    system_instruction TEXT NOT NULL DEFAULT '',
    use_search BOOLEAN NOT NULL DEFAULT FALSE,
    thinking_level TEXT NOT NULL DEFAULT 'MEDIUM',
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    context_window_size INTEGER NOT NULL DEFAULT 20,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS messages (
    id SERIAL PRIMARY KEY,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    grounding_chunks JSONB NOT NULL DEFAULT '[]'::jsonb,
    model_used TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_conversations_user_pinned_updated
    ON conversations (user_id, is_pinned DESC, updated_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
    ON messages (conversation_id, created_at ASC, id ASC);`,
];

function createDbInstance(): { db: PgDrizzle; mode: 'postgres' | 'pglite' } {
  if (global._localDbInstance && global._localDbMode) {
    return { db: global._localDbInstance, mode: global._localDbMode };
  }

  const hasExternalPg = Boolean(process.env.PGHOST && process.env.PGDATABASE);

  if (hasExternalPg) {
    if (!global._localPgPool) {
      global._localPgPool = new Pool({
        host: process.env.PGHOST,
        port: Number(process.env.PGPORT || 5432),
        user: process.env.PGUSER || 'postgres',
        password: process.env.PGPASSWORD || '',
        database: process.env.PGDATABASE,
        max: 10,
        connectionTimeoutMillis: 15000,
      });

      global._localPgPool.on('error', (err) => {
        console.error('Unexpected idle PostgreSQL pool error:', err);
      });
    }

    global._localDbInstance = drizzlePg(global._localPgPool, { schema });
    global._localDbMode = 'postgres';
    return { db: global._localDbInstance, mode: 'postgres' };
  }

  const dataDir = path.resolve(process.cwd(), '.pgdata');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  if (!global._localPglite) {
    global._localPglite = new PGlite(dataDir);
  }

  // PGlite and node-postgres Drizzle instances share the same pg-core query builder API.
  global._localDbInstance = drizzlePglite(global._localPglite, { schema }) as unknown as PgDrizzle;
  global._localDbMode = 'pglite';
  return { db: global._localDbInstance, mode: 'pglite' };
}

const instance = createDbInstance();
export const db = instance.db;
export const dbMode = instance.mode;

export async function ensureDatabaseReady(): Promise<void> {
  if (!global._localDbInitPromise) {
    global._localDbInitPromise = (async () => {
      if (global._localDbMode === 'pglite' && global._localPglite) {
        await global._localPglite.waitReady;
        for (const stmt of BOOTSTRAP_STATEMENTS) {
          await global._localPglite.exec(stmt);
        }
      } else if (global._localPgPool) {
        for (const stmt of BOOTSTRAP_STATEMENTS) {
          await global._localPgPool.query(stmt);
        }
      }
    })().catch((error) => {
      global._localDbInitPromise = undefined;
      throw error;
    });
  }
  await global._localDbInitPromise;
}
