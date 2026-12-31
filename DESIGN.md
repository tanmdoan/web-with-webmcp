---
version: alpha
name: Homebase Shift Studio
description: >-
  Warm, high-clarity weekly shift scheduling design system grounded in
  joinhomebase.com brand tokens — porcelain surfaces, deep eggplant ink,
  vivid orchid primary actions, soft lilac grid lines, and JetBrains Mono
  tabular metrics.
colors:
  background: '#fffefe'
  surface: '#fffefe'
  surface-subtle: '#faf9fa'
  surface-warm: '#f6f6f3'
  surface-warm-strong: '#f2f2ec'
  surface-container: '#f1ecff'
  on-background: '#1e0b3a'
  on-surface: '#1e0b3a'
  on-surface-muted: '#6b6580'
  outline: '#e5d8f6'
  primary: '#7e3dd4'
  primary-hover: '#6224b5'
  on-primary: '#ffffff'
  primary-container: '#f1ecff'
  on-primary-container: '#40137c'
  secondary: '#2e1354'
  on-secondary: '#ffffff'
  secondary-container: '#d5c7ff'
  on-secondary-container: '#1e0b3a'
  accent-volt: '#e0ff00'
  on-accent-volt: '#1e0b3a'
  accent-magenta: '#b8248f'
  on-accent-magenta: '#ffffff'
  success-container: '#dcfce7'
  on-success-container: '#14532d'
  warning-container: '#fef3c7'
  on-warning-container: '#78350f'
  error: '#b91c1c'
  on-error: '#ffffff'
  error-container: '#fee2e2'
  on-error-container: '#7f1d1d'
  role-barista-bg: '#f1ecff'
  role-barista-ink: '#40137c'
  role-kitchen-bg: '#fef3c7'
  role-kitchen-ink: '#78350f'
  role-frontdesk-bg: '#dcfce7'
  role-frontdesk-ink: '#14532d'
  role-manager-bg: '#fce7f3'
  role-manager-ink: '#831843'
typography:
  display-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: -0.025em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: -0.02em
  title-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 15px
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: -0.01em
  body-base:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0em
  body-medium:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: 0em
  caption:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: 0.01em
  label-caps:
    fontFamily: Plus Jakarta Sans
    fontSize: 11px
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: 0.06em
  metric-md:
    fontFamily: JetBrains Mono
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.02em
    fontFeature: '"tnum" 1'
  metric-sm:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: 0em
    fontFeature: '"tnum" 1'
rounded:
  xs: 4px
  sm: 6px
  md: 8px
  lg: 12px
  xl: 16px
  2xl: 24px
  full: 9999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  grid-gutter: 12px
  page-padding: 24px
