# Gemini Persona & Prompt Playground — Design Document & Implementation Plan

A full-stack conversational AI workbench built for crafting, testing, and persisting custom Gemini personas and system prompts. The application pairs a streaming multimodal chat workspace and Google Search grounding citations with local PostgreSQL-backed conversation history and reusable persona presets.

## User Review & Critical Decisions

> [!IMPORTANT]
> **Local PostgreSQL First (Cloud-Ready Architecture)**: Persistence will target a **local PostgreSQL** instance using `pg` and Drizzle ORM (`drizzle-orm/node-postgres`) for development. The schema (`users`, `personas`, `conversations`, `messages`) and repository layer are structured so migrating to Cloud SQL or another managed PostgreSQL host later requires only updating connection environment variables and running Drizzle migrations—with zero application logic changes.

> [!IMPORTANT]
> **Runtime Stack Alignment (Vite + React + Express vs. Next.js)**: Your initial prompt mentioned a Next.js frontend. Because this workspace is pre-configured with a React + Vite + Tailwind CSS v4 frontend and an Express backend on port 3000, the live implementation targets this native full-stack architecture so it builds and previews cleanly. Every API endpoint, SSE stream protocol, and Drizzle/PostgreSQL schema is modeled as clean HTTP contracts that map 1:1 to Next.js Route Handlers if exported later.

- **Confirmed Primary Focus**: Custom persona and prompt playground where users author, save, and switch system instructions alongside live chats.
- **Confirmed Theme Direction**: Dual light and dark mode toggle built on crisp cool neutrals with high-contrast legibility.
- **Confirmed Gemini Capabilities**: Streaming responses with Markdown & syntax-highlighted code blocks, multimodal image and file attachments, and Google Search grounding with clickable source citations (powered server-side via `gemini-4-hydrogen`).
- **Confirmed History Organization**: Searchable sidebar featuring pinned threads and chronological recent sessions.

---

## 1. Overview & Core Concept

- **What It Does**: Provides an integrated studio for experimenting with Gemini AI personas. Users can define custom system instructions, attach images or documents, toggle live Google Search grounding, inspect cited web sources inline, and maintain long-lived, searchable conversation threads stored in local PostgreSQL.
- **Target Audience / Persona**: Developers, prompt engineers, researchers, and writers who iterate on specialized assistant behaviors (e.g., technical reviewer, research synthesizer, editorial copy editor) and need reliable context persistence across sessions.
- **Key Value**: Unifies prompt engineering and everyday conversational workflows—eliminating copy-pasting system prompts into fresh chats while keeping every thread, attachment reference, and grounding citation organized and retrievable.

---

## 2. User Experience, UI Wireframes & Visual Design

### UI Wireframes (Desktop 1440px & Mobile)

The desktop workspace adopts a three-zone layout: a collapsible **Thread History Sidebar** (260px), a central **Streaming Chat Canvas**, and a toggleable **Persona & Context Studio Drawer** (320px) for editing the active system instruction and Gemini parameters.

```text
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│  PersonaLab          Threads   Personas   Playground             [Theme] [Workspace]     │
├──────────────────────┬───────────────────────────────────────────┬───────────────────────┤
│ [+ New Chat]         │ Active: Technical Reviewer · Search On    │ Persona Studio        │
│                      │                                     [Pin] │                       │
│ ┌──────────────────┐ │ ┌───────────────────────────────────────┐ │ Preset                │
│ │ Search threads...│ │ │ User · 10:42 AM                       │ │ [Technical Reviewer v]│
│ └──────────────────┘ │ │ [img: architecture.png]               │ │                       │
│                      │ │ Review this system diagram for        │ │ System Instruction    │
│ Pinned               │ │ bottlenecks and check latest Redis 8  │ │ ┌───────────────────┐ │
│  * Redis 8 Scaling   │ │ cluster guidance.                     │ │ │ You are a senior  │ │
│  * Q4 Launch Brief   │ └───────────────────────────────────────┘ │ │ distributed systems │ │
│                      │                                           │ │ architect. Be       │ │
│ Recent               │ ┌───────────────────────────────────────┐ │ │ concise and cite... │ │
│  API Rate Limiting   │ │ Gemini · gemini-4-hydrogen · 10:42 AM │ │ └───────────────────┘ │
│  SQL Index Tuning    │ │ Based on your diagram, the single...  │ │                       │
│  Prompt Tone Tests   │ │ ```ts                                 │ │ Context & Tools       │
│                      │ │ const pool = createPool({ max: 10 }); │ │ [x] Google Search     │
│                      │ │ ```                                   │ │ Reasoning Depth       │
│                      │ │ Sources:                              │ │ [Balanced (Medium) v] │
│                      │ │ 1. Redis 8 Docs — redis.io            │ │                       │
│                      │ │ 2. Cluster Spec — github.com          │ │ History Window        │
│                      │ └───────────────────────────────────────┘ │ Last 20 turns saved   │
│                      ├───────────────────────────────────────────┤                       │
│                      │ [Attach File/Image] [Search: On]          │ [Save Persona]        │
│                      │ ┌───────────────────────────────────────┐ │ [Reset to Default]    │
│                      │ │ Ask or test prompt...          [Send] │ │                       │
│                      │ └───────────────────────────────────────┘ │                       │
└──────────────────────┴───────────────────────────────────────────┴───────────────────────┘
```

