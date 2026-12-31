import {
  ISO_DATE_REGEX,
  MIN_TURNAROUND_HOURS,
  OVERTIME_MULTIPLIER,
  OVERTIME_THRESHOLD_HOURS,
  OVERTIME_WARNING_HOURS,
  ROLE_LABELS,
  TIME_24_REGEX,
  type AutoFillProposal,
  type AutoFillResult,
  type CopyPreviousWeekOptions,
  type CopyPreviousWeekResult,
  type DayMetrics,
  type Employee,
  type EmployeeWeekMetrics,
  type FilteredScheduleResult,
  type IsoDayOfWeek,
  type Location,
  type PublishWeekResult,
  type ScheduleConflict,
  type ScheduleFilters,
  type Shift,
  type ShiftMoveOverrides,
  type ShiftMovePreview,
  type TimeOffRequest,
  type WeekMetrics,
} from "./types"

const MS_PER_DAY = 86_400_000
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

// ---------------------------------------------------------------------------
// Rounding & Date / Time Helpers (strictly UTC, deterministic)
// ---------------------------------------------------------------------------

export function roundHours(hours: number): number {
  return Math.round(hours * 100) / 100
}

export function roundCurrency(amount: number): number {
  return Math.round(amount * 100) / 100
}

export function parseIsoDate(dateStr: string): Date {
  if (!ISO_DATE_REGEX.test(dateStr)) {
    throw new Error(`Invalid ISO date string: "${dateStr}"`)
  }
  const [yStr, mStr, dStr] = dateStr.split("-")
  const year = Number(yStr)
  const month = Number(mStr)
  const day = Number(dStr)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: "${dateStr}"`)
  }
  return date
}

export function formatIsoDate(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, "0")
  const day = String(date.getUTCDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function addDays(dateStr: string, days: number): string {
  const date = parseIsoDate(dateStr)
  const next = new Date(date.getTime() + days * MS_PER_DAY)
  return formatIsoDate(next)
}

export function diffDays(startDateStr: string, endDateStr: string): number {
  const start = parseIsoDate(startDateStr).getTime()
  const end = parseIsoDate(endDateStr).getTime()
  return Math.round((end - start) / MS_PER_DAY)
}

/**
 * Returns ISO day of week: 0 = Monday .. 6 = Sunday.
 */
export function getIsoDayOfWeek(dateStr: string): IsoDayOfWeek {
  const date = parseIsoDate(dateStr)
  return ((date.getUTCDay() + 6) % 7) as IsoDayOfWeek
}

/**
 * Returns the Monday (YYYY-MM-DD) of the ISO week containing `input`.
 */
export function getWeekStart(input: Date | string = new Date()): string {
  const baseDate =
    typeof input === "string"
      ? parseIsoDate(input)
      : new Date(
          Date.UTC(
            input.getUTCFullYear(),
            input.getUTCMonth(),
            input.getUTCDate(),
          ),
        )
  const isoDow = (baseDate.getUTCDay() + 6) % 7
  const monday = new Date(baseDate.getTime() - isoDow * MS_PER_DAY)
  return formatIsoDate(monday)
}

/**
 * Returns the 7 ISO dates (Mon..Sun) for the week starting at `weekStart`.
 */
export function getWeekDays(weekStart: string): string[] {
  const normalized = getWeekStart(weekStart)
  return Array.from({ length: 7 }, (_, i) => addDays(normalized, i))
}

/**
 * Shifts a week start date by `deltaWeeks` (negative for past, positive for future).
 */
export function shiftWeek(weekStart: string, deltaWeeks: number): string {
  const normalized = getWeekStart(weekStart)
  return addDays(normalized, deltaWeeks * 7)
}

/**
 * Formats an ISO week range concisely using an en-dash, e.g.:
 * - Same month: "Apr 6 – 12, 2026"
 * - Across months: "Dec 28 – Jan 3, 2027" (or with both years if crossing years: "Dec 28, 2026 – Jan 3, 2027")
 */
export function formatWeekRange(weekStart: string): string {
  const normalized = getWeekStart(weekStart)
  const start = parseIsoDate(normalized)
  const end = parseIsoDate(addDays(normalized, 6))

  const startYear = start.getUTCFullYear()
  const endYear = end.getUTCFullYear()
  const startMonth = SHORT_MONTHS[start.getUTCMonth()]
  const endMonth = SHORT_MONTHS[end.getUTCMonth()]
  const startDay = start.getUTCDate()
  const endDay = end.getUTCDate()

  if (startYear !== endYear) {
    return `${startMonth} ${startDay}, ${startYear} \u2013 ${endMonth} ${endDay}, ${endYear}`
  }
  if (startMonth === endMonth) {
    return `${startMonth} ${startDay} \u2013 ${endDay}, ${startYear}`
  }
  return `${startMonth} ${startDay} \u2013 ${endMonth} ${endDay}, ${startYear}`
}

/**
 * Parses a 24-hour "HH:MM" time string into minutes since midnight (0..1439).
 */
export function parseTimeToMinutes(time: string): number {
  if (!TIME_24_REGEX.test(time)) {
    throw new Error(`Invalid 24-hour time string: "${time}"`)
  }
  const [hoursStr, minutesStr] = time.split(":")
  return Number(hoursStr) * 60 + Number(minutesStr)
}

/**
 * Formats minutes since midnight into "HH:MM".
 */
export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)))
  const hours = Math.floor(clamped / 60)
  const minutes = clamped % 60
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`
}

