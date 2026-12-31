import {
  closestCenter,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
} from "@dnd-kit/core"
import {
  detectConflicts,
  getWeekStart,
  parseTimeToMinutes,
  previewShiftDraft,
  previewShiftMove,
  roundHours,
  shiftDurationHours,
  type Employee,
  type ScheduleConflict,
  type Shift,
  type ShiftMovePreview,
  type TimeOffRequest,
} from "@/lib/schedule"

// ---------------------------------------------------------------------------
// Typed Drag & Drop Identifiers
// ---------------------------------------------------------------------------

export const SHIFT_DRAG_PREFIX = "shift:"
export const CELL_DROP_PREFIX = "cell:"
export const OPEN_DROP_PREFIX = "open:"
export const SHIFT_DROP_PREFIX = "shift-target:"

export type ShiftDragId = `${typeof SHIFT_DRAG_PREFIX}${string}`
export type CellDropId = `${typeof CELL_DROP_PREFIX}${string}:${string}`
export type OpenDropId = `${typeof OPEN_DROP_PREFIX}${string}`
export type ShiftDropId = `${typeof SHIFT_DROP_PREFIX}${string}`

export type DropTargetId = CellDropId | OpenDropId | ShiftDropId

export interface ShiftDragData {
  kind: "shift"
  shiftId: string
  shift: Shift
}

export type ParsedDropTarget =
  | {
      kind: "cell"
      employeeId: string
      date: string
    }
  | {
      kind: "open"
      date: string
    }
  | {
      kind: "shift"
      shiftId: string
    }

export type DropTargetData =
  | {
      kind: "cell"
      employeeId: string
      date: string
    }
  | {
      kind: "open"
      date: string
    }
  | {
      kind: "shift"
      shiftId: string
      shift: Shift
    }

export function makeShiftDragId(shiftId: string): ShiftDragId {
  return `${SHIFT_DRAG_PREFIX}${shiftId}`
}

export function parseShiftDragId(id: string | number): string | null {
  const raw = String(id)
  if (!raw.startsWith(SHIFT_DRAG_PREFIX)) return null
  const shiftId = raw.slice(SHIFT_DRAG_PREFIX.length)
  return shiftId.length > 0 ? shiftId : null
}

export function makeCellDropId(employeeId: string, date: string): CellDropId {
  return `${CELL_DROP_PREFIX}${employeeId}:${date}`
}

export function makeOpenDropId(date: string): OpenDropId {
  return `${OPEN_DROP_PREFIX}${date}`
}

export function makeShiftDropId(shiftId: string): ShiftDropId {
  return `${SHIFT_DROP_PREFIX}${shiftId}`
}

export function parseDropTargetId(id: string | number): ParsedDropTarget | null {
  const raw = String(id)

  if (raw.startsWith(SHIFT_DROP_PREFIX)) {
    const shiftId = raw.slice(SHIFT_DROP_PREFIX.length)
    return shiftId.length > 0 ? { kind: "shift", shiftId } : null
  }

  if (raw.startsWith(OPEN_DROP_PREFIX)) {
    const date = raw.slice(OPEN_DROP_PREFIX.length)
    return date.length > 0 ? { kind: "open", date } : null
  }

  if (raw.startsWith(CELL_DROP_PREFIX)) {
    const rest = raw.slice(CELL_DROP_PREFIX.length)
    const lastColon = rest.lastIndexOf(":")
    if (lastColon <= 0) return null
    const employeeId = rest.slice(0, lastColon)
    const date = rest.slice(lastColon + 1)
    if (!employeeId || !date) return null
    return { kind: "cell", employeeId, date }
  }

  return null
}

// ---------------------------------------------------------------------------
// Time Overlap Helper
// ---------------------------------------------------------------------------

export function shiftsOverlapInTime(
  a: Pick<Shift, "startTime" | "endTime">,
  b: Pick<Shift, "startTime" | "endTime">,
): boolean {
  const aStart = parseTimeToMinutes(a.startTime)
  const aEnd = parseTimeToMinutes(a.endTime)
  const bStart = parseTimeToMinutes(b.startTime)
  const bEnd = parseTimeToMinutes(b.endTime)
  return aStart < bEnd && bStart < aEnd
}

