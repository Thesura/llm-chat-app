import 'dotenv/config';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { dbMode } from './src/db/index.ts';
import {
  createConversation,
  createPersona,
  deleteConversation,
  deletePersona,
  ensureWorkspaceUser,
  getConversationWithMessages,
  getRecentContextMessages,
  insertMessage,
  listConversations,
  listPersonas,
  updateConversation,
  updatePersona,
} from './src/db/repository.ts';
import {
  formatGeminiErrorMessage,
  GEMINI_MODEL,
  streamGeminiChat,
} from './src/server/gemini.ts';
import type { AttachmentPayload, ThinkingDepth } from './src/shared/types.ts';

const app = express();
app.use(express.json({ limit: '20mb' }));

const VALID_THINKING: ThinkingDepth[] = ['LOW', 'MEDIUM', 'HIGH'];

function parseId(raw: string | string[] | undefined): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizeThinking(value: unknown, fallback: ThinkingDepth = 'MEDIUM'): ThinkingDepth {
  if (typeof value === 'string' && VALID_THINKING.includes(value as ThinkingDepth)) {
    return value as ThinkingDepth;
  }
  return fallback;
}

function deriveThreadTitle(prompt: string, attachments: AttachmentPayload[]): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (cleaned) {
    return cleaned.length > 48 ? `${cleaned.slice(0, 45).trimEnd()}...` : cleaned;
  }
  if (attachments.length > 0) {
    return `Review: ${attachments[0].name}`.slice(0, 48);
  }
  return 'New Chat';
}

function sanitizeAttachmentsForStorage(attachments: AttachmentPayload[]): AttachmentPayload[] {
  return attachments.map((att) => {
    const isImage = att.mimeType.startsWith('image/');
    const withinBinaryCap = (att.base64Data?.length ?? 0) <= 2_000_000;
    return {
      name: att.name,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      previewDataUrl: isImage && withinBinaryCap ? att.previewDataUrl : undefined,
      base64Data: withinBinaryCap ? att.base64Data : undefined,
      textContent: att.textContent ? att.textContent.slice(0, 80_000) : undefined,
    };
  });
}

// Workspace & local PostgreSQL status
app.get('/api/workspace', async (_req: Request, res: Response) => {
  try {
    const user = await ensureWorkspaceUser();
    res.json({ user, storageEngine: dbMode === 'postgres' ? 'postgresql' : 'local-postgresql' });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to initialize workspace.',
    });
  }
});

// Personas CRUD
app.get('/api/personas', async (req: Request, res: Response) => {
  try {
    const user = await ensureWorkspaceUser();
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const items = await listPersonas(user.id, q);
    res.json({ personas: items });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to load personas.',
    });
  }
});

app.post('/api/personas', async (req: Request, res: Response) => {
  try {
    const user = await ensureWorkspaceUser();
    const { name, description, systemInstruction, defaultUseSearch, defaultThinkingLevel } =
      req.body ?? {};

    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Persona name is required.' });
      return;
    }
    if (typeof systemInstruction !== 'string' || !systemInstruction.trim()) {
      res.status(400).json({ error: 'System instruction is required.' });
      return;
    }

    const created = await createPersona(user.id, {
      name,
      description: typeof description === 'string' ? description : '',
      systemInstruction,
      defaultUseSearch: Boolean(defaultUseSearch),
      defaultThinkingLevel: normalizeThinking(defaultThinkingLevel, 'MEDIUM'),
    });
    res.status(201).json({ persona: created });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to create persona.',
    });
  }
});

app.patch('/api/personas/:id', async (req: Request, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid persona ID.' });
      return;
    }
    const user = await ensureWorkspaceUser();
    const body = req.body ?? {};
    const updated = await updatePersona(user.id, id, {
      ...(typeof body.name === 'string' ? { name: body.name } : {}),
      ...(typeof body.description === 'string' ? { description: body.description } : {}),
      ...(typeof body.systemInstruction === 'string'
        ? { systemInstruction: body.systemInstruction }
        : {}),
      ...(typeof body.defaultUseSearch === 'boolean'
        ? { defaultUseSearch: body.defaultUseSearch }
        : {}),
      ...(body.defaultThinkingLevel !== undefined
        ? { defaultThinkingLevel: normalizeThinking(body.defaultThinkingLevel) }
        : {}),
    });

    if (!updated) {
      res.status(404).json({ error: 'Persona not found.' });
      return;
    }
    res.json({ persona: updated });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to update persona.',
    });
  }
});

app.delete('/api/personas/:id', async (req: Request, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid persona ID.' });
      return;
    }
    const user = await ensureWorkspaceUser();
    const deleted = await deletePersona(user.id, id);
    if (!deleted) {
      res.status(404).json({ error: 'Persona not found.' });
      return;
    }
    res.status(204).end();
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to delete persona.',
    });
  }
});

// Conversations CRUD
app.get('/api/conversations', async (req: Request, res: Response) => {
  try {
    const user = await ensureWorkspaceUser();
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const items = await listConversations(user.id, q);
    res.json({ conversations: items });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to load conversations.',
    });
  }
});

app.post('/api/conversations', async (req: Request, res: Response) => {
  try {
    const user = await ensureWorkspaceUser();
    const body = req.body ?? {};
    const created = await createConversation(user.id, {
      title: typeof body.title === 'string' ? body.title : undefined,
      personaId:
        typeof body.personaId === 'number' && Number.isInteger(body.personaId)
          ? body.personaId
          : null,
      systemInstruction:
        typeof body.systemInstruction === 'string' ? body.systemInstruction : undefined,
      useSearch: typeof body.useSearch === 'boolean' ? body.useSearch : undefined,
      thinkingLevel:
        body.thinkingLevel !== undefined
          ? normalizeThinking(body.thinkingLevel)
          : undefined,
      contextWindowSize:
        typeof body.contextWindowSize === 'number' ? body.contextWindowSize : undefined,
    });
    res.status(201).json({ conversation: created });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to create conversation.',
    });
  }
});