/**
 * Computes paid shift duration in hours (gross duration minus unpaid break).
 */
export function shiftDurationHours(
  shift: Pick<Shift, "startTime" | "endTime" | "breakMinutes">,
): number {
  const startMin = parseTimeToMinutes(shift.startTime)
  const endMin = parseTimeToMinutes(shift.endTime)
  const grossMinutes = endMin - startMin
  if (grossMinutes <= 0) {
    return 0
  }
  const breakMinutes = Math.max(0, shift.breakMinutes ?? 0)
  const paidMinutes = Math.max(0, grossMinutes - breakMinutes)
  return roundHours(paidMinutes / 60)
}

function compareShiftsChronologically(a: Shift, b: Shift): number {
  if (a.date !== b.date) return a.date.localeCompare(b.date)
  if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime)
  if (a.endTime !== b.endTime) return a.endTime.localeCompare(b.endTime)
  return a.id.localeCompare(b.id)
}

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------

/**
 * Filters shifts and employees according to multi-facet ScheduleFilters.
 * Employee list is filtered by `search` and `roles` (not hidden by shift `status`)
 * so managers can still drag conflicting/draft shifts onto any visible team member.
 */
export function applyFilters(
  shifts: readonly Shift[],
  employees: readonly Employee[],
  conflicts: readonly ScheduleConflict[],
  filters: ScheduleFilters,
): FilteredScheduleResult {
  const query = filters.search.trim().toLowerCase()
  const roleSet = new Set(filters.roles)
  const hasRoleFilter = roleSet.size > 0

  const employeeMap = new Map<string, Employee>()
  for (const emp of employees) {
    employeeMap.set(emp.id, emp)
  }

  const conflictShiftIds = new Set<string>()
  for (const conflict of conflicts) {
    for (const shiftId of conflict.shiftIds) {
      conflictShiftIds.add(shiftId)
    }
  }

  // Track which employees have a shift matching active role filters
  const employeesWithMatchingRoleShift = new Set<string>()
  if (hasRoleFilter) {
    for (const shift of shifts) {
      if (shift.employeeId && roleSet.has(shift.role)) {
        employeesWithMatchingRoleShift.add(shift.employeeId)
      }
    }
  }

  const filteredEmployees = employees.filter((emp) => {
    if (query) {
      const nameMatches = emp.name.toLowerCase().includes(query)
      const emailMatches = emp.email.toLowerCase().includes(query)
      const roleMatches = emp.roles.some((r) =>
        ROLE_LABELS[r].toLowerCase().includes(query),
      )
      if (!nameMatches && !emailMatches && !roleMatches) {
        return false
      }
    }
    if (hasRoleFilter) {
      const qualified = emp.roles.some((r) => roleSet.has(r))
      if (!qualified && !employeesWithMatchingRoleShift.has(emp.id)) {
        return false
      }
    }
    return true
  })

  const visibleEmployeeIds = new Set(filteredEmployees.map((e) => e.id))

  const filteredShifts = shifts.filter((shift) => {
    if (hasRoleFilter && !roleSet.has(shift.role)) {
      return false
    }

    switch (filters.status) {
      case "published":
        if (shift.status !== "published") return false
        break
      case "draft":
        if (shift.status !== "draft") return false
        break
      case "open":
        if (shift.employeeId !== null) return false
        break
      case "conflicts":
        if (!conflictShiftIds.has(shift.id)) return false
        break
      case "all":
        break
    }

    if (shift.employeeId !== null) {
      if (!visibleEmployeeIds.has(shift.employeeId)) {
        return false
      }
    } else if (query) {
      // Open shifts match search if role label or notes match the query
      const roleLabelMatches = ROLE_LABELS[shift.role]
        .toLowerCase()
        .includes(query)
      const notesMatch = shift.notes.toLowerCase().includes(query)
      if (!roleLabelMatches && !notesMatch) {
        return false
      }
    }

    return true
  })

  const assignedShifts: Shift[] = []
  const openShifts: Shift[] = []
  const matchingShiftIds = new Set<string>()

  for (const shift of filteredShifts) {
    matchingShiftIds.add(shift.id)
    if (shift.employeeId === null) {
      openShifts.push(shift)
    } else {
      assignedShifts.push(shift)
    }
  }

  return {
    shifts: filteredShifts,
    assignedShifts,
    openShifts,
    employees: filteredEmployees,
    matchingShiftIds,
  }
}