// ---------------------------------------------------------------------------
// Drop Resolution (Pure Function)
// ---------------------------------------------------------------------------

export type ShiftDropAction =
  | {
      type: "noop"
      reason: string
    }
  | {
      type: "move"
      shiftId: string
      targetEmployeeId: string
      targetDate: string
    }
  | {
      type: "unassign"
      shiftId: string
      targetDate: string
    }
  | {
      type: "duplicate"
      shiftId: string
      targetEmployeeId: string | null
      targetDate: string
    }
  | {
      type: "swap"
      shiftIdA: string
      shiftIdB: string
    }

export interface ResolveShiftDropParams {
  shifts: readonly Shift[]
  draggedShiftId: string
  target: ParsedDropTarget
  altKey?: boolean
}

/**
 * Resolves a drag-and-drop operation into a deterministic domain action:
 * - Dropping onto the Open Shifts lane unassigns (or duplicates as open with Alt).
 * - Dropping onto an employee+date cell moves (or duplicates with Alt).
 * - Dropping directly onto another shift card:
 *   - Alt held -> duplicates into that target shift's slot (employee + date).
 *   - Overlapping / same time slot -> swaps the two shifts.
 *   - Non-overlapping time slot -> stacks cleanly by moving into that cell.
 */
export function resolveShiftDrop({
  shifts,
  draggedShiftId,
  target,
  altKey = false,
}: ResolveShiftDropParams): ShiftDropAction {
  const draggedShift = shifts.find((s) => s.id === draggedShiftId)
  if (!draggedShift) {
    return { type: "noop", reason: "Dragged shift not found" }
  }

  if (target.kind === "open") {
    if (altKey) {
      return {
        type: "duplicate",
        shiftId: draggedShift.id,
        targetEmployeeId: null,
        targetDate: target.date,
      }
    }

    if (draggedShift.employeeId === null && draggedShift.date === target.date) {
      return { type: "noop", reason: "Shift is already open on this date" }
    }

    return {
      type: "unassign",
      shiftId: draggedShift.id,
      targetDate: target.date,
    }
  }

  if (target.kind === "cell") {
    if (altKey) {
      return {
        type: "duplicate",
        shiftId: draggedShift.id,
        targetEmployeeId: target.employeeId,
        targetDate: target.date,
      }
    }

    if (
      draggedShift.employeeId === target.employeeId &&
      draggedShift.date === target.date
    ) {
      return { type: "noop", reason: "Shift is already in this cell" }
    }

    return {
      type: "move",
      shiftId: draggedShift.id,
      targetEmployeeId: target.employeeId,
      targetDate: target.date,
    }
  }

  // target.kind === "shift"
  if (target.shiftId === draggedShift.id) {
    return { type: "noop", reason: "Dropped on the same shift" }
  }

  const targetShift = shifts.find((s) => s.id === target.shiftId)
  if (!targetShift) {
    return { type: "noop", reason: "Target shift not found" }
  }

  if (altKey) {
    return {
      type: "duplicate",
      shiftId: draggedShift.id,
      targetEmployeeId: targetShift.employeeId,
      targetDate: targetShift.date,
    }
  }

  // Overlapping or identical time slots swap; non-overlapping slots stack cleanly
  if (shiftsOverlapInTime(draggedShift, targetShift)) {
    if (
      draggedShift.employeeId === targetShift.employeeId &&
      draggedShift.date === targetShift.date
    ) {
      return { type: "noop", reason: "Shifts share the same slot" }
    }

    return {
      type: "swap",
      shiftIdA: draggedShift.id,
      shiftIdB: targetShift.id,
    }
  }

  // Non-overlapping -> stack cleanly into targetShift's cell or Open Shifts lane
  if (targetShift.employeeId === null) {
    if (
      draggedShift.employeeId === null &&
      draggedShift.date === targetShift.date
    ) {
      return { type: "noop", reason: "Shift is already open on this date" }
    }

    return {
      type: "unassign",
      shiftId: draggedShift.id,
      targetDate: targetShift.date,
    }
  }

  if (
    draggedShift.employeeId === targetShift.employeeId &&
    draggedShift.date === targetShift.date
  ) {
    return { type: "noop", reason: "Shift is already in this cell" }
  }

  return {
    type: "move",
    shiftId: draggedShift.id,
    targetEmployeeId: targetShift.employeeId,
    targetDate: targetShift.date,
  }
}

