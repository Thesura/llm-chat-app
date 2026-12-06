import {
  Check,
  MessageSquarePlus,
  Pencil,
  Pin,
  PinOff,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { ConversationRecord } from '../shared/types.ts';

interface ThreadSidebarProps {
  conversations: ConversationRecord[];
  activeConversationId: number | null;
  searchQuery: string;
  isLoading: boolean;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onSearchChange: (q: string) => void;
  onSelectConversation: (id: number) => void;
  onNewChat: () => void;
  onTogglePin: (conv: ConversationRecord) => void;
  onRenameConversation: (id: number, title: string) => void;
  onDeleteConversation: (id: number) => void;
}

function formatRelativeDate(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function ThreadSidebar({
  conversations,
  activeConversationId,
  searchQuery,
  isLoading,
  isOpenMobile,
  onCloseMobile,
  onSearchChange,
  onSelectConversation,
  onNewChat,
  onTogglePin,
  onRenameConversation,
  onDeleteConversation,
}: ThreadSidebarProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const pinned = conversations.filter((c) => c.isPinned);
  const recent = conversations.filter((c) => !c.isPinned);

  const startRename = (conv: ConversationRecord) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
    setConfirmDeleteId(null);
  };

  const submitRename = (id: number) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRenameConversation(id, trimmed);
    }
    setEditingId(null);
  };

  const renderThreadRow = (conv: ConversationRecord) => {
    const isActive = conv.id === activeConversationId;
    const isEditing = editingId === conv.id;
    const isConfirmingDelete = confirmDeleteId === conv.id;

    return (
      <div
        key={conv.id}
        className={`group relative rounded-lg px-2.5 py-2 transition-colors ${
          isActive
            ? 'bg-slate-200/75 text-slate-900 dark:bg-slate-800 dark:text-white'
            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/60'
        }`}
      >
        {isEditing ? (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitRename(conv.id);
                if (e.key === 'Escape') setEditingId(null);
              }}
              autoFocus
              className="w-full rounded border border-blue-500 bg-white px-2 py-1 text-xs text-slate-900 focus:outline-none dark:bg-slate-950 dark:text-white"
            />
            <button
              type="button"
              onClick={() => submitRename(conv.id)}
              aria-label="Save thread title"
              className="rounded p-1 text-emerald-600 hover:bg-slate-200 dark:text-emerald-400 dark:hover:bg-slate-700"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              aria-label="Cancel rename"
              className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : isConfirmingDelete ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium text-red-600 dark:text-red-400">
              Delete thread?
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onDeleteConversation(conv.id);
                  setConfirmDeleteId(null);
                }}
                className="rounded bg-red-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-700"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onSelectConversation(conv.id);
                onCloseMobile();
              }}
              className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <div className="truncate text-[13px] font-medium leading-snug">{conv.title}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                <span>{conv.messageCount ?? 0} msgs</span>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeDate(conv.updatedAt)}</span>
              </div>
            </button>

            <div
              className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
              }`}
            >
              <button
                type="button"
                onClick={() => onTogglePin(conv)}
                title={conv.isPinned ? 'Unpin thread' : 'Pin thread'}
                aria-label={conv.isPinned ? 'Unpin thread' : 'Pin thread'}
                className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                {conv.isPinned ? (
                  <PinOff className="h-3.5 w-3.5" />
                ) : (
                  <Pin className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => startRename(conv)}
                title="Rename thread"
                aria-label="Rename thread"
                className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(conv.id)}
                title="Delete thread"
                aria-label="Delete thread"
                className="rounded p-1 text-slate-500 transition-colors hover:bg-red-100 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/60 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const sidebarContent = (
    <aside className="flex h-full w-[268px] flex-col border-r border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2 p-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
        >
          <MessageSquarePlus className="h-4 w-4 shrink-0" />
          <span>New Chat</span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-200 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-3 pb-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search threads..."
            aria-label="Search chat threads"
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {isLoading ? (
          <div className="space-y-2 px-1">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-12 animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-800/70"
              />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {searchQuery ? 'No matching threads' : 'No saved threads yet'}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {searchQuery
                ? 'Try another keyword or clear your search filter.'
                : 'Start a conversation to store context in local PostgreSQL.'}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {pinned.length > 0 && (
              <div>
                <div className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                  Pinned ({pinned.length})
                </div>
                <div className="space-y-0.5">{pinned.map(renderThreadRow)}</div>
              </div>
            )}

            {recent.length > 0 && (
              <div>
                <div className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                  Recent ({recent.length})
                </div>
                <div className="space-y-0.5">{recent.map(renderThreadRow)}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full shrink-0 lg:block">{sidebarContent}</div>

      {isOpenMobile && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