// ---------------------------------------------------------------------------
// Conflict Detection & Live Drop Preview
// ---------------------------------------------------------------------------

function isWithinAvailability(employee: Employee, shift: Shift): boolean {
  if (employee.availability.length === 0) {
    return true
  }
  const dow = getIsoDayOfWeek(shift.date)
  const shiftStart = parseTimeToMinutes(shift.startTime)
  const shiftEnd = parseTimeToMinutes(shift.endTime)

  return employee.availability.some((window) => {
    if (window.dayOfWeek !== dow) return false
    const winStart = parseTimeToMinutes(window.startTime)
    const winEnd = parseTimeToMinutes(window.endTime)
    return shiftStart >= winStart && shiftEnd <= winEnd
  })
}

export function hasApprovedPtoOnDate(
  timeOff: readonly TimeOffRequest[],
  employeeId: string,
  date: string,
): TimeOffRequest | undefined {
  return timeOff.find(
    (req) =>
      req.employeeId === employeeId &&
      req.status === "approved" &&
      req.startDate <= date &&
      date <= req.endDate,
  )
}

/**
 * Pure, deterministic conflict detector across all shifts.
 * Detects:
 * - `overlap` (error): overlapping shifts for the same employee on the same date
 * - `pto` (error): shift scheduled during an approved time-off request
 * - `overtime` (error): >40h paid hours in an ISO week
 * - `overtime-warning` (warning): >35h and <=40h paid hours in an ISO week
 * - `short-turnaround` (warning): <10h overnight rest gap between consecutive shifts on different days
 * - `unavailable` (warning): shift falls outside the employee's declared availability windows
 */