#### Mobile (< 768px) & Empty-State Wireframe

```text
┌────────────────────────────────────┐
│ [=]  PersonaLab      [Studio] [+]  │  <- Compact sticky header (<= 15% height)
├────────────────────────────────────┤
│                                    │
│        Start a Prompt Session      │
│   Pick a saved persona or write    │
│   custom instructions to begin.    │
│                                    │
│  ┌──────────────┐ ┌──────────────┐ │
│  │ Code Auditor │ │ Web Analyst  │ │
│  └──────────────┘ └──────────────┘ │
│                                    │
├────────────────────────────────────┤
│ [+] [Search] Ask anything... [Go]  │
└────────────────────────────────────┘
```

### Key User Flows

1. **Zero-State & Local Workspace Startup**: Opening the app initializes the local workspace profile in PostgreSQL and loads starter persona presets alongside existing threads. If the local PostgreSQL daemon is offline, the UI displays a clear, non-blocking recovery banner rather than a blank screen.
2. **Thread Creation & Search**: Clicking **New Chat** starts a conversation bound to the currently selected persona (or blank default). Typing in the sidebar search input filters pinned and recent threads immediately by title or message content; clicking the pin icon promotes or unpins a thread.
3. **Persona & Prompt Tuning**: Opening the right-hand **Persona Studio** drawer lets the user select a preset, edit the system instruction live, toggle Google Search grounding, choose reasoning depth (`LOW`, `MEDIUM`, `HIGH`), or save their configuration as a reusable named persona in PostgreSQL.
4. **Multimodal Prompting & Streaming**: Users attach images or documents (PNG, JPEG, WebP, PDF, plain text/code) via drag-and-drop or file picker. Submitting sends the message over a streaming endpoint; tokens render progressively with formatted Markdown, syntax-highlighted code blocks with copy buttons, and a clean **Sources** list when Google Search grounding returns web chunks.

### Visual Identity & Theme

- **Aesthetic Direction**: Refined developer/editorial workbench—calm, disciplined surfaces with crisp 1px structural borders and zero decorative noise.
- **Color Palette & Mood (60-30-10 Rule)**:
  - *Light Mode*: Canvas `--background` `#FFFFFF`, structural sidebar/drawer `--surface` `#F8FAFC`, hairline borders `#E2E8F0`, primary text `#0F172A`, muted metadata `#64748B`.
  - *Dark Mode*: Canvas `--background` `#0F172A`, structural surfaces `#1E293B`, hairline borders `#334155`, primary text `#F8FAFC`, muted metadata `#94A3B8`.
  - *Accent (10%)*: Cobalt Blue (`#2563EB` light / `#3B82F6` dark) reserved strictly for primary send/create CTAs, active tabs, and focus rings.
  - *Semantic States*: Green (`#16A34A`) for saved/copied confirmation, Amber (`#D97706`) for attachment size warnings, Crimson (`#DC2626`) for recoverable API errors—always paired with explicit text labels.
