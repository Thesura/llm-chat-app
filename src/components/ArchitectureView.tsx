import { useState } from 'react';

type DocTab = 'features' | 'api' | 'schema' | 'wireframes';

const API_ROUTES = [
  {
    method: 'GET',
    path: '/api/workspace',
    summary: 'Initialize local workspace profile, seed starter personas, and verify PostgreSQL readiness.',
    response: '{ user: WorkspaceUser, storageEngine: "local-postgresql" | "postgresql" }',
  },
  {
    method: 'GET / POST',
    path: '/api/personas',
    summary: 'List saved persona templates (with optional ?q= filter) or create a custom persona.',
    response: '{ personas: PersonaRecord[] } | { persona: PersonaRecord }',
  },
  {
    method: 'PATCH / DELETE',
    path: '/api/personas/:id',
    summary: 'Update system instruction, search default, or reasoning depth; or remove a persona.',
    response: '{ persona: PersonaRecord } | 204 No Content',
  },
  {
    method: 'GET / POST',
    path: '/api/conversations',
    summary: 'Fetch threads sorted by pinned status and recency (supports ?q= search across messages), or start a new thread.',
    response: '{ conversations: ConversationRecord[] } | { conversation: ConversationRecord }',
  },
  {
    method: 'PATCH / DELETE',
    path: '/api/conversations/:id',
    summary: 'Rename, pin/unpin, update system instruction / context window, or delete a thread.',
    response: '{ conversation: ConversationRecord } | 204 No Content',
  },
  {
    method: 'GET',
    path: '/api/conversations/:id/messages',
    summary: 'Load ordered conversation turns, attachment previews, and stored Search Grounding citations.',
    response: '{ conversation: ConversationRecord, messages: MessageRecord[] }',
  },
  {
    method: 'POST',
    path: '/api/chat/stream',
    summary: 'Persist user turn, assemble sliding context window from PostgreSQL, stream Gemini 4 Hydrogen chunks via SSE, and save final response + citations.',
    response: 'text/event-stream (events: meta, delta, citations, done, error)',
  },
];

const SCHEMA_TABLES = [
  {
    table: 'users',
    columns: [
      'id: serial PRIMARY KEY',
      'external_id: text UNIQUE (cloud auth migration hook)',
      'email: text NOT NULL',
      'display_name: text NOT NULL',
      'created_at: timestamp NOT NULL DEFAULT NOW()',
    ],
  },
  {
    table: 'personas',
    columns: [
      'id: serial PRIMARY KEY',
      'user_id: integer REFERENCES users(id) ON DELETE CASCADE',
      'name: text NOT NULL',
      'description: text NOT NULL',
      'system_instruction: text NOT NULL',
      'default_use_search: boolean NOT NULL DEFAULT false',
      'default_thinking_level: text NOT NULL DEFAULT "MEDIUM"',
      'is_starter: boolean NOT NULL DEFAULT false',
      'created_at / updated_at: timestamp',
    ],
  },
  {
    table: 'conversations',
    columns: [
      'id: serial PRIMARY KEY',
      'user_id: integer REFERENCES users(id) ON DELETE CASCADE',
      'persona_id: integer REFERENCES personas(id) ON DELETE SET NULL',
      'title: text NOT NULL',
      'system_instruction: text NOT NULL',
      'use_search: boolean NOT NULL DEFAULT false',
      'thinking_level: text NOT NULL DEFAULT "MEDIUM"',
      'is_pinned: boolean NOT NULL DEFAULT false',
      'context_window_size: integer NOT NULL DEFAULT 20',
      'created_at / updated_at: timestamp',
    ],
  },
  {
    table: 'messages',
    columns: [
      'id: serial PRIMARY KEY',
      'conversation_id: integer REFERENCES conversations(id) ON DELETE CASCADE',
      'role: text NOT NULL ("user" | "model")',
      'content: text NOT NULL',
      'attachments: jsonb (name, mimeType, sizeBytes, previewDataUrl, textContent)',
      'grounding_chunks: jsonb (uri, title, domain)',
      'model_used: text NOT NULL DEFAULT "gemini-4-hydrogen"',
      'created_at: timestamp NOT NULL DEFAULT NOW()',
    ],
  },
];