// ---------------------------------------------------------------------------
// Live Hover Conflict Preview
// ---------------------------------------------------------------------------

export type DropPreviewStatus =
  | "idle"
  | "valid"
  | "warning"
  | "conflict"
  | "swap"
  | "duplicate"

export interface DropHoverPreview {
  action: ShiftDropAction
  status: DropPreviewStatus
  valid: boolean
  preview: ShiftMovePreview | null
  headline: string | null
  reason: string | null
  conflicts: ScheduleConflict[]
  hardConflicts: ScheduleConflict[]
  warnings: ScheduleConflict[]
  projectedWeeklyHours: number | null
}

export interface GetDropHoverPreviewParams {
  shifts: readonly Shift[]
  employees: readonly Employee[]
  timeOff: readonly TimeOffRequest[]
  draggedShiftId: string
  target: ParsedDropTarget
  altKey?: boolean
}

const IDLE_PREVIEW: DropHoverPreview = {
  action: { type: "noop", reason: "No drop action" },
  status: "idle",
  valid: false,
  preview: null,
  headline: null,
  reason: null,
  conflicts: [],
  hardConflicts: [],
  warnings: [],
  projectedWeeklyHours: null,
}

function previewSwapAction(
  shifts: readonly Shift[],
  employees: readonly Employee[],
  timeOff: readonly TimeOffRequest[],
  shiftIdA: string,
  shiftIdB: string,
): ShiftMovePreview {
  const shiftA = shifts.find((s) => s.id === shiftIdA)
  const shiftB = shifts.find((s) => s.id === shiftIdB)
  if (!shiftA || !shiftB) {
    return {
      valid: false,
      conflicts: [],
      hardConflicts: [],
      warnings: [],
      projectedWeeklyHours: null,
    }
  }

  let updatedA: Shift
  let updatedB: Shift

  if (shiftA.employeeId !== shiftB.employeeId) {
    updatedA = { ...shiftA, employeeId: shiftB.employeeId }
    updatedB = { ...shiftB, employeeId: shiftA.employeeId }
  } else {
    updatedA = { ...shiftA, date: shiftB.date }
    updatedB = { ...shiftB, date: shiftA.date }
  }

  const hypotheticalShifts = shifts.map((s) => {
    if (s.id === shiftIdA) return updatedA
    if (s.id === shiftIdB) return updatedB
    return s
  })

  const allConflicts = detectConflicts(hypotheticalShifts, employees, timeOff)
  const relevantConflicts = allConflicts.filter((c) => {
    const matchesA =
      updatedA.employeeId !== null &&
      c.employeeId === updatedA.employeeId &&
      c.shiftIds.includes(updatedA.id)
    const matchesB =
      updatedB.employeeId !== null &&
      c.employeeId === updatedB.employeeId &&
      c.shiftIds.includes(updatedB.id)
    return matchesA || matchesB
  })

  const hardConflicts = relevantConflicts.filter((c) => c.severity === "error")
  const warnings = relevantConflicts.filter((c) => c.severity === "warning")

  let projectedWeeklyHours: number | null = null
  if (updatedA.employeeId !== null) {
    const weekStart = getWeekStart(updatedA.date)
    projectedWeeklyHours = roundHours(
      hypotheticalShifts
        .filter(
          (s) =>
            s.employeeId === updatedA.employeeId &&
            getWeekStart(s.date) === weekStart,
        )
        .reduce((sum, s) => sum + shiftDurationHours(s), 0),
    )
  }

  return {
    valid: hardConflicts.length === 0,
    conflicts: relevantConflicts,
    hardConflicts,
    warnings,
    projectedWeeklyHours,
  }
}

