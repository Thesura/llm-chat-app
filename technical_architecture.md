# PersonaLab — Technical Architecture & Component Interaction Guide

**PersonaLab** is a full-stack Gemini Persona & Prompt Playground built with a **React 19 + Tailwind CSS v4** frontend, an **Express + TypeScript** backend, the **`@google/genai`** SDK (`gemini-4-hydrogen`), and **local PostgreSQL** persistence via **Drizzle ORM** (`pg` / `@electric-sql/pglite`).

---

## 1. System & Component Architecture

```text
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│                                 BROWSER (React 19 + Tailwind v4)                         │
│                                                                                          │
│  ┌────────────────────────────────────────────────────────────────────────────────────┐  │
│  │ App (src/App.tsx)                                                                  │  │
│  │  • Owns global state: activeView, isDark, personas, conversations,                 │  │
│  │    activeConversationId, messages, Studio draft settings, streamingText/Citations  │  │
│  │  • Lifecycle: loadInitialWorkspace() ──▶ searchQuery debounce ──▶ thread messages  │  │
│  └──────┬─────────────────────┬──────────────────────┬────────────────────┬───────────┘  │
│         │                     │                      │                    │              │
│         ▼                     ▼                      ▼                    ▼              │
│  ┌─────────────┐   ┌────────────────────┐   ┌──────────────────┐   ┌──────────────────┐  │
│  │ThreadSidebar│   │ChatCanvas          │   │PersonaStudio     │   │PersonasView &    │  │
│  │             │   │                    │   │Drawer            │   │ArchitectureView  │  │
│  │• search     │   │• readFileAsAttach()│   │• onApplyPreset() │   │• CRUD forms      │  │
│  │• pin/rename │   │• MarkdownRenderer  │   │• onChangeDraft() │   │• Start Chat CTA  │  │
│  │• delete     │   │  └─ CodeBlock      │   │• Save Thread/    │   │• Live docs tabs  │  │
│  └──────┬──────┘   │• Grounding Sources │   │  Save Preset     │   └────────┬─────────┘  │
│         │          └─────────┬──────────┘   └────────┬─────────┘            │            │
│         └────────────────────┴───────────────────────┴──────────────────────┘            │
│                                              │                                           │
│                                              ▼                                           │
│  ┌────────────────────────────────────────────────────────────────────────────────────┐  │
│  │ Client API Layer (src/lib/api.ts)                                                  │  │
│  │  • requestJson(): fetchWorkspace, fetchPersonas, create/update/deletePersona,      │  │
│  │                   fetchConversations, create/update/deleteConversation,            │  │
│  │                   fetchConversationMessages                                        │  │
│  │  • streamChatMessage(): POST + ReadableStream SSE reader ──▶ processEventBlock()   │  │
│  └───────────────────────────────────────────┬────────────────────────────────────────┘  │
└──────────────────────────────────────────────┼───────────────────────────────────────────┘
                                               │ HTTP JSON & SSE (Port 3000)
                                               ▼
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│                                 BACKEND (Express + TypeScript)                           │
│                                                                                          │
│  ┌────────────────────────────────────────────────────────────────────────────────────┐  │
│  │ Express Server (server.ts)                                                         │  │
│  │  • Dev mode: mounts vite.middlewares & strips @vite/client HMR WS auto-connect     │  │
│  │  • Prod mode: serves static dist/ SPA                                              │  │
│  │  • REST endpoints: /api/workspace, /api/personas/*, /api/conversations/*           │  │
│  │  • Streaming endpoint: POST /api/chat/stream                                       │  │
│  │    └─ parseId(), normalizeThinking(), deriveThreadTitle(),                         │  │
│  │       sanitizeAttachmentsForStorage()                                              │  │
│  └──────────────────────────┬───────────────────────────────────┬─────────────────────┘  │
│                             │                                   │                        │
│                             ▼                                   ▼                        │
│  ┌───────────────────────────────────────┐   ┌────────────────────────────────────────┐  │
│  │ Gemini Service (src/server/gemini.ts) │   │ Repository (src/db/repository.ts)      │  │
│  │  • getGeminiClient() [GEMINI_API_KEY] │   │  • ensureWorkspaceUser() + seed presets│  │
│  │  • buildMessageParts()                │   │  • list/create/update/deletePersona()  │  │
│  │  • buildGeminiContents()              │   │  • listConversations() [JOIN+ilike]    │  │
│  │  • streamGeminiChat()                 │   │  • create/update/deleteConversation()  │  │
│  │    ├─ model: gemini-4-hydrogen        │   │  • getConversationWithMessages()       │  │
│  │    ├─ mapThinkingLevel()              │   │  • insertMessage()                     │  │
│  │    ├─ tools: [{ googleSearch: {} }]   │   │  • getRecentContextMessages()          │  │
│  │    └─ extractDomain() citations       │   └───────────────────┬────────────────────┘  │
│  │  • formatGeminiErrorMessage()         │                       │                       │
│  └──────────────────────────┬────────────┘                       ▼                       │
│                             │                ┌────────────────────────────────────────┐  │
│                             │                │ DB Connection & Schema (src/db/index.ts│  │
│                             │                │                         + schema.ts)   │  │
│                             │                │  • ensureDatabaseReady() lazy DDL      │  │
│                             │                │  • createDbInstance():                 │  │
│                             │                │    ├─ PGHOST set ─▶ pg.Pool (node-pg)  │  │
│                             │                │    └─ default    ─▶ PGlite (./.pgdata) │  │
│                             │                │  • Tables: users, personas,            │  │
│                             │                │            conversations, messages     │  │
│                             │                └───────────────────┬────────────────────┘  │
└─────────────────────────────┼────────────────────────────────────┼───────────────────────┘
                              │                                    │
                              ▼                                    ▼
                ┌──────────────────────────┐         ┌──────────────────────────┐
                │   Google Gemini API      │         │   Local PostgreSQL       │
                │   (@google/genai SDK)    │         │   (Drizzle ORM pg-core)  │
                └──────────────────────────┘         └──────────────────────────┘
```

