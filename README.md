# Homebase Shift Studio (`web-with-webmcp`)

An interactive, high-craft weekly shift scheduling workspace for **Roast & Hearth Bakery**, built with **TanStack Start**, **shadcn/ui (Vercel UI SDK)**, **Tailwind CSS v4**, **@dnd-kit/core**, and first-class **WebMCP** tool integration.

Visual design tokens, typography (`Plus Jakarta Sans` + `JetBrains Mono` tabular numerals), and surface hierarchy strictly follow [`DESIGN.md`](./DESIGN.md).

---

## Stack Summary

| Layer | Technology |
| --- | --- |
| Framework | **TanStack Start** (Vite + TanStack Router with type-safe URL search params) |
| UI Primitives | **shadcn/ui** on **Vercel UI SDK** (`@ui-sdk/react`, `@ui-sdk/core`) |
| Styling & Design System | **Tailwind CSS v4** mapped to `DESIGN.md` Homebase brand tokens |
| Drag & Drop | **@dnd-kit/core** (pointer + keyboard sensors, live conflict drop previews, Alt-drag duplicate, shift swap) |
| WebMCP Surface | `document.modelContext` / `navigator.modelContext` bridge + `@ui-sdk/react/agent` (`snapshot`, `query`, `act`) + 14 Zod-validated scheduling tools + **WebMCP Dev Inspector** |
| Language & Testing | Strict TypeScript (`.ts`/`.tsx` only), **Vitest**, Testing Library |

---

## Key Features

- **Weekly Schedule Matrix:** Sticky 220px employee rail (initials avatar, primary role, weekly hours progress bar vs. 40h overtime cap, estimated labor cost) × 7 day columns (`Mon`–`Sun`), pinned **Open Shifts** lane at top, and sticky **Daily Labor & Coverage Footer** at bottom.
- **Tactile Drag & Drop:** Reassign shifts across employees and days, drop onto Open Shifts to unassign, hold `Alt`/`Option` while dragging to duplicate, or drop onto another shift to swap/stack — with live conflict previews (overlaps, approved PTO, >40h overtime, <10h turnaround) and an instant **Undo** toast.
- **Multi-Facet Filters & URL Sync:** Search employees, toggle multi-select role chips (`Barista`, `Kitchen`, `Front Desk`, `Manager`), filter by status (`All / Published / Draft / Conflicts / Open`), and toggle view density (`Comfortable / Compact`) — bidirectionally synced to TanStack Router URL search params (`week`, `location`, `q`, `roles`, `status`, `density`).
- **Manager Workflows:** Slide-over **Shift Editor Drawer** (15-min time slots, `Open / Mid / Close` presets, unpaid breaks, live conflict banner), **Conflict Inspector Drawer** (one-click *Inspect Shift* & *Unassign to Open*), **Copy Previous Week**, **Auto-Fill Open Shifts**, and **Publish Schedule** confirmation modal with Volt Lime draft badge.
- **Keyboard Shortcuts:**
  - `[` / `]` / `t` — Previous week / Next week / Jump to current week
  - `Cmd/Ctrl+Z` & `Cmd/Ctrl+Shift+Z` — Undo / Redo schedule edits
  - `Cmd/Ctrl+Shift+M` — Toggle the **WebMCP Dev Inspector**

---

## Routes

| Route | WebMCP | LocalStorage Key | Purpose |
| --- | --- | --- | --- |
| `/` | Enabled (17 tools + floating **WebMCP** Dev Inspector) | `roast-hearth-schedule-v1` | Full Shift Studio workspace with `document.modelContext` / `navigator.modelContext` tools enabled. |
| `/baseline` | Removed (0 tools, no pill/inspector) | `roast-hearth-schedule-baseline-v1` | Identical Shift Studio UI and seed data with WebMCP fully removed for side-by-side browser-agent benchmarking. |

---

## Running Locally & in Boat Sandboxes

> All builds, tests, and dev servers are designed to run cleanly inside a **Boat** sandbox (`https://docs.boat.dev`) or any Node 22 + `pnpm` environment.

```bash
# Install dependencies
pnpm install --frozen-lockfile

# Start the development server (http://127.0.0.1:3000)
pnpm dev --host 127.0.0.1 --port 3000
```

### Verification Commands

```bash
# Strict TypeScript check
pnpm typecheck

# Run all unit, component, and workspace integration tests
pnpm test

# Production client + SSR build
pnpm build

# Lint the DESIGN.md token specification (0 errors, 0 warnings)
npx -y @google/design.md lint DESIGN.md
```

### Exposing a Live Preview in Boat

```bash
# Inside a Boat sandbox:
pnpm dev --host 0.0.0.0 --port 3000
# From the host, expose port 3000 via Boat:
boat host 3000
```

---

## Using WebMCP

Homebase Shift Studio exposes both **Vercel UI SDK agent tools** (`snapshot`, `query`, `act`) and **14 Zod-validated domain scheduling tools** via `document.modelContext` (and `navigator.modelContext`), automatically using native WebMCP when available or a spec-compliant polyfill otherwise.

### Registered Domain Tools

- **Read & Inspect:** `get_schedule_summary`, `list_shifts`, `list_conflicts`
- **Shift Mutations:** `create_shift`, `update_shift`, `move_shift`, `swap_shifts`, `delete_shift`
- **Navigation & Filtering:** `set_filters`, `navigate_week`
- **Bulk Workflows & History:** `copy_previous_week`, `auto_fill_open_shifts`, `publish_schedule`, `undo_last_action`

### Calling WebMCP Tools from the Browser Console or an AI Agent

```ts
// 1. Inspect current week KPIs, open shifts, and conflicts
await document.modelContext.callTool("get_schedule_summary", {})

// 2. Create a new open barista shift (updates the live schedule grid immediately)
await document.modelContext.callTool("create_shift", {
  employeeId: null,
  date: "2026-01-05",
  startTime: "09:00",
  endTime: "15:00",
  role: "barista",
  breakMinutes: 30,
  status: "draft",
  notes: "Morning rush coverage",
})

// 3. Filter the live workspace (syncs to URL search params automatically)
await document.modelContext.callTool("set_filters", {
  roles: ["barista", "kitchen"],
  status: "draft",
})
```

### WebMCP Dev Inspector

Click the floating **WebMCP** pill in the bottom-right corner (or press `Cmd/Ctrl+Shift+M`) to open the **WebMCP Dev Inspector**, where you can browse every registered tool's JSON Schema, run tools interactively with pre-populated sample arguments, and inspect the live invocation trace log.