export function detectConflicts(
  shifts: readonly Shift[],
  employees: readonly Employee[],
  timeOff: readonly TimeOffRequest[],
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = []
  const employeeMap = new Map<string, Employee>()
  for (const emp of employees) {
    employeeMap.set(emp.id, emp)
  }

  // Group assigned shifts by employeeId
  const shiftsByEmployee = new Map<string, Shift[]>()
  for (const shift of shifts) {
    if (shift.employeeId === null) continue
    const list = shiftsByEmployee.get(shift.employeeId)
    if (list) {
      list.push(shift)
    } else {
      shiftsByEmployee.set(shift.employeeId, [shift])
    }
  }

  const sortedEmployeeIds = [...shiftsByEmployee.keys()].sort()

  for (const employeeId of sortedEmployeeIds) {
    const empShifts = [...(shiftsByEmployee.get(employeeId) ?? [])].sort(
      compareShiftsChronologically,
    )
    const employee = employeeMap.get(employeeId)
    const empName = employee?.name ?? employeeId

    // 1. Per-shift checks: Approved PTO & Availability
    for (const shift of empShifts) {
      const weekStart = getWeekStart(shift.date)

      const pto = hasApprovedPtoOnDate(timeOff, employeeId, shift.date)
      if (pto) {
        conflicts.push({
          id: `pto:${employeeId}:${shift.id}:${pto.id}`,
          type: "pto",
          severity: "error",
          employeeId,
          shiftIds: [shift.id],
          date: shift.date,
          weekStart,
          message: `Approved PTO (${pto.reason})`,
          details: `${empName} has approved ${pto.type.toUpperCase()} from ${pto.startDate} to ${pto.endDate}.`,
        })
      }

      if (employee && !isWithinAvailability(employee, shift)) {
        conflicts.push({
          id: `unavailable:${employeeId}:${shift.id}`,
          type: "unavailable",
          severity: "warning",
          employeeId,
          shiftIds: [shift.id],
          date: shift.date,
          weekStart,
          message: `Outside ${empName}'s availability`,
          details: `${shift.startTime}\u2013${shift.endTime} on ${shift.date} is outside declared availability windows.`,
        })
      }
    }

    // 2. Same-day overlap check
    const shiftsByDate = new Map<string, Shift[]>()
    for (const shift of empShifts) {
      const list = shiftsByDate.get(shift.date)
      if (list) {
        list.push(shift)
      } else {
        shiftsByDate.set(shift.date, [shift])
      }
    }

    for (const [date, dayShifts] of shiftsByDate.entries()) {
      const weekStart = getWeekStart(date)
      for (let i = 0; i < dayShifts.length; i++) {
        const a = dayShifts[i]
        const aStart = parseTimeToMinutes(a.startTime)
        const aEnd = parseTimeToMinutes(a.endTime)
        for (let j = i + 1; j < dayShifts.length; j++) {
          const b = dayShifts[j]
          const bStart = parseTimeToMinutes(b.startTime)
          const bEnd = parseTimeToMinutes(b.endTime)
          if (aStart < bEnd && bStart < aEnd) {
            conflicts.push({
              id: `overlap:${employeeId}:${a.id}+${b.id}`,
              type: "overlap",
              severity: "error",
              employeeId,
              shiftIds: [a.id, b.id],
              date,
              weekStart,
              message: `Overlaps ${a.startTime}\u2013${a.endTime} & ${b.startTime}\u2013${b.endTime}`,
              details: `${empName} is double-booked on ${date}.`,
            })
          }
        }
      }
    }

    // 3. Overnight short-turnaround ("clopening") check (<10h rest between different days)
    for (let i = 0; i < empShifts.length - 1; i++) {
      const prev = empShifts[i]
      const next = empShifts[i + 1]
      const dayGap = diffDays(prev.date, next.date)
      if (dayGap < 1) continue

      const gapMinutes =
        dayGap * 1440 +
        parseTimeToMinutes(next.startTime) -
        parseTimeToMinutes(prev.endTime)

      if (gapMinutes >= 0 && gapMinutes < MIN_TURNAROUND_HOURS * 60) {
        const gapHours = roundHours(gapMinutes / 60)
        conflicts.push({
          id: `short-turnaround:${employeeId}:${prev.id}+${next.id}`,
          type: "short-turnaround",
          severity: "warning",
          employeeId,
          shiftIds: [prev.id, next.id],
          date: next.date,
          weekStart: getWeekStart(next.date),
          message: `Short turnaround (${gapHours}h rest)`,
          details: `${empName} finishes ${prev.date} at ${prev.endTime} and starts ${next.date} at ${next.startTime} (<${MIN_TURNAROUND_HOURS}h rest).`,
        })
      }
    }

    // 4. Weekly overtime (>40h error) & approaching overtime (>35h warning)
    const shiftsByWeek = new Map<string, Shift[]>()
    for (const shift of empShifts) {
      const ws = getWeekStart(shift.date)
      const list = shiftsByWeek.get(ws)
      if (list) {
        list.push(shift)
      } else {
        shiftsByWeek.set(ws, [shift])
      }
    }

    for (const [weekStart, weekShifts] of shiftsByWeek.entries()) {
      const totalHours = roundHours(
        weekShifts.reduce((sum, s) => sum + shiftDurationHours(s), 0),
      )
      const lastShift = weekShifts[weekShifts.length - 1]
      const shiftIds = weekShifts.map((s) => s.id)

      if (totalHours > OVERTIME_THRESHOLD_HOURS) {
        const otHours = roundHours(totalHours - OVERTIME_THRESHOLD_HOURS)
        conflicts.push({
          id: `overtime:${employeeId}:${weekStart}`,
          type: "overtime",
          severity: "error",
          employeeId,
          shiftIds,
          date: lastShift.date,
          weekStart,
          message: `Overtime: ${totalHours}h (+${otHours}h OT)`,
          details: `${empName} exceeds ${OVERTIME_THRESHOLD_HOURS}h weekly cap with ${totalHours}h scheduled.`,
        })
      } else if (totalHours > OVERTIME_WARNING_HOURS) {
        conflicts.push({
          id: `overtime-warning:${employeeId}:${weekStart}`,
          type: "overtime-warning",
          severity: "warning",
          employeeId,
          shiftIds,
          date: lastShift.date,
          weekStart,
          message: `Approaching OT: ${totalHours}h / ${OVERTIME_THRESHOLD_HOURS}h`,
          details: `${empName} is above ${OVERTIME_WARNING_HOURS}h for the week of ${weekStart}.`,
        })
      }
    }
  }

  return conflicts
}

/**
 * Evaluates a hypothetical shift move (or reassignment / reschedule / unassign)
 * without mutating state. Used for live drag-and-drop drop-zone previews.
 */
export function previewShiftMove(
  shifts: readonly Shift[],
  employees: readonly Employee[],
  timeOff: readonly TimeOffRequest[],
  shiftId: string,
  targetEmployeeId: string | null,
  targetDate: string,
  overrides?: ShiftMoveOverrides,
): ShiftMovePreview {
  const existing = shifts.find((s) => s.id === shiftId)
  if (!existing) {
    return {
      valid: false,
      conflicts: [],
      hardConflicts: [],
      warnings: [],
      projectedWeeklyHours: null,
    }
  }

  if (targetEmployeeId === null) {
    return {
      valid: true,
      conflicts: [],
      hardConflicts: [],
      warnings: [],
      projectedWeeklyHours: null,
    }
  }

  const movedShift: Shift = {
    ...existing,
    employeeId: targetEmployeeId,
    date: targetDate,
    ...(overrides?.startTime !== undefined
      ? { startTime: overrides.startTime }
      : {}),
    ...(overrides?.endTime !== undefined ? { endTime: overrides.endTime } : {}),
    ...(overrides?.breakMinutes !== undefined
      ? { breakMinutes: overrides.breakMinutes }
      : {}),
    ...(overrides?.role !== undefined ? { role: overrides.role } : {}),
    ...(overrides?.locationId !== undefined
      ? { locationId: overrides.locationId }
      : {}),
  }

  const hypotheticalShifts = shifts.map((s) =>
    s.id === shiftId ? movedShift : s,
  )

  return evaluateHypotheticalShift(
    hypotheticalShifts,
    employees,
    timeOff,
    movedShift,
  )
}

