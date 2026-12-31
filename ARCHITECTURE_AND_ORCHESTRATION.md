# Homebase Shift Studio (`web-with-webmcp`) — Architecture & Multi-Sandbox Orchestration Plan

## 1. Product Vision

An ambitious, high-craft **weekly shift scheduling app** for small business owners (modeled around a realistic cafe/bakery — **"Roast & Hearth Bakery"**, 10 staff across 4 roles: Barista, Kitchen, Front Desk, Manager).

### Core Capabilities
- **Weekly Schedule Matrix:** Sticky employee rail (avatar, role, weekly hours progress bar vs. 40h cap, estimated labor cost) × 7 day columns (`Mon`–`Sun`), pinned **Open Shifts** lane at top, sticky **Daily Labor & Coverage Footer** at bottom.
- **Robust Drag & Drop:**
  - Drag shifts across employees and days (reassign + reschedule)
  - Drag open shifts from the Open Shifts lane onto employees, or drag assigned shifts back to Open Shifts to unassign
  - Duplicate shifts (`Alt`/`Option`-drag or quick-duplicate action)
  - Swap two shifts or stack non-overlapping shifts in the same day cell
  - **Live drop-target conflict preview** while hovering (valid lilac wash vs. conflict rose wash with inline reason: overlap, approved PTO, overtime >40h, <10h turnaround)
  - Full keyboard accessibility + Undo/Redo (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`)
- **Multi-Facet Filtering & Week Navigation:**
  - Week switcher (`<` Date Range `Today` `>` + keyboard shortcuts `[` `]` `t`) across 3+ seeded weeks
  - Search by employee name, multi-select role filter pills, status filter (`All / Published / Draft / Conflicts / Open`), view density toggle (`Comfortable / Compact`), URL-synced via TanStack Router search params
- **Manager Workflows:**
  - Right-hand slide-over Shift Editor drawer (time range + 15m snap + preset chips `Open / Mid / Close`, unpaid break, role, assignee, notes, publish/draft toggle)
  - Interactive Conflict Inspector (jump straight to overlapping/OT/PTO conflicts)
  - **Copy Previous Week**, **Auto-Assign Open Shifts** (role + availability + OT-safe), and **Publish Schedule** flow with Volt Lime draft counter
- **First-Class WebMCP Surface:**
  - Vercel UI SDK (`@ui-sdk/react/agent`) `createAgent()` + `registerTools(agent, { allow })` exposing `snapshot`, `query`, and `act` over `document.modelContext`
  - Domain-level typed WebMCP tools (Zod-validated) for direct scheduling operations + a toggleable **WebMCP Dev Inspector** drawer showing live tools & call history

---

## 2. Tech Stack (`web-with-webmcp`)

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | **TanStack Start** (Vite + TanStack Router) | Full-stack React, type-safe URL search params, server functions / SSR |
| UI Primitives | **shadcn/ui** with **Vercel UI SDK** (`--base ui-sdk`, `@ui-sdk/react@beta`, `@ui-sdk/core@beta`) | Headless accessible behaviors + built-in Agent Bridge (`createAgent`, `registerTools`) |
| Styling | **Tailwind CSS v4** + Homebase `DESIGN.md` tokens | Validated with `npx @google/design.md lint DESIGN.md` (0 errors, 0 warnings) |
| Fonts | **Plus Jakarta Sans** + **JetBrains Mono** | Extracted directly from `joinhomebase.com` |
| Drag & Drop | **@dnd-kit/core** (with pointer + keyboard sensors & collision detection) | Smooth drag overlay, multi-container cells, keyboard accessibility |
| WebMCP | `@ui-sdk/react/agent` + `@mcp-b/global` polyfill + custom domain tools | Works in both native WebMCP browsers and standard Chrome/Playwright/Anchor Browser |
| Persistence (v1) | In-memory + `localStorage` + TanStack Start server functions (JSON file or SQLite-ready repo layer) | Fast zero-infra boot in any Boat sandbox; clean repository interface for future DB |
| Testing | **Vitest** + Testing Library + TypeScript strict mode (`tsc --noEmit`) | Fast deterministic verification inside every Boat sandbox |

*(Benchmark baseline: the `/baseline` route in this same app renders the identical UI, features, and seed data with WebMCP fully removed, so WebMCP is the only variable. This replaces the earlier plan for a separate `web-no-webmcp` repo built with MUI.)*

---

## 3. Tracker & Multi-Sandbox Orchestration Model

### Why GitHub Issues (via `gh` CLI)
- **Zero extra auth or SaaS accounts:** Every Boat sandbox on `base` already has `gh` authenticated as `tanmdoan` (`GITHUB_TOKEN` + `gh auth git-credential`).
- **Conflict-free coordination across sandboxes:** Isolated VMs don't share local files; GitHub Issues + PRs (`Closes #N`) act as the shared state machine.
- **Structured Labels:**
  - Wave labels: `wave:0-foundation`, `wave:1-core-ui`, `wave:2-workflows-webmcp`, `wave:3-integration`
  - Status labels: `status:ready`, `status:in-progress`, `status:in-review`, `status:done`, `status:blocked`
  - Type labels: `area:infra`, `area:domain`, `area:ui`, `area:dnd`, `area:webmcp`, `area:qa`

### Orchestrator + Worker Sandbox Topology
Boat's Trial plan allows **2 concurrent sandboxes** (scales to 100+ on paid tiers). We design for a **2-worker pool** that scales linearly when concurrency increases:

```
┌────────────────────────────────────────────────────────────────┐
│                  ORCHESTRATOR (Local Control)                  │
│  - Owns architecture, shared contracts, issue waves, PR merges │
│  - Dispatches ready issues with explicit file-ownership bounds │
│  - Reviews PR diffs & runs final integration / browser checks  │
└───────────────┬────────────────────────────────┬───────────────┘
                │ boat prompt --provider ...     │ boat prompt --provider ...
                ▼                                ▼
┌───────────────────────────────┐┌───────────────────────────────┐
│   BOAT WORKER 1 (bx_q4q262gc) ││   BOAT WORKER 2 (fork/new)    │
│   - Clones repo / fetches main││   - Clones repo / fetches main│
│   - Branch: feat/issue-N      ││   - Branch: feat/issue-M      │
│   - Edits ONLY owned paths    ││   - Edits ONLY owned paths    │
│   - Runs typecheck/test/build ││   - Runs typecheck/test/build │
│   - Opens PR ("Closes #N")    ││   - Opens PR ("Closes #M")    │
└───────────────────────────────┘└───────────────────────────────┘
```

### Worker Contract (Included in Every Issue)
Each GitHub Issue acts as a self-contained **Handoff Packet**:
1. **Objective** — single clear outcome.
2. **Dependencies** — issues that must be merged to `main` before starting.
3. **Owned Files** — exact directories/files the worker may create or edit.
4. **Out-of-Scope Files** — files the worker must NOT touch (prevents cross-PR conflicts).
5. **Acceptance Criteria** — concrete observable behaviors.
6. **Verification Commands** — `pnpm typecheck && pnpm test && pnpm build` + issue-specific tests.
7. **Delivery** — push branch `feat/issue-<N>-<slug>`, open PR with `gh pr create --fill` referencing `Closes #<N>`, and stop (Orchestrator reviews & merges).

### Shared State & Auth Strategy for Parallel Workers
- **Worker 1 (`bx_q4q262gc`):** Already signed into Antigravity + GitHub `tanmdoan` + `extract-design-md`.
- **Worker 2:** Created via `boat fork bx_q4q262gc` (testing whether Antigravity OAuth carries over on disk; if not, one `boat ai sign-in antigravity <worker-2>` signs it in once, and both workers stay reusable across waves via `boat stop` / `boat resume`).

---

## 4. Phased Issue Breakdown (4 Waves, 7 Issues)

### Wave 0 — Foundation (Sequential, merges to `main` before fan-out)

#### Issue #1: App Scaffold, TanStack Start + shadcn/ui (Vercel UI SDK) + Homebase Theme
- **Dependencies:** None
- **Owned Files:** `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `vite.config.ts`, `components.json`, `src/styles/`, `src/routes/__root.tsx`, `src/routes/index.tsx` (placeholder shell), `src/components/ui/`, `src/lib/utils.ts`, `vitest.config.ts`
- **Scope:**
  - Initialize TanStack Start + Tailwind CSS v4 + `shadcn@latest` (`--base ui-sdk`, `@ui-sdk/react@beta`, `@ui-sdk/core@beta`) + `@dnd-kit/core` + `lucide-react` + `zod` + `vitest`.
  - Map every token in `DESIGN.md` into Tailwind v4 `@theme` / CSS custom properties (`src/styles/app.css`), loading `Plus Jakarta Sans` and `JetBrains Mono`.
  - Add foundational UI SDK shadcn components (`button`, `badge`, `input`, `dialog`/`sheet`, `popover`, `select`, `tooltip`, `separator`, `checkbox`).
  - Configure scripts: `dev`, `build`, `typecheck`, `test`.
- **Verification:** `pnpm typecheck && pnpm build && pnpm test` passes; dev server responds `200 OK` on localhost.

#### Issue #2: Scheduling Domain Model, Seed Data, Pure Engine & State Store
- **Dependencies:** `#1`
- **Owned Files:** `src/lib/schedule/**`, `src/store/**`
- **Scope:**
  - Define strict TypeScript + Zod types (`Location`, `Employee`, `Role`, `Shift`, `TimeOffRequest`, `AvailabilityWindow`, `ScheduleConflict`, `ScheduleFilters`, `WeekMetrics`).
  - Build realistic 3-week seed dataset for **"Roast & Hearth Bakery"** (2 locations, 10 employees across Barista / Kitchen / Front Desk / Manager, ~75 shifts, open shifts, approved PTO entries, intentional conflict/overtime examples so UX shines immediately).
  - Pure engine functions (`src/lib/schedule/engine.ts`):
    - Week date math (ISO week boundaries, prev/next/today)
    - Filtering (`applyFilters`)
    - Conflict detection (`detectConflicts`: overlap, PTO, >40h overtime, <10h turnaround, unavailable window) & **hypothetical drop validation** (`previewShiftMove`)
    - Labor metrics (`computeEmployeeMetrics`, `computeDayMetrics`, `computeWeekMetrics`)
    - Bulk operations (`copyPreviousWeek`, `autoFillOpenShifts`, `publishWeekShifts`)
  - Reactive client store (`src/store/scheduleStore.ts`) with full **Undo/Redo history stack**, `localStorage` persistence + reset-to-demo helper, and clean mutation API shared by both UI components and WebMCP tools.
- **Verification:** Comprehensive `vitest` suite covering all engine rules, conflict previews, undo/redo, and bulk operations (`pnpm typecheck && pnpm test`).

---

### Wave 1 — Core Scheduling Workspace (Parallel: Worker 1 + Worker 2)

#### Issue #3: App Shell, Week Navigator, KPI Strip & Multi-Facet Filter Bar
- **Dependencies:** `#1`, `#2`
- **Owned Files:** `src/components/shell/**`, `src/components/toolbar/**`, `src/components/kpi/**`
- **Scope:**
  - Top bar (`56px`, `#fffefe`, `#e5d8f6` border): Roast & Hearth brand mark, Location switcher, centered Week Navigator (`<` `Dec 28 – Jan 3` `Today` `>` + keyboard shortcuts `[` `]` `t`), right-hand Undo/Redo buttons and `Publish` primary CTA with Volt Lime (`#e0ff00`) unpublished count pill.
  - Compact 4-stat KPI strip (`JetBrains Mono` tabular numerals): Scheduled Hours, Est. Labor Cost vs. Weekly Budget (with progress bar), Open Shifts count, Conflicts/Overtime count (clickable to toggle conflict filter).
  - Secondary filter bar (`44px`, `#faf9fa`): employee search input, multi-select role pills (Barista / Kitchen / Front Desk / Manager), status filter (`All / Published / Draft / Conflicts / Open`), density toggle (`Comfortable / Compact`), and quick-clear filters button.
  - Pure props/hooks interface so integration in `#7` simply connects the store + TanStack Router search params.
- **Verification:** Component tests for filters, week nav shortcuts, and KPI formatting; `pnpm typecheck && pnpm test && pnpm build`.

#### Issue #4: Weekly Schedule Matrix, Shift Cards & Robust Drag-and-Drop Engine
- **Dependencies:** `#1`, `#2`
- **Owned Files:** `src/components/grid/**`, `src/components/shifts/**`, `src/lib/dnd/**`
- **Scope:**
  - 8-column responsive matrix: sticky `220px` employee rail (initials avatar, name, role badge, weekly hours bar turning amber >35h / red >40h, est. cost) × `Mon`–`Sun` columns (warm `#f6f6f3` shading on Sat/Sun, subtle violet highlight on Today).
  - Pinned **Open Shifts** lane directly under day headers (dashed cards ready to drag onto any employee, or drop assigned shifts into it to unassign).
  - Sticky **Daily Labor & Coverage Footer** showing per-day headcount, hours, and labor cost in `JetBrains Mono`.
  - Tactile shift cards styled strictly per `DESIGN.md` role washes, 3px left accent strip, tabular time range, draft dot, and conflict indicator.
  - `@dnd-kit/core` drag-and-drop:
    - Reassign across employees & days, unassign to Open Shifts, `Alt`-drag to duplicate, drop onto occupied shift to swap (when same-time) or stack cleanly
    - Live drop-zone conflict preview via `previewShiftMove` (lilac dashed ring = valid; rose dashed ring + inline reason tooltip = conflict)
    - Smooth drag overlay + keyboard sensor support + hover `+` button in empty cells (`onCreateShift(employeeId, date)`).
- **Verification:** Unit/component tests for drag handlers, swap/duplicate/unassign logic, and conflict preview states; `pnpm typecheck && pnpm test && pnpm build`.

---

### Wave 2 — Manager Workflows & WebMCP Bridge (Parallel: Worker 1 + Worker 2)

#### Issue #5: Shift Editor Drawer, Conflict Inspector & Bulk Week Actions
- **Dependencies:** `#1`, `#2`
- **Owned Files:** `src/components/drawer/**`, `src/components/actions/**`
- **Scope:**
  - Right-hand `420px` slide-over Shift Editor drawer: create/edit shift with employee selector, date picker, start/end time inputs (15-min increments + one-click preset chips: `Open 06:00–14:00`, `Mid 10:00–18:00`, `Close 14:00–22:00`), unpaid break selector (`0 / 15 / 30 / 45 / 60m`), role picker, notes, draft/published toggle, live conflict preview banner, Duplicate & Delete actions.
  - Interactive **Conflict Inspector** popover/drawer listing all current week conflicts (overlaps, PTO, overtime, short turnarounds) with one-click "Focus Shift" / "Unassign to Open" / "Quick Fix" actions.
  - **Bulk Actions Menu** + confirmation dialogs:
    - **Copy Previous Week** (with option to skip conflicting PTO slots)
    - **Auto-Fill Open Shifts** (preview assignments before applying)
    - **Publish Schedule** modal summarizing draft shifts, total hours, labor cost, and any remaining warnings.
- **Verification:** Tests for shift form validation, preset chips, conflict inspector actions, and bulk action previews; `pnpm typecheck && pnpm test && pnpm build`.

#### Issue #6: WebMCP Integration (`@ui-sdk/react/agent` + Domain Tools) & Dev Inspector
- **Dependencies:** `#1`, `#2`
- **Owned Files:** `src/lib/webmcp/**`, `src/components/webmcp/**`
- **Scope:**
  - Initialize `@mcp-b/global` (feature-detected fallback if native `document.modelContext` is absent) + Vercel UI SDK's `createAgent()` and `registerTools(agent, { allow })` with safe confirmation guards for destructive/publish actions.
  - Register structured, Zod-validated domain WebMCP scheduling tools:
    - `get_schedule_summary` (current week KPIs, filters, employees, open shifts, conflicts)
    - `list_shifts` (filter by employee, role, day, status, openOnly)
    - `create_shift`, `update_shift`, `move_shift`, `swap_shifts`, `delete_shift`
    - `set_filters`, `navigate_week` (`prev | next | today | YYYY-MM-DD`)
    - `copy_previous_week`, `auto_fill_open_shifts`, `publish_schedule`, `undo_last_action`
  - Build a clean, unobtrusive **WebMCP Dev Inspector** slide-over (toggled via a subtle pill in the bottom-right corner or `Cmd+Shift+M`) listing every registered tool, its JSON schema, live call trace log, and a "Run Tool" tester so WebMCP behavior is immediately observable.
- **Verification:** Unit tests mocking `document.modelContext` confirming all tools register/unregister cleanly, validate schemas, mutate store state accurately, and emit trace events; `pnpm typecheck && pnpm test && pnpm build`.

---

### Wave 3 — Integration, Visual QA & Boat Preview Verification (Sequential)

#### Issue #7: Full Workspace Assembly, Design Polish & Live Boat Verification
- **Dependencies:** `#3`, `#4`, `#5`, `#6`
- **Owned Files:** `src/routes/index.tsx`, `src/routes/__root.tsx`, `tests/e2e/**`, `README.md`
- **Scope:**
  - Assemble Shell + KPI Strip + Filter Bar + Schedule Grid + Shift Drawer + Conflict Inspector + Bulk Actions + WebMCP Bridge & Inspector in `src/routes/index.tsx` with URL-synced TanStack Router search params (`week`, `location`, `q`, `roles`, `status`, `density`).
  - Run full verification inside Boat sandbox: `pnpm typecheck`, `pnpm test`, `pnpm build`, `npx @google/design.md lint DESIGN.md`.
  - Start dev/preview server inside Boat sandbox, expose via `boat host <port>`, capture desktop + mobile screenshots via headless Chrome, and verify:
    1. Visual fidelity to `DESIGN.md` (zero slop, Homebase colors/typography, legible density)
    2. Drag-and-drop, filtering, week switching, shift drawer, and undo/redo work end-to-end
    3. `document.modelContext` / WebMCP tools execute cleanly from the browser context
- **Verification:** All unit + E2E tests pass, live Boat preview URL loads cleanly, screenshots audited against `DESIGN.md`.

> **Note:** GitHub issue numbers differ from the headings above. Actual mapping: Grid/DnD = `#5`, Shell/Filters/KPIs = `#6`, WebMCP = `#7`, Drawer/Actions = `#3`, Integration/QA = `#4`.

---

### Wave 4 — Benchmark Baseline Route (Sequential)

#### Issue #15: `/baseline` Route — Same UI, WebMCP Removed
- **Dependencies:** `#1`–`#7` (all merged)
- **Owned Files:** `src/components/workspace/**`, `src/routes/index.tsx`, `src/routes/baseline.tsx`, `src/routeTree.gen.ts` (regenerated), `tests/e2e/baseline-isolation.test.tsx`, `README.md`
- **Scope:**
  - Move the workspace body into `src/components/workspace/ScheduleWorkspace.tsx`, which imports nothing from `@/components/webmcp` or `@/lib/webmcp` and takes an optional `overlay` slot.
  - `/` keeps `ShiftStudioWorkspace` = `WebMcpProvider` + `ScheduleWorkspace` + `WebMcpInspector` overlay (behavior unchanged).
  - `/baseline` renders `ScheduleWorkspace` with its own store (`storageKey: "roast-hearth-schedule-baseline-v1"`), the same URL search params, and a meta description that does not mention WebMCP.
- **Verification:** Existing tests pass unchanged; new isolation tests prove `/baseline` shows no WebMCP pill and registers 0 tools; live headless Chrome check of both routes; `pnpm typecheck && pnpm test && pnpm build`.