/**
 * Evaluates a live hover target during drag-and-drop, wrapping `previewShiftMove`
 * (and draft/swap evaluation for Alt-duplicate and shift-to-shift swaps).
 */
export function getDropHoverPreview({
  shifts,
  employees,
  timeOff,
  draggedShiftId,
  target,
  altKey = false,
}: GetDropHoverPreviewParams): DropHoverPreview {
  const action = resolveShiftDrop({
    shifts,
    draggedShiftId,
    target,
    altKey,
  })

  if (action.type === "noop") {
    return {
      ...IDLE_PREVIEW,
      action,
    }
  }

  if (action.type === "unassign") {
    const preview = previewShiftMove(
      shifts,
      employees,
      timeOff,
      action.shiftId,
      null,
      action.targetDate,
    )
    return {
      action,
      status: "valid",
      valid: preview.valid,
      preview,
      headline: "Move to Open Shifts",
      reason: null,
      conflicts: preview.conflicts,
      hardConflicts: preview.hardConflicts,
      warnings: preview.warnings,
      projectedWeeklyHours: preview.projectedWeeklyHours,
    }
  }

  if (action.type === "move") {
    const preview = previewShiftMove(
      shifts,
      employees,
      timeOff,
      action.shiftId,
      action.targetEmployeeId,
      action.targetDate,
    )

    if (!preview.valid) {
      return {
        action,
        status: "conflict",
        valid: false,
        preview,
        headline: "Scheduling conflict",
        reason: preview.hardConflicts[0]?.message ?? "Scheduling conflict",
        conflicts: preview.conflicts,
        hardConflicts: preview.hardConflicts,
        warnings: preview.warnings,
        projectedWeeklyHours: preview.projectedWeeklyHours,
      }
    }

    if (preview.warnings.length > 0) {
      return {
        action,
        status: "warning",
        valid: true,
        preview,
        headline: "Scheduling warning",
        reason: preview.warnings[0]?.message ?? null,
        conflicts: preview.conflicts,
        hardConflicts: preview.hardConflicts,
        warnings: preview.warnings,
        projectedWeeklyHours: preview.projectedWeeklyHours,
      }
    }

    return {
      action,
      status: "valid",
      valid: true,
      preview,
      headline: "Move shift",
      reason: null,
      conflicts: preview.conflicts,
      hardConflicts: preview.hardConflicts,
      warnings: preview.warnings,
      projectedWeeklyHours: preview.projectedWeeklyHours,
    }
  }

  if (action.type === "duplicate") {
    const draggedShift = shifts.find((s) => s.id === action.shiftId)
    if (!draggedShift) {
      return { ...IDLE_PREVIEW, action }
    }

    const preview = previewShiftDraft(shifts, employees, timeOff, {
      locationId: draggedShift.locationId,
      employeeId: action.targetEmployeeId,
      date: action.targetDate,
      startTime: draggedShift.startTime,
      endTime: draggedShift.endTime,
      role: draggedShift.role,
      status: "draft",
      breakMinutes: draggedShift.breakMinutes,
      notes: draggedShift.notes,
    })

    if (!preview.valid) {
      return {
        action,
        status: "conflict",
        valid: false,
        preview,
        headline: "Duplicate conflict",
        reason: preview.hardConflicts[0]?.message ?? "Scheduling conflict",
        conflicts: preview.conflicts,
        hardConflicts: preview.hardConflicts,
        warnings: preview.warnings,
        projectedWeeklyHours: preview.projectedWeeklyHours,
      }
    }

    if (preview.warnings.length > 0) {
      return {
        action,
        status: "warning",
        valid: true,
        preview,
        headline: "Duplicate shift (warning)",
        reason: preview.warnings[0]?.message ?? null,
        conflicts: preview.conflicts,
        hardConflicts: preview.hardConflicts,
        warnings: preview.warnings,
        projectedWeeklyHours: preview.projectedWeeklyHours,
      }
    }

    return {
      action,
      status: "duplicate",
      valid: true,
      preview,
      headline:
        action.targetEmployeeId === null
          ? "Duplicate to Open Shifts"
          : "Duplicate shift",
      reason: null,
      conflicts: preview.conflicts,
      hardConflicts: preview.hardConflicts,
      warnings: preview.warnings,
      projectedWeeklyHours: preview.projectedWeeklyHours,
    }
  }

  // action.type === "swap"
  const preview = previewSwapAction(
    shifts,
    employees,
    timeOff,
    action.shiftIdA,
    action.shiftIdB,
  )

  if (!preview.valid) {
    return {
      action,
      status: "conflict",
      valid: false,
      preview,
      headline: "Swap conflict",
      reason: preview.hardConflicts[0]?.message ?? "Swap creates a conflict",
      conflicts: preview.conflicts,
      hardConflicts: preview.hardConflicts,
      warnings: preview.warnings,
      projectedWeeklyHours: preview.projectedWeeklyHours,
    }
  }

  if (preview.warnings.length > 0) {
    return {
      action,
      status: "warning",
      valid: true,
      preview,
      headline: "Swap shifts (warning)",
      reason: preview.warnings[0]?.message ?? null,
      conflicts: preview.conflicts,
      hardConflicts: preview.hardConflicts,
      warnings: preview.warnings,
      projectedWeeklyHours: preview.projectedWeeklyHours,
    }
  }

  return {
    action,
    status: "swap",
    valid: true,
    preview,
    headline: "Swap shifts",
    reason: null,
    conflicts: preview.conflicts,
    hardConflicts: preview.hardConflicts,
    warnings: preview.warnings,
    projectedWeeklyHours: preview.projectedWeeklyHours,
  }
}