/**
 * Evaluates a brand-new or edited shift draft before saving (useful for Shift Editor Drawer).
 */
export function previewShiftDraft(
  shifts: readonly Shift[],
  employees: readonly Employee[],
  timeOff: readonly TimeOffRequest[],
  draft: Omit<Shift, "id"> & { id?: string },
): ShiftMovePreview {
  if (draft.employeeId === null) {
    return {
      valid: true,
      conflicts: [],
      hardConflicts: [],
      warnings: [],
      projectedWeeklyHours: null,
    }
  }

  const candidateId = draft.id ?? "__draft_preview__"
  const candidate: Shift = { ...draft, id: candidateId }
  const exists = shifts.some((s) => s.id === candidateId)
  const hypotheticalShifts = exists
    ? shifts.map((s) => (s.id === candidateId ? candidate : s))
    : [...shifts, candidate]

  return evaluateHypotheticalShift(
    hypotheticalShifts,
    employees,
    timeOff,
    candidate,
  )
}

function evaluateHypotheticalShift(
  hypotheticalShifts: readonly Shift[],
  employees: readonly Employee[],
  timeOff: readonly TimeOffRequest[],
  targetShift: Shift,
): ShiftMovePreview {
  const targetEmployeeId = targetShift.employeeId
  if (targetEmployeeId === null) {
    return {
      valid: true,
      conflicts: [],
      hardConflicts: [],
      warnings: [],
      projectedWeeklyHours: null,
    }
  }

  const targetWeekStart = getWeekStart(targetShift.date)
  const projectedWeeklyHours = roundHours(
    hypotheticalShifts
      .filter(
        (s) =>
          s.employeeId === targetEmployeeId &&
          getWeekStart(s.date) === targetWeekStart,
      )
      .reduce((sum, s) => sum + shiftDurationHours(s), 0),
  )

  const allConflicts = detectConflicts(hypotheticalShifts, employees, timeOff)
  const relevantConflicts = allConflicts.filter(
    (c) =>
      c.employeeId === targetEmployeeId && c.shiftIds.includes(targetShift.id),
  )

  const hardConflicts = relevantConflicts.filter((c) => c.severity === "error")
  const warnings = relevantConflicts.filter((c) => c.severity === "warning")

  return {
    valid: hardConflicts.length === 0,
    conflicts: relevantConflicts,
    hardConflicts,
    warnings,
    projectedWeeklyHours,
  }
}

// ---------------------------------------------------------------------------
// Labor & Cost Metrics
// ---------------------------------------------------------------------------

export function computeEmployeeMetrics(
  shifts: readonly Shift[],
  employee: Employee,
  weekStart: string,
): EmployeeWeekMetrics {
  const normalizedWeek = getWeekStart(weekStart)
  const empShifts = shifts.filter(
    (s) =>
      s.employeeId === employee.id && getWeekStart(s.date) === normalizedWeek,
  )

  const scheduledHours = roundHours(
    empShifts.reduce((sum, s) => sum + shiftDurationHours(s), 0),
  )
  const regularHours = roundHours(
    Math.min(scheduledHours, OVERTIME_THRESHOLD_HOURS),
  )
  const overtimeHours = roundHours(
    Math.max(0, scheduledHours - OVERTIME_THRESHOLD_HOURS),
  )
  const regularCost = roundCurrency(regularHours * employee.hourlyRate)
  const overtimeCost = roundCurrency(
    overtimeHours * employee.hourlyRate * OVERTIME_MULTIPLIER,
  )
  const totalCost = roundCurrency(regularCost + overtimeCost)
  const utilizationPct =
    Math.round((scheduledHours / OVERTIME_THRESHOLD_HOURS) * 1000) / 10

  const status: EmployeeWeekMetrics["status"] =
    scheduledHours > OVERTIME_THRESHOLD_HOURS
      ? "overtime"
      : scheduledHours > OVERTIME_WARNING_HOURS
        ? "warning"
        : "normal"

  return {
    employeeId: employee.id,
    shiftCount: empShifts.length,
    scheduledHours,
    regularHours,
    overtimeHours,
    regularCost,
    overtimeCost,
    totalCost,
    utilizationPct,
    status,
  }
}

/**
 * Computes exact per-shift labor cost across an ISO week, applying 1.5x OT
 * chronologically once an employee crosses the 40-hour weekly threshold.
 * Guarantees that sum(day.laborCost) === sum(employee.totalCost).
 */
