import * as React from "react"
import { createFileRoute } from "@tanstack/react-router"
import { Plus, Undo2, X } from "lucide-react"

import {
  WeekBulkActions,
  type BulkActionDialogKind,
} from "@/components/actions"
import {
  ConflictInspectorDrawer,
  ShiftEditorDrawer,
  type ShiftEditorDraft,
} from "@/components/drawer"
import { WeeklyScheduleGrid } from "@/components/grid"
import { KpiStrip } from "@/components/kpi"
import { TopNavBar } from "@/components/shell"
import { FilterBar } from "@/components/toolbar"
import { Button } from "@/components/ui/button"
import { WebMcpInspector, WebMcpProvider } from "@/components/webmcp"
import type { DropHoverPreview, ShiftDropAction } from "@/lib/dnd"
import {
  FILTER_STATUSES,
  ISO_DATE_REGEX,
  ROLES,
  VIEW_DENSITIES,
  getWeekStart,
  type CreateShiftInput,
  type FilterStatus,
  type Role,
  type Shift,
  type UpdateShiftInput,
  type ViewDensity,
} from "@/lib/schedule"
import {
  scheduleStore,
  selectFilteredSchedule,
  selectWeekConflicts,
  selectWeekMetrics,
  useScheduleStore,
  type ScheduleStore,
  type ScheduleStoreState,
} from "@/store/scheduleStore"

// ---------------------------------------------------------------------------
// URL Search Params Contract & Pure Helpers
// ---------------------------------------------------------------------------

export interface ScheduleRouteSearch {
  week?: string
  location?: string
  q?: string
  roles?: Role[]
  status?: FilterStatus
  density?: ViewDensity
}

const VALID_ROLE_SET = new Set<string>(ROLES)
const VALID_STATUS_SET = new Set<string>(FILTER_STATUSES)
const VALID_DENSITY_SET = new Set<string>(VIEW_DENSITIES)

function parseRolesParam(raw: unknown): Role[] | undefined {
  const tokens: string[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string") {
        tokens.push(...item.split(","))
      }
    }
  } else if (typeof raw === "string") {
    tokens.push(...raw.split(","))
  }

  const picked = new Set<Role>()
  for (const token of tokens) {
    const normalized = token.trim().toLowerCase()
    if (VALID_ROLE_SET.has(normalized)) {
      picked.add(normalized as Role)
    }
  }

  if (picked.size === 0) return undefined
  return ROLES.filter((role) => picked.has(role))
}

export function validateScheduleSearch(
  raw: Record<string, unknown>,
): ScheduleRouteSearch {
  const result: ScheduleRouteSearch = {}

  if (typeof raw.week === "string" && ISO_DATE_REGEX.test(raw.week.trim())) {
    try {
      result.week = getWeekStart(raw.week.trim())
    } catch {
      // Ignore invalid calendar date
    }
  }

  if (typeof raw.location === "string" && raw.location.trim().length > 0) {
    result.location = raw.location.trim()
  }

  if (typeof raw.q === "string" && raw.q.trim().length > 0) {
    result.q = raw.q
  }

  const roles = parseRolesParam(raw.roles)
  if (roles && roles.length > 0) {
    result.roles = roles
  }

  if (
    typeof raw.status === "string" &&
    VALID_STATUS_SET.has(raw.status) &&
    raw.status !== "all"
  ) {
    result.status = raw.status as FilterStatus
  }

  if (
    typeof raw.density === "string" &&
    VALID_DENSITY_SET.has(raw.density) &&
    raw.density !== "comfortable"
  ) {
    result.density = raw.density as ViewDensity
  }

  return result
}