---

## 2. End-to-End Streaming Sequence (`POST /api/chat/stream`)

When a user attaches a file or image, enters a prompt, and clicks **Send**, the following function call chain executes from UI to database and back:

```text
ChatCanvas                 App.tsx                    api.ts                   server.ts                repository.ts / gemini.ts
   │                          │                         │                         │                            │
   ├─ readFileAsAttachment()  │                         │                         │                            │
   ├─ handleSubmit() ────────▶│                         │                         │                            │
   │                          ├─ createConversation() ──┼──(if no active thread)─▶├─ createConversation() ────▶│ INSERT conversations
   │                          ├─ push optimistic msg    │                         │                            │
   │                          ├─ streamChatMessage() ──▶├─ POST /api/chat/stream ▶│                            │
   │                          │                         │                         ├─ updateConversation() ────▶│ (sync Studio overrides)
   │                          │                         │                         ├─ getRecentContextMessages()▶│ SELECT last N turns
   │                          │                         │                         ├─ insertMessage('user') ───▶│ INSERT user turn
   │                          │                         │                         ├─ deriveThreadTitle() ─────▶│ (auto-title if "New Chat")
   │                          │◀─ onMeta ───────────────┼◀─ event: meta ──────────┤                            │
   │                          │  (replaces temp ID)     │                         ├─ streamGeminiChat() ──────▶│ buildGeminiContents()
   │                          │                         │                         │                            │ ai.models.generateContentStream()
   │                          │◀─ onDelta ──────────────┼◀─ event: delta ─────────┤◀── onDelta(chunk.text) ────┤
   │  (MarkdownRenderer       │◀─ onCitations ──────────┼◀─ event: citations ─────┤◀── onCitations(sources) ───┤
   │   updates live)          │                         │                         │                            │
   │                          │                         │                         ├─ insertMessage('model') ──▶│ INSERT model turn + citations
   │                          │◀─ onDone ───────────────┼◀─ event: done ──────────┤                            │
```

---

## 3. Module, Component & Function Reference

### A. Shared Data Contracts (`src/shared/types.ts`)
Defines the TypeScript interfaces shared across the database repository, Express routes, and React UI:
- `ThinkingDepth`: `'LOW' | 'MEDIUM' | 'HIGH'`
- `AttachmentPayload`: `{ name, mimeType, sizeBytes, base64Data?, previewDataUrl?, textContent? }`
- `GroundingSource`: `{ uri, title, domain }`
- `WorkspaceUser`, `PersonaRecord`, `ConversationRecord`, `MessageRecord`

---

### B. PostgreSQL & Drizzle ORM Layer (`src/db/`)