function computeWeeklyShiftCosts(
  weekShifts: readonly Shift[],
  employeeMap: ReadonlyMap<string, Employee>,
): Map<string, number> {
  const costByShiftId = new Map<string, number>()
  const shiftsByEmp = new Map<string, Shift[]>()

  for (const shift of weekShifts) {
    if (shift.employeeId === null) continue
    const list = shiftsByEmp.get(shift.employeeId)
    if (list) {
      list.push(shift)
    } else {
      shiftsByEmp.set(shift.employeeId, [shift])
    }
  }

  for (const [employeeId, empShifts] of shiftsByEmp.entries()) {
    const employee = employeeMap.get(employeeId)
    if (!employee) continue

    const ordered = [...empShifts].sort(compareShiftsChronologically)
    let cumulativeHours = 0

    for (const shift of ordered) {
      const hours = shiftDurationHours(shift)
      const prevHours = cumulativeHours
      cumulativeHours = roundHours(cumulativeHours + hours)

      const regularPortion = Math.max(
        0,
        Math.min(cumulativeHours, OVERTIME_THRESHOLD_HOURS) -
          Math.min(prevHours, OVERTIME_THRESHOLD_HOURS),
      )
      const overtimePortion = Math.max(0, hours - regularPortion)
      const shiftCost =
        regularPortion * employee.hourlyRate +
        overtimePortion * employee.hourlyRate * OVERTIME_MULTIPLIER

      costByShiftId.set(shift.id, shiftCost)
    }
  }

  return costByShiftId
}

export function computeDayMetrics(
  shifts: readonly Shift[],
  employees: readonly Employee[],
  date: string,
): DayMetrics {
  const employeeMap = new Map<string, Employee>()
  for (const emp of employees) {
    employeeMap.set(emp.id, emp)
  }

  const weekStart = getWeekStart(date)
  const weekShifts = shifts.filter((s) => getWeekStart(s.date) === weekStart)
  const shiftCosts = computeWeeklyShiftCosts(weekShifts, employeeMap)

  const dayShifts = weekShifts.filter((s) => s.date === date)
  const assignedEmployees = new Set<string>()
  let shiftCount = 0
  let openShiftCount = 0
  let totalHours = 0
  let openHours = 0
  let laborCost = 0

  for (const shift of dayShifts) {
    const hours = shiftDurationHours(shift)
    if (shift.employeeId === null) {
      openShiftCount += 1
      openHours += hours
    } else {
      shiftCount += 1
      assignedEmployees.add(shift.employeeId)
      totalHours += hours
      laborCost += shiftCosts.get(shift.id) ?? 0
    }
  }

  return {
    date,
    dayOfWeek: getIsoDayOfWeek(date),
    headcount: assignedEmployees.size,
    shiftCount,
    openShiftCount,
    totalHours: roundHours(totalHours),
    openHours: roundHours(openHours),
    laborCost: roundCurrency(laborCost),
  }
}

export function computeWeekMetrics(
  shifts: readonly Shift[],
  employees: readonly Employee[],
  locations: readonly Location[],
  timeOff: readonly TimeOffRequest[],
  weekStart: string,
  locationId: string = "all",
): WeekMetrics {
  const normalizedWeek = getWeekStart(weekStart)
  const weekDays = getWeekDays(normalizedWeek)
  const isAllLocations = !locationId || locationId === "all"

  const scopedShifts = shifts.filter(
    (s) =>
      getWeekStart(s.date) === normalizedWeek &&
      (isAllLocations || s.locationId === locationId),
  )

  const scopedEmployees = isAllLocations
    ? employees
    : employees.filter(
        (e) =>
          e.locationIds.includes(locationId) ||
          scopedShifts.some((s) => s.employeeId === e.id),
      )

  const byEmployee: Record<string, EmployeeWeekMetrics> = {}
  let totalScheduledHours = 0
  let totalOvertimeHours = 0
  let estimatedLaborCost = 0

  for (const emp of scopedEmployees) {
    const metrics = computeEmployeeMetrics(scopedShifts, emp, normalizedWeek)
    byEmployee[emp.id] = metrics
    totalScheduledHours += metrics.scheduledHours
    totalOvertimeHours += metrics.overtimeHours
    estimatedLaborCost += metrics.totalCost
  }

  const byDay: Record<string, DayMetrics> = {}
  let totalOpenHours = 0
  let assignedShiftCount = 0
  let openShiftCount = 0

  for (const day of weekDays) {
    const dayMetrics = computeDayMetrics(scopedShifts, scopedEmployees, day)
    byDay[day] = dayMetrics
    totalOpenHours += dayMetrics.openHours
    assignedShiftCount += dayMetrics.shiftCount
    openShiftCount += dayMetrics.openShiftCount
  }

  let draftShiftCount = 0
  let publishedShiftCount = 0
  for (const shift of scopedShifts) {
    if (shift.status === "draft") {
      draftShiftCount += 1
    } else {
      publishedShiftCount += 1
    }
  }

  const scopedShiftIds = new Set(scopedShifts.map((s) => s.id))
  const allConflicts = detectConflicts(shifts, employees, timeOff)
  const weekConflicts = allConflicts.filter(
    (c) =>
      c.weekStart === normalizedWeek &&
      c.shiftIds.some((id) => scopedShiftIds.has(id)),
  )

  const hardConflictCount = weekConflicts.filter(
    (c) => c.severity === "error",
  ).length
  const warningCount = weekConflicts.filter(
    (c) => c.severity === "warning",
  ).length

  const weeklyBudget = roundCurrency(
    isAllLocations
      ? locations.reduce((sum, loc) => sum + loc.weeklyLaborBudget, 0)
      : (locations.find((loc) => loc.id === locationId)?.weeklyLaborBudget ??
          0),
  )

  estimatedLaborCost = roundCurrency(estimatedLaborCost)
  const budgetVariance = roundCurrency(weeklyBudget - estimatedLaborCost)
  const budgetUtilizationPct =
    weeklyBudget > 0
      ? Math.round((estimatedLaborCost / weeklyBudget) * 1000) / 10
      : 0

  return {
    weekStart: normalizedWeek,
    locationId: isAllLocations ? "all" : locationId,
    totalScheduledHours: roundHours(totalScheduledHours),
    totalOpenHours: roundHours(totalOpenHours),
    totalOvertimeHours: roundHours(totalOvertimeHours),
    estimatedLaborCost,
    weeklyBudget,
    budgetVariance,
    budgetUtilizationPct,
    assignedShiftCount,
    openShiftCount,
    draftShiftCount,
    publishedShiftCount,
    conflictCount: weekConflicts.length,
    hardConflictCount,
    warningCount,
    byEmployee,
    byDay,
  }
}

