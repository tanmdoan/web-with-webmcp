import { useSyncExternalStore } from "react"
import {
  applyFilters,
  autoFillOpenShifts as runAutoFillOpenShifts,
  computeWeekMetrics,
  copyPreviousWeek as runCopyPreviousWeek,
  detectConflicts,
  getWeekStart,
  publishWeekShifts,
  shiftWeek,
} from "../lib/schedule/engine"
import { createSeedData } from "../lib/schedule/seed"
import {
  CreateShiftInputSchema,
  DEFAULT_SCHEDULE_FILTERS,
  ROLE_LABELS,
  ScheduleFiltersSchema,
  ShiftSchema,
  UpdateShiftInputSchema,
  type AutoFillResult,
  type CopyPreviousWeekResult,
  type CreateShiftInput,
  type Employee,
  type FilteredScheduleResult,
  type Location,
  type PublishWeekResult,
  type ScheduleConflict,
  type ScheduleDataset,
  type ScheduleFilters,
  type Shift,
  type ShiftMoveOverrides,
  type ShiftStatus,
  type TimeOffRequest,
  type UpdateShiftInput,
  type WeekMetrics,
} from "../lib/schedule/types"
import { createServerSchedulePersistence } from "../server/schedule.functions"
import { MAIN_DATASET_ID } from "../server/scheduleSchemas"

export const MAX_HISTORY_SIZE = 50
export const DEFAULT_SAVE_DEBOUNCE_MS = 250

export interface ScheduleDomainSnapshot {
  shifts: Shift[]
  timeOff: TimeOffRequest[]
}

export interface SchedulePersistenceAdapter {
  load?: () => Promise<ScheduleDataset>
  save: (snapshot: ScheduleDomainSnapshot) => Promise<void>
  reset: (anchorDate?: Date | string) => Promise<ScheduleDataset>
}

export interface HistoryEntry {
  shifts: Shift[]
  label: string
  timestamp: number
}

export interface HistoryActionResult {
  ok: boolean
  label: string | null
}

export interface DuplicateShiftOverrides {
  employeeId?: string | null
  date?: string
  startTime?: string
  endTime?: string
  status?: ShiftStatus
  notes?: string
}

export interface ScheduleStoreState {
  locations: Location[]
  employees: Employee[]
  shifts: Shift[]
  timeOff: TimeOffRequest[]
  weekStart: string
  locationId: string
  filters: ScheduleFilters
  past: HistoryEntry[]
  future: HistoryEntry[]
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | null
  redoLabel: string | null
  lastActionLabel: string | null
}

export interface CreateScheduleStoreOptions {
  persist?: boolean
  persistence?: SchedulePersistenceAdapter
  saveDebounceMs?: number
  anchorDate?: Date | string
  initialDataset?: ScheduleDataset
  idGenerator?: () => string
}

export interface HydrateOptions {
  silent?: boolean
}

export interface ScheduleStore {
  getState: () => ScheduleStoreState
  getServerState: () => ScheduleStoreState
  subscribe: (listener: () => void) => () => void
  hydrate: (dataset: ScheduleDataset, options?: HydrateOptions) => void
  flushPendingSave: () => Promise<void>

  createShift: (input: CreateShiftInput) => Shift
  updateShift: (shiftId: string, patch: UpdateShiftInput) => Shift | null
  moveShift: (
    shiftId: string,
    targetEmployeeId: string | null,
    targetDate: string,
    overrides?: ShiftMoveOverrides,
  ) => Shift | null
  duplicateShift: (
    shiftId: string,
    overrides?: DuplicateShiftOverrides,
  ) => Shift | null
  swapShifts: (
    shiftIdA: string,
    shiftIdB: string,
  ) => { shiftA: Shift; shiftB: Shift } | null
  deleteShift: (shiftId: string) => boolean

  setFilters: (patch: Partial<ScheduleFilters>) => void
  resetFilters: () => void
  setWeekStart: (weekStart: string) => void
  navigateWeek: (direction: "prev" | "next" | "today") => string
  setLocationId: (locationId: string) => void

