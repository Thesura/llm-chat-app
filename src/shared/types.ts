export type ThinkingDepth = 'LOW' | 'MEDIUM' | 'HIGH';

export interface AttachmentPayload {
  name: string;
  mimeType: string;
  sizeBytes: number;
  base64Data?: string;
  previewDataUrl?: string;
  textContent?: string;
}

export interface GroundingSource {
  uri: string;
  title: string;
  domain: string;
}

export interface WorkspaceUser {
  id: number;
  externalId: string | null;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface PersonaRecord {
  id: number;
  userId: number;
  name: string;
  description: string;
  systemInstruction: string;
  defaultUseSearch: boolean;
  defaultThinkingLevel: ThinkingDepth;
  isStarter: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationRecord {
  id: number;
  userId: number;
  personaId: number | null;
  title: string;
  systemInstruction: string;
  useSearch: boolean;
  thinkingLevel: ThinkingDepth;
  isPinned: boolean;
  contextWindowSize: number;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
  lastMessagePreview?: string;
}

export interface MessageRecord {
  id: number;
  conversationId: number;
  role: 'user' | 'model';
  content: string;
  attachments: AttachmentPayload[];
  groundingChunks: GroundingSource[];
  modelUsed: string;
  createdAt: string;
}