// ---------------------------------------------------------------------------
// Bulk Operations
// ---------------------------------------------------------------------------

let fallbackIdCounter = 0

function defaultCopyIdGenerator(sourceId: string, targetDate: string): string {
  fallbackIdCounter += 1
  return `copy-${sourceId}-${targetDate}-${fallbackIdCounter}`
}

function shiftFingerprint(shift: Shift): string {
  return [
    shift.locationId,
    shift.employeeId ?? "open",
    shift.date,
    shift.startTime,
    shift.endTime,
    shift.role,
  ].join("|")
}

/**
 * Copies shifts from the ISO week immediately preceding `targetWeekStart`
 * into `targetWeekStart` as `'draft'` shifts.
 * Skips exact duplicates and optionally skips shifts that collide with approved PTO.
 */
export function copyPreviousWeek(
  shifts: readonly Shift[],
  timeOff: readonly TimeOffRequest[],
  targetWeekStart: string,
  options?: CopyPreviousWeekOptions,
): CopyPreviousWeekResult {
  const normalizedTarget = getWeekStart(targetWeekStart)
  const sourceWeekStart = shiftWeek(normalizedTarget, -1)
  const locationId = options?.locationId
  const skipPtoConflicts = options?.skipPtoConflicts ?? false
  const isAllLocations = !locationId || locationId === "all"

  const sourceShifts = shifts
    .filter(
      (s) =>
        getWeekStart(s.date) === sourceWeekStart &&
        (isAllLocations || s.locationId === locationId),
    )
    .sort(compareShiftsChronologically)

  const existingFingerprints = new Set(shifts.map(shiftFingerprint))
  const copiedShifts: Shift[] = []
  const skippedPtoShifts: Shift[] = []
  const skippedDuplicateShifts: Shift[] = []

  for (const source of sourceShifts) {
    const targetDate = addDays(source.date, 7)

    if (
      skipPtoConflicts &&
      source.employeeId !== null &&
      hasApprovedPtoOnDate(timeOff, source.employeeId, targetDate)
    ) {
      skippedPtoShifts.push(source)
      continue
    }

    const candidate: Shift = {
      ...source,
      id: options?.idGenerator
        ? options.idGenerator()
        : defaultCopyIdGenerator(source.id, targetDate),
      date: targetDate,
      status: "draft",
    }

    const fp = shiftFingerprint(candidate)
    if (existingFingerprints.has(fp)) {
      skippedDuplicateShifts.push(source)
      continue
    }

    existingFingerprints.add(fp)
    copiedShifts.push(candidate)
  }

  return {
    shifts: [...shifts, ...copiedShifts],
    copiedShifts,
    skippedPtoShifts,
    skippedDuplicateShifts,
  }
}

/**
 * Automatically assigns open shifts for `weekStart` (and optional `locationId`)
 * to eligible employees respecting location, role qualification, availability,
 * approved PTO, overlap avoidance, turnaround rest, and overtime limits.
 * Ranks candidates by primary role match -> lowest weekly hours -> lowest rate -> ID.
 */