  copyPreviousWeek: (options?: {
    skipPtoConflicts?: boolean
    targetWeekStart?: string
    locationId?: string
  }) => CopyPreviousWeekResult
  autoFillOpenShifts: (options?: {
    weekStart?: string
    locationId?: string
  }) => AutoFillResult
  publishWeek: (options?: {
    weekStart?: string
    locationId?: string
  }) => PublishWeekResult

  undo: () => HistoryActionResult
  redo: () => HistoryActionResult
  resetDemoData: (anchorDate?: Date | string) => void
}

let globalIdCounter = 0

function defaultShiftIdGenerator(): string {
  globalIdCounter += 1
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `shift-${crypto.randomUUID().slice(0, 8)}-${globalIdCounter}`
  }
  return `shift-${Date.now().toString(36)}-${globalIdCounter}`
}

function buildStateFromDataset(
  dataset: ScheduleDataset,
  overrides?: Partial<
    Pick<
      ScheduleStoreState,
      "shifts" | "timeOff" | "weekStart" | "locationId" | "filters"
    >
  >,
): ScheduleStoreState {
  const defaultLocationId = dataset.locations[0]?.id ?? "all"
  const requestedLoc = overrides?.locationId
  const validLocationId =
    requestedLoc === "all" ||
    (requestedLoc && dataset.locations.some((l) => l.id === requestedLoc))
      ? requestedLoc
      : defaultLocationId

  return {
    locations: dataset.locations,
    employees: dataset.employees,
    shifts: overrides?.shifts ?? dataset.shifts,
    timeOff: overrides?.timeOff ?? dataset.timeOff,
    weekStart: overrides?.weekStart
      ? getWeekStart(overrides.weekStart)
      : dataset.currentWeekStart,
    locationId: validLocationId,
    filters: overrides?.filters
      ? { ...DEFAULT_SCHEDULE_FILTERS, ...overrides.filters }
      : { ...DEFAULT_SCHEDULE_FILTERS },
    past: [],
    future: [],
    canUndo: false,
    canRedo: false,
    undoLabel: null,
    redoLabel: null,
    lastActionLabel: null,
  }
}

function withHistoryDerived(state: ScheduleStoreState): ScheduleStoreState {
  const pastTop =
    state.past.length > 0 ? state.past[state.past.length - 1] : null
  const futureTop =
    state.future.length > 0 ? state.future[state.future.length - 1] : null

  return {
    ...state,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    undoLabel: pastTop?.label ?? null,
    redoLabel: futureTop?.label ?? null,
  }
}

