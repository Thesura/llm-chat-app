import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db, ensureDatabaseReady } from './index.ts';
import { conversations, messages, personas, users } from './schema.ts';
import type {
  AttachmentPayload,
  ConversationRecord,
  GroundingSource,
  MessageRecord,
  PersonaRecord,
  ThinkingDepth,
  WorkspaceUser,
} from '../shared/types.ts';

const DEFAULT_EXTERNAL_ID = 'local-workspace';
const DEFAULT_EMAIL = 'studio@local.postgres';
const DEFAULT_DISPLAY_NAME = 'Local Studio';

const STARTER_PERSONAS: Array<{
  name: string;
  description: string;
  systemInstruction: string;
  defaultUseSearch: boolean;
  defaultThinkingLevel: ThinkingDepth;
}> = [
  {
    name: 'Technical Reviewer',
    description: 'Pragmatic senior engineer focused on architecture, edge cases, and clean TypeScript.',
    systemInstruction:
      'You are a senior systems and full-stack software architect. Review code, diagrams, and technical proposals rigorously. Point out concurrency risks, schema bottlenecks, and security edge cases concisely with concrete code examples.',
    defaultUseSearch: false,
    defaultThinkingLevel: 'HIGH',
  },
  {
    name: 'Web Research Analyst',
    description: 'Verifies current facts, release notes, and benchmarks using live Google Search.',
    systemInstruction:
      'You are a careful research analyst. Ground factual claims in up-to-date web sources when search is enabled. Distinguish verified facts from inference, keep summaries structured, and highlight dates and versions explicitly.',
    defaultUseSearch: true,
    defaultThinkingLevel: 'MEDIUM',
  },
  {
    name: 'Prompt Architect',
    description: 'Helps craft, critique, and test structured system instructions and few-shot prompts.',
    systemInstruction:
      'You are a prompt engineering specialist. When given a task or draft prompt, analyze ambiguities, suggest tighter constraints, output formats, and edge-case guardrails, and provide ready-to-test system instructions.',
    defaultUseSearch: false,
    defaultThinkingLevel: 'MEDIUM',
  },
  {
    name: 'Editorial Copy Editor',
    description: 'Sharpens clarity, tone, and structure for technical docs and product writing.',
    systemInstruction:
      'You are a crisp editorial writer and copy editor. Eliminate fluff, tighten passive phrasing, preserve the author voice, and present revised drafts cleanly alongside brief notes on key edits.',
    defaultUseSearch: false,
    defaultThinkingLevel: 'LOW',
  },
];

