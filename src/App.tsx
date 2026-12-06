import { Moon, Plus, Sun } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArchitectureView } from './components/ArchitectureView.tsx';
import { ChatCanvas } from './components/ChatCanvas.tsx';
import { PersonaStudioDrawer } from './components/PersonaStudioDrawer.tsx';
import { PersonasView } from './components/PersonasView.tsx';
import { ThreadSidebar } from './components/ThreadSidebar.tsx';
import {
  createConversation,
  createPersona,
  deleteConversation,
  deletePersona,
  fetchConversationMessages,
  fetchConversations,
  fetchPersonas,
  fetchWorkspace,
  streamChatMessage,
  updateConversation,
  updatePersona,
} from './lib/api.ts';
import type {
  AttachmentPayload,
  ConversationRecord,
  GroundingSource,
  MessageRecord,
  PersonaRecord,
  ThinkingDepth,
} from './shared/types.ts';

type ActiveView = 'playground' | 'personas' | 'architecture';

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('personalab-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [activeView, setActiveView] = useState<ActiveView>('playground');
  const [storageEngine, setStorageEngine] = useState('local-postgresql');

  const [personas, setPersonas] = useState<PersonaRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [isLoadingThreads, setIsLoadingThreads] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);

  const [isSidebarMobileOpen, setIsSidebarMobileOpen] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(true);

  // Studio draft state synced with active conversation or fresh session
  const [draftPersonaId, setDraftPersonaId] = useState<number | null>(null);
  const [draftInstruction, setDraftInstruction] = useState('');
  const [draftUseSearch, setDraftUseSearch] = useState(false);
  const [draftThinkingLevel, setDraftThinkingLevel] = useState<ThinkingDepth>('MEDIUM');
  const [draftContextWindow, setDraftContextWindow] = useState(20);

  // Streaming state
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingCitations, setStreamingCitations] = useState<GroundingSource[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('personalab-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [isDark]);

  const syncDraftFromConversation = useCallback((conv: ConversationRecord | null) => {
    if (!conv) {
      setDraftPersonaId(null);
      setDraftInstruction('');
      setDraftUseSearch(false);
      setDraftThinkingLevel('MEDIUM');
      setDraftContextWindow(20);
      return;
    }
    setDraftPersonaId(conv.personaId);
    setDraftInstruction(conv.systemInstruction);
    setDraftUseSearch(conv.useSearch);
    setDraftThinkingLevel(conv.thinkingLevel);
    setDraftContextWindow(conv.contextWindowSize);
  }, []);

  const loadInitialWorkspace = useCallback(async () => {
    setIsLoadingThreads(true);
    try {
      const [ws, personaList, convList] = await Promise.all([
        fetchWorkspace(),
        fetchPersonas(),
        fetchConversations(),
      ]);
      setStorageEngine(ws.storageEngine);
      setPersonas(personaList);
      setConversations(convList);

      if (convList.length > 0) {
        const firstId = convList[0].id;
        setActiveConversationId(firstId);
        syncDraftFromConversation(convList[0]);
      } else {
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load workspace from PostgreSQL.'
      );
    } finally {
      setIsLoadingThreads(false);
    }
  }, [syncDraftFromConversation]);

  useEffect(() => {
    void loadInitialWorkspace();
  }, [loadInitialWorkspace]);

  // Search threads live
  useEffect(() => {
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const list = await fetchConversations(searchQuery);
          setConversations(list);
        } catch (err) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Failed to search conversations.'
          );
        }
      })();
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load messages when active conversation changes
  useEffect(() => {
    if (activeConversationId === null) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    setIsLoadingMessages(true);
    setErrorMessage(null);

    void (async () => {
      try {
        const data = await fetchConversationMessages(activeConversationId);
        if (!cancelled) {
          setMessages(data.messages);
          syncDraftFromConversation(data.conversation);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Failed to load conversation history.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingMessages(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeConversationId, syncDraftFromConversation]);

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) ?? null;

  const activePersonaName =
    personas.find((p) => p.id === draftPersonaId)?.name ?? null;

  const handleNewChat = () => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    setStreamingText('');
    setStreamingCitations([]);
    setErrorMessage(null);
    setActiveConversationId(null);
    setMessages([]);
    setActiveView('playground');
  };

  const handleSelectStarterPersona = async (persona: PersonaRecord) => {
    setErrorMessage(null);
    try {
      const created = await createConversation({
        title: 'New Chat',
        personaId: persona.id,
        systemInstruction: persona.systemInstruction,
        useSearch: persona.defaultUseSearch,
        thinkingLevel: persona.defaultThinkingLevel,
      });
      setConversations((prev) => [created, ...prev]);
      setActiveConversationId(created.id);
      syncDraftFromConversation(created);
      setActiveView('playground');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not start chat.');
    }
  };

  const handleApplyPresetToDraft = (personaId: number | null) => {
    setDraftPersonaId(personaId);
    if (personaId === null) {
      setDraftInstruction('');
      return;
    }
    const found = personas.find((p) => p.id === personaId);
    if (found) {
      setDraftInstruction(found.systemInstruction);
      setDraftUseSearch(found.defaultUseSearch);
      setDraftThinkingLevel(found.defaultThinkingLevel);
    }
  };

  const handlePersistThreadSettings = async () => {
    if (!activeConversationId) return;
    const updated = await updateConversation(activeConversationId, {
      personaId: draftPersonaId,
      systemInstruction: draftInstruction,
      useSearch: draftUseSearch,
      thinkingLevel: draftThinkingLevel,
      contextWindowSize: draftContextWindow,
    });
    setConversations((prev) =>
      prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
    );
  };

  const handleTogglePin = async (conv: ConversationRecord) => {
    try {
      const updated = await updateConversation(conv.id, { isPinned: !conv.isPinned });
      setConversations((prev) => {
        const next = prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c));
        return next.sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        });
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not update pin state.');
    }
  };

  const handleRenameConversation = async (id: number, title: string) => {
    try {
      const updated = await updateConversation(id, { title });
      setConversations((prev) =>
        prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not rename thread.');
    }
  };

  const handleDeleteConversation = async (id: number) => {
    try {
      await deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not delete thread.');
    }
  };

  const handleCreatePersona = async (input: {
    name: string;
    description: string;
    systemInstruction: string;
    defaultUseSearch: boolean;
    defaultThinkingLevel: ThinkingDepth;
  }) => {
    const created = await createPersona(input);
    setPersonas((prev) => [created, ...prev]);
    setDraftPersonaId(created.id);
  };

  const handleUpdatePersona = async (
    id: number,
    patch: Partial<{
      name: string;
      description: string;
      systemInstruction: string;
      defaultUseSearch: boolean;
      defaultThinkingLevel: ThinkingDepth;
    }>
  ) => {
    const updated = await updatePersona(id, patch);
    setPersonas((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleDeletePersona = async (id: number) => {
    await deletePersona(id);
    setPersonas((prev) => prev.filter((p) => p.id !== id));
    if (draftPersonaId === id) {
      setDraftPersonaId(null);
    }
  };

  const handleSendMessage = async (prompt: string, attachments: AttachmentPayload[]) => {
    setErrorMessage(null);
    let targetConvId = activeConversationId;

    if (targetConvId === null) {
      try {
        const created = await createConversation({
          title: 'New Chat',
          personaId: draftPersonaId,
          systemInstruction: draftInstruction,
          useSearch: draftUseSearch,
          thinkingLevel: draftThinkingLevel,
          contextWindowSize: draftContextWindow,
        });
        targetConvId = created.id;
        setConversations((prev) => [created, ...prev]);
        setActiveConversationId(created.id);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Could not initialize conversation.'
        );
        return;
      }
    }

    const optimisticUserMsg: MessageRecord = {
      id: Date.now(),
      conversationId: targetConvId,
      role: 'user',
      content: prompt,
      attachments,
      groundingChunks: [],
      modelUsed: 'gemini-4-hydrogen',
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setIsStreaming(true);
    setStreamingText('');
    setStreamingCitations([]);

    const controller = new AbortController();
    streamAbortRef.current = controller;

    try {
      await streamChatMessage(
        {
          conversationId: targetConvId,
          prompt,
          attachments,
          overrides: {
            systemInstruction: draftInstruction,
            useSearch: draftUseSearch,
            thinkingLevel: draftThinkingLevel,
          },
        },
        {
          onMeta: ({ conversation, userMessage }) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === optimisticUserMsg.id ? userMessage : m))
            );
            setConversations((prev) =>
              prev.map((c) =>
                c.id === conversation.id
                  ? { ...c, ...conversation, messageCount: (c.messageCount ?? 0) + 1 }
                  : c
              )
            );
          },
          onDelta: (text) => {
            setStreamingText((prev) => prev + text);
          },
          onCitations: (sources) => {
            setStreamingCitations(sources);
          },
          onDone: ({ message, conversation }) => {
            setMessages((prev) => [...prev, message]);
            setConversations((prev) => {
              const updatedList = prev.map((c) =>
                c.id === conversation.id
                  ? {
                      ...c,
                      ...conversation,
                      messageCount: (c.messageCount ?? 0) + 1,
                      updatedAt: message.createdAt,
                    }
                  : c
              );
              return updatedList.sort((a, b) => {
                if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
                return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
              });
            });
            setIsStreaming(false);
            setStreamingText('');
            setStreamingCitations([]);
          },
          onError: (errMsg) => {
            setErrorMessage(errMsg);
            setIsStreaming(false);
          },
        },
        controller.signal
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorMessage(err instanceof Error ? err.message : 'Streaming failed.');
      }
      setIsStreaming(false);
    } finally {
      streamAbortRef.current = null;
    }
  };

  const handleStopStreaming = () => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Three-Zone Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-200 bg-white px-5 dark:border-slate-800 dark:bg-slate-950">
        <button
          type="button"
          onClick={() => setActiveView('playground')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white"
        >
          PersonaLab
        </button>

        <nav className="flex items-center gap-6 text-sm font-medium">
          {(
            [
              ['playground', 'Playground'],
              ['personas', 'Personas'],
              ['architecture', 'API & Design'],
            ] as Array<[ActiveView, string]>
          ).map(([viewKey, label]) => (
            <button
              key={viewKey}
              type="button"
              onClick={() => setActiveView(viewKey)}
              className={`border-b-2 py-4 transition-colors whitespace-nowrap shrink-0 ${
                activeView === viewKey
                  ? 'border-blue-600 text-slate-900 dark:border-blue-500 dark:text-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Chat</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex min-h-0 flex-1 overflow-hidden">
        {activeView === 'playground' && (
          <>
            <ThreadSidebar
              conversations={conversations}
              activeConversationId={activeConversationId}
              searchQuery={searchQuery}
              isLoading={isLoadingThreads}
              isOpenMobile={isSidebarMobileOpen}
              onCloseMobile={() => setIsSidebarMobileOpen(false)}
              onSearchChange={setSearchQuery}
              onSelectConversation={(id) => setActiveConversationId(id)}
              onNewChat={handleNewChat}
              onTogglePin={(conv) => void handleTogglePin(conv)}
              onRenameConversation={(id, title) => void handleRenameConversation(id, title)}
              onDeleteConversation={(id) => void handleDeleteConversation(id)}
            />

            <ChatCanvas
              isDark={isDark}
              activeConversation={activeConversation}
              activePersonaName={activePersonaName}
              personas={personas}
              messages={messages}
              isLoadingMessages={isLoadingMessages}
              isStreaming={isStreaming}
              streamingText={streamingText}
              streamingCitations={streamingCitations}
              errorMessage={errorMessage}
              useSearchDraft={draftUseSearch}
              isStudioOpen={isStudioOpen}
              onToggleSidebarMobile={() => setIsSidebarMobileOpen(true)}
              onToggleStudio={() => setIsStudioOpen((v) => !v)}
              onTogglePin={() => {
                if (activeConversation) void handleTogglePin(activeConversation);
              }}
              onToggleSearchDraft={() => setDraftUseSearch((v) => !v)}
              onSelectStarterPersona={(persona) => void handleSelectStarterPersona(persona)}
              onSendMessage={handleSendMessage}
              onStopStreaming={handleStopStreaming}
              onDismissError={() => setErrorMessage(null)}
            />

            <PersonaStudioDrawer
              isOpen={isStudioOpen}
              onClose={() => setIsStudioOpen(false)}
              personas={personas}
              activeConversation={activeConversation}
              draftPersonaId={draftPersonaId}
              draftInstruction={draftInstruction}
              draftUseSearch={draftUseSearch}
              draftThinkingLevel={draftThinkingLevel}
              draftContextWindow={draftContextWindow}
              onApplyPreset={handleApplyPresetToDraft}
              onChangeDraft={(patch) => {
                if (patch.systemInstruction !== undefined) {
                  setDraftInstruction(patch.systemInstruction);
                }
                if (patch.useSearch !== undefined) {
                  setDraftUseSearch(patch.useSearch);
                }
                if (patch.thinkingLevel !== undefined) {
                  setDraftThinkingLevel(patch.thinkingLevel);
                }
                if (patch.contextWindowSize !== undefined) {
                  setDraftContextWindow(patch.contextWindowSize);
                }
              }}
              onPersistThreadSettings={handlePersistThreadSettings}
              onSaveAsPersona={handleCreatePersona}
              onResetDraft={() => syncDraftFromConversation(activeConversation)}
            />
          </>
        )}

        {activeView === 'personas' && (
          <PersonasView
            personas={personas}
            onStartChatWithPersona={handleSelectStarterPersona}
            onCreatePersona={handleCreatePersona}
            onUpdatePersona={handleUpdatePersona}
            onDeletePersona={handleDeletePersona}
          />
        )}

        {activeView === 'architecture' && (
          <ArchitectureView storageEngine={storageEngine} />
        )}
      </main>
    </div>
  );
}