export function createScheduleStore(
  options: CreateScheduleStoreOptions = {},
): ScheduleStore {
  const persistence = options.persistence
  const persist = options.persist ?? Boolean(persistence)
  const saveDebounceMs = options.saveDebounceMs ?? DEFAULT_SAVE_DEBOUNCE_MS
  const nextId = options.idGenerator ?? defaultShiftIdGenerator

  const baseDataset =
    options.initialDataset ?? createSeedData(options.anchorDate)
  let serverSnapshot = buildStateFromDataset(baseDataset)
  let state: ScheduleStoreState = serverSnapshot

  const listeners = new Set<() => void>()

  // Debounced single-in-flight persistence queue (last write wins)
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  let saveInFlight: Promise<void> | null = null
  let resetInFlight: Promise<void> | null = null
  let pendingSaveSnapshot: ScheduleDomainSnapshot | null = null
  let pendingSaveReady = false
  let mutationGeneration = 0

  function emit(): void {
    for (const listener of listeners) {
      listener()
    }
  }

  function clearPendingSaveTimer(): void {
    if (saveTimer !== null) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
  }

  function drainSaveQueue(): void {
    if (!persist || !persistence) return
    if (saveInFlight !== null || resetInFlight !== null) return
    if (!pendingSaveReady || pendingSaveSnapshot === null) return

    const snapshot = pendingSaveSnapshot
    pendingSaveSnapshot = null
    pendingSaveReady = false

    const run = Promise.resolve()
      .then(() => persistence.save(snapshot))
      .catch(() => {
        // Ignore transient persistence errors so the UI remains responsive
      })
      .finally(() => {
        if (saveInFlight === run) {
          saveInFlight = null
        }
        if (pendingSaveReady && pendingSaveSnapshot !== null) {
          drainSaveQueue()
        }
      })

    saveInFlight = run
  }

  function schedulePersist(currentState: ScheduleStoreState): void {
    if (!persist || !persistence) return
    pendingSaveSnapshot = {
      shifts: currentState.shifts,
      timeOff: currentState.timeOff,
    }
    pendingSaveReady = false
    clearPendingSaveTimer()

    if (saveDebounceMs <= 0) {
      pendingSaveReady = true
      drainSaveQueue()
      return
    }

    saveTimer = setTimeout(() => {
      saveTimer = null
      pendingSaveReady = true
      drainSaveQueue()
    }, saveDebounceMs)
  }

  async function flushPendingSave(): Promise<void> {
    if (saveTimer !== null) {
      clearPendingSaveTimer()
      if (pendingSaveSnapshot !== null) {
        pendingSaveReady = true
        drainSaveQueue()
      }
    }

    while (
      saveInFlight !== null ||
      resetInFlight !== null ||
      (pendingSaveReady && pendingSaveSnapshot !== null)
    ) {
      if (resetInFlight !== null) {
        await resetInFlight
      }
      if (saveInFlight !== null) {
        await saveInFlight
      }
      if (
        pendingSaveReady &&
        pendingSaveSnapshot !== null &&
        saveInFlight === null &&
        resetInFlight === null
      ) {
        drainSaveQueue()
      }
    }
  }

  function updateState(
    nextState: ScheduleStoreState,
    shouldPersist: boolean = false,
  ): void {
    state = withHistoryDerived(nextState)
    if (shouldPersist) {
      mutationGeneration += 1
      schedulePersist(state)
    }
    emit()
  }

  function commitShiftsChange(nextShifts: Shift[], label: string): void {
    const entry: HistoryEntry = {
      shifts: state.shifts,
      label,
      timestamp: Date.now(),
    }
    const nextPast = [...state.past, entry].slice(-MAX_HISTORY_SIZE)
    updateState(
      {
        ...state,
        shifts: nextShifts,
        past: nextPast,
        future: [],
        lastActionLabel: label,
      },
      true,
    )
  }

  function employeeName(employeeId: string | null): string {
    if (employeeId === null) return "Open Shifts"
    return state.employees.find((e) => e.id === employeeId)?.name ?? employeeId
  }

  const store: ScheduleStore = {
    getState: () => state,
    getServerState: () => serverSnapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    hydrate: (dataset, hydrateOptions) => {
      clearPendingSaveTimer()
      pendingSaveSnapshot = null
      pendingSaveReady = false
      mutationGeneration += 1

      const hydrated = buildStateFromDataset(dataset)
      serverSnapshot = hydrated
      state = hydrated

      if (!hydrateOptions?.silent) {
        emit()
      }
    },

    flushPendingSave,

    createShift: (input) => {
      const parsed = CreateShiftInputSchema.parse(input)
      const shift: Shift = ShiftSchema.parse({
        ...parsed,
        id: nextId(),
      })
      const target = employeeName(shift.employeeId)
      const label =
        shift.employeeId === null
          ? `Created open ${ROLE_LABELS[shift.role]} shift`
          : `Created ${ROLE_LABELS[shift.role]} shift for ${target}`
      commitShiftsChange([...state.shifts, shift], label)
      return shift
    },

    updateShift: (shiftId, patch) => {
      const existing = state.shifts.find((s) => s.id === shiftId)
      if (!existing) return null

      const parsedPatch = UpdateShiftInputSchema.parse(patch)
      const updated = ShiftSchema.parse({
        ...existing,
        ...parsedPatch,
      })

      const nextShifts = state.shifts.map((s) =>
        s.id === shiftId ? updated : s,
      )
      const label = `Updated ${ROLE_LABELS[updated.role]} shift (${updated.startTime}\u2013${updated.endTime})`
      commitShiftsChange(nextShifts, label)
      return updated
    },

    moveShift: (shiftId, targetEmployeeId, targetDate, overrides) => {
      const existing = state.shifts.find((s) => s.id === shiftId)
      if (!existing) return null

      const moved = ShiftSchema.parse({
        ...existing,
        employeeId: targetEmployeeId,
        date: targetDate,
        ...(overrides?.startTime !== undefined
          ? { startTime: overrides.startTime }
          : {}),
        ...(overrides?.endTime !== undefined
          ? { endTime: overrides.endTime }
          : {}),
        ...(overrides?.breakMinutes !== undefined
          ? { breakMinutes: overrides.breakMinutes }
          : {}),
        ...(overrides?.role !== undefined ? { role: overrides.role } : {}),
        ...(overrides?.locationId !== undefined
          ? { locationId: overrides.locationId }
          : {}),
      })

      // Skip no-op moves
      if (
        moved.employeeId === existing.employeeId &&
        moved.date === existing.date &&
        moved.startTime === existing.startTime &&
        moved.endTime === existing.endTime &&
        moved.breakMinutes === existing.breakMinutes &&
        moved.role === existing.role &&
        moved.locationId === existing.locationId
      ) {
        return existing
      }

      const nextShifts = state.shifts.map((s) => (s.id === shiftId ? moved : s))
      const label =
        targetEmployeeId === null
          ? `Unassigned ${ROLE_LABELS[moved.role]} shift to Open Shifts`
          : `Moved ${ROLE_LABELS[moved.role]} shift to ${employeeName(targetEmployeeId)} (${targetDate})`
      commitShiftsChange(nextShifts, label)
      return moved
    },

    duplicateShift: (shiftId, overrides) => {
      const existing = state.shifts.find((s) => s.id === shiftId)
      if (!existing) return null

      const duplicated = ShiftSchema.parse({
        ...existing,
        id: nextId(),
        status: overrides?.status ?? "draft",
        ...(overrides?.employeeId !== undefined
          ? { employeeId: overrides.employeeId }
          : {}),
        ...(overrides?.date !== undefined ? { date: overrides.date } : {}),
        ...(overrides?.startTime !== undefined
          ? { startTime: overrides.startTime }
          : {}),
        ...(overrides?.endTime !== undefined
          ? { endTime: overrides.endTime }
          : {}),
        ...(overrides?.notes !== undefined ? { notes: overrides.notes } : {}),
      })

      const label = `Duplicated ${ROLE_LABELS[duplicated.role]} shift to ${employeeName(duplicated.employeeId)}`
      commitShiftsChange([...state.shifts, duplicated], label)
      return duplicated
    },

    swapShifts: (shiftIdA, shiftIdB) => {
      if (shiftIdA === shiftIdB) return null
      const shiftA = state.shifts.find((s) => s.id === shiftIdA)
      const shiftB = state.shifts.find((s) => s.id === shiftIdB)
      if (!shiftA || !shiftB) return null

      let updatedA: Shift
      let updatedB: Shift

      if (shiftA.employeeId !== shiftB.employeeId) {
        // Trade assignees between the two shift slots
        updatedA = { ...shiftA, employeeId: shiftB.employeeId }
        updatedB = { ...shiftB, employeeId: shiftA.employeeId }
      } else {
        // Same assignee (or both open): swap dates
        updatedA = { ...shiftA, date: shiftB.date }
        updatedB = { ...shiftB, date: shiftA.date }
      }

      const nextShifts = state.shifts.map((s) => {
        if (s.id === shiftIdA) return updatedA
        if (s.id === shiftIdB) return updatedB
        return s
      })

      const label = `Swapped shifts between ${employeeName(shiftA.employeeId)} and ${employeeName(shiftB.employeeId)}`
      commitShiftsChange(nextShifts, label)
      return { shiftA: updatedA, shiftB: updatedB }
    },

    deleteShift: (shiftId) => {
      const existing = state.shifts.find((s) => s.id === shiftId)
      if (!existing) return false

      const nextShifts = state.shifts.filter((s) => s.id !== shiftId)
      const label = `Deleted ${ROLE_LABELS[existing.role]} shift (${existing.date})`
      commitShiftsChange(nextShifts, label)
      return true
    },

    setFilters: (patch) => {
      const nextFilters = ScheduleFiltersSchema.parse({
        ...state.filters,
        ...patch,
      })
      updateState(
        {
          ...state,
          filters: nextFilters,
        },
        false,
      )
    },

    resetFilters: () => {
      updateState(
        {
          ...state,
          filters: { ...DEFAULT_SCHEDULE_FILTERS },
        },
        false,
      )
    },

    setWeekStart: (weekStart) => {
      const normalized = getWeekStart(weekStart)
      if (normalized === state.weekStart) return
      updateState(
        {
          ...state,
          weekStart: normalized,
        },
        false,
      )
    },

    navigateWeek: (direction) => {
      const nextWeekStart =
        direction === "today"
          ? getWeekStart(options.anchorDate ?? serverSnapshot.weekStart)
          : shiftWeek(state.weekStart, direction === "next" ? 1 : -1)
      if (nextWeekStart !== state.weekStart) {
        updateState(
          {
            ...state,
            weekStart: nextWeekStart,
          },
          false,
        )
      }
      return nextWeekStart
    },

    setLocationId: (locationId) => {
      const isValid =
        locationId === "all" || state.locations.some((l) => l.id === locationId)
      if (!isValid || locationId === state.locationId) return
      updateState(
        {
          ...state,
          locationId,
        },
        false,
      )
    },

    copyPreviousWeek: (copyOptions) => {
      const targetWeekStart = copyOptions?.targetWeekStart ?? state.weekStart
      const locationId = copyOptions?.locationId ?? state.locationId

      const result = runCopyPreviousWeek(
        state.shifts,
        state.timeOff,
        targetWeekStart,
        {
          locationId,
          skipPtoConflicts: copyOptions?.skipPtoConflicts ?? false,
          idGenerator: nextId,
        },
      )

      if (result.copiedShifts.length > 0) {
        const count = result.copiedShifts.length
        const label = `Copied ${count} shift${count === 1 ? "" : "s"} from previous week`
        commitShiftsChange(result.shifts, label)
      }

      return result
    },

    autoFillOpenShifts: (autoFillOptions) => {
      const weekStart = autoFillOptions?.weekStart ?? state.weekStart
      const locationId = autoFillOptions?.locationId ?? state.locationId

      const result = runAutoFillOpenShifts(
        state.shifts,
        state.employees,
        state.timeOff,
        weekStart,
        locationId,
      )

      if (result.proposals.length > 0) {
        const count = result.proposals.length
        const label = `Auto-filled ${count} open shift${count === 1 ? "" : "s"}`
        commitShiftsChange(result.shifts, label)
      }

      return result
    },

    publishWeek: (publishOptions) => {
      const weekStart = publishOptions?.weekStart ?? state.weekStart
      const locationId = publishOptions?.locationId ?? state.locationId

      const result = publishWeekShifts(state.shifts, weekStart, locationId)

      if (result.publishedCount > 0) {
        const count = result.publishedCount
        const label = `Published ${count} shift${count === 1 ? "" : "s"}`
        commitShiftsChange(result.shifts, label)
      }

      return result
    },

    undo: () => {
      if (state.past.length === 0) {
        return { ok: false, label: null }
      }

      const previous = state.past[state.past.length - 1]
      const nextPast = state.past.slice(0, -1)
      const redoEntry: HistoryEntry = {
        shifts: state.shifts,
        label: previous.label,
        timestamp: Date.now(),
      }
      const nextFuture = [...state.future, redoEntry].slice(-MAX_HISTORY_SIZE)

      updateState(
        {
          ...state,
          shifts: previous.shifts,
          past: nextPast,
          future: nextFuture,
          lastActionLabel: `Undid: ${previous.label}`,
        },
        true,
      )

      return { ok: true, label: previous.label }
    },

    redo: () => {
      if (state.future.length === 0) {
        return { ok: false, label: null }
      }

      const nextEntry = state.future[state.future.length - 1]
      const nextFuture = state.future.slice(0, -1)
      const undoEntry: HistoryEntry = {
        shifts: state.shifts,
        label: nextEntry.label,
        timestamp: Date.now(),
      }
      const nextPast = [...state.past, undoEntry].slice(-MAX_HISTORY_SIZE)

      updateState(
        {
          ...state,
          shifts: nextEntry.shifts,
          past: nextPast,
          future: nextFuture,
          lastActionLabel: `Redid: ${nextEntry.label}`,
        },
        true,
      )

      return { ok: true, label: nextEntry.label }
    },

    resetDemoData: (anchorDate) => {
      clearPendingSaveTimer()
      pendingSaveSnapshot = null
      pendingSaveReady = false
      mutationGeneration += 1
      const resetGen = mutationGeneration

      const effectiveAnchor = anchorDate ?? options.anchorDate
      const optimisticDataset = createSeedData(effectiveAnchor)
      const optimisticState = buildStateFromDataset(optimisticDataset)
      serverSnapshot = optimisticState
      updateState(
        {
          ...optimisticState,
          lastActionLabel: "Reset demo schedule data",
        },
        false,
      )

      if (persist && persistence) {
        const previousWork = Promise.all([
          saveInFlight?.catch(() => {}) ?? Promise.resolve(),
          resetInFlight?.catch(() => {}) ?? Promise.resolve(),
        ])

        const run = previousWork
          .then(() => persistence.reset(effectiveAnchor))
          .then((serverDataset) => {
            if (mutationGeneration === resetGen) {
              const authoritative = buildStateFromDataset(serverDataset)
              serverSnapshot = authoritative
              state = withHistoryDerived({
                ...authoritative,
                lastActionLabel: "Reset demo schedule data",
              })
              emit()
            }
          })
          .catch(() => {
            // Keep optimistic seed state if server reset fails transiently
          })
          .finally(() => {
            if (resetInFlight === run) {
              resetInFlight = null
            }
            if (pendingSaveReady && pendingSaveSnapshot !== null) {
              drainSaveQueue()
            }
          })

        resetInFlight = run
      }
    },
  }

  return store
}