app.patch('/api/conversations/:id', async (req: Request, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const user = await ensureWorkspaceUser();
    const body = req.body ?? {};

    const updated = await updateConversation(user.id, id, {
      ...(typeof body.title === 'string' ? { title: body.title } : {}),
      ...(body.personaId === null || typeof body.personaId === 'number'
        ? { personaId: body.personaId }
        : {}),
      ...(typeof body.systemInstruction === 'string'
        ? { systemInstruction: body.systemInstruction }
        : {}),
      ...(typeof body.useSearch === 'boolean' ? { useSearch: body.useSearch } : {}),
      ...(body.thinkingLevel !== undefined
        ? { thinkingLevel: normalizeThinking(body.thinkingLevel) }
        : {}),
      ...(typeof body.isPinned === 'boolean' ? { isPinned: body.isPinned } : {}),
      ...(typeof body.contextWindowSize === 'number'
        ? { contextWindowSize: body.contextWindowSize }
        : {}),
    });

    if (!updated) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ conversation: updated });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to update conversation.',
    });
  }
});

app.delete('/api/conversations/:id', async (req: Request, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const user = await ensureWorkspaceUser();
    const deleted = await deleteConversation(user.id, id);
    if (!deleted) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.status(204).end();
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to delete conversation.',
    });
  }
});

app.get('/api/conversations/:id/messages', async (req: Request, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const user = await ensureWorkspaceUser();
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 100;
    const data = await getConversationWithMessages(
      user.id,
      id,
      Number.isFinite(limit) && limit > 0 ? Math.min(200, limit) : 100
    );

    if (!data) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json(data);
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to fetch messages.',
    });
  }
});

// Streaming Gemini Chat with PostgreSQL History & Grounding Citations
app.post('/api/chat/stream', async (req: Request, res: Response) => {
  const abortController = new AbortController();
  req.on('close', () => {
    abortController.abort();
  });

  const sendEvent = (event: string, payload: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    }
  };

  try {
    const user = await ensureWorkspaceUser();
    const { conversationId, prompt, attachments, overrides } = req.body ?? {};

    const convId = typeof conversationId === 'number' ? conversationId : Number(conversationId);
    if (!Number.isInteger(convId) || convId <= 0) {
      res.status(400).json({ error: 'A valid conversationId is required.' });
      return;
    }

    const promptText = typeof prompt === 'string' ? prompt : '';
    const safeAttachments: AttachmentPayload[] = Array.isArray(attachments)
      ? attachments.slice(0, 6)
      : [];

    if (!promptText.trim() && safeAttachments.length === 0) {
      res.status(400).json({ error: 'Prompt text or at least one attachment is required.' });
      return;
    }

    const existing = await getConversationWithMessages(user.id, convId, 1);
    if (!existing) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    let activeConversation = existing.conversation;

    if (overrides && typeof overrides === 'object') {
      const updated = await updateConversation(user.id, convId, {
        ...(typeof overrides.systemInstruction === 'string'
          ? { systemInstruction: overrides.systemInstruction }
          : {}),
        ...(typeof overrides.useSearch === 'boolean'
          ? { useSearch: overrides.useSearch }
          : {}),
        ...(overrides.thinkingLevel !== undefined
          ? { thinkingLevel: normalizeThinking(overrides.thinkingLevel) }
          : {}),
      });
      if (updated) activeConversation = updated;
    }

    // Load prior context messages BEFORE saving the new user turn so history doesn't duplicate it.
    const history = await getRecentContextMessages(
      convId,
      activeConversation.contextWindowSize
    );

    const storedAttachments = sanitizeAttachmentsForStorage(safeAttachments);
    const savedUserMessage = await insertMessage({
      conversationId: convId,
      role: 'user',
      content: promptText,
      attachments: storedAttachments,
      modelUsed: GEMINI_MODEL,
    });

    if (activeConversation.title === 'New Chat') {
      const autoTitle = deriveThreadTitle(promptText, safeAttachments);
      const titled = await updateConversation(user.id, convId, { title: autoTitle });
      if (titled) activeConversation = titled;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sendEvent('meta', {
      conversation: activeConversation,
      userMessage: savedUserMessage,
    });

    const { fullText, groundingChunks } = await streamGeminiChat({
      history,
      prompt: promptText,
      attachments: safeAttachments,
      systemInstruction: activeConversation.systemInstruction,
      useSearch: activeConversation.useSearch,
      thinkingLevel: activeConversation.thinkingLevel,
      signal: abortController.signal,
      onDelta: (text) => sendEvent('delta', { text }),
      onCitations: (sources) => sendEvent('citations', { sources }),
    });

    const savedModelMessage = await insertMessage({
      conversationId: convId,
      role: 'model',
      content: fullText || 'No text response was generated.',
      groundingChunks,
      modelUsed: GEMINI_MODEL,
    });

    sendEvent('done', {
      message: savedModelMessage,
      conversation: activeConversation,
    });
    res.end();
  } catch (error) {
    console.error('Streaming chat error:', error);
    const message = formatGeminiErrorMessage(error);
    if (res.headersSent) {
      sendEvent('error', { error: message });
      res.end();
    } else {
      res.status(500).json({ error: message });
    }
  }
});

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (transformed) {
          const code = transformed.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket connection disabled */'
          );
          res.type('application/javascript').send(code);
          return;
        }
      } catch {
        // Fallback to default Vite middleware
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`PersonaLab server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