motion:
  fast:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 0.2, 1)
  default:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 0.2, 1)
  spring-drop:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    rounded: '{rounded.xl}'
    padding: '{spacing.md}'
    typography: '{typography.body-medium}'
  button-primary-hover:
    backgroundColor: '{colors.primary-hover}'
    textColor: '{colors.on-primary}'
    rounded: '{rounded.xl}'
    padding: '{spacing.md}'
    typography: '{typography.body-medium}'
  button-secondary:
    backgroundColor: '{colors.background}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.xl}'
    padding: '{spacing.md}'
    typography: '{typography.body-medium}'
  button-soft:
    backgroundColor: '{colors.primary-container}'
    textColor: '{colors.on-primary-container}'
    rounded: '{rounded.xl}'
    padding: '{spacing.md}'
    typography: '{typography.body-medium}'
  header-banner:
    backgroundColor: '{colors.secondary}'
    textColor: '{colors.on-secondary}'
    padding: '{spacing.sm}'
    typography: '{typography.caption}'
  filter-bar:
    backgroundColor: '{colors.surface-subtle}'
    textColor: '{colors.on-surface-muted}'
    padding: '{spacing.md}'
    typography: '{typography.caption}'
  weekend-cell:
    backgroundColor: '{colors.surface-warm}'
    textColor: '{colors.on-surface}'
    padding: '{spacing.sm}'
    typography: '{typography.body-base}'
  toolbar-well:
    backgroundColor: '{colors.surface-warm-strong}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.lg}'
    padding: '{spacing.xs}'
    typography: '{typography.caption}'
  badge-volt:
    backgroundColor: '{colors.accent-volt}'
    textColor: '{colors.on-accent-volt}'
    rounded: '{rounded.full}'
    padding: '{spacing.xs}'
    typography: '{typography.label-caps}'
  badge-magenta:
    backgroundColor: '{colors.accent-magenta}'
    textColor: '{colors.on-accent-magenta}'
    rounded: '{rounded.full}'
    padding: '{spacing.xs}'
    typography: '{typography.label-caps}'
  badge-published:
    backgroundColor: '{colors.success-container}'
    textColor: '{colors.on-success-container}'
    rounded: '{rounded.full}'
    padding: '{spacing.xs}'
    typography: '{typography.label-caps}'
  badge-overtime-warn:
    backgroundColor: '{colors.warning-container}'
    textColor: '{colors.on-warning-container}'
    rounded: '{rounded.full}'
    padding: '{spacing.xs}'
    typography: '{typography.label-caps}'
  shift-card-barista:
    backgroundColor: '{colors.role-barista-bg}'
    textColor: '{colors.role-barista-ink}'
    rounded: '{rounded.md}'
    padding: '{spacing.sm}'
    typography: '{typography.caption}'
  shift-card-kitchen:
    backgroundColor: '{colors.role-kitchen-bg}'
    textColor: '{colors.role-kitchen-ink}'
    rounded: '{rounded.md}'
    padding: '{spacing.sm}'
    typography: '{typography.caption}'
  shift-card-frontdesk:
    backgroundColor: '{colors.role-frontdesk-bg}'
    textColor: '{colors.role-frontdesk-ink}'
    rounded: '{rounded.md}'
    padding: '{spacing.sm}'
    typography: '{typography.caption}'
  shift-card-manager:
    backgroundColor: '{colors.role-manager-bg}'
    textColor: '{colors.role-manager-ink}'
    rounded: '{rounded.md}'
    padding: '{spacing.sm}'
    typography: '{typography.caption}'
  conflict-banner:
    backgroundColor: '{colors.error-container}'
    textColor: '{colors.on-error-container}'
    rounded: '{rounded.lg}'
    padding: '{spacing.md}'
    typography: '{typography.caption}'
  danger-button:
    backgroundColor: '{colors.error}'
    textColor: '{colors.on-error}'
    rounded: '{rounded.xl}'
    padding: '{spacing.md}'
    typography: '{typography.body-medium}'
---

# Design System: Homebase Shift Studio

*Extracted from live `https://www.joinhomebase.com` CSS custom properties and rendered page on 2026-12-30, adapted for a high-density operational weekly shift scheduling workspace.*

## 1. Visual Theme & Atmosphere

Homebase Shift Studio pairs **warm hospitality clarity** with **crisp operational precision**. Instead of cold enterprise blue or harsh pure black, the workspace rests on a warm porcelain canvas (`#fffefe`) and soft lavender-and-linen tonal surfaces (`#faf9fa`, `#f6f6f3`), anchored by Deep Eggplant Ink (`#1e0b3a`) for every headline, table label, and secondary outline. The result feels approachable and human—built for a cafe, restaurant, or retail manager planning a real team's week at 6 a.m.—while remaining razor-sharp under dense weekly schedule grids.

Color is disciplined and purposeful. Vivid Orchid (`#7e3dd4`) is reserved for primary calls to action ("Publish Schedule", "Add Shift"), active filter states, and live drag-and-drop drop targets. Volt Lime (`#e0ff00` paired with Deep Eggplant Ink) acts as an unmistakable micro-badge for high-signal alerts such as unpublished changes or open shifts needing coverage. All numerical metrics—shift times, weekly hours, overtime thresholds, and projected labor cost—render in tabular `JetBrains Mono` so columns align cleanly without visual jitter.

## 2. Color Palette & Roles

### Primary Foundation
- **Porcelain Canvas (`#fffefe`):** Root workspace background and primary grid cells (`--color-brand-white`).
- **Lavender Band (`#faf9fa`):** Sidebar rail, sticky employee column, and alternating subtle row/header bands (`--color-brand-hub-band`).
- **Warm Light Blondie (`#f6f6f3`) & Blondie (`#f2f2ec`):** Toolbar wells, inactive segmented controls, and weekend column shading (`--color-brand-light-blondie`, `--color-brand-blondie`).
- **Lilac Hairline (`#e5d8f6`) & Soft Rule (`#efefef`):** Schedule grid borders and card dividers (`--color-brand-hub-line`, `--color-campaign-rule`).