export function buildSearchFromStoreState(
  state: ScheduleStoreState,
  defaults: { weekStart: string; locationId: string },
): ScheduleRouteSearch {
  const next: ScheduleRouteSearch = {}

  if (state.weekStart !== defaults.weekStart) {
    next.week = state.weekStart
  }
  if (state.locationId !== defaults.locationId) {
    next.location = state.locationId
  }
  if (state.filters.search.trim().length > 0) {
    next.q = state.filters.search
  }
  if (state.filters.roles.length > 0) {
    next.roles = ROLES.filter((role) => state.filters.roles.includes(role))
  }
  if (state.filters.status !== "all") {
    next.status = state.filters.status
  }
  if (state.filters.density !== "comfortable") {
    next.density = state.filters.density
  }

  return next
}

function serializeSearchSignature(search: ScheduleRouteSearch): string {
  return JSON.stringify([
    search.week ?? "",
    search.location ?? "",
    search.q ?? "",
    search.roles ? [...search.roles].join(",") : "",
    search.status ?? "all",
    search.density ?? "comfortable",
  ])
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  if (target.isContentEditable) {
    return true
  }
  const tagName = target.tagName
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") {
    return true
  }
  return Boolean(
    target.closest(
      "input, textarea, select, [contenteditable='true'], [contenteditable='']",
    ),
  )
}

// ---------------------------------------------------------------------------
// Workspace Types & Route Definition
// ---------------------------------------------------------------------------

interface EditorDrawerState {
  open: boolean
  shiftId: string | null
  initialValues?: Partial<ShiftEditorDraft>
}

interface ActionToast {
  id: number
  message: string
  showUndo: boolean
}

export interface ShiftStudioWorkspaceProps {
  /** Schedule store instance (defaults to shared `scheduleStore`). */
  store?: ScheduleStore
  /** Validated URL search params from TanStack Router. */
  search?: ScheduleRouteSearch
  /** Callback to replace URL search params when store state changes. */
  onSearchSync?: (nextSearch: ScheduleRouteSearch) => void
  /** Optional deterministic "today" ISO date (YYYY-MM-DD) for testing. */
  todayDate?: string
}

const EMPTY_SEARCH: ScheduleRouteSearch = {}
const TOAST_AUTO_DISMISS_MS = 6000
const HIGHLIGHT_DURATION_MS = 4500

export const Route = createFileRoute("/")({
  validateSearch: (search): ScheduleRouteSearch =>
    validateScheduleSearch(search),
  component: HomebaseShiftStudioRoute,
})

function HomebaseShiftStudioRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  const handleSearchSync = React.useCallback(
    (nextSearch: ScheduleRouteSearch) => {
      void navigate({
        to: "/",
        search: nextSearch,
        replace: true,
      })
    },
    [navigate],
  )

  return (
    <ShiftStudioWorkspace
      store={scheduleStore}
      search={search}
      onSearchSync={handleSearchSync}
    />
  )
}

// ---------------------------------------------------------------------------
// Full Assembled Workspace Component
// ---------------------------------------------------------------------------