- **Typography & Hierarchy**:
  - *Display & Navigation*: `Plus Jakarta Sans` (weights 500, 600).
  - *Body & Chat Prose*: `DM Sans` (15px, 1.6 line-height, max 72ch measure for comfortable reading).
  - *Code & Telemetry*: `JetBrains Mono` with `tabular-nums` for timestamps, token/turn counters, and code blocks.
- **Component Styling Discipline**:
  - Single-level elevation using subtle 1px hairline borders rather than nested cards-within-cards or thick left accent stripes.
  - Unboxed metadata separated by typographic middots (`·`), avoiding pill badge clutter.
  - Single-row 3-zone header bar with `whitespace-nowrap` controls; dual light/dark theme toggled smoothly via Tailwind v4 `@custom-variant dark`.
- **Interactive Feedback & Motion**:
  - Streaming cursor indicator during generation, 150ms button/hover transitions (`cubic-bezier(0.16, 1, 0.3, 1)`), skeleton loaders matching thread row heights, and inline error banners with one-click retry if a stream fails.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Server-Side Streaming Proxy with SSE**
  - *Chosen Approach*: All Gemini `@google/genai` calls execute on the Express backend and stream text chunks, grounding metadata, and final persisted message IDs to the browser via Server-Sent Events (SSE).
  - *Why*: Keeps `GEMINI_API_KEY` strictly on the server, supports real-time token rendering, and ensures PostgreSQL persistence happens atomically as soon as the model completes its turn.
  - *Alternatives Considered*: Standard request/response JSON (causes high perceived latency on long answers) or WebSockets (unnecessary complexity when client-to-server requests are discrete message turns).

- **Decision 2: Local PostgreSQL + Drizzle ORM (Cloud-Migration Ready)**
  - *Chosen Approach*: Connect Express to a local PostgreSQL instance using `pg.Pool` and Drizzle ORM (`drizzle-orm/node-postgres`) configured via standard local environment variables (`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` or `DATABASE_URL`). Include a `users` table and workspace context boundary for friction-free local development without external auth setup yet.
  - *Why*: Matches your local development workflow while preserving an identical relational schema and query layer that can be pointed at Cloud SQL (and paired with Firebase Auth or OAuth) when moving to production.
  - *Alternatives Considered*: SQLite or browser `localStorage` (would require schema/dialect rewrites when migrating to Cloud PostgreSQL later).

- **Decision 3: PostgreSQL Context Windowing Strategy**
  - *Chosen Approach*: Persist every user and assistant turn (including inline attachment metadata, system instruction snapshot, and grounding chunks) in PostgreSQL. On each new turn, reconstruct the ordered Gemini conversation history from the database—applying a configurable sliding context window (e.g., most recent 20–40 turns) plus the thread's active `systemInstruction`.
  - *Why*: Guarantees stateless reliability across server restarts and browser refreshes while bounding token growth on long-running threads.
  - *Alternatives Considered*: Keeping in-memory `ai.chats` objects on the server (loses context whenever the dev server restarts).

---

## 4. Technical Architecture, API Structure & Data Strategy

### System Architecture Diagram

```text
┌─────────────────────────────┐             HTTP / JSON + SSE             ┌──────────────────────────────────┐
│   React + Tailwind v4 UI    │ ──────────────────────────────────────> │      Express API & Stream Proxy  │
│                             │                                         │                                  │
│  • Searchable Thread List   │ <────── SSE Stream (chunks/citations) ─ │  • Workspace Context Resolver    │
│  • Markdown / Code Viewer   │                                         │  • Persona & Thread CRUD Routes  │
│  • Multimodal Uploader      │                                         │  • Context Window Builder        │
│  • Persona Studio Drawer    │                                         └───────────┬──────────────┬───────┘
└─────────────────────────────┘                                                     │              │
                                                                 Drizzle ORM (pg)   │              │ @google/genai
                                                                                    v              v
                                                                      ┌──────────────────┐   ┌───────────────────────┐
                                                                      │ Local PostgreSQL │   │ Gemini API            │
                                                                      │ (Cloud-Ready)    │   │ • gemini-4-hydrogen   │
                                                                      │                  │   │ • googleSearch tool   │
                                                                      │ • users          │   │ • multimodal parts    │
                                                                      │ • personas       │   │ • thinkingLevel       │
                                                                      │ • conversations  │   └───────────────────────┘
                                                                      │ • messages       │
                                                                      └──────────────────┘
```