### Accent & Interactive
- **Vivid Orchid (`#7e3dd4`) & Deep Royal (`#6224b5`):** Primary CTA fill, active drag focus ring, selected week indicator (`--color-brand-purple`, `--color-brand-purple-700`).
- **Lilac Drizzle (`#f1ecff`) & Midnight Plum (`#40137c`):** Soft tinted buttons, active filter pills, and hover drop-zone washes (`--color-brand-drizzle`, `--color-brand-mid`).
- **Volt Lime (`#e0ff00`) + Deep Eggplant Ink (`#1e0b3a`):** High-contrast pill badges for "Unpublished", "Open Shift", or live attention callouts (`--color-brand-yellow`).
- **Obsidian Violet (`#2e1354`) & Magenta Pop (`#b8248f`):** High-emphasis header strips and promotional/alert accents (`--color-brand-mid-dark`, `--color-brand-pink-700`).

### Typography & Text Hierarchy
- **Deep Eggplant Ink (`#1e0b3a`):** Primary text, employee names, shift times, and outlined button borders (`--color-brand-deep`).
- **Violet Slate (`#6b6580`):** Secondary metadata, day dates, hourly rates, and helper labels (`--color-campaign-disclosure`).
- **Muted Charcoal (`#6b6b6b`):** Tertiary timestamps, empty-cell placeholders (`--color-campaign-muted`).

### Functional & Role States
- **Role Tints (Pastel Wash + Deep Ink + 1px Crisp Border):**
  - **Barista:** `#f1ecff` bg / `#40137c` ink / `#c4b0f5` border
  - **Kitchen:** `#fef3c7` bg / `#78350f` ink / `#f5d08a` border
  - **Front Desk:** `#dcfce7` bg / `#14532d` ink / `#86efac` border
  - **Manager:** `#fce7f3` bg / `#831843` ink / `#f5a9d0` border
- **Semantic Alerts:**
  - **Success (`#15803d` / `#dcfce7`):** Published schedule, coverage met.
  - **Warning (`#b45309` / `#fef3c7`):** Approaching overtime (>35h), short turnaround (<10h between shifts).
  - **Error (`#b91c1c` / `#fee2e2`):** Overlapping shifts, overtime exceeded (>40h), time-off conflict.

## 3. Typography Rules

### Hierarchy & Weights
- **UI & Headings (`Plus Jakarta Sans`):** Friendly geometric sans-serif directly from `joinhomebase.com` (`--font-sans`). Weights `400`, `500`, `600`, `700`, `800`. Tight tracking (`-0.025em`) on page titles and week headers; neutral (`0em`) on body copy.
- **Metrics & Times (`JetBrains Mono`):** Directly from `joinhomebase.com` (`--font-mono`) with `font-feature-settings: "tnum" 1` for shift time ranges (`07:00–15:00`), weekly hour totals (`38.5h`), and labor budget summaries (`$4,280`).
- **Uppercase Micro-Labels:** `11px`, `700` weight, `0.06em` letter-spacing for weekday abbreviations, role pills, and status badges.

### Spacing Principles
- Strict **4px base unit** (`4 / 8 / 12 / 16 / 24 / 32px`).
- Dense yet breathable grid cells (`min-height: 76px`, `6px` internal padding) so 2 stacked shifts or a shift + conflict pill remain legible without horizontal scroll on 1280px+ viewports.

## 4. Component Stylings

### Buttons
- **Primary:** Vivid Orchid (`#7e3dd4`, hover `#6224b5`) fill, `#ffffff` text, `16px` radius (`rounded.xl`), `10px 18px` padding (compact toolbar) or `14px 24px` (modal CTAs).
- **Secondary:** Porcelain (`#fffefe`) fill, `1px solid #1e0b3a` border, `#1e0b3a` text, `16px` radius—echoing Homebase's signature dark-eggplant outlined `Sign in` button.
- **Soft / Tinted:** Lilac Drizzle (`#f1ecff`) fill, `#40137c` text, `16px` radius for quick-add and week navigation controls.