const WIREFRAME_ASCII = `┌──────────────────────────────────────────────────────────────────────────────────────────┐
│  PersonaLab          Playground   Personas   API & Design             [Theme] [New Chat] │
├──────────────────────┬───────────────────────────────────────────┬───────────────────────┤
│ [+ New Chat]         │ Active: Technical Reviewer · Search On    │ Persona Studio        │
│                      │                                     [Pin] │                       │
│ ┌──────────────────┐ │ ┌───────────────────────────────────────┐ │ Preset                │
│ │ Search threads...│ │ │ You · 10:42 AM                        │ │ [Technical Reviewer v]│
│ └──────────────────┘ │ │ [img: architecture.png]               │ │                       │
│                      │ │ Review this system diagram for        │ │ System Instruction    │
│ Pinned               │ │ bottlenecks and check Redis 8 specs.  │ │ ┌───────────────────┐ │
│  * Redis 8 Scaling   │ └───────────────────────────────────────┘ │ │ You are a senior  │ │
│  * Q4 Launch Brief   │                                           │ │ systems architect...│ │
│                      │ ┌───────────────────────────────────────┐ │ └───────────────────┘ │
│ Recent               │ │ Gemini · gemini-4-hydrogen · 10:42 AM │ │                       │
│  API Rate Limiting   │ │ Based on your diagram, the single...  │ │ [x] Google Search     │
│  SQL Index Tuning    │ │ \`\`\`ts                                 │ │ Reasoning: [Low|Med|Hi│
│  Prompt Tone Tests   │ │ const pool = createPool({ max: 10 }); │ │ History: [20 msgs v]  │
│                      │ │ \`\`\`                                   │ │                       │
│                      │ │ Sources:                              │ │ [Save Preset] [Reset] │
│                      │ │ 1. Redis 8 Docs — redis.io            │ │                       │
│                      │ └───────────────────────────────────────┘ │                       │
│                      ├───────────────────────────────────────────┤                       │
│                      │ [Attach] [Search: On] Ask prompt... [Send]│                       │
└──────────────────────┴───────────────────────────────────────────┴───────────────────────┘`;

export function ArchitectureView({ storageEngine }: { storageEngine: string }) {
  const [tab, setTab] = useState<DocTab>('features');

  return (
    <div className="flex-1 overflow-y-auto bg-white px-6 py-8 dark:bg-slate-950">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Architecture, API & Design Specification
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Active storage engine: <span className="font-mono font-medium">{storageEngine}</span> ·
            Model: <span className="font-mono font-medium">gemini-4-hydrogen</span>
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
          {(
            [
              ['features', 'Core Features'],
              ['api', 'API Structure'],
              ['schema', 'PostgreSQL Schema'],
              ['wireframes', 'UI Wireframes'],
            ] as Array<[DocTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'features' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-5 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                01. Custom Persona & Prompt Studio
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Author and version system instructions per conversation, adjust reasoning depth
                (Low, Medium, High), configure sliding context windows, and save reusable presets
                into PostgreSQL.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 p-5 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                02. Streaming Markdown & Code Blocks
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Server-Sent Events (SSE) stream token deltas directly from the Express Gemini
                proxy into a GFM Markdown viewer with syntax-highlighted code blocks and copy
                controls.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 p-5 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                03. Multimodal Input & Grounding Citations
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Attach PNG/JPEG/WebP images, PDFs, or source files alongside prompts. Toggle Google
                Search grounding per thread or turn and inspect verifiable source links stored with
                every reply.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 p-5 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                04. Local PostgreSQL Context Storage
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Conversations, pinned threads, and full-text message search run against local
                PostgreSQL via Drizzle ORM, designed so migrating to Cloud SQL later requires only
                swapping connection environment variables.
              </p>
            </div>
          </div>
        )}

        {tab === 'api' && (
          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Endpoint</th>
                  <th className="px-4 py-3">Behavior & Payload</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {API_ROUTES.map((route) => (
                  <tr key={route.path} className="align-top">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                      {route.method}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-900 dark:text-white whitespace-nowrap">
                      {route.path}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        {route.summary}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Returns: {route.response}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'schema' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {SCHEMA_TABLES.map((tbl) => (
              <div
                key={tbl.table}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white">
                  {tbl.table}
                </div>
                <ul className="mt-3 space-y-1.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                  {tbl.columns.map((col) => (
                    <li key={col}>{col}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {tab === 'wireframes' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
            <pre className="font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
              {WIREFRAME_ASCII}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
