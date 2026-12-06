import { GoogleGenAI, ThinkingLevel, type Content, type Part } from '@google/genai';
import type {
  AttachmentPayload,
  GroundingSource,
  MessageRecord,
  ThinkingDepth,
} from '../shared/types.ts';

export const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapThinkingLevel(depth: ThinkingDepth): ThinkingLevel {
  switch (depth) {
    case 'LOW':
      return ThinkingLevel.LOW;
    case 'HIGH':
      return ThinkingLevel.HIGH;
    case 'MEDIUM':
    default:
      return ThinkingLevel.MEDIUM;
  }
}

function buildMessageParts(text: string, attachments: AttachmentPayload[]): Part[] {
  const parts: Part[] = [];

  for (const att of attachments) {
    if (att.textContent) {
      parts.push({
        text: `[Attached file: ${att.name} (${att.mimeType})]\n\`\`\`\n${att.textContent}\n\`\`\``,
      });
    } else if (att.base64Data && att.mimeType) {
      parts.push({
        inlineData: {
          mimeType: att.mimeType,
          data: att.base64Data,
        },
      });
    }
  }

  if (text.trim()) {
    parts.push({ text });
  }

  if (parts.length === 0) {
    parts.push({ text: ' ' });
  }

  return parts;
}

export function buildGeminiContents(
  history: MessageRecord[],
  currentPrompt: string,
  currentAttachments: AttachmentPayload[]
): Content[] {
  const contents: Content[] = [];

  for (const msg of history) {
    const parts = buildMessageParts(msg.content, msg.attachments || []);
    const last = contents[contents.length - 1];
    if (last && last.role === msg.role) {
      last.parts = [...(last.parts ?? []), ...parts];
    } else {
      contents.push({ role: msg.role, parts });
    }
  }

  const currentParts = buildMessageParts(currentPrompt, currentAttachments);
  const last = contents[contents.length - 1];
  if (last && last.role === 'user') {
    last.parts = [...(last.parts ?? []), ...currentParts];
  } else {
    contents.push({ role: 'user', parts: currentParts });
  }

  return contents;
}

function extractDomain(uri: string): string {
  try {
    return new URL(uri).hostname.replace(/^www\./, '');
  } catch {
    return uri;
  }
}

export async function streamGeminiChat(params: {
  history: MessageRecord[];
  prompt: string;
  attachments: AttachmentPayload[];
  systemInstruction: string;
  useSearch: boolean;
  thinkingLevel: ThinkingDepth;
  signal?: AbortSignal;
  onDelta: (text: string) => void;
  onCitations: (sources: GroundingSource[]) => void;
}): Promise<{ fullText: string; groundingChunks: GroundingSource[] }> {
  const ai = getGeminiClient();
  const contents = buildGeminiContents(params.history, params.prompt, params.attachments);

  const config: {
    systemInstruction?: string;
    thinkingConfig: { thinkingLevel: ThinkingLevel };
    tools?: Array<{ googleSearch: Record<string, never> }>;
  } = {
    thinkingConfig: {
      thinkingLevel: mapThinkingLevel(params.thinkingLevel),
    },
  };

  if (params.systemInstruction.trim()) {
    config.systemInstruction = params.systemInstruction.trim();
  }

  if (params.useSearch) {
    config.tools = [{ googleSearch: {} }];
  }

  const responseStream = await ai.models.generateContentStream({
    model: GEMINI_MODEL,
    contents,
    config,
  });

  let fullText = '';
  const sourceMap = new Map<string, GroundingSource>();

  for await (const chunk of responseStream) {
    if (params.signal?.aborted) {
      break;
    }

    const deltaText = chunk.text;
    if (deltaText) {
      fullText += deltaText;
      params.onDelta(deltaText);
    }

    const rawChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (Array.isArray(rawChunks) && rawChunks.length > 0) {
      let addedNew = false;
      for (const item of rawChunks) {
        const uri = item?.web?.uri;
        if (uri && !sourceMap.has(uri)) {
          const domain = extractDomain(uri);
          sourceMap.set(uri, {
            uri,
            title: item.web?.title?.trim() || domain,
            domain,
          });
          addedNew = true;
        }
      }
      if (addedNew) {
        params.onCitations(Array.from(sourceMap.values()));
      }
    }
  }

  return {
    fullText,
    groundingChunks: Array.from(sourceMap.values()),
  };
}

export function formatGeminiErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('GEMINI_API_KEY')) {
    return raw;
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return 'Gemini API authentication failed. Verify your API key in Settings > Secrets.';
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return 'Rate limit or quota reached for the current API key. Please retry shortly or check Settings > Secrets.';
  }
  if (raw.includes('404') || raw.includes('NOT_FOUND')) {
    return 'Requested Gemini model is unavailable. Verify model configuration.';
  }
  return raw || 'Gemini generation failed. Please try again.';
}