### Shift Cards (Domain-Specific)
- `8px` radius (`rounded.md`), `3px` left accent bar in the role's border/ink tone, `1px` perimeter border, flat by default (no heavy box-shadow).
- **Contents:** Bold tabular time range (`JetBrains Mono 12px`), role badge, optional note/break icon, and inline conflict dot if overlapping or overtime.
- **Drag & Drop States:**
  - **Dragging:** Elevates with crisp `0 12px 24px -6px rgba(30, 11, 58, 0.18)` shadow, slight `1.02` scale, `2px solid #7e3dd4` ring.
  - **Source ghost:** Dashed `#c4b0f5` outline at `40%` opacity.
  - **Valid drop target cell:** Soft Lilac Drizzle (`#f1ecff`) wash + `2px dashed #7e3dd4` border.
  - **Invalid/conflict drop target cell:** Soft rose wash (`#fee2e2`) + `2px dashed #b91c1c` border + live tooltip explaining the conflict (e.g., "Overlaps 09:00–13:00" or "Approved PTO").
- **Open Shifts Row:** Pinned top lane directly below the day headers; cards render with dashed borders and a Volt Lime (`#e0ff00`) or Lilac badge indicating unassigned slots ready to drag onto any employee.

### Navigation & Week Toolbar
- Compact top utility bar (`56px` height) on `#fffefe` with `#e5d8f6` bottom hairline: brand mark + location switcher on left, week navigator (`<` `Dec 28 – Jan 3` `Today` `>`) centered, and labor summary + `Publish` primary CTA (with Volt Lime count pill for unpublished drafts) on right.
- Secondary filter bar (`44px`) on `#faf9fa`: employee search input, role multi-select pills, status filter (`All / Published / Draft / Conflicts / Open`), view density toggle, and `Copy Previous Week` / `Auto-Fill Open Shifts` action menu.

### Inputs, Dialogs & Slide-Over Drawers
- Inputs use `#fffefe` background, `1px solid #e5d8f6` border, `8px` radius, and `2px` Vivid Orchid (`#7e3dd4`) focus ring.
- Shift editing opens a crisp right-hand **Sheet/Drawer** (`420px` width) rather than obscuring the whole calendar grid, keeping the surrounding week visible while editing times, breaks, role, assignee, or notes.

## 5. Layout Principles

### Grid & Structure
- Full-bleed operational layout (`max-width: 1600px` centered on ultrawide monitors, `24px` outer padding, `0px` wasted vertical hero chrome).
- **8-column Schedule Matrix:** Sticky left employee column (`220px`, showing avatar, name, primary role, weekly hours progress bar vs. 40h cap, and labor cost) + 7 equal-width day columns (`Mon`–`Sun`), with a pinned **Open Shifts** lane at the top and a sticky **Daily Labor & Coverage Footer** at the bottom.
- **KPI Strip:** Compact 4-stat summary row above the grid (Scheduled Hours, Est. Labor Cost vs. Budget, Open Shifts, Conflicts/Overtime) using `JetBrains Mono` tabular figures.

### Anti-Patterns (No AI Slop)
- **No generic blue/indigo Tailwind defaults** (`#3b82f6`, `#6366f1`) — every interactive accent must use Homebase's `#7e3dd4` / `#6224b5` palette.
- **No pure `#000000` text or heavy blurred drop shadows** on static cards — use Deep Eggplant Ink (`#1e0b3a`) and crisp 1px `#e5d8f6` borders.
- **No decorative marketing blobs/gradients inside the schedule grid** — reserve visual energy for shift states, drag feedback, and conflict warnings.
- **No inaccessible tiny pills** — maintain WCAG AA contrast (4.5:1+) on all shift cards, badges, and buttons.

## 6. Design System Notes for Agent Generation

### Language to Use
- "Warm porcelain scheduling studio", "Deep Eggplant Ink typography", "Vivid Orchid primary actions", "Lilac hairline grid", "tabular JetBrains Mono labor metrics", "tactile drag-and-drop shift cards with role washes".

### Provenance Note
- Core colors, font families (`Plus Jakarta Sans`, `JetBrains Mono`), radii, and motion timings were extracted directly from live `https://www.joinhomebase.com` CSS custom properties and rendered screenshot via `extract-live-url.mjs`. Functional role washes and semantic alert pairs were authored to complement Homebase's brand palette and verified for WCAG AA contrast with `@google/design.md lint`.