function serializeUser(row: typeof users.$inferSelect): WorkspaceUser {
  return {
    id: row.id,
    externalId: row.externalId,
    email: row.email,
    displayName: row.displayName,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializePersona(row: typeof personas.$inferSelect): PersonaRecord {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    description: row.description,
    systemInstruction: row.systemInstruction,
    defaultUseSearch: row.defaultUseSearch,
    defaultThinkingLevel: (row.defaultThinkingLevel as ThinkingDepth) || 'MEDIUM',
    isStarter: row.isStarter,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeConversation(
  row: typeof conversations.$inferSelect,
  extras?: { messageCount?: number; lastMessagePreview?: string }
): ConversationRecord {
  return {
    id: row.id,
    userId: row.userId,
    personaId: row.personaId,
    title: row.title,
    systemInstruction: row.systemInstruction,
    useSearch: row.useSearch,
    thinkingLevel: (row.thinkingLevel as ThinkingDepth) || 'MEDIUM',
    isPinned: row.isPinned,
    contextWindowSize: row.contextWindowSize,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(extras ?? {}),
  };
}

function serializeMessage(row: typeof messages.$inferSelect): MessageRecord {
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role === 'model' ? 'model' : 'user',
    content: row.content,
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    groundingChunks: Array.isArray(row.groundingChunks) ? row.groundingChunks : [],
    modelUsed: row.modelUsed,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function ensureWorkspaceUser(): Promise<WorkspaceUser> {
  try {
    await ensureDatabaseReady();
    const upserted = await db
      .insert(users)
      .values({
        externalId: DEFAULT_EXTERNAL_ID,
        email: DEFAULT_EMAIL,
        displayName: DEFAULT_DISPLAY_NAME,
      })
      .onConflictDoUpdate({
        target: users.externalId,
        set: { email: DEFAULT_EMAIL },
      })
      .returning();

    const user = upserted[0];

    const existingPersonas = await db
      .select({ id: personas.id })
      .from(personas)
      .where(eq(personas.userId, user.id))
      .limit(1);

    if (existingPersonas.length === 0) {
      await db.insert(personas).values(
        STARTER_PERSONAS.map((preset) => ({
          userId: user.id,
          name: preset.name,
          description: preset.description,
          systemInstruction: preset.systemInstruction,
          defaultUseSearch: preset.defaultUseSearch,
          defaultThinkingLevel: preset.defaultThinkingLevel,
          isStarter: true,
        }))
      );
    }

    return serializeUser(user);
  } catch (error) {
    console.error('Failed to initialize workspace user:', error);
    throw new Error('Local PostgreSQL workspace initialization failed.', { cause: error });
  }
}

export async function listPersonas(userId: number, query?: string): Promise<PersonaRecord[]> {
  try {
    await ensureDatabaseReady();
    const trimmed = query?.trim();
    const rows = trimmed
      ? await db
          .select()
          .from(personas)
          .where(
            and(
              eq(personas.userId, userId),
              or(
                ilike(personas.name, `%${trimmed}%`),
                ilike(personas.description, `%${trimmed}%`),
                ilike(personas.systemInstruction, `%${trimmed}%`)
              )
            )
          )
          .orderBy(desc(personas.updatedAt), asc(personas.id))
      : await db
          .select()
          .from(personas)
          .where(eq(personas.userId, userId))
          .orderBy(asc(personas.isStarter), desc(personas.updatedAt), asc(personas.id));

    return rows.map(serializePersona);
  } catch (error) {
    console.error('Failed to list personas:', error);
    throw new Error('Could not load saved personas from PostgreSQL.', { cause: error });
  }
}

export async function getPersonaById(
  userId: number,
  personaId: number
): Promise<PersonaRecord | null> {
  try {
    await ensureDatabaseReady();
    const rows = await db
      .select()
      .from(personas)
      .where(and(eq(personas.id, personaId), eq(personas.userId, userId)))
      .limit(1);
    return rows[0] ? serializePersona(rows[0]) : null;
  } catch (error) {
    console.error('Failed to fetch persona:', error);
    throw new Error('Could not load persona details.', { cause: error });
  }
}

export async function createPersona(
  userId: number,
  input: {
    name: string;
    description?: string;
    systemInstruction: string;
    defaultUseSearch?: boolean;
    defaultThinkingLevel?: ThinkingDepth;
  }
): Promise<PersonaRecord> {
  try {
    await ensureDatabaseReady();
    const inserted = await db
      .insert(personas)
      .values({
        userId,
        name: input.name.trim(),
        description: (input.description ?? '').trim(),
        systemInstruction: input.systemInstruction.trim(),
        defaultUseSearch: Boolean(input.defaultUseSearch),
        defaultThinkingLevel: input.defaultThinkingLevel ?? 'MEDIUM',
        isStarter: false,
      })
      .returning();

    return serializePersona(inserted[0]);
  } catch (error) {
    console.error('Failed to create persona:', error);
    throw new Error('Could not save persona to PostgreSQL.', { cause: error });
  }
}

export async function updatePersona(
  userId: number,
  personaId: number,
  patch: Partial<{
    name: string;
    description: string;
    systemInstruction: string;
    defaultUseSearch: boolean;
    defaultThinkingLevel: ThinkingDepth;
  }>
): Promise<PersonaRecord | null> {
  try {
    await ensureDatabaseReady();
    const updates: Partial<typeof personas.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (patch.name !== undefined) updates.name = patch.name.trim();
    if (patch.description !== undefined) updates.description = patch.description.trim();
    if (patch.systemInstruction !== undefined) {
      updates.systemInstruction = patch.systemInstruction.trim();
    }
    if (patch.defaultUseSearch !== undefined) {
      updates.defaultUseSearch = patch.defaultUseSearch;
    }
    if (patch.defaultThinkingLevel !== undefined) {
      updates.defaultThinkingLevel = patch.defaultThinkingLevel;
    }

    const updated = await db
      .update(personas)
      .set(updates)
      .where(and(eq(personas.id, personaId), eq(personas.userId, userId)))
      .returning();

    return updated[0] ? serializePersona(updated[0]) : null;
  } catch (error) {
    console.error('Failed to update persona:', error);
    throw new Error('Could not update persona.', { cause: error });
  }
}

export async function deletePersona(userId: number, personaId: number): Promise<boolean> {
  try {
    await ensureDatabaseReady();
    const deleted = await db
      .delete(personas)
      .where(and(eq(personas.id, personaId), eq(personas.userId, userId)))
      .returning({ id: personas.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete persona:', error);
    throw new Error('Could not delete persona.', { cause: error });
  }
}

export async function listConversations(
  userId: number,
  searchQuery?: string
): Promise<ConversationRecord[]> {
  try {
    await ensureDatabaseReady();
    const trimmed = searchQuery?.trim();

    let matchingIds: number[] | null = null;
    if (trimmed) {
      const pattern = `%${trimmed}%`;
      const matched = await db
        .selectDistinct({ id: conversations.id })
        .from(conversations)
        .leftJoin(messages, eq(messages.conversationId, conversations.id))
        .where(
          and(
            eq(conversations.userId, userId),
            or(
              ilike(conversations.title, pattern),
              ilike(conversations.systemInstruction, pattern),
              ilike(messages.content, pattern)
            )
          )
        );
      matchingIds = matched.map((m) => m.id);
      if (matchingIds.length === 0) {
        return [];
      }
    }

    const rows = await db
      .select()
      .from(conversations)
      .where(
        matchingIds
          ? and(
              eq(conversations.userId, userId),
              sql`${conversations.id} IN (${sql.join(
                matchingIds.map((id) => sql`${id}`),
                sql`, `
              )})`
            )
          : eq(conversations.userId, userId)
      )
      .orderBy(desc(conversations.isPinned), desc(conversations.updatedAt), desc(conversations.id));

    const statsRows = await db
      .select({
        conversationId: messages.conversationId,
        count: sql<number>`count(*)::int`,
      })
      .from(messages)
      .groupBy(messages.conversationId);

    const countMap = new Map<number, number>();
    for (const stat of statsRows) {
      countMap.set(stat.conversationId, Number(stat.count));
    }

    return rows.map((row) =>
      serializeConversation(row, {
        messageCount: countMap.get(row.id) ?? 0,
      })
    );
  } catch (error) {
    console.error('Failed to list conversations:', error);
    throw new Error('Could not load conversation history from PostgreSQL.', { cause: error });
  }
}

export async function createConversation(
  userId: number,
  input: {
    title?: string;
    personaId?: number | null;
    systemInstruction?: string;
    useSearch?: boolean;
    thinkingLevel?: ThinkingDepth;
    contextWindowSize?: number;
  }
): Promise<ConversationRecord> {
  try {
    await ensureDatabaseReady();
    let resolvedInstruction = input.systemInstruction ?? '';
    let resolvedSearch = input.useSearch ?? false;
    let resolvedThinking: ThinkingDepth = input.thinkingLevel ?? 'MEDIUM';
    let resolvedPersonaId: number | null = input.personaId ?? null;

    if (resolvedPersonaId !== null) {
      const persona = await getPersonaById(userId, resolvedPersonaId);
      if (persona) {
        if (input.systemInstruction === undefined) {
          resolvedInstruction = persona.systemInstruction;
        }
        if (input.useSearch === undefined) {
          resolvedSearch = persona.defaultUseSearch;
        }
        if (input.thinkingLevel === undefined) {
          resolvedThinking = persona.defaultThinkingLevel;
        }
      } else {
        resolvedPersonaId = null;
      }
    }

    const inserted = await db
      .insert(conversations)
      .values({
        userId,
        personaId: resolvedPersonaId,
        title: (input.title || 'New Chat').trim(),
        systemInstruction: resolvedInstruction,
        useSearch: resolvedSearch,
        thinkingLevel: resolvedThinking,
        isPinned: false,
        contextWindowSize: input.contextWindowSize ?? 20,
      })
      .returning();

    return serializeConversation(inserted[0], { messageCount: 0 });
  } catch (error) {
    console.error('Failed to create conversation:', error);
    throw new Error('Could not create a new conversation.', { cause: error });
  }
}

export async function updateConversation(
  userId: number,
  conversationId: number,
  patch: Partial<{
    title: string;
    personaId: number | null;
    systemInstruction: string;
    useSearch: boolean;
    thinkingLevel: ThinkingDepth;
    isPinned: boolean;
    contextWindowSize: number;
  }>
): Promise<ConversationRecord | null> {
  try {
    await ensureDatabaseReady();
    const updates: Partial<typeof conversations.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (patch.title !== undefined) updates.title = patch.title.trim() || 'Untitled Chat';
    if (patch.personaId !== undefined) updates.personaId = patch.personaId;
    if (patch.systemInstruction !== undefined) updates.systemInstruction = patch.systemInstruction;
    if (patch.useSearch !== undefined) updates.useSearch = patch.useSearch;
    if (patch.thinkingLevel !== undefined) updates.thinkingLevel = patch.thinkingLevel;
    if (patch.isPinned !== undefined) updates.isPinned = patch.isPinned;
    if (patch.contextWindowSize !== undefined) {
      updates.contextWindowSize = Math.max(4, Math.min(60, patch.contextWindowSize));
    }

    const updated = await db
      .update(conversations)
      .set(updates)
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
      .returning();

    return updated[0] ? serializeConversation(updated[0]) : null;
  } catch (error) {
    console.error('Failed to update conversation:', error);
    throw new Error('Could not update conversation settings.', { cause: error });
  }
}

export async function deleteConversation(
  userId: number,
  conversationId: number
): Promise<boolean> {
  try {
    await ensureDatabaseReady();
    const deleted = await db
      .delete(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
      .returning({ id: conversations.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete conversation:', error);
    throw new Error('Could not delete conversation.', { cause: error });
  }
}

export async function getConversationWithMessages(
  userId: number,
  conversationId: number,
  limit = 100
): Promise<{ conversation: ConversationRecord; messages: MessageRecord[] } | null> {
  try {
    await ensureDatabaseReady();
    const convRows = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
      .limit(1);

    if (!convRows[0]) return null;

    const msgRows = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(asc(messages.createdAt), asc(messages.id))
      .limit(limit);

    return {
      conversation: serializeConversation(convRows[0], { messageCount: msgRows.length }),
      messages: msgRows.map(serializeMessage),
    };
  } catch (error) {
    console.error('Failed to load conversation messages:', error);
    throw new Error('Could not load messages for this conversation.', { cause: error });
  }
}

export async function insertMessage(input: {
  conversationId: number;
  role: 'user' | 'model';
  content: string;
  attachments?: AttachmentPayload[];
  groundingChunks?: GroundingSource[];
  modelUsed?: string;
}): Promise<MessageRecord> {
  try {
    await ensureDatabaseReady();
    const inserted = await db
      .insert(messages)
      .values({
        conversationId: input.conversationId,
        role: input.role,
        content: input.content,
        attachments: input.attachments ?? [],
        groundingChunks: input.groundingChunks ?? [],
        modelUsed: input.modelUsed ?? 'gemini-4-hydrogen',
      })
      .returning();

    await db
      .update(conversations)
      .set({ updatedAt: new Date() })
      .where(eq(conversations.id, input.conversationId));

    return serializeMessage(inserted[0]);
  } catch (error) {
    console.error('Failed to persist message:', error);
    throw new Error('Could not save message to PostgreSQL.', { cause: error });
  }
}

export async function getRecentContextMessages(
  conversationId: number,
  windowSize: number
): Promise<MessageRecord[]> {
  try {
    await ensureDatabaseReady();
    const recentDesc = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(Math.max(1, windowSize));

    return recentDesc.reverse().map(serializeMessage);
  } catch (error) {
    console.error('Failed to fetch conversation context window:', error);
    throw new Error('Could not retrieve context window from PostgreSQL.', { cause: error });
  }
}
