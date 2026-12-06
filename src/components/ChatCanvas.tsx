import {
  AlertTriangle,
  ArrowUp,
  ExternalLink,
  FileText,
  Globe,
  Menu,
  Paperclip,
  Pin,
  PinOff,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import type {
  AttachmentPayload,
  ConversationRecord,
  GroundingSource,
  MessageRecord,
  PersonaRecord,
} from '../shared/types.ts';
import { MarkdownRenderer } from './MarkdownRenderer.tsx';

interface ChatCanvasProps {
  isDark: boolean;
  activeConversation: ConversationRecord | null;
  activePersonaName: string | null;
  personas: PersonaRecord[];
  messages: MessageRecord[];
  isLoadingMessages: boolean;
  isStreaming: boolean;
  streamingText: string;
  streamingCitations: GroundingSource[];
  errorMessage: string | null;
  useSearchDraft: boolean;
  isStudioOpen: boolean;
  onToggleSidebarMobile: () => void;
  onToggleStudio: () => void;
  onTogglePin: () => void;
  onToggleSearchDraft: () => void;
  onSelectStarterPersona: (persona: PersonaRecord) => void;
  onSendMessage: (prompt: string, attachments: AttachmentPayload[]) => Promise<void>;
  onStopStreaming: () => void;
  onDismissError: () => void;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ATTACHMENTS = 6;
const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'json',
  'ts',
  'tsx',
  'js',
  'jsx',
  'py',
  'sql',
  'csv',
  'yaml',
  'yml',
  'html',
  'css',
]);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatMessageTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function readFileAsAttachment(file: File): Promise<AttachmentPayload> {
  return new Promise((resolve, reject) => {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const isImage = file.type.startsWith('image/');
    const isPdf = file.type === 'application/pdf' || ext === 'pdf';
    const isText =
      file.type.startsWith('text/') ||
      file.type === 'application/json' ||
      TEXT_EXTENSIONS.has(ext);

    if (!isImage && !isPdf && !isText) {
      reject(new Error(`Unsupported file type: ${file.name}`));
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      reject(new Error(`${file.name} exceeds the 5 MB attachment limit.`));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));

    if (isText) {
      reader.onload = () => {
        resolve({
          name: file.name,
          mimeType: file.type || 'text/plain',
          sizeBytes: file.size,
          textContent: typeof reader.result === 'string' ? reader.result : '',
        });
      };
      reader.readAsText(file);
    } else {
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = dataUrl.indexOf(',');
        const base64Data = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        resolve({
          name: file.name,
          mimeType: file.type || (isPdf ? 'application/pdf' : 'image/png'),
          sizeBytes: file.size,
          base64Data,
          previewDataUrl: isImage ? dataUrl : undefined,
        });
      };
      reader.readAsDataURL(file);
    }
  });
}