### API Structure Outline

Routes resolve the active local workspace user (and are structured behind a clean middleware boundary so token-based cloud authentication drops in seamlessly later).

| Method & Path | Purpose | Request / Payload | Response |
| :--- | :--- | :--- | :--- |
| `GET /api/workspace` | Initialize/fetch default local workspace user & starter presets | — | `{ user, dbStatus }` |
| `GET /api/personas` | List saved custom personas & starter presets | Query: optional search filter | `{ personas[] }` |
| `POST /api/personas` | Create a new custom persona template | `{ name, description, systemInstruction, useSearch, thinkingLevel }` | `201 { persona }` |
| `PATCH /api/personas/:id` | Update a saved persona's instructions or defaults | Partial persona fields | `{ persona }` |
| `DELETE /api/personas/:id` | Delete a custom persona | — | `204 No Content` |
| `GET /api/conversations` | List conversations ordered by `isPinned DESC, updatedAt DESC` | Query: `?q=search_term` | `{ conversations[] }` |
| `POST /api/conversations` | Create a new conversation thread | `{ title?, personaId?, systemInstruction?, useSearch?, thinkingLevel? }` | `201 { conversation }` |
| `PATCH /api/conversations/:id` | Rename, pin/unpin, or update thread prompt/tool settings | `{ title?, isPinned?, systemInstruction?, useSearch?, thinkingLevel? }` | `{ conversation }` |
| `DELETE /api/conversations/:id` | Delete a thread and cascade its messages | — | `204 No Content` |
| `GET /api/conversations/:id/messages` | Fetch chronological messages + citations for a thread | Query: `?limit=50` | `{ conversation, messages[] }` |
| `POST /api/chat/stream` | Persist user turn, stream Gemini reply, and save assistant turn | `{ conversationId, prompt, attachments?: [{ name, mimeType, base64Data }], overrides?: { systemInstruction, useSearch, thinkingLevel } }` | `text/event-stream` emitting `delta`, `citations`, `done`, or `error` events |

### Data Model & PostgreSQL Schema

- **`users`**: `id` (serial PK), `externalId` (unique string, nullable until cloud auth), `email`, `displayName`, `createdAt`.
- **`personas`**: `id` (serial PK), `userId` (FK → `users.id`), `name`, `description`, `systemInstruction`, `defaultUseSearch` (boolean), `defaultThinkingLevel` (`LOW` | `MEDIUM` | `HIGH`), `createdAt`, `updatedAt`.
- **`conversations`**: `id` (serial PK), `userId` (FK → `users.id`), `personaId` (nullable FK → `personas.id`), `title`, `systemInstruction` (active thread snapshot), `useSearch` (boolean), `thinkingLevel`, `isPinned` (boolean), `contextWindowSize` (integer, default 20), `createdAt`, `updatedAt`.
- **`messages`**: `id` (serial PK), `conversationId` (FK → `conversations.id`, cascade delete), `role` (`user` | `model`), `content` (text), `attachments` (JSONB array storing `{ name, mimeType, sizeBytes, previewDataUrl? }`), `groundingChunks` (JSONB array storing `{ uri, title }`), `modelUsed` (text), `createdAt`.

### Interactive Component & State Mapping

- **Workspace & Theme Shell**: Initializes workspace state via `/api/workspace`, seeds starter personas if empty, and manages light/dark theme class on `document.documentElement` with `localStorage` preference.
- **Sidebar Thread Explorer**: Maintains `conversations[]`, live search query `q`, and optimistic pin/rename/delete actions backed by `PATCH`/`DELETE /api/conversations/:id`.
- **Persona Studio Drawer**: Binds to the active conversation's `systemInstruction`, `useSearch`, `thinkingLevel`, and `contextWindowSize`. Saving a preset invokes `POST /api/personas`; editing settings updates the active thread via `PATCH /api/conversations/:id`.
- **Chat Stream & Composer**: Validates file types/sizes client-side (e.g., images, PDFs, text files within payload limits), renders optimistic user bubbles immediately, consumes `fetch` ReadableStream SSE chunks from `/api/chat/stream`, renders Markdown + code syntax highlighting safely, displays clickable Google Search citations below the response, and handles stream abort/retry cleanly.
