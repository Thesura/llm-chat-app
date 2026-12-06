import { BookmarkPlus, Check, RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  ConversationRecord,
  PersonaRecord,
  ThinkingDepth,
} from '../shared/types.ts';

interface PersonaStudioDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  personas: PersonaRecord[];
  activeConversation: ConversationRecord | null;
  draftPersonaId: number | null;
  draftInstruction: string;
  draftUseSearch: boolean;
  draftThinkingLevel: ThinkingDepth;
  draftContextWindow: number;
  onApplyPreset: (personaId: number | null) => void;
  onChangeDraft: (patch: {
    systemInstruction?: string;
    useSearch?: boolean;
    thinkingLevel?: ThinkingDepth;
    contextWindowSize?: number;
  }) => void;
  onPersistThreadSettings: () => Promise<void>;
  onSaveAsPersona: (input: {
    name: string;
    description: string;
    systemInstruction: string;
    defaultUseSearch: boolean;
    defaultThinkingLevel: ThinkingDepth;
  }) => Promise<void>;
  onResetDraft: () => void;
}

const THINKING_OPTIONS: Array<{ value: ThinkingDepth; label: string }> = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
];

export function PersonaStudioDrawer({
  isOpen,
  onClose,
  personas,
  activeConversation,
  draftPersonaId,
  draftInstruction,
  draftUseSearch,
  draftThinkingLevel,
  draftContextWindow,
  onApplyPreset,
  onChangeDraft,
  onPersistThreadSettings,
  onSaveAsPersona,
  onResetDraft,
}: PersonaStudioDrawerProps) {
  const [isSavingNew, setIsSavingNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setSaveFeedback(null);
    setSaveError(null);
  }, [activeConversation?.id]);

  if (!isOpen) return null;

  const isDirty = activeConversation
    ? draftInstruction !== activeConversation.systemInstruction ||
      draftUseSearch !== activeConversation.useSearch ||
      draftThinkingLevel !== activeConversation.thinkingLevel ||
      draftContextWindow !== activeConversation.contextWindowSize
    : false;

  const handleApplyToThread = async () => {
    setSaveError(null);
    setIsSubmitting(true);
    try {
      await onPersistThreadSettings();
      setSaveFeedback('Thread settings saved');
      setTimeout(() => setSaveFeedback(null), 2000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save thread settings');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreatePersona = async () => {
    if (!newName.trim() || !draftInstruction.trim()) {
      setSaveError('Enter both a persona name and system instruction.');
      return;
    }
    setSaveError(null);
    setIsSubmitting(true);
    try {
      await onSaveAsPersona({
        name: newName.trim(),
        description: newDesc.trim(),
        systemInstruction: draftInstruction.trim(),
        defaultUseSearch: draftUseSearch,
        defaultThinkingLevel: draftThinkingLevel,
      });
      setIsSavingNew(false);
      setNewName('');
      setNewDesc('');
      setSaveFeedback('Persona saved to library');
      setTimeout(() => setSaveFeedback(null), 2200);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save persona.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const drawerBody = (
    <aside className="flex h-full w-[320px] flex-col border-l border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Persona Studio
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            System instruction and context parameters
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close persona studio"
          className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <div>
          <label
            htmlFor="persona-preset-select"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Persona Preset
          </label>
          <select
            id="persona-preset-select"
            value={draftPersonaId ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              onApplyPreset(val ? Number(val) : null);
            }}
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">Custom Blank Instruction</option>
            {personas.map((persona) => (
              <option key={persona.id} value={persona.id}>
                {persona.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="system-instruction-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              System Instruction
            </label>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {draftInstruction.length} chars
            </span>
          </div>
          <textarea
            id="system-instruction-input"
            rows={7}
            value={draftInstruction}
            onChange={(e) => onChangeDraft({ systemInstruction: e.target.value })}
            placeholder="Define the assistant role, tone, constraints, and preferred output format..."
            className="mt-1.5 w-full resize-y rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                Google Search Grounding
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Cite live web sources inline
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draftUseSearch}
              aria-label="Toggle Google Search Grounding"
              onClick={() => onChangeDraft({ useSearch: !draftUseSearch })}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                draftUseSearch ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  draftUseSearch ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
              Reasoning Depth
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
              {THINKING_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeDraft({ thinkingLevel: opt.value })}
                  className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    draftThinkingLevel === opt.value
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="context-window-select"
              className="block text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              Context History Window
            </label>
            <select
              id="context-window-select"
              value={draftContextWindow}
              onChange={(e) =>
                onChangeDraft({ contextWindowSize: Number(e.target.value) })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value={10}>Last 10 messages</option>
              <option value={20}>Last 20 messages</option>
              <option value={40}>Last 40 messages</option>
            </select>
          </div>
        </div>

        {saveError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {saveError}
          </div>
        )}

        {saveFeedback && (
          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>{saveFeedback}</span>
          </div>
        )}

        {isSavingNew && (
          <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Save Preset to Library
            </div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Persona name (e.g. SQL Tuner)"
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsSavingNew(false)}
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleCreatePersona}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Save Persona
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2 border-t border-slate-200 p-4 dark:border-slate-800">
        {activeConversation && isDirty && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleApplyToThread}
            className="w-full rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            Save Thread Settings
          </button>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsSavingNew((v) => !v)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>Save Preset</span>
          </button>
          <button
            type="button"
            onClick={onResetDraft}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full shrink-0 xl:block">{drawerBody}</div>
      <div className="fixed inset-0 z-40 flex justify-end xl:hidden">
        <div
          className="fixed inset-0 bg-slate-950/50"
          onClick={onClose}
          aria-hidden="true"
        />
        <div className="relative z-10 h-full">{drawerBody}</div>
      </div>
    </>
  );
}