export function ShiftStudioWorkspace({
  store = scheduleStore,
  search = EMPTY_SEARCH,
  onSearchSync,
  todayDate,
}: ShiftStudioWorkspaceProps) {
  const state = useScheduleStore((s) => s, store)

  // Stable defaults from the server snapshot for canonical URL normalization
  const defaults = React.useMemo(() => {
    const serverState = store.getServerState()
    return {
      weekStart: serverState.weekStart,
      locationId: serverState.locationId,
    }
  }, [store])

  // -------------------------------------------------------------------------
  // Bidirectional URL <-> ScheduleStore Sync (loop-free via signature guard)
  // -------------------------------------------------------------------------
  const hasHydratedUrlRef = React.useRef(false)
  const lastWrittenUrlSigRef = React.useRef<string | null>(null)
  const currentUrlSig = serializeSearchSignature(search)

  // 1. URL -> Store (on initial mount if URL has explicit params, or on external navigation)
  React.useEffect(() => {
    if (lastWrittenUrlSigRef.current === currentUrlSig) {
      return
    }

    const current = store.getState()
    const isInitialMount = !hasHydratedUrlRef.current
    hasHydratedUrlRef.current = true

    if (isInitialMount) {
      // Only override store fields explicitly supplied in the URL on first mount
      if (search.week !== undefined && search.week !== current.weekStart) {
        store.setWeekStart(search.week)
      }
      if (
        search.location !== undefined &&
        search.location !== current.locationId
      ) {
        store.setLocationId(search.location)
      }

      const filterPatch: Partial<ScheduleStoreState["filters"]> = {}
      if (search.q !== undefined && search.q !== current.filters.search) {
        filterPatch.search = search.q
      }
      if (search.roles !== undefined) {
        const currentRolesKey = [...current.filters.roles].join(",")
        const nextRolesKey = search.roles.join(",")
        if (currentRolesKey !== nextRolesKey) {
          filterPatch.roles = search.roles
        }
      }
      if (
        search.status !== undefined &&
        search.status !== current.filters.status
      ) {
        filterPatch.status = search.status
      }
      if (
        search.density !== undefined &&
        search.density !== current.filters.density
      ) {
        filterPatch.density = search.density
      }

      if (Object.keys(filterPatch).length > 0) {
        store.setFilters(filterPatch)
      }
      return
    }

    // Subsequent external URL change (Back/Forward or deep link navigation):
    // Apply complete URL state with defaults for omitted parameters
    const nextWeek = search.week ?? defaults.weekStart
    const nextLocation = search.location ?? defaults.locationId
    const nextSearchText = search.q ?? ""
    const nextRoles = search.roles ?? []
    const nextStatus: FilterStatus = search.status ?? "all"
    const nextDensity: ViewDensity = search.density ?? "comfortable"

    if (nextWeek !== current.weekStart) {
      store.setWeekStart(nextWeek)
    }
    if (nextLocation !== current.locationId) {
      store.setLocationId(nextLocation)
    }

    const rolesChanged =
      [...current.filters.roles].join(",") !== nextRoles.join(",")
    if (
      nextSearchText !== current.filters.search ||
      rolesChanged ||
      nextStatus !== current.filters.status ||
      nextDensity !== current.filters.density
    ) {
      store.setFilters({
        search: nextSearchText,
        roles: nextRoles,
        status: nextStatus,
        density: nextDensity,
      })
    }
  }, [currentUrlSig, defaults.locationId, defaults.weekStart, search, store])

  // 2. Store -> URL (handles UI controls AND WebMCP tools like set_filters / navigate_week)
  React.useEffect(() => {
    if (!onSearchSync) return

    const desiredSearch = buildSearchFromStoreState(state, defaults)
    const desiredSig = serializeSearchSignature(desiredSearch)

    if (desiredSig !== currentUrlSig) {
      lastWrittenUrlSigRef.current = desiredSig
      onSearchSync(desiredSearch)
    }
  }, [
    state.weekStart,
    state.locationId,
    state.filters,
    defaults,
    currentUrlSig,
    onSearchSync,
    state,
  ])

  // -------------------------------------------------------------------------
  // Derived Schedule Selectors
  // -------------------------------------------------------------------------
  const weekConflicts = React.useMemo(
    () => selectWeekConflicts(state),
    [state],
  )
  const weekMetrics = React.useMemo(() => selectWeekMetrics(state), [state])
  const filteredSchedule = React.useMemo(
    () => selectFilteredSchedule(state),
    [state],
  )

  const statusCounts = React.useMemo(
    () => ({
      published: weekMetrics.publishedShiftCount,
      draft: weekMetrics.draftShiftCount,
      conflicts: weekMetrics.conflictCount,
      open: weekMetrics.openShiftCount,
    }),
    [
      weekMetrics.publishedShiftCount,
      weekMetrics.draftShiftCount,
      weekMetrics.conflictCount,
      weekMetrics.openShiftCount,
    ],
  )

  const currentCalendarWeekStart = React.useMemo(
    () => (todayDate ? getWeekStart(todayDate) : defaults.weekStart),
    [todayDate, defaults.weekStart],
  )
  const isCurrentWeek = state.weekStart === currentCalendarWeekStart

  // -------------------------------------------------------------------------
  // Drawers, Dialogs, Highlight & Undo Toast State
  // -------------------------------------------------------------------------
  const [editorState, setEditorState] = React.useState<EditorDrawerState>({
    open: false,
    shiftId: null,
  })
  const [isConflictInspectorOpen, setConflictInspectorOpen] =
    React.useState(false)
  const [bulkDialog, setBulkDialog] =
    React.useState<BulkActionDialogKind>(null)
  const [highlightedShiftIds, setHighlightedShiftIds] = React.useState<
    Set<string>
  >(() => new Set())
  const [toast, setToast] = React.useState<ActionToast | null>(null)

  const toastTimerRef = React.useRef<number | null>(null)
  const highlightTimerRef = React.useRef<number | null>(null)
  const toastCounterRef = React.useRef(0)

  const clearToast = React.useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
    setToast(null)
  }, [])

  const showToast = React.useCallback(
    (message: string, showUndo = true) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
      toastCounterRef.current += 1
      setToast({
        id: toastCounterRef.current,
        message,
        showUndo,
      })
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null)
        toastTimerRef.current = null
      }, TOAST_AUTO_DISMISS_MS)
    },
    [],
  )

  const flashHighlightShift = React.useCallback((shiftId: string) => {
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current)
    }
    setHighlightedShiftIds(new Set([shiftId]))
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedShiftIds(new Set())
      highlightTimerRef.current = null
    }, HIGHLIGHT_DURATION_MS)
  }, [])

  React.useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current)
      }
    }
  }, [])

  // Resolve active shift in ShiftEditorDrawer against live store state
  const activeEditingShift = React.useMemo<Shift | null>(() => {
    if (!editorState.shiftId) return null
    return state.shifts.find((s) => s.id === editorState.shiftId) ?? null
  }, [editorState.shiftId, state.shifts])

  // Close editor cleanly if the edited shift was deleted externally (e.g. Undo / WebMCP)
  React.useEffect(() => {
    if (editorState.open && editorState.shiftId && !activeEditingShift) {
      setEditorState({ open: false, shiftId: null })
    }
  }, [editorState.open, editorState.shiftId, activeEditingShift])

  // -------------------------------------------------------------------------
  // Undo / Redo Handlers + Global Cmd/Ctrl+Z & Cmd/Ctrl+Shift+Z Shortcuts
  // -------------------------------------------------------------------------
  const handleUndo = React.useCallback(() => {
    const result = store.undo()
    if (result.ok && result.label) {
      showToast(`Undid: ${result.label}`, false)
    }
  }, [store, showToast])

  const handleRedo = React.useCallback(() => {
    const result = store.redo()
    if (result.ok && result.label) {
      showToast(`Redid: ${result.label}`, true)
    }
  }, [store, showToast])

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isEditableEventTarget(event.target)) {
        return
      }

      const key = event.key.toLowerCase()
      const isMod = event.metaKey || event.ctrlKey

      if (isMod && !event.altKey && key === "z") {
        event.preventDefault()
        if (event.shiftKey) {
          handleRedo()
        } else {
          handleUndo()
        }
        return
      }

      if (event.ctrlKey && !event.metaKey && !event.shiftKey && key === "y") {
        event.preventDefault()
        handleRedo()
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [handleUndo, handleRedo])

  // -------------------------------------------------------------------------
  // Workspace Interaction Handlers
  // -------------------------------------------------------------------------
  const defaultShiftLocationId = React.useMemo(() => {
    if (state.locationId !== "all") return state.locationId
    return state.locations[0]?.id ?? "loc-downtown"
  }, [state.locationId, state.locations])

  const handleOpenCreateShift = React.useCallback(
    (employeeId: string | null, date: string) => {
      setConflictInspectorOpen(false)
      setEditorState({
        open: true,
        shiftId: null,
        initialValues: {
          employeeId,
          date,
          locationId: defaultShiftLocationId,
        },
      })
    },
    [defaultShiftLocationId],
  )

  const handleOpenEditShift = React.useCallback((shift: Shift) => {
    setConflictInspectorOpen(false)
    setEditorState({
      open: true,
      shiftId: shift.id,
    })
  }, [])

  const handleCreateShiftSubmit = React.useCallback(
    (input: CreateShiftInput) => {
      const created = store.createShift(input)
      flashHighlightShift(created.id)
      showToast(
        store.getState().lastActionLabel ?? "Created new shift",
        true,
      )
    },
    [store, flashHighlightShift, showToast],
  )

  const handleUpdateShiftSubmit = React.useCallback(
    (shiftId: string, patch: UpdateShiftInput) => {
      const updated = store.updateShift(shiftId, patch)
      if (updated) {
        flashHighlightShift(updated.id)
        showToast(
          store.getState().lastActionLabel ?? "Updated shift",
          true,
        )
      }
    },
    [store, flashHighlightShift, showToast],
  )

  const handleDuplicateFromDrawer = React.useCallback(
    (shift: Shift) => {
      const duplicated = store.duplicateShift(shift.id)
      if (duplicated) {
        setEditorState({ open: false, shiftId: null })
        flashHighlightShift(duplicated.id)
        showToast(
          store.getState().lastActionLabel ?? "Duplicated shift",
          true,
        )
      }
    },
    [store, flashHighlightShift, showToast],
  )

  const handleDeleteFromDrawer = React.useCallback(
    (shiftId: string) => {
      const deleted = store.deleteShift(shiftId)
      if (deleted) {
        showToast(
          store.getState().lastActionLabel ?? "Deleted shift",
          true,
        )
      }
    },
    [store, showToast],
  )

  // Drag & Drop handlers
  const handleMoveShift = React.useCallback(
    (shiftId: string, targetEmployeeId: string | null, targetDate: string) => {
      store.moveShift(shiftId, targetEmployeeId, targetDate)
    },
    [store],
  )

  const handleDuplicateShiftDnd = React.useCallback(
    (shiftId: string, targetEmployeeId: string | null, targetDate: string) => {
      store.duplicateShift(shiftId, {
        employeeId: targetEmployeeId,
        date: targetDate,
      })
    },
    [store],
  )

  const handleSwapShifts = React.useCallback(
    (shiftIdA: string, shiftIdB: string) => {
      store.swapShifts(shiftIdA, shiftIdB)
    },
    [store],
  )

  const handleDropComplete = React.useCallback(
    (action: ShiftDropAction, preview: DropHoverPreview) => {
      if (action.type === "noop") return
      const label =
        store.getState().lastActionLabel ??
        preview.headline ??
        "Updated schedule"
      showToast(label, true)
    },
    [store, showToast],
  )

  // KPI Strip handlers
  const handleOpenShiftsKpiClick = React.useCallback(() => {
    store.setFilters({
      status: state.filters.status === "open" ? "all" : "open",
    })
  }, [store, state.filters.status])

  const handleConflictsKpiClick = React.useCallback(() => {
    setEditorState((prev) => ({ ...prev, open: false }))
    setConflictInspectorOpen(true)
  }, [])

  // Conflict Inspector handlers
  const handleInspectConflictShift = React.useCallback(
    (shiftId: string) => {
      setConflictInspectorOpen(false)
      flashHighlightShift(shiftId)
      setEditorState({
        open: true,
        shiftId,
      })
    },
    [flashHighlightShift],
  )

  const handleUnassignConflictShift = React.useCallback(
    (shiftId: string) => {
      const target = store.getState().shifts.find((s) => s.id === shiftId)
      if (!target) return
      const moved = store.moveShift(shiftId, null, target.date)
      if (moved) {
        flashHighlightShift(moved.id)
        showToast(
          store.getState().lastActionLabel ??
            "Unassigned shift to Open Shifts",
          true,
        )
      }
    },
    [store, flashHighlightShift, showToast],
  )

  // Bulk Actions handlers
  const handleCopyPreviousWeek = React.useCallback(
    (options: { skipPtoConflicts: boolean }) => {
      const result = store.copyPreviousWeek(options)
      if (result.copiedShifts.length > 0) {
        showToast(
          store.getState().lastActionLabel ??
            `Copied ${result.copiedShifts.length} shifts from previous week`,
          true,
        )
      } else {
        showToast("No new shifts copied from previous week", false)
      }
    },
    [store, showToast],
  )

  const handleAutoFillOpenShifts = React.useCallback(() => {
    const result = store.autoFillOpenShifts()
    if (result.proposals.length > 0) {
      showToast(
        store.getState().lastActionLabel ??
          `Auto-filled ${result.proposals.length} open shifts`,
        true,
      )
    } else {
      showToast("No open shifts could be auto-filled", false)
    }
  }, [store, showToast])

  const handlePublishSchedule = React.useCallback(() => {
    const result = store.publishWeek()
    if (result.publishedCount > 0) {
      showToast(
        store.getState().lastActionLabel ??
          `Published ${result.publishedCount} shifts`,
        true,
      )
    } else {
      showToast("Schedule is already fully published", false)
    }
  }, [store, showToast])

  const handleResetDemoData = React.useCallback(() => {
    store.resetDemoData()
    setEditorState({ open: false, shiftId: null })
    setConflictInspectorOpen(false)
    setHighlightedShiftIds(new Set())
    showToast("Reset Roast & Hearth demo schedule", false)
  }, [store, showToast])

  return (
    <WebMcpProvider store={store}>
      <div
        data-testid="shift-studio-workspace"
        className="flex min-h-screen flex-col bg-background font-sans text-foreground"
      >
        {/* Top Navigation Bar (56px, Porcelain + Lilac hairline) */}
        <TopNavBar
          brandName="Roast & Hearth"
          locations={state.locations}
          locationId={state.locationId}
          onLocationChange={(nextLocationId) =>
            store.setLocationId(nextLocationId)
          }
          weekStart={state.weekStart}
          isCurrentWeek={isCurrentWeek}
          onNavigateWeek={(direction) => {
            store.navigateWeek(direction)
          }}
          canUndo={state.canUndo}
          undoLabel={state.undoLabel}
          onUndo={handleUndo}
          canRedo={state.canRedo}
          redoLabel={state.redoLabel}
          onRedo={handleRedo}
          unpublishedCount={weekMetrics.draftShiftCount}
          onPublish={() => setBulkDialog("publish")}
          actionsSlot={
            <Button
              type="button"
              variant="soft"
              size="sm"
              data-testid="add-shift-button"
              onClick={() => handleOpenCreateShift(null, state.weekStart)}
              className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Add Shift</span>
            </Button>
          }
        />

        {/* Secondary Multi-Facet Filter Bar (44px, Lavender Band) */}
        <FilterBar
          filters={state.filters}
          onFiltersChange={(patch) => store.setFilters(patch)}
          onResetFilters={() => store.resetFilters()}
          statusCounts={statusCounts}
          bulkActionsSlot={
            <WeekBulkActions
              shifts={state.shifts}
              employees={state.employees}
              locations={state.locations}
              timeOff={state.timeOff}
              weekStart={state.weekStart}
              locationId={state.locationId}
              metrics={weekMetrics}
              activeDialog={bulkDialog}
              onActiveDialogChange={setBulkDialog}
              onCopyPreviousWeek={handleCopyPreviousWeek}
              onAutoFillOpenShifts={handleAutoFillOpenShifts}
              onPublishSchedule={handlePublishSchedule}
              onResetDemoData={handleResetDemoData}
              onOpenConflictInspector={() => {
                setBulkDialog(null)
                setConflictInspectorOpen(true)
              }}
            />
          }
        />

        {/* Main Operational Workspace */}
        <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 pt-4 pb-20 sm:px-6">
          {/* 4-Stat Weekly KPI Summary Strip */}
          <KpiStrip
            metrics={weekMetrics}
            activeStatusFilter={state.filters.status}
            onOpenShiftsClick={handleOpenShiftsKpiClick}
            onConflictsClick={handleConflictsKpiClick}
          />

          {/* 8-Column Weekly Schedule Matrix with Tactile Drag & Drop */}
          <WeeklyScheduleGrid
            weekStart={state.weekStart}
            employees={filteredSchedule.employees}
            shifts={filteredSchedule.shifts}
            allShifts={state.shifts}
            allEmployees={state.employees}
            timeOff={state.timeOff}
            conflicts={weekConflicts}
            weekMetrics={weekMetrics}
            density={state.filters.density}
            todayDate={todayDate}
            selectedShiftId={editorState.open ? editorState.shiftId : null}
            highlightedShiftIds={highlightedShiftIds}
            onShiftClick={handleOpenEditShift}
            onCreateShift={handleOpenCreateShift}
            onMoveShift={handleMoveShift}
            onDuplicateShift={handleDuplicateShiftDnd}
            onSwapShifts={handleSwapShifts}
            onDropComplete={handleDropComplete}
          />
        </main>

        {/* Right-Hand Slide-Over Shift Editor Drawer (Create & Edit Modes) */}
        <ShiftEditorDrawer
          open={editorState.open}
          onOpenChange={(nextOpen) =>
            setEditorState((prev) =>
              nextOpen ? { ...prev, open: true } : { open: false, shiftId: null },
            )
          }
          shift={activeEditingShift}
          initialValues={editorState.initialValues}
          shifts={state.shifts}
          employees={state.employees}
          timeOff={state.timeOff}
          locations={state.locations}
          defaultLocationId={defaultShiftLocationId}
          defaultDate={state.weekStart}
          onCreateShift={handleCreateShiftSubmit}
          onUpdateShift={handleUpdateShiftSubmit}
          onDuplicateShift={handleDuplicateFromDrawer}
          onDeleteShift={handleDeleteFromDrawer}
        />

        {/* Right-Hand Slide-Over Conflict Inspector Drawer */}
        <ConflictInspectorDrawer
          open={isConflictInspectorOpen}
          onOpenChange={setConflictInspectorOpen}
          conflicts={weekConflicts}
          shifts={state.shifts}
          employees={state.employees}
          weekStart={state.weekStart}
          onInspectShift={handleInspectConflictShift}
          onUnassignShift={handleUnassignConflictShift}
        />

        {/* Bottom-Left Action & Undo Toast */}
        {toast ? (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            data-testid="workspace-undo-toast"
            className="fixed bottom-5 left-5 z-40 flex max-w-[min(420px,calc(100vw-11rem))] items-center gap-2.5 rounded-xl border border-foreground/15 bg-secondary px-3.5 py-2.5 text-xs font-medium text-secondary-foreground shadow-drag"
          >
            <span className="min-w-0 flex-1 truncate">{toast.message}</span>

            {toast.showUndo && state.canUndo ? (
              <button
                type="button"
                data-testid="toast-undo-button"
                onClick={handleUndo}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-accent-volt px-2.5 py-1 text-[11px] font-bold text-on-accent-volt transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent-volt focus-visible:outline-none"
              >
                <Undo2 className="size-3" aria-hidden="true" />
                Undo
              </button>
            ) : null}

            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={clearToast}
              className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-secondary-foreground/70 transition-colors hover:bg-white/10 hover:text-secondary-foreground focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:outline-none"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {/* Floating Bottom-Right WebMCP Dev Inspector */}
        <WebMcpInspector store={store} />
      </div>
    </WebMcpProvider>
  )
}