export function autoFillOpenShifts(
  shifts: readonly Shift[],
  employees: readonly Employee[],
  timeOff: readonly TimeOffRequest[],
  weekStart: string,
  locationId: string = "all",
): AutoFillResult {
  const normalizedWeek = getWeekStart(weekStart)
  const isAllLocations = !locationId || locationId === "all"

  const openShifts = shifts
    .filter(
      (s) =>
        s.employeeId === null &&
        getWeekStart(s.date) === normalizedWeek &&
        (isAllLocations || s.locationId === locationId),
    )
    .sort(compareShiftsChronologically)

  let workingShifts: Shift[] = [...shifts]
  const proposals: AutoFillProposal[] = []
  const unfilledShiftIds: string[] = []

  for (const openShift of openShifts) {
    interface CandidateScore {
      employee: Employee
      projectedWeeklyHours: number
      isPrimaryRole: boolean
      hasSoftWarning: boolean
    }

    const candidates: CandidateScore[] = []

    for (const emp of employees) {
      if (!emp.locationIds.includes(openShift.locationId)) continue
      if (!emp.roles.includes(openShift.role)) continue

      const preview = previewShiftMove(
        workingShifts,
        employees,
        timeOff,
        openShift.id,
        emp.id,
        openShift.date,
      )

      // Never allow hard conflicts (overlap, PTO, >40h OT)
      if (!preview.valid) continue

      const projectedHours = preview.projectedWeeklyHours ?? 0
      if (projectedHours > Math.min(OVERTIME_THRESHOLD_HOURS, emp.maxWeeklyHours)) {
        continue
      }

      // Respect availability and turnaround rest strictly
      const hasDisallowedWarning = preview.warnings.some(
        (w) => w.type === "unavailable" || w.type === "short-turnaround",
      )
      if (hasDisallowedWarning) continue

      candidates.push({
        employee: emp,
        projectedWeeklyHours: projectedHours,
        isPrimaryRole: emp.primaryRole === openShift.role,
        hasSoftWarning: preview.warnings.length > 0,
      })
    }

    if (candidates.length === 0) {
      unfilledShiftIds.push(openShift.id)
      continue
    }

    candidates.sort((a, b) => {
      // 1. Avoid overtime-warning (>35h) if a lower-hour candidate exists
      if (a.hasSoftWarning !== b.hasSoftWarning) {
        return a.hasSoftWarning ? 1 : -1
      }
      // 2. Prefer primary role match
      if (a.isPrimaryRole !== b.isPrimaryRole) {
        return a.isPrimaryRole ? -1 : 1
      }
      // 3. Balance weekly hours (fewest projected hours first)
      if (a.projectedWeeklyHours !== b.projectedWeeklyHours) {
        return a.projectedWeeklyHours - b.projectedWeeklyHours
      }
      // 4. Lower hourly rate
      if (a.employee.hourlyRate !== b.employee.hourlyRate) {
        return a.employee.hourlyRate - b.employee.hourlyRate
      }
      // 5. Deterministic tie-breaker
      return a.employee.id.localeCompare(b.employee.id)
    })

    const chosen = candidates[0]
    workingShifts = workingShifts.map((s) =>
      s.id === openShift.id
        ? { ...s, employeeId: chosen.employee.id, status: "draft" }
        : s,
    )

    proposals.push({
      shiftId: openShift.id,
      employeeId: chosen.employee.id,
      employeeName: chosen.employee.name,
      date: openShift.date,
      startTime: openShift.startTime,
      endTime: openShift.endTime,
      role: openShift.role,
      projectedWeeklyHours: chosen.projectedWeeklyHours,
      reason: `${chosen.isPrimaryRole ? "Primary" : "Cross-trained"} ${ROLE_LABELS[openShift.role]} (${chosen.projectedWeeklyHours}h/wk)`,
    })
  }

  return {
    shifts: workingShifts,
    proposals,
    unfilledShiftIds,
  }
}

/**
 * Publishes all draft shifts within `weekStart` (scoped to `locationId` when provided).
 */
export function publishWeekShifts(
  shifts: readonly Shift[],
  weekStart: string,
  locationId: string = "all",
): PublishWeekResult {
  const normalizedWeek = getWeekStart(weekStart)
  const isAllLocations = !locationId || locationId === "all"
  const publishedShiftIds: string[] = []

  const updatedShifts = shifts.map((shift) => {
    if (
      shift.status === "draft" &&
      getWeekStart(shift.date) === normalizedWeek &&
      (isAllLocations || shift.locationId === locationId)
    ) {
      publishedShiftIds.push(shift.id)
      return { ...shift, status: "published" as const }
    }
    return shift
  })

  return {
    shifts: updatedShifts,
    publishedCount: publishedShiftIds.length,
    publishedShiftIds,
  }
}
