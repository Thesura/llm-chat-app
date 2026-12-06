import type {
  AttachmentPayload,
  ConversationRecord,
  GroundingSource,
  MessageRecord,
  PersonaRecord,
  ThinkingDepth,
  WorkspaceUser,
} from '../shared/types.ts';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.error === 'string' && data.error.trim()) {
        message = data.error;
      }
    } catch {
      // keep default status message
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

export async function fetchWorkspace(): Promise<{
  user: WorkspaceUser;
  storageEngine: string;
}> {
  return requestJson('/api/workspace');
}

export async function fetchPersonas(query?: string): Promise<PersonaRecord[]> {
  const params = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  const data = await requestJson<{ personas: PersonaRecord[] }>(`/api/personas${params}`);
  return data.personas;
}

export async function createPersona(input: {
  name: string;
  description: string;
  systemInstruction: string;
  defaultUseSearch: boolean;
  defaultThinkingLevel: ThinkingDepth;
}): Promise<PersonaRecord> {
  const data = await requestJson<{ persona: PersonaRecord }>('/api/personas', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.persona;
}

export async function updatePersona(
  id: number,
  patch: Partial<{
    name: string;
    description: string;
    systemInstruction: string;
    defaultUseSearch: boolean;
    defaultThinkingLevel: ThinkingDepth;
  }>
): Promise<PersonaRecord> {
  const data = await requestJson<{ persona: PersonaRecord }>(`/api/personas/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.persona;
}

export async function deletePersona(id: number): Promise<void> {
  await requestJson<void>(`/api/personas/${id}`, { method: 'DELETE' });
}

export async function fetchConversations(query?: string): Promise<ConversationRecord[]> {
  const params = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  const data = await requestJson<{ conversations: ConversationRecord[] }>(
    `/api/conversations${params}`
  );
  return data.conversations;
}

export async function createConversation(input: {
  title?: string;
  personaId?: number | null;
  systemInstruction?: string;
  useSearch?: boolean;
  thinkingLevel?: ThinkingDepth;
  contextWindowSize?: number;
}): Promise<ConversationRecord> {
  const data = await requestJson<{ conversation: ConversationRecord }>('/api/conversations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.conversation;
}

export async function updateConversation(
  id: number,
  patch: Partial<{
    title: string;
    personaId: number | null;
    systemInstruction: string;
    useSearch: boolean;
    thinkingLevel: ThinkingDepth;
    isPinned: boolean;
    contextWindowSize: number;
  }>
): Promise<ConversationRecord> {
  const data = await requestJson<{ conversation: ConversationRecord }>(
    `/api/conversations/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  return data.conversation;
}

export async function deleteConversation(id: number): Promise<void> {
  await requestJson<void>(`/api/conversations/${id}`, { method: 'DELETE' });
}

export async function fetchConversationMessages(
  conversationId: number
): Promise<{ conversation: ConversationRecord; messages: MessageRecord[] }> {
  return requestJson(`/api/conversations/${conversationId}/messages`);
}

export interface StreamCallbacks {
  onMeta?: (payload: {
    conversation: ConversationRecord;
    userMessage: MessageRecord;
  }) => void;
  onDelta: (text: string) => void;
  onCitations?: (sources: GroundingSource[]) => void;
  onDone: (payload: {
    message: MessageRecord;
    conversation: ConversationRecord;
  }) => void;
  onError: (errorMessage: string) => void;
}

export async function streamChatMessage(
  input: {
    conversationId: number;
    prompt: string;
    attachments: AttachmentPayload[];
    overrides?: {
      systemInstruction?: string;
      useSearch?: boolean;
      thinkingLevel?: ThinkingDepth;
    };
  },
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });

  if (!res.ok) {
    let message = `Streaming request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.error === 'string') message = data.error;
    } catch {
      // fallback
    }
    callbacks.onError(message);
    return;
  }

  if (!res.body) {
    callbacks.onError('Empty response stream from server.');
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedTerminal = false;

  const processEventBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawJson = dataLines.join('\n');

    try {
      const parsed = JSON.parse(rawJson);
      if (eventName === 'meta') {
        callbacks.onMeta?.(parsed);
      } else if (eventName === 'delta') {
        if (typeof parsed?.text === 'string') {
          callbacks.onDelta(parsed.text);
        }
      } else if (eventName === 'citations') {
        if (Array.isArray(parsed?.sources)) {
          callbacks.onCitations?.(parsed.sources);
        }
      } else if (eventName === 'done') {
        receivedTerminal = true;
        callbacks.onDone(parsed);
      } else if (eventName === 'error') {
        receivedTerminal = true;
        callbacks.onError(parsed?.error || 'Streaming error occurred.');
      }
    } catch {
      // Ignore malformed chunk framing
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    let separatorIdx = buffer.indexOf('\n\n');
    while (separatorIdx !== -1) {
      const eventBlock = buffer.slice(0, separatorIdx);
      buffer = buffer.slice(separatorIdx + 2);
      if (eventBlock.trim()) {
        processEventBlock(eventBlock);
      }
      separatorIdx = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    processEventBlock(buffer);
  }

  if (!receivedTerminal && !signal?.aborted) {
    callbacks.onError('Stream ended unexpectedly before completion.');
  }
}