// ---------------------------------------------------------------------------
// Action Execution Helper
// ---------------------------------------------------------------------------

export interface ShiftDropHandlers {
  onMoveShift?: (
    shiftId: string,
    targetEmployeeId: string | null,
    targetDate: string,
  ) => void
  onDuplicateShift?: (
    shiftId: string,
    targetEmployeeId: string | null,
    targetDate: string,
  ) => void
  onSwapShifts?: (shiftIdA: string, shiftIdB: string) => void
}

export function executeShiftDrop(
  action: ShiftDropAction,
  handlers: ShiftDropHandlers,
): boolean {
  switch (action.type) {
    case "move":
      handlers.onMoveShift?.(
        action.shiftId,
        action.targetEmployeeId,
        action.targetDate,
      )
      return true
    case "unassign":
      handlers.onMoveShift?.(action.shiftId, null, action.targetDate)
      return true
    case "duplicate":
      handlers.onDuplicateShift?.(
        action.shiftId,
        action.targetEmployeeId,
        action.targetDate,
      )
      return true
    case "swap":
      handlers.onSwapShifts?.(action.shiftIdA, action.shiftIdB)
      return true
    case "noop":
      return false
  }
}

// ---------------------------------------------------------------------------
// Custom Collision Detection (Prioritizes Shift Targets over Cells)
// ---------------------------------------------------------------------------

function sortShiftTargetsFirst<T extends { id: string | number }>(
  collisions: T[],
): T[] {
  if (collisions.length <= 1) return collisions
  return [...collisions].sort((a, b) => {
    const aIsShift = String(a.id).startsWith(SHIFT_DROP_PREFIX) ? 0 : 1
    const bIsShift = String(b.id).startsWith(SHIFT_DROP_PREFIX) ? 0 : 1
    return aIsShift - bIsShift
  })
}

export const scheduleCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args)
  if (pointerCollisions.length > 0) {
    return sortShiftTargetsFirst(pointerCollisions)
  }

  const rectCollisions = rectIntersection(args)
  if (rectCollisions.length > 0) {
    return sortShiftTargetsFirst(rectCollisions)
  }

  return closestCenter(args)
}