export function ChatCanvas({
  isDark,
  activeConversation,
  activePersonaName,
  personas,
  messages,
  isLoadingMessages,
  isStreaming,
  streamingText,
  streamingCitations,
  errorMessage,
  useSearchDraft,
  isStudioOpen,
  onToggleSidebarMobile,
  onToggleStudio,
  onTogglePin,
  onToggleSearchDraft,
  onSelectStarterPersona,
  onSendMessage,
  onStopStreaming,
  onDismissError,
}: ChatCanvasProps) {
  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState<AttachmentPayload[]>([]);
  const [fileWarning, setFileWarning] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText]);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setFileWarning(null);

    const remaining = MAX_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      setFileWarning(`Maximum ${MAX_ATTACHMENTS} attachments allowed per message.`);
      return;
    }

    const incoming = Array.from(files).slice(0, remaining);
    const results: AttachmentPayload[] = [];

    for (const file of incoming) {
      try {
        const parsed = await readFileAsAttachment(file);
        results.push(parsed);
      } catch (err) {
        setFileWarning(err instanceof Error ? err.message : 'Attachment error');
      }
    }

    if (results.length > 0) {
      setAttachments((prev) => [...prev, ...results]);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleFilesSelected(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    void handleFilesSelected(e.dataTransfer.files);
  };

  const handleSubmit = async () => {
    if (isStreaming) return;
    if (!prompt.trim() && attachments.length === 0) return;

    const currentPrompt = prompt;
    const currentAttachments = attachments;
    setPrompt('');
    setAttachments([]);
    setFileWarning(null);

    await onSendMessage(currentPrompt, currentAttachments);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const renderGroundingSources = (sources: GroundingSource[]) => {
    if (!sources || sources.length === 0) return null;
    return (
      <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
        <div className="mb-2 text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
          Sources
        </div>
        <ol className="space-y-1.5 text-xs">
          {sources.map((src, idx) => (
            <li key={src.uri} className="flex items-baseline gap-2">
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {idx + 1}.
              </span>
              <a
                href={src.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-0 items-center gap-1.5 text-slate-700 transition-colors hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
              >
                <span className="truncate font-medium">{src.title}</span>
                <span aria-hidden="true" className="text-slate-400">
                  —
                </span>
                <span className="shrink-0 text-slate-500 dark:text-slate-400">
                  {src.domain}
                </span>
                <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
              </a>
            </li>
          ))}
        </ol>
      </div>
    );
  };

  const renderAttachmentsGrid = (items: AttachmentPayload[]) => {
    if (!items || items.length === 0) return null;
    return (
      <div className="mb-2.5 flex flex-wrap gap-2">
        {items.map((att, index) => (
          <div
            key={`${att.name}-${index}`}
            className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950"
          >
            {att.previewDataUrl ? (
              <div className="w-40">
                <img
                  src={att.previewDataUrl}
                  alt={att.name}
                  referrerPolicy="no-referrer"
                  className="h-24 w-full object-cover"
                />
                <div className="truncate px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300">
                  {att.name}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200">
                <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="max-w-[160px] truncate font-medium">{att.name}</span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {formatBytes(att.sizeBytes)}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div
      className="relative flex min-w-0 flex-1 flex-col bg-white dark:bg-slate-950"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-xl border-2 border-dashed border-blue-500 bg-blue-50/90 dark:bg-slate-900/90">
          <p className="text-sm font-medium text-blue-700 dark:text-blue-300">
            Drop images, PDFs, or code files to attach
          </p>
        </div>
      )}

      {/* Workspace Sub-header */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-4 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onToggleSidebarMobile}
            aria-label="Open thread sidebar"
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {activeConversation ? activeConversation.title : 'New Playground Session'}
              </h1>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="truncate">{activePersonaName || 'Custom Prompt'}</span>
              <span aria-hidden="true">·</span>
              <span>{useSearchDraft ? 'Google Search On' : 'Search Off'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeConversation && (
            <button
              type="button"
              onClick={onTogglePin}
              title={activeConversation.isPinned ? 'Unpin thread' : 'Pin thread'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {activeConversation.isPinned ? (
                <>
                  <PinOff className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Pinned</span>
                </>
              ) : (
                <>
                  <Pin className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Pin</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleStudio}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              isStudioOpen
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                : 'border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Studio</span>
          </button>
        </div>
      </div>

      {/* Message Viewport */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto max-w-3xl">
          {isLoadingMessages ? (
            <div className="space-y-6">
              {[1, 2, 3].map((item) => (
                <div key={item} className="space-y-2">
                  <div className="h-4 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-16 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-900" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 && !isStreaming ? (
            <div className="py-10">
              <div className="max-w-xl">
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  Test system prompts with Gemini
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Choose a persona preset below or customize your own system instructions in the
                  Studio drawer. Attach images, PDFs, or source files and enable Google Search
                  grounding whenever live web citations are needed.
                </p>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {personas.slice(0, 4).map((persona) => (
                  <button
                    key={persona.id}
                    type="button"
                    onClick={() => onSelectStarterPersona(persona)}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-left transition-colors hover:border-blue-500 hover:bg-white dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-blue-500 dark:hover:bg-slate-900"
                  >
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {persona.name}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {persona.description || persona.systemInstruction}
                    </p>
                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{persona.defaultUseSearch ? 'Search On' : 'Search Off'}</span>
                      <span aria-hidden="true">·</span>
                      <span>Depth: {persona.defaultThinkingLevel.toLowerCase()}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-8">
              {messages.map((msg) => (
                <article key={msg.id} className="space-y-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {msg.role === 'user' ? 'You' : 'Gemini'}
                    </span>
                    {msg.role === 'model' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">{msg.modelUsed}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px] tabular-nums">
                      {formatMessageTime(msg.createdAt)}
                    </span>
                  </div>

                  {msg.role === 'user' ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[15px] leading-relaxed text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
                      {renderAttachmentsGrid(msg.attachments)}
                      {msg.content && <p className="whitespace-pre-wrap">{msg.content}</p>}
                    </div>
                  ) : (
                    <div className="max-w-[74ch]">
                      <MarkdownRenderer content={msg.content} isDark={isDark} />
                      {renderGroundingSources(msg.groundingChunks)}
                    </div>
                  )}
                </article>
              ))}

              {isStreaming && (
                <article className="space-y-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Gemini
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">gemini-4-hydrogen</span>
                    <span aria-hidden="true">·</span>
                    <span>Streaming</span>
                  </div>
                  <div className="max-w-[74ch]">
                    {streamingText ? (
                      <MarkdownRenderer content={streamingText} isDark={isDark} />
                    ) : (
                      <div className="text-sm text-slate-500 dark:text-slate-400">
                        Generating response...
                      </div>
                    )}
                    {renderGroundingSources(streamingCitations)}
                  </div>
                </article>
              )}

              <div ref={bottomAnchorRef} />
            </div>
          )}
        </div>
      </div>

      {/* Error & Attachment Warnings */}
      {(errorMessage || fileWarning) && (
        <div className="mx-auto w-full max-w-3xl px-4 pb-2 sm:px-8">
          {errorMessage && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error"
                className="rounded p-1 hover:bg-red-100 dark:hover:bg-red-900/60"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {fileWarning && (
            <div className="mt-1.5 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
              <span>{fileWarning}</span>
              <button
                type="button"
                onClick={() => setFileWarning(null)}
                aria-label="Dismiss attachment warning"
                className="rounded p-1"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Composer */}
      <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-8 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-3xl">
          {attachments.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-2">
              {attachments.map((att, idx) => (
                <div
                  key={`${att.name}-${idx}`}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  {att.previewDataUrl ? (
                    <img
                      src={att.previewDataUrl}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="h-6 w-6 rounded object-cover"
                    />
                  ) : (
                    <FileText className="h-4 w-4 text-slate-400" />
                  )}
                  <span className="max-w-[140px] truncate font-medium text-slate-800 dark:text-slate-200">
                    {att.name}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {formatBytes(att.sizeBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label={`Remove ${att.name}`}
                    className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 focus-within:border-blue-500 dark:border-slate-800 dark:bg-slate-900">
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Write a prompt or test your persona... (Enter to send, Shift+Enter for newline)"
              className="w-full resize-none bg-transparent px-1.5 py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
            />

            <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.pdf,.txt,.md,.json,.ts,.tsx,.js,.jsx,.py,.sql,.csv,.yaml,.yml"
                  onChange={handleFileInputChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                  <span>Attach</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleSearchDraft}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    useSearchDraft
                      ? 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>{useSearchDraft ? 'Search: On' : 'Search: Off'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopStreaming}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 whitespace-nowrap"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSubmit()}
                    disabled={!prompt.trim() && attachments.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                  >
                    <span>Send</span>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
