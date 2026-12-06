import { MessageSquarePlus, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { PersonaRecord, ThinkingDepth } from '../shared/types.ts';

interface PersonasViewProps {
  personas: PersonaRecord[];
  onStartChatWithPersona: (persona: PersonaRecord) => Promise<void>;
  onCreatePersona: (input: {
    name: string;
    description: string;
    systemInstruction: string;
    defaultUseSearch: boolean;
    defaultThinkingLevel: ThinkingDepth;
  }) => Promise<void>;
  onUpdatePersona: (
    id: number,
    patch: Partial<{
      name: string;
      description: string;
      systemInstruction: string;
      defaultUseSearch: boolean;
      defaultThinkingLevel: ThinkingDepth;
    }>
  ) => Promise<void>;
  onDeletePersona: (id: number) => Promise<void>;
}

export function PersonasView({
  personas,
  onStartChatWithPersona,
  onCreatePersona,
  onUpdatePersona,
  onDeletePersona,
}: PersonasViewProps) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [systemInstruction, setSystemInstruction] = useState('');
  const [defaultUseSearch, setDefaultUseSearch] = useState(false);
  const [defaultThinkingLevel, setDefaultThinkingLevel] = useState<ThinkingDepth>('MEDIUM');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const filtered = personas.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.systemInstruction.toLowerCase().includes(q)
    );
  });

  const openCreateForm = () => {
    setIsCreating(true);
    setEditingId(null);
    setName('');
    setDescription('');
    setSystemInstruction('');
    setDefaultUseSearch(false);
    setDefaultThinkingLevel('MEDIUM');
    setFormError(null);
  };

  const openEditForm = (persona: PersonaRecord) => {
    setEditingId(persona.id);
    setIsCreating(false);
    setName(persona.name);
    setDescription(persona.description);
    setSystemInstruction(persona.systemInstruction);
    setDefaultUseSearch(persona.defaultUseSearch);
    setDefaultThinkingLevel(persona.defaultThinkingLevel);
    setFormError(null);
  };

  const closeForm = () => {
    setIsCreating(false);
    setEditingId(null);
    setFormError(null);
  };

  const handleSave = async () => {
    if (!name.trim() || !systemInstruction.trim()) {
      setFormError('Persona name and system instruction are required.');
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      if (editingId !== null) {
        await onUpdatePersona(editingId, {
          name,
          description,
          systemInstruction,
          defaultUseSearch,
          defaultThinkingLevel,
        });
      } else {
        await onCreatePersona({
          name,
          description,
          systemInstruction,
          defaultUseSearch,
          defaultThinkingLevel,
        });
      }
      closeForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save persona.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white px-6 py-8 dark:bg-slate-950">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Persona Library
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Reusable system instructions and default grounding configurations persisted in local
              PostgreSQL.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>New Persona</span>
          </button>
        </div>

        {(isCreating || editingId !== null) && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between pb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingId !== null ? 'Edit Persona' : 'Create Persona'}
              </h2>
              <button
                type="button"
                onClick={closeForm}
                aria-label="Close form"
                className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Security Auditor"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short summary of role and behavior"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                System Instruction
              </label>
              <textarea
                rows={4}
                value={systemInstruction}
                onChange={(e) => setSystemInstruction(e.target.value)}
                placeholder="Write explicit behavior, tone, constraints, and formatting expectations..."
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-6">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={defaultUseSearch}
                    onChange={(e) => setDefaultUseSearch(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Enable Google Search grounding by default</span>
                </label>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Reasoning:
                  </span>
                  <select
                    value={defaultThinkingLevel}
                    onChange={(e) => setDefaultThinkingLevel(e.target.value as ThinkingDepth)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeForm}
                  className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleSave()}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {editingId !== null ? 'Update Persona' : 'Save Persona'}
                </button>
              </div>
            </div>

            {formError && (
              <p className="mt-3 text-xs text-red-600 dark:text-red-400">{formError}</p>
            )}
          </div>
        )}

        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter personas..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((persona) => (
            <div
              key={persona.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {persona.name}
                    </h3>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{persona.defaultUseSearch ? 'Google Search On' : 'Search Off'}</span>
                      <span aria-hidden="true">·</span>
                      <span>Depth: {persona.defaultThinkingLevel.toLowerCase()}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditForm(persona)}
                      aria-label={`Edit ${persona.name}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeletePersona(persona.id)}
                      aria-label={`Delete ${persona.name}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {persona.description && (
                  <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300">
                    {persona.description}
                  </p>
                )}

                <p className="mt-3 line-clamp-3 rounded-lg bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                  {persona.systemInstruction}
                </p>
              </div>

              <div className="mt-4 flex justify-end border-t border-slate-200 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void onStartChatWithPersona(persona)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 whitespace-nowrap"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  <span>Start Chat</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