| File | Symbol / Function | Responsibility |
| :--- | :--- | :--- |
| `src/db/schema.ts` | `users`, `personas`, `conversations`, `messages` + relations | Defines PostgreSQL tables via `drizzle-orm/pg-core`, foreign keys with `ON DELETE CASCADE` / `SET NULL`, and `JSONB` columns for `attachments` and `groundingChunks`. |
| `src/db/index.ts` | `createDbInstance()` | Inspects `PGHOST` and `PGDATABASE`. When configured, connects via `pg.Pool` (`drizzle-orm/node-postgres`). Otherwise, starts embedded local PostgreSQL (`PGlite` stored in `./.pgdata`) via `drizzle-orm/pglite`. |
| `src/db/index.ts` | `ensureDatabaseReady()` | Lazily executes idempotent `CREATE TABLE IF NOT EXISTS` and index creation SQL once per process lifecycle. |
| `src/db/drizzle.config.ts` | `defineConfig(...)` | Drizzle Kit configuration reading `PG*` env vars for running `npm run db:push` against external local or cloud PostgreSQL instances. |
| `src/db/repository.ts` | `ensureWorkspaceUser()` | Upserts the default workspace user (`local-workspace`) and seeds 4 starter personas (`Technical Reviewer`, `Web Research Analyst`, `Prompt Architect`, `Editorial Copy Editor`) if `personas` is empty. |
| `src/db/repository.ts` | `listPersonas()`, `getPersonaById()`, `createPersona()`, `updatePersona()`, `deletePersona()` | Full CRUD and search filtering (`ilike`) for reusable persona templates. |
| `src/db/repository.ts` | `listConversations(userId, searchQuery?)` | Left-joins `conversations` with `messages`, filters across title, system instruction, and message content via `ilike`, aggregates message counts, and orders by `isPinned DESC, updatedAt DESC`. |
| `src/db/repository.ts` | `createConversation()`, `updateConversation()`, `deleteConversation()`, `getConversationWithMessages()` | Manages conversation threads, pin toggles, and per-thread persona snapshots (`systemInstruction`, `useSearch`, `thinkingLevel`, `contextWindowSize`). |
| `src/db/repository.ts` | `insertMessage()`, `getRecentContextMessages()` | Persists user/model messages (and updates `conversations.updatedAt`), and retrieves the sliding window of the latest `N` turns in chronological order for Gemini context reconstruction. |

---

### C. Gemini Server Proxy & Express API (`src/server/gemini.ts` & `server.ts`)

#### `src/server/gemini.ts`
- `getGeminiClient()`: Instantiates `GoogleGenAI` using `process.env.GEMINI_API_KEY` and `'User-Agent': 'aistudio-build'`. Keeps credentials strictly server-side.
- `mapThinkingLevel(depth)`: Maps `'LOW' | 'MEDIUM' | 'HIGH'` to `@google/genai` `ThinkingLevel` enum values.
- `buildMessageParts(text, attachments)`: Converts text/code attachments (`textContent`) into fenced text blocks and binary attachments (images/PDFs via `base64Data`) into `inlineData` parts.
- `buildGeminiContents(history, currentPrompt, currentAttachments)`: Assembles PostgreSQL history + the new user prompt into normalized alternating `user` / `model` `Content[]` turns.
- `streamGeminiChat(params)`: Calls `ai.models.generateContentStream` with `model: 'gemini-4-hydrogen'`, `systemInstruction`, `thinkingConfig`, and `tools: [{ googleSearch: {} }]` (when `useSearch` is enabled). Emits streaming text chunks via `onDelta()` and deduplicated web citations via `extractDomain()` + `onCitations()`.
- `formatGeminiErrorMessage(error)`: Normalizes authentication (`403`), quota (`429`), and model (`404`) errors into clear messages for the UI.

#### `server.ts`
- Helper functions: `parseId()`, `normalizeThinking()`, `deriveThreadTitle()` (auto-names `"New Chat"` threads from the first prompt or filename), and `sanitizeAttachmentsForStorage()` (bounds stored binary/text sizes in `JSONB`).
- REST & SSE Routes:
  - `GET /api/workspace` → `ensureWorkspaceUser()`, returns `{ user, storageEngine }`
  - `GET / POST /api/personas`, `PATCH / DELETE /api/personas/:id`
  - `GET / POST /api/conversations`, `PATCH / DELETE /api/conversations/:id`, `GET /api/conversations/:id/messages`
  - `POST /api/chat/stream` → validates input, syncs thread overrides, loads context window, persists user turn, streams SSE (`meta`, `delta`, `citations`, `done`, `error`), and saves the final assistant message + citations in PostgreSQL.
