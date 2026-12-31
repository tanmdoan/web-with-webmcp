import { useSyncExternalStore } from "react"
import { z } from "zod"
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
  IsoDateSchema,
  ROLE_LABELS,
  ScheduleFiltersSchema,
  ShiftSchema,
  TimeOffRequestSchema,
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

export const MAX_HISTORY_SIZE = 50
export const SCHEDULE_STORAGE_KEY = "roast-hearth-schedule-v1"

const PersistedScheduleSchema = z.object({
  version: z.literal(1),
  shifts: z.array(ShiftSchema),
  timeOff: z.array(TimeOffRequestSchema).optional(),
  weekStart: IsoDateSchema.optional(),
  locationId: z.string().min(1).optional(),
  filters: ScheduleFiltersSchema.optional(),
})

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
  storageKey?: string
  anchorDate?: Date | string
  initialDataset?: ScheduleDataset
  idGenerator?: () => string
}

export interface ScheduleStore {
  getState: () => ScheduleStoreState
  getServerState: () => ScheduleStoreState
  subscribe: (listener: () => void) => () => void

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

function isBrowserStorageAvailable(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      typeof window.localStorage !== "undefined" &&
      window.localStorage !== null
    )
  } catch {
    return false
  }
}

function buildStateFromDataset(
  dataset: ScheduleDataset,
  overrides?: Partial<
    Pick<ScheduleStoreState, "shifts" | "timeOff" | "weekStart" | "locationId" | "filters">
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
  const pastTop = state.past.length > 0 ? state.past[state.past.length - 1] : null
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

function readPersistedState(
  storageKey: string,
  baseDataset: ScheduleDataset,
): ScheduleStoreState | null {
  if (!isBrowserStorageAvailable()) return null
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return null
    const parsedJson: unknown = JSON.parse(raw)
    const result = PersistedScheduleSchema.safeParse(parsedJson)
    if (!result.success) {
      return null
    }
    const data = result.data
    return buildStateFromDataset(baseDataset, {
      shifts: data.shifts,
      timeOff: data.timeOff ?? baseDataset.timeOff,
      weekStart: data.weekStart ?? baseDataset.currentWeekStart,
      locationId: data.locationId,
      filters: data.filters,
    })
  } catch {
    return null
  }
}

function writePersistedState(
  storageKey: string,
  state: ScheduleStoreState,
): void {
  if (!isBrowserStorageAvailable()) return
  try {
    const payload = {
      version: 1 as const,
      shifts: state.shifts,
      timeOff: state.timeOff,
      weekStart: state.weekStart,
      locationId: state.locationId,
      filters: state.filters,
    }
    window.localStorage.setItem(storageKey, JSON.stringify(payload))
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function clearPersistedState(storageKey: string): void {
  if (!isBrowserStorageAvailable()) return
  try {
    window.localStorage.removeItem(storageKey)
  } catch {
    // Ignore storage errors
  }
}

export function createScheduleStore(
  options: CreateScheduleStoreOptions = {},
): ScheduleStore {
  const persist = options.persist ?? true
  const storageKey = options.storageKey ?? SCHEDULE_STORAGE_KEY
  const nextId = options.idGenerator ?? defaultShiftIdGenerator

  const baseDataset =
    options.initialDataset ?? createSeedData(options.anchorDate)
  const serverSnapshot = buildStateFromDataset(baseDataset)

  let state: ScheduleStoreState =
    (persist ? readPersistedState(storageKey, baseDataset) : null) ??
    serverSnapshot

  const listeners = new Set<() => void>()

  function emit(): void {
    for (const listener of listeners) {
      listener()
    }
  }

  function updateState(
    nextState: ScheduleStoreState,
    shouldPersist: boolean = true,
  ): void {
    state = withHistoryDerived(nextState)
    if (persist && shouldPersist) {
      writePersistedState(storageKey, state)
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
    updateState({
      ...state,
      shifts: nextShifts,
      past: nextPast,
      future: [],
      lastActionLabel: label,
    })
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
      updateState({
        ...state,
        filters: nextFilters,
      })
    },

    resetFilters: () => {
      updateState({
        ...state,
        filters: { ...DEFAULT_SCHEDULE_FILTERS },
      })
    },

    setWeekStart: (weekStart) => {
      const normalized = getWeekStart(weekStart)
      if (normalized === state.weekStart) return
      updateState({
        ...state,
        weekStart: normalized,
      })
    },

    navigateWeek: (direction) => {
      const nextWeekStart =
        direction === "today"
          ? getWeekStart(options.anchorDate ?? new Date())
          : shiftWeek(state.weekStart, direction === "next" ? 1 : -1)
      if (nextWeekStart !== state.weekStart) {
        updateState({
          ...state,
          weekStart: nextWeekStart,
        })
      }
      return nextWeekStart
    },

    setLocationId: (locationId) => {
      const isValid =
        locationId === "all" || state.locations.some((l) => l.id === locationId)
      if (!isValid || locationId === state.locationId) return
      updateState({
        ...state,
        locationId,
      })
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

      updateState({
        ...state,
        shifts: previous.shifts,
        past: nextPast,
        future: nextFuture,
        lastActionLabel: `Undid: ${previous.label}`,
      })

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

      updateState({
        ...state,
        shifts: nextEntry.shifts,
        past: nextPast,
        future: nextFuture,
        lastActionLabel: `Redid: ${nextEntry.label}`,
      })

      return { ok: true, label: nextEntry.label }
    },

    resetDemoData: (anchorDate) => {
      if (persist) {
        clearPersistedState(storageKey)
      }
      const freshDataset = createSeedData(anchorDate ?? options.anchorDate)
      updateState(
        {
          ...buildStateFromDataset(freshDataset),
          lastActionLabel: "Reset demo schedule data",
        },
        true,
      )
    },
  }

  return store
}

// Singleton store instance shared by React UI components and WebMCP tools
export const scheduleStore: ScheduleStore = createScheduleStore()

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