// Singleton store instance shared by React UI components and WebMCP tools
export const scheduleStore: ScheduleStore = createScheduleStore({
  persistence: createServerSchedulePersistence(MAIN_DATASET_ID),
})

/**
 * React hook backed by `useSyncExternalStore` (SSR-safe).
 * Subscribe to the full state or pass a selector for fine-grained updates.
 */
export function useScheduleStore(): ScheduleStoreState
export function useScheduleStore<T>(
  selector: (state: ScheduleStoreState) => T,
  store?: ScheduleStore,
): T
export function useScheduleStore<T = ScheduleStoreState>(
  selector?: (state: ScheduleStoreState) => T,
  store: ScheduleStore = scheduleStore,
): T {
  const select =
    selector ?? ((current: ScheduleStoreState) => current as unknown as T)

  return useSyncExternalStore(
    store.subscribe,
    () => select(store.getState()),
    () => select(store.getServerState()),
  )
}

// ---------------------------------------------------------------------------
// Derived Selectors (convenience helpers for Wave 1 UI & Wave 2 WebMCP tools)
// ---------------------------------------------------------------------------

export function selectWeekShifts(state: ScheduleStoreState): Shift[] {
  const isAll = state.locationId === "all"
  return state.shifts.filter(
    (s) =>
      getWeekStart(s.date) === state.weekStart &&
      (isAll || s.locationId === state.locationId),
  )
}

export function selectLocationEmployees(state: ScheduleStoreState): Employee[] {
  if (state.locationId === "all") return state.employees
  return state.employees.filter((e) => e.locationIds.includes(state.locationId))
}

export function selectWeekConflicts(
  state: ScheduleStoreState,
): ScheduleConflict[] {
  const weekShifts = selectWeekShifts(state)
  const shiftIds = new Set(weekShifts.map((s) => s.id))
  return detectConflicts(state.shifts, state.employees, state.timeOff).filter(
    (c) =>
      c.weekStart === state.weekStart &&
      c.shiftIds.some((id) => shiftIds.has(id)),
  )
}

export function selectWeekMetrics(state: ScheduleStoreState): WeekMetrics {
  return computeWeekMetrics(
    state.shifts,
    state.employees,
    state.locations,
    state.timeOff,
    state.weekStart,
    state.locationId,
  )
}

export function selectFilteredSchedule(
  state: ScheduleStoreState,
): FilteredScheduleResult {
  const weekShifts = selectWeekShifts(state)
  const locationEmployees = selectLocationEmployees(state)
  const weekConflicts = selectWeekConflicts(state)
  return applyFilters(
    weekShifts,
    locationEmployees,
    weekConflicts,
    state.filters,
  )
}