- `startServer()`: In development, creates Vite in `middlewareMode: true`, intercepts `/@vite/client` to strip `transport.connect(createHMRHandler(handleMessage))` (preventing proxy HMR WebSocket errors), and mounts `vite.middlewares`. In production, serves static assets from `dist/`.

---

### D. Frontend Client API & React Components

#### Client API Wrapper (`src/lib/api.ts`)
- `requestJson<T>(url, init)`: Typed `fetch` wrapper that parses JSON error responses cleanly and handles `204 No Content`.
- `streamChatMessage(input, callbacks, signal)`: Issues `POST /api/chat/stream`, reads the `ReadableStream` via `TextDecoder`, splits `\n\n` SSE event frames in `processEventBlock()`, and invokes `onMeta`, `onDelta`, `onCitations`, `onDone`, or `onError`.

#### Root State Coordinator (`src/App.tsx`)
- Manages theme class `.dark` on `document.documentElement` persisted in `localStorage`.
- Coordinates `loadInitialWorkspace()`, debounced thread search (`searchQuery`), active thread loading (`fetchConversationMessages`), and Studio draft synchronization (`syncDraftFromConversation()`).
- Implements handlers for thread lifecycle (`handleNewChat`, `handleTogglePin`, `handleRenameConversation`, `handleDeleteConversation`), persona management (`handleCreatePersona`, `handleUpdatePersona`, `handleDeletePersona`, `handleSelectStarterPersona`), and streaming (`handleSendMessage`, `handleStopStreaming` via `AbortController`).

#### UI Components (`src/components/`)
- **`ThreadSidebar.tsx`**: Renders collapsible desktop sidebar and mobile slide-over drawer with `New Chat`, live search input, **Pinned** and **Recent** thread groups, inline title rename (`submitRename`), pin toggle, and two-step delete confirmation.
- **`ChatCanvas.tsx`**:
  - Parses drag-and-drop and file-picker uploads (`readFileAsAttachment()`) for images (max 5 MB, preview thumbnails), PDFs, and text/code files.
  - Displays quick-start persona cards on empty sessions, formatted user/model turns, live streaming output, clickable **Sources** citations (`renderGroundingSources()`), and inline error/attachment warning banners.
- **`MarkdownRenderer.tsx`**: Renders GFM Markdown via `react-markdown` + `remark-gfm` and delegates fenced code blocks to `CodeBlock` (`prism-react-renderer` `Highlight` + clipboard copy button) using safe React JSX bindings.
- **`PersonaStudioDrawer.tsx`**: Toggleable right-hand inspector for selecting presets, editing `systemInstruction`, toggling Google Search grounding, selecting reasoning depth (`Low`/`Medium`/`High`), setting context window size (`10`/`20`/`40`), persisting thread overrides, or saving new presets to PostgreSQL.
- **`PersonasView.tsx`**: Full-width Persona Library view with search filtering, create/edit forms, delete controls, and one-click `Start Chat`.
- **`ArchitectureView.tsx`**: In-app interactive documentation view with tabs for Core Features, API Structure, PostgreSQL Schema, and UI Wireframes.

---

## 4. API & Persistence Summary

| Endpoint | Purpose | Storage Interaction |
| :--- | :--- | :--- |
| `GET /api/workspace` | Initialize workspace & seed presets | `users`, `personas` |
| `GET / POST /api/personas` | List/search or create persona templates | `personas` |
| `PATCH / DELETE /api/personas/:id` | Update or remove a saved persona | `personas` |
| `GET / POST /api/conversations` | List/search threads (`isPinned DESC, updatedAt DESC`) or create thread | `conversations` + `messages` join |
| `PATCH / DELETE /api/conversations/:id` | Pin, rename, update prompt/tool settings, or cascade delete thread | `conversations` |
| `GET /api/conversations/:id/messages` | Fetch thread metadata and chronological message history | `conversations`, `messages` |
| `POST /api/chat/stream` | Persist user turn, stream Gemini response + Search citations via SSE, persist assistant turn | `conversations`, `messages` |

### Migrating from Embedded Local PostgreSQL to Hosted PostgreSQL
Because `src/db/schema.ts` and `src/db/repository.ts` use standard `drizzle-orm/pg-core` tables and queries, switching from local embedded `PGlite` (`./.pgdata`) to a standalone local PostgreSQL server or Cloud SQL instance requires only:
1. Setting `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, and `PGDATABASE` in `.env`.
2. Running `npm run db:push` to apply `src/db/schema.ts` via Drizzle Kit.
