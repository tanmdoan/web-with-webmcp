import { z } from "zod"

import {
  computeWeekMetrics,
  detectConflicts,
  formatWeekRange,
  getIsoDayOfWeek,
  getWeekStart,
  previewShiftMove,
  shiftDurationHours,
} from "@/lib/schedule/engine"
import {
  CONFLICT_SEVERITIES,
  CONFLICT_TYPES,
  DAY_LABELS,
  FILTER_STATUSES,
  IsoDateSchema,
  ROLES,
  SHIFT_STATUSES,
  Time24Schema,
  VIEW_DENSITIES,
  type Role,
  type ScheduleConflict,
  type Shift,
} from "@/lib/schedule/types"
import {
  scheduleStore,
  selectFilteredSchedule,
  selectWeekShifts,
  type ScheduleStore,
} from "@/store/scheduleStore"

import {
  ensureModelContext,
  registerBridgeTool,
  type ModelContextTool,
  type ModelContextToolAnnotations,
} from "./modelContext"

export const DOMAIN_TOOL_NAMES = [
  "get_schedule_summary",
  "list_shifts",
  "create_shift",
  "update_shift",
  "move_shift",
  "swap_shifts",
  "delete_shift",
  "set_filters",
  "navigate_week",
  "copy_previous_week",
  "auto_fill_open_shifts",
  "publish_schedule",
  "undo_last_action",
  "list_conflicts",
] as const

export type DomainToolName = (typeof DOMAIN_TOOL_NAMES)[number]

export interface DomainToolValidationIssue {
  path: string
  message: string
}

export interface DomainToolErrorResult {
  ok: false
  code:
    | "VALIDATION_ERROR"
    | "NOT_FOUND"
    | "INVALID_OPERATION"
    | "NOTHING_TO_UNDO"
  error: string
  issues?: DomainToolValidationIssue[]
}

export interface DomainWebMcpTool extends ModelContextTool {
  name: DomainToolName
  inputSchema: Record<string, unknown>
  annotations: ModelContextToolAnnotations
  zodSchema: z.ZodType
  sampleInput: () => Record<string, unknown>
}

export interface RegisterSchedulingToolsOptions {
  store?: ScheduleStore
  signal?: AbortSignal
}

// ---------------------------------------------------------------------------
// Shared Zod Schemas & Helpers
// ---------------------------------------------------------------------------

const RoleEnum = z.enum(ROLES)
const ShiftStatusEnum = z.enum(SHIFT_STATUSES)
const FilterStatusEnum = z.enum(FILTER_STATUSES)
const ViewDensityEnum = z.enum(VIEW_DENSITIES)
const ConflictSeverityEnum = z.enum(CONFLICT_SEVERITIES)
const ConflictTypeEnum = z.enum(CONFLICT_TYPES)

const GetScheduleSummaryInputSchema = z
  .object({
    weekStart: IsoDateSchema.optional(),
    locationId: z.string().min(1).optional(),
  })
  .strict()

const ListShiftsInputSchema = z
  .object({
    weekStart: IsoDateSchema.optional(),
    allWeeks: z.boolean().optional().default(false),
    locationId: z.string().min(1).optional(),
    employeeId: z.string().min(1).optional(),
    employeeName: z.string().min(1).optional(),
    role: RoleEnum.optional(),
    day: z.string().min(1).optional(),
    status: ShiftStatusEnum.optional(),
    openOnly: z.boolean().optional().default(false),
  })
  .strict()

const CreateShiftInputSchema = z
  .object({
    employeeId: z.string().min(1).nullable().optional().default(null),
    locationId: z.string().min(1).optional(),
    date: IsoDateSchema,
    startTime: Time24Schema,
    endTime: Time24Schema,
    role: RoleEnum,
    breakMinutes: z.number().int().min(0).max(180).optional().default(0),
    status: ShiftStatusEnum.optional().default("draft"),
    notes: z.string().max(500).optional().default(""),
  })
  .strict()
  .refine((val) => val.endTime > val.startTime, {
    message: "endTime must be later than startTime",
    path: ["endTime"],
  })

const UpdateShiftInputSchema = z
  .object({
    shiftId: z.string().min(1),
    employeeId: z.string().min(1).nullable().optional(),
    locationId: z.string().min(1).optional(),
    date: IsoDateSchema.optional(),
    startTime: Time24Schema.optional(),
    endTime: Time24Schema.optional(),
    role: RoleEnum.optional(),
    breakMinutes: z.number().int().min(0).max(180).optional(),
    status: ShiftStatusEnum.optional(),
    notes: z.string().max(500).optional(),
  })
  .strict()
  .refine(
    (val) =>
      val.employeeId !== undefined ||
      val.locationId !== undefined ||
      val.date !== undefined ||
      val.startTime !== undefined ||
      val.endTime !== undefined ||
      val.role !== undefined ||
      val.breakMinutes !== undefined ||
      val.status !== undefined ||
      val.notes !== undefined,
    {
      message: "Provide at least one shift field to update",
    },
  )

const MoveShiftInputSchema = z
  .object({
    shiftId: z.string().min(1),
    targetEmployeeId: z.string().min(1).nullable(),
    targetDate: IsoDateSchema,
    startTime: Time24Schema.optional(),
    endTime: Time24Schema.optional(),
    breakMinutes: z.number().int().min(0).max(180).optional(),
    role: RoleEnum.optional(),
    locationId: z.string().min(1).optional(),
    previewOnly: z.boolean().optional().default(false),
  })
  .strict()

const SwapShiftsInputSchema = z
  .object({
    shiftIdA: z.string().min(1),
    shiftIdB: z.string().min(1),
  })
  .strict()
  .refine((val) => val.shiftIdA !== val.shiftIdB, {
    message: "shiftIdA and shiftIdB must refer to two distinct shifts",
    path: ["shiftIdB"],
  })

const DeleteShiftInputSchema = z
  .object({
    shiftId: z.string().min(1),
  })
  .strict()

const SetFiltersInputSchema = z
  .object({
    search: z.string().optional(),
    roles: z.array(RoleEnum).optional(),
    status: FilterStatusEnum.optional(),
    density: ViewDensityEnum.optional(),
    locationId: z.string().min(1).optional(),
    reset: z.boolean().optional().default(false),
  })
  .strict()

const NavigateWeekInputSchema = z
  .object({
    target: z.union([z.enum(["prev", "next", "today"]), IsoDateSchema]),
  })
  .strict()

const CopyPreviousWeekInputSchema = z
  .object({
    targetWeekStart: IsoDateSchema.optional(),
    locationId: z.string().min(1).optional(),
    skipPtoConflicts: z.boolean().optional().default(false),
  })
  .strict()

const AutoFillOpenShiftsInputSchema = z
  .object({
    weekStart: IsoDateSchema.optional(),
    locationId: z.string().min(1).optional(),
  })
  .strict()

const PublishScheduleInputSchema = z
  .object({
    weekStart: IsoDateSchema.optional(),
    locationId: z.string().min(1).optional(),
  })
  .strict()

const UndoLastActionInputSchema = z.object({}).strict()

const ListConflictsInputSchema = z
  .object({
    weekStart: IsoDateSchema.optional(),
    allWeeks: z.boolean().optional().default(false),
    locationId: z.string().min(1).optional(),
    severity: ConflictSeverityEnum.optional(),
    type: ConflictTypeEnum.optional(),
    employeeId: z.string().min(1).optional(),
  })
  .strict()

function validationError(error: z.ZodError): DomainToolErrorResult {
  const issues: DomainToolValidationIssue[] = error.issues.map((issue) => ({
    path: issue.path.join(".") || "(root)",
    message: issue.message,
  }))
  const summary = issues
    .map((issue) =>
      issue.path === "(root)"
        ? issue.message
        : `${issue.path}: ${issue.message}`,
    )
    .join("; ")
  return {
    ok: false,
    code: "VALIDATION_ERROR",
    error: `Invalid arguments: ${summary}`,
    issues,
  }
}

function parseInput<TSchema extends z.ZodType>(
  schema: TSchema,
  rawInput: unknown,
):
  | { success: true; data: z.infer<TSchema> }
  | { success: false; result: DomainToolErrorResult } {
  const parsed = schema.safeParse(rawInput ?? {})
  if (!parsed.success) {
    return { success: false, result: validationError(parsed.error) }
  }
  return { success: true, data: parsed.data }
}

function resolveDayFilter(day: string): { isoDate?: string; dayIndex?: number } | null {
  const trimmed = day.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { isoDate: trimmed }
  }
  const normalized = trimmed.slice(0, 3).toLowerCase()
  const idx = DAY_LABELS.findIndex(
    (label) => label.toLowerCase() === normalized,
  )
  if (idx >= 0) {
    return { dayIndex: idx }
  }
  return null
}

function validateLocationExists(
  store: ScheduleStore,
  locationId: string,
  allowAll: boolean,
): boolean {
  if (allowAll && locationId === "all") return true
  return store.getState().locations.some((loc) => loc.id === locationId)
}

function formatEnrichedShift(
  shift: Shift,
  store: ScheduleStore,
  allConflicts: readonly ScheduleConflict[],
) {
  const state = store.getState()
  const employee =
    shift.employeeId !== null
      ? state.employees.find((e) => e.id === shift.employeeId)
      : undefined
  const location = state.locations.find((l) => l.id === shift.locationId)
  const shiftConflicts = allConflicts.filter((c) =>
    c.shiftIds.includes(shift.id),
  )

  return {
    ...shift,
    dayLabel: DAY_LABELS[getIsoDayOfWeek(shift.date)],
    durationHours: shiftDurationHours(shift),
    employeeName: employee?.name ?? null,
    locationName: location?.name ?? shift.locationId,
    conflictCount: shiftConflicts.length,
    conflictTypes: shiftConflicts.map((c) => c.type),
  }
}

function getConflictsForShift(
  store: ScheduleStore,
  shiftId: string,
): ScheduleConflict[] {
  const state = store.getState()
  return detectConflicts(state.shifts, state.employees, state.timeOff).filter(
    (c) => c.shiftIds.includes(shiftId),
  )
}

// ---------------------------------------------------------------------------
// Tool Builder
// ---------------------------------------------------------------------------

/**
 * Builds the complete suite of 14 Zod-validated domain WebMCP scheduling tools
 * bound directly to the given `ScheduleStore` (defaults to the shared `scheduleStore`).
 */
export function createSchedulingTools(
  store: ScheduleStore = scheduleStore,
): DomainWebMcpTool[] {
  return [
    {
      name: "get_schedule_summary",
      description:
        "Returns a structured summary of the weekly schedule including labor KPIs, budget variance, employee hours/overtime status, open shift counts, conflicts, active filters, and undo/redo history.",
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          weekStart: {
            type: "string",
            description:
              "Optional ISO date (YYYY-MM-DD) inside the target week. Defaults to the currently displayed week.",
          },
          locationId: {
            type: "string",
            description:
              'Optional location ID (e.g. "loc-downtown") or "all". Defaults to the active location.',
          },
        },
      },
      zodSchema: GetScheduleSummaryInputSchema,
      sampleInput: () => ({}),
      execute: (rawInput) => {
        const parsed = parseInput(GetScheduleSummaryInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const state = store.getState()
        const targetWeekStart = parsed.data.weekStart
          ? getWeekStart(parsed.data.weekStart)
          : state.weekStart
        const targetLocationId = parsed.data.locationId ?? state.locationId

        if (!validateLocationExists(store, targetLocationId, true)) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Location "${targetLocationId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        const metrics = computeWeekMetrics(
          state.shifts,
          state.employees,
          state.locations,
          state.timeOff,
          targetWeekStart,
          targetLocationId,
        )

        const employees = state.employees
          .filter(
            (emp) =>
              targetLocationId === "all" ||
              emp.locationIds.includes(targetLocationId),
          )
          .map((emp) => {
            const empMetrics = metrics.byEmployee[emp.id]
            return {
              id: emp.id,
              name: emp.name,
              primaryRole: emp.primaryRole,
              roles: emp.roles,
              hourlyRate: emp.hourlyRate,
              maxWeeklyHours: emp.maxWeeklyHours,
              scheduledHours: empMetrics?.scheduledHours ?? 0,
              overtimeHours: empMetrics?.overtimeHours ?? 0,
              totalCost: empMetrics?.totalCost ?? 0,
              status: empMetrics?.status ?? "normal",
            }
          })

        return {
          ok: true,
          weekStart: targetWeekStart,
          weekRange: formatWeekRange(targetWeekStart),
          locationId: targetLocationId,
          locations: state.locations.map((loc) => ({
            id: loc.id,
            name: loc.name,
            weeklyLaborBudget: loc.weeklyLaborBudget,
          })),
          filters: state.filters,
          metrics: {
            totalScheduledHours: metrics.totalScheduledHours,
            totalOpenHours: metrics.totalOpenHours,
            totalOvertimeHours: metrics.totalOvertimeHours,
            estimatedLaborCost: metrics.estimatedLaborCost,
            weeklyBudget: metrics.weeklyBudget,
            budgetVariance: metrics.budgetVariance,
            budgetUtilizationPct: metrics.budgetUtilizationPct,
            assignedShiftCount: metrics.assignedShiftCount,
            openShiftCount: metrics.openShiftCount,
            draftShiftCount: metrics.draftShiftCount,
            publishedShiftCount: metrics.publishedShiftCount,
            conflictCount: metrics.conflictCount,
            hardConflictCount: metrics.hardConflictCount,
            warningCount: metrics.warningCount,
          },
          byDay: metrics.byDay,
          employees,
          history: {
            canUndo: state.canUndo,
            undoLabel: state.undoLabel,
            canRedo: state.canRedo,
            redoLabel: state.redoLabel,
            lastActionLabel: state.lastActionLabel,
          },
        }
      },
    },

    {
      name: "list_shifts",
      description:
        "Lists shifts filtered by week, location, employee, role, weekday or ISO date, status (draft/published), or openOnly.",
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          weekStart: {
            type: "string",
            description:
              "ISO date (YYYY-MM-DD) within the desired week. Defaults to the active week unless allWeeks is true.",
          },
          allWeeks: {
            type: "boolean",
            description: "If true, returns shifts across all seeded weeks.",
            default: false,
          },
          locationId: {
            type: "string",
            description: 'Location ID or "all". Defaults to active location.',
          },
          employeeId: {
            type: "string",
            description: "Filter by exact employee ID (e.g. emp-devon).",
          },
          employeeName: {
            type: "string",
            description: "Case-insensitive substring match on employee name.",
          },
          role: {
            type: "string",
            enum: [...ROLES],
            description: "Filter by shift role.",
          },
          day: {
            type: "string",
            description:
              'Filter by ISO date (YYYY-MM-DD) or weekday name (e.g. "Mon", "Friday").',
          },
          status: {
            type: "string",
            enum: [...SHIFT_STATUSES],
            description: "Filter by shift publication status.",
          },
          openOnly: {
            type: "boolean",
            description: "If true, only return unassigned open shifts.",
            default: false,
          },
        },
      },
      zodSchema: ListShiftsInputSchema,
      sampleInput: () => ({ openOnly: false }),
      execute: (rawInput) => {
        const parsed = parseInput(ListShiftsInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const state = store.getState()
        const targetWeekStart = parsed.data.weekStart
          ? getWeekStart(parsed.data.weekStart)
          : state.weekStart
        const targetLocationId = parsed.data.locationId ?? state.locationId

        if (!validateLocationExists(store, targetLocationId, true)) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Location "${targetLocationId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        const dayFilter =
          parsed.data.day !== undefined
            ? resolveDayFilter(parsed.data.day)
            : undefined
        if (parsed.data.day !== undefined && dayFilter === null) {
          return {
            ok: false,
            code: "VALIDATION_ERROR",
            error: `Invalid day filter "${parsed.data.day}". Provide YYYY-MM-DD or a weekday like Mon..Sun.`,
            issues: [
              {
                path: "day",
                message: "Expected YYYY-MM-DD or weekday name (Mon..Sun)",
              },
            ],
          } satisfies DomainToolErrorResult
        }

        const nameQuery = parsed.data.employeeName?.trim().toLowerCase()
        const empMap = new Map(state.employees.map((e) => [e.id, e]))
        const allConflicts = detectConflicts(
          state.shifts,
          state.employees,
          state.timeOff,
        )

        const matching = state.shifts.filter((shift) => {
          if (
            !parsed.data.allWeeks &&
            getWeekStart(shift.date) !== targetWeekStart
          ) {
            return false
          }
          if (
            targetLocationId !== "all" &&
            shift.locationId !== targetLocationId
          ) {
            return false
          }
          if (parsed.data.openOnly && shift.employeeId !== null) {
            return false
          }
          if (
            parsed.data.employeeId &&
            shift.employeeId !== parsed.data.employeeId
          ) {
            return false
          }
          if (nameQuery) {
            if (shift.employeeId === null) return false
            const emp = empMap.get(shift.employeeId)
            if (!emp || !emp.name.toLowerCase().includes(nameQuery)) {
              return false
            }
          }
          if (parsed.data.role && shift.role !== parsed.data.role) {
            return false
          }
          if (parsed.data.status && shift.status !== parsed.data.status) {
            return false
          }
          if (dayFilter?.isoDate && shift.date !== dayFilter.isoDate) {
            return false
          }
          if (
            dayFilter?.dayIndex !== undefined &&
            getIsoDayOfWeek(shift.date) !== dayFilter.dayIndex
          ) {
            return false
          }
          return true
        })

        const sorted = [...matching].sort((a, b) =>
          a.date !== b.date
            ? a.date.localeCompare(b.date)
            : a.startTime.localeCompare(b.startTime),
        )

        return {
          ok: true,
          weekStart: parsed.data.allWeeks ? null : targetWeekStart,
          locationId: targetLocationId,
          totalCount: sorted.length,
          shifts: sorted.map((s) => formatEnrichedShift(s, store, allConflicts)),
        }
      },
    },

    {
      name: "create_shift",
      description:
        "Creates a new assigned or open shift in the schedule store and reports any resulting conflicts.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "startTime", "endTime", "role"],
        properties: {
          employeeId: {
            type: ["string", "null"],
            description:
              "Employee ID to assign, or null/omitted to create an open shift.",
          },
          locationId: {
            type: "string",
            description:
              "Location ID (defaults to active location or employee primary location).",
          },
          date: {
            type: "string",
            description: "Shift date in YYYY-MM-DD format.",
          },
          startTime: {
            type: "string",
            description: "24-hour start time in HH:MM format (e.g. 08:00).",
          },
          endTime: {
            type: "string",
            description:
              "24-hour end time in HH:MM format (must be after startTime).",
          },
          role: {
            type: "string",
            enum: [...ROLES],
            description: "Role for the shift.",
          },
          breakMinutes: {
            type: "integer",
            minimum: 0,
            maximum: 180,
            default: 0,
            description: "Unpaid break duration in minutes (0-180).",
          },
          status: {
            type: "string",
            enum: [...SHIFT_STATUSES],
            default: "draft",
            description: "Initial status (draft or published).",
          },
          notes: {
            type: "string",
            default: "",
            description: "Optional manager notes for the shift.",
          },
        },
      },
      zodSchema: CreateShiftInputSchema,
      sampleInput: () => {
        const state = store.getState()
        const loc =
          state.locationId !== "all"
            ? state.locationId
            : (state.locations[0]?.id ?? "loc-downtown")
        return {
          employeeId: null,
          locationId: loc,
          date: state.weekStart,
          startTime: "09:00",
          endTime: "15:00",
          role: "barista",
          breakMinutes: 30,
          status: "draft",
          notes: "Created via WebMCP Inspector",
        }
      },
      execute: (rawInput) => {
        const parsed = parseInput(CreateShiftInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const state = store.getState()
        const emp =
          parsed.data.employeeId !== null
            ? state.employees.find((e) => e.id === parsed.data.employeeId)
            : undefined

        if (parsed.data.employeeId !== null && !emp) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Employee "${parsed.data.employeeId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        const resolvedLocationId =
          parsed.data.locationId ??
          (state.locationId !== "all"
            ? state.locationId
            : (emp?.primaryLocationId ?? state.locations[0]?.id ?? ""))

        if (!validateLocationExists(store, resolvedLocationId, false)) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Location "${resolvedLocationId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        const created = store.createShift({
          employeeId: parsed.data.employeeId,
          locationId: resolvedLocationId,
          date: parsed.data.date,
          startTime: parsed.data.startTime,
          endTime: parsed.data.endTime,
          role: parsed.data.role,
          breakMinutes: parsed.data.breakMinutes,
          status: parsed.data.status,
          notes: parsed.data.notes,
        })

        const conflicts = getConflictsForShift(store, created.id)
        return {
          ok: true,
          shift: created,
          conflicts,
          hasHardConflicts: conflicts.some((c) => c.severity === "error"),
        }
      },
    },

    {
      name: "update_shift",
      description:
        "Updates fields of an existing shift (times, break, role, assignee, location, date, status, or notes).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["shiftId"],
        properties: {
          shiftId: {
            type: "string",
            description: "ID of the shift to update.",
          },
          employeeId: {
            type: ["string", "null"],
            description: "New employee ID, or null to unassign to Open Shifts.",
          },
          locationId: { type: "string" },
          date: { type: "string", description: "YYYY-MM-DD" },
          startTime: { type: "string", description: "HH:MM (24-hour)" },
          endTime: { type: "string", description: "HH:MM (24-hour)" },
          role: { type: "string", enum: [...ROLES] },
          breakMinutes: { type: "integer", minimum: 0, maximum: 180 },
          status: { type: "string", enum: [...SHIFT_STATUSES] },
          notes: { type: "string" },
        },
      },
      zodSchema: UpdateShiftInputSchema,
      sampleInput: () => {
        const firstShift = selectWeekShifts(store.getState())[0]
        return {
          shiftId: firstShift?.id ?? "shift-id",
          notes: "Updated via WebMCP Inspector",
        }
      },
      execute: (rawInput) => {
        const parsed = parseInput(UpdateShiftInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const state = store.getState()
        const existing = state.shifts.find((s) => s.id === parsed.data.shiftId)
        if (!existing) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Shift "${parsed.data.shiftId}" was not found.`,
          } satisfies DomainToolErrorResult
        }

        if (
          parsed.data.employeeId !== undefined &&
          parsed.data.employeeId !== null &&
          !state.employees.some((e) => e.id === parsed.data.employeeId)
        ) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Employee "${parsed.data.employeeId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        if (
          parsed.data.locationId !== undefined &&
          !validateLocationExists(store, parsed.data.locationId, false)
        ) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Location "${parsed.data.locationId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        const effectiveStart = parsed.data.startTime ?? existing.startTime
        const effectiveEnd = parsed.data.endTime ?? existing.endTime
        if (effectiveEnd <= effectiveStart) {
          return {
            ok: false,
            code: "VALIDATION_ERROR",
            error: `Invalid time range: endTime (${effectiveEnd}) must be later than startTime (${effectiveStart}).`,
            issues: [
              {
                path: "endTime",
                message: "endTime must be later than startTime",
              },
            ],
          } satisfies DomainToolErrorResult
        }

        const { shiftId, ...patch } = parsed.data
        const updated = store.updateShift(shiftId, patch)
        if (!updated) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Shift "${shiftId}" was not found.`,
          } satisfies DomainToolErrorResult
        }

        const conflicts = getConflictsForShift(store, updated.id)
        return {
          ok: true,
          shift: updated,
          conflicts,
          hasHardConflicts: conflicts.some((c) => c.severity === "error"),
        }
      },
    },

    {
      name: "move_shift",
      description:
        "Moves a shift to another employee (or null for Open Shifts) and/or date, with optional conflict previewOnly mode.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["shiftId", "targetEmployeeId", "targetDate"],
        properties: {
          shiftId: { type: "string", description: "Shift ID to move." },
          targetEmployeeId: {
            type: ["string", "null"],
            description: "Target employee ID, or null to unassign to Open Shifts.",
          },
          targetDate: {
            type: "string",
            description: "Destination date in YYYY-MM-DD format.",
          },
          startTime: { type: "string", description: "Optional new HH:MM start." },
          endTime: { type: "string", description: "Optional new HH:MM end." },
          breakMinutes: { type: "integer", minimum: 0, maximum: 180 },
          role: { type: "string", enum: [...ROLES] },
          locationId: { type: "string" },
          previewOnly: {
            type: "boolean",
            default: false,
            description:
              "When true, evaluates conflicts without mutating the schedule.",
          },
        },
      },
      zodSchema: MoveShiftInputSchema,
      sampleInput: () => {
        const state = store.getState()
        const firstShift = selectWeekShifts(state)[0]
        return {
          shiftId: firstShift?.id ?? "shift-id",
          targetEmployeeId: firstShift?.employeeId ?? null,
          targetDate: firstShift?.date ?? state.weekStart,
          previewOnly: true,
        }
      },
      execute: (rawInput) => {
        const parsed = parseInput(MoveShiftInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const state = store.getState()
        const existing = state.shifts.find((s) => s.id === parsed.data.shiftId)
        if (!existing) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Shift "${parsed.data.shiftId}" was not found.`,
          } satisfies DomainToolErrorResult
        }

        if (
          parsed.data.targetEmployeeId !== null &&
          !state.employees.some((e) => e.id === parsed.data.targetEmployeeId)
        ) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Employee "${parsed.data.targetEmployeeId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        if (
          parsed.data.locationId !== undefined &&
          !validateLocationExists(store, parsed.data.locationId, false)
        ) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Location "${parsed.data.locationId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        const effectiveStart = parsed.data.startTime ?? existing.startTime
        const effectiveEnd = parsed.data.endTime ?? existing.endTime
        if (effectiveEnd <= effectiveStart) {
          return {
            ok: false,
            code: "VALIDATION_ERROR",
            error: `Invalid time range: endTime (${effectiveEnd}) must be later than startTime (${effectiveStart}).`,
            issues: [
              {
                path: "endTime",
                message: "endTime must be later than startTime",
              },
            ],
          } satisfies DomainToolErrorResult
        }

        const overrides = {
          ...(parsed.data.startTime !== undefined
            ? { startTime: parsed.data.startTime }
            : {}),
          ...(parsed.data.endTime !== undefined
            ? { endTime: parsed.data.endTime }
            : {}),
          ...(parsed.data.breakMinutes !== undefined
            ? { breakMinutes: parsed.data.breakMinutes }
            : {}),
          ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
          ...(parsed.data.locationId !== undefined
            ? { locationId: parsed.data.locationId }
            : {}),
        }

        const preview = previewShiftMove(
          state.shifts,
          state.employees,
          state.timeOff,
          parsed.data.shiftId,
          parsed.data.targetEmployeeId,
          parsed.data.targetDate,
          overrides,
        )

        if (parsed.data.previewOnly) {
          return {
            ok: true,
            previewOnly: true,
            preview,
          }
        }

        const moved = store.moveShift(
          parsed.data.shiftId,
          parsed.data.targetEmployeeId,
          parsed.data.targetDate,
          overrides,
        )

        if (!moved) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Shift "${parsed.data.shiftId}" was not found.`,
          } satisfies DomainToolErrorResult
        }

        return {
          ok: true,
          previewOnly: false,
          shift: moved,
          preview,
          conflicts: getConflictsForShift(store, moved.id),
        }
      },
    },

    {
      name: "swap_shifts",
      description:
        "Swaps assignees between two shifts (or swaps dates if both shifts have the same assignee).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["shiftIdA", "shiftIdB"],
        properties: {
          shiftIdA: { type: "string", description: "First shift ID." },
          shiftIdB: { type: "string", description: "Second shift ID." },
        },
      },
      zodSchema: SwapShiftsInputSchema,
      sampleInput: () => {
        const shifts = selectWeekShifts(store.getState())
        return {
          shiftIdA: shifts[0]?.id ?? "shift-a",
          shiftIdB: shifts[1]?.id ?? "shift-b",
        }
      },
      execute: (rawInput) => {
        const parsed = parseInput(SwapShiftsInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const state = store.getState()
        if (!state.shifts.some((s) => s.id === parsed.data.shiftIdA)) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Shift "${parsed.data.shiftIdA}" was not found.`,
          } satisfies DomainToolErrorResult
        }
        if (!state.shifts.some((s) => s.id === parsed.data.shiftIdB)) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Shift "${parsed.data.shiftIdB}" was not found.`,
          } satisfies DomainToolErrorResult
        }

        const swapped = store.swapShifts(
          parsed.data.shiftIdA,
          parsed.data.shiftIdB,
        )
        if (!swapped) {
          return {
            ok: false,
            code: "INVALID_OPERATION",
            error: "Unable to swap the specified shifts.",
          } satisfies DomainToolErrorResult
        }

        const nextState = store.getState()
        const conflicts = detectConflicts(
          nextState.shifts,
          nextState.employees,
          nextState.timeOff,
        ).filter(
          (c) =>
            c.shiftIds.includes(swapped.shiftA.id) ||
            c.shiftIds.includes(swapped.shiftB.id),
        )

        return {
          ok: true,
          shiftA: swapped.shiftA,
          shiftB: swapped.shiftB,
          conflicts,
        }
      },
    },

    {
      name: "delete_shift",
      description:
        "Deletes a shift from the schedule (reversible via undo_last_action).",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        consequentialHint: true,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["shiftId"],
        properties: {
          shiftId: {
            type: "string",
            description: "ID of the shift to delete.",
          },
        },
      },
      zodSchema: DeleteShiftInputSchema,
      sampleInput: () => {
        const firstShift = selectWeekShifts(store.getState())[0]
        return {
          shiftId: firstShift?.id ?? "shift-id",
        }
      },
      execute: (rawInput) => {
        const parsed = parseInput(DeleteShiftInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const existing = store
          .getState()
          .shifts.find((s) => s.id === parsed.data.shiftId)
        if (!existing) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Shift "${parsed.data.shiftId}" was not found.`,
          } satisfies DomainToolErrorResult
        }

        const deleted = store.deleteShift(parsed.data.shiftId)
        if (!deleted) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Shift "${parsed.data.shiftId}" could not be deleted.`,
          } satisfies DomainToolErrorResult
        }

        return {
          ok: true,
          deletedShiftId: existing.id,
          deletedShift: existing,
          canUndo: store.getState().canUndo,
        }
      },
    },

    {
      name: "set_filters",
      description:
        "Updates schedule workspace filters (search query, roles, status, density, location) or resets them to defaults.",
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          search: {
            type: "string",
            description: "Employee name/email/role search substring.",
          },
          roles: {
            type: "array",
            items: { type: "string", enum: [...ROLES] },
            description: "Array of roles to show (empty array shows all roles).",
          },
          status: {
            type: "string",
            enum: [...FILTER_STATUSES],
            description:
              "Shift status filter: all, published, draft, conflicts, or open.",
          },
          density: {
            type: "string",
            enum: [...VIEW_DENSITIES],
            description: "Grid visual density: comfortable or compact.",
          },
          locationId: {
            type: "string",
            description: 'Optional location ID or "all".',
          },
          reset: {
            type: "boolean",
            default: false,
            description:
              "If true, resets filters to defaults before applying any provided fields.",
          },
        },
      },
      zodSchema: SetFiltersInputSchema,
      sampleInput: () => ({
        status: "conflicts",
      }),
      execute: (rawInput) => {
        const parsed = parseInput(SetFiltersInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        if (
          parsed.data.locationId !== undefined &&
          !validateLocationExists(store, parsed.data.locationId, true)
        ) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Location "${parsed.data.locationId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        if (parsed.data.reset) {
          store.resetFilters()
        }

        const patch: {
          search?: string
          roles?: Role[]
          status?: (typeof FILTER_STATUSES)[number]
          density?: (typeof VIEW_DENSITIES)[number]
        } = {}
        if (parsed.data.search !== undefined) patch.search = parsed.data.search
        if (parsed.data.roles !== undefined) patch.roles = parsed.data.roles
        if (parsed.data.status !== undefined) patch.status = parsed.data.status
        if (parsed.data.density !== undefined)
          patch.density = parsed.data.density

        if (Object.keys(patch).length > 0) {
          store.setFilters(patch)
        }

        if (parsed.data.locationId !== undefined) {
          store.setLocationId(parsed.data.locationId)
        }

        const nextState = store.getState()
        const filtered = selectFilteredSchedule(nextState)

        return {
          ok: true,
          filters: nextState.filters,
          locationId: nextState.locationId,
          matchingShiftCount: filtered.shifts.length,
          matchingEmployeeCount: filtered.employees.length,
          openShiftCount: filtered.openShifts.length,
        }
      },
    },

    {
      name: "navigate_week",
      description:
        'Navigates the active schedule week to "prev", "next", "today", or a specific ISO date (YYYY-MM-DD).',
      annotations: {
        readOnlyHint: false,
        idempotentHint: false,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["target"],
        properties: {
          target: {
            type: "string",
            description:
              'Navigation target: "prev", "next", "today", or an ISO date (YYYY-MM-DD).',
          },
        },
      },
      zodSchema: NavigateWeekInputSchema,
      sampleInput: () => ({ target: "next" }),
      execute: (rawInput) => {
        const parsed = parseInput(NavigateWeekInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const { target } = parsed.data
        if (target === "prev" || target === "next" || target === "today") {
          store.navigateWeek(target)
        } else {
          store.setWeekStart(target)
        }

        const nextState = store.getState()
        const weekShifts = selectWeekShifts(nextState)
        const openShiftCount = weekShifts.filter(
          (s) => s.employeeId === null,
        ).length

        return {
          ok: true,
          weekStart: nextState.weekStart,
          weekRange: formatWeekRange(nextState.weekStart),
          shiftCount: weekShifts.length,
          openShiftCount,
        }
      },
    },

    {
      name: "copy_previous_week",
      description:
        "Copies shifts from the previous week into the target week as draft shifts, skipping duplicates and optionally skipping PTO conflicts.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          targetWeekStart: {
            type: "string",
            description:
              "ISO date (YYYY-MM-DD) of the target week. Defaults to active week.",
          },
          locationId: {
            type: "string",
            description: 'Location ID or "all". Defaults to active location.',
          },
          skipPtoConflicts: {
            type: "boolean",
            default: false,
            description:
              "When true, skips copying shifts that collide with approved PTO.",
          },
        },
      },
      zodSchema: CopyPreviousWeekInputSchema,
      sampleInput: () => ({ skipPtoConflicts: true }),
      execute: (rawInput) => {
        const parsed = parseInput(CopyPreviousWeekInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const state = store.getState()
        const targetWeekStart = parsed.data.targetWeekStart
          ? getWeekStart(parsed.data.targetWeekStart)
          : state.weekStart
        const targetLocationId = parsed.data.locationId ?? state.locationId

        if (!validateLocationExists(store, targetLocationId, true)) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Location "${targetLocationId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        const result = store.copyPreviousWeek({
          targetWeekStart,
          locationId: targetLocationId,
          skipPtoConflicts: parsed.data.skipPtoConflicts,
        })

        return {
          ok: true,
          targetWeekStart,
          locationId: targetLocationId,
          copiedCount: result.copiedShifts.length,
          skippedPtoCount: result.skippedPtoShifts.length,
          skippedDuplicateCount: result.skippedDuplicateShifts.length,
          copiedShiftIds: result.copiedShifts.map((s) => s.id),
        }
      },
    },

    {
      name: "auto_fill_open_shifts",
      description:
        "Automatically assigns open shifts for the active (or specified) week to eligible employees respecting role, location, availability, PTO, turnaround rest, and overtime limits.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          weekStart: {
            type: "string",
            description: "Optional ISO date (YYYY-MM-DD). Defaults to active week.",
          },
          locationId: {
            type: "string",
            description: 'Optional location ID or "all". Defaults to active location.',
          },
        },
      },
      zodSchema: AutoFillOpenShiftsInputSchema,
      sampleInput: () => ({}),
      execute: (rawInput) => {
        const parsed = parseInput(AutoFillOpenShiftsInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const state = store.getState()
        const targetWeekStart = parsed.data.weekStart
          ? getWeekStart(parsed.data.weekStart)
          : state.weekStart
        const targetLocationId = parsed.data.locationId ?? state.locationId

        if (!validateLocationExists(store, targetLocationId, true)) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Location "${targetLocationId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        const result = store.autoFillOpenShifts({
          weekStart: targetWeekStart,
          locationId: targetLocationId,
        })

        return {
          ok: true,
          weekStart: targetWeekStart,
          locationId: targetLocationId,
          assignedCount: result.proposals.length,
          unfilledCount: result.unfilledShiftIds.length,
          proposals: result.proposals,
          unfilledShiftIds: result.unfilledShiftIds,
        }
      },
    },

    {
      name: "publish_schedule",
      description:
        "Publishes all draft shifts for the active (or specified) week and location, making them live to staff.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        consequentialHint: true,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          weekStart: {
            type: "string",
            description: "Optional ISO date (YYYY-MM-DD). Defaults to active week.",
          },
          locationId: {
            type: "string",
            description: 'Optional location ID or "all". Defaults to active location.',
          },
        },
      },
      zodSchema: PublishScheduleInputSchema,
      sampleInput: () => ({}),
      execute: (rawInput) => {
        const parsed = parseInput(PublishScheduleInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const state = store.getState()
        const targetWeekStart = parsed.data.weekStart
          ? getWeekStart(parsed.data.weekStart)
          : state.weekStart
        const targetLocationId = parsed.data.locationId ?? state.locationId

        if (!validateLocationExists(store, targetLocationId, true)) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Location "${targetLocationId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        const result = store.publishWeek({
          weekStart: targetWeekStart,
          locationId: targetLocationId,
        })

        const nextState = store.getState()
        const metrics = computeWeekMetrics(
          nextState.shifts,
          nextState.employees,
          nextState.locations,
          nextState.timeOff,
          targetWeekStart,
          targetLocationId,
        )

        return {
          ok: true,
          weekStart: targetWeekStart,
          locationId: targetLocationId,
          publishedCount: result.publishedCount,
          publishedShiftIds: result.publishedShiftIds,
          remainingHardConflicts: metrics.hardConflictCount,
          remainingWarnings: metrics.warningCount,
        }
      },
    },

    {
      name: "undo_last_action",
      description:
        "Reverts the most recent shift mutation on the schedule store undo stack.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      zodSchema: UndoLastActionInputSchema,
      sampleInput: () => ({}),
      execute: (rawInput) => {
        const parsed = parseInput(UndoLastActionInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const result = store.undo()
        const nextState = store.getState()

        if (!result.ok) {
          return {
            ok: false,
            code: "NOTHING_TO_UNDO",
            error: "No schedule actions available to undo.",
          } satisfies DomainToolErrorResult
        }

        return {
          ok: true,
          undoneAction: result.label,
          canUndo: nextState.canUndo,
          undoLabel: nextState.undoLabel,
          canRedo: nextState.canRedo,
          redoLabel: nextState.redoLabel,
        }
      },
    },

    {
      name: "list_conflicts",
      description:
        "Lists scheduling conflicts (overlaps, approved PTO collisions, >40h overtime, >35h overtime warnings, <10h short turnarounds, availability mismatches) for the active or specified week.",
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        destructiveHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          weekStart: {
            type: "string",
            description:
              "Optional ISO date (YYYY-MM-DD). Defaults to active week unless allWeeks is true.",
          },
          allWeeks: {
            type: "boolean",
            default: false,
            description: "If true, lists conflicts across all weeks.",
          },
          locationId: {
            type: "string",
            description: 'Optional location ID or "all". Defaults to active location.',
          },
          severity: {
            type: "string",
            enum: [...CONFLICT_SEVERITIES],
            description: 'Filter by severity: "error" or "warning".',
          },
          type: {
            type: "string",
            enum: [...CONFLICT_TYPES],
            description: "Filter by specific conflict type.",
          },
          employeeId: {
            type: "string",
            description: "Filter by employee ID.",
          },
        },
      },
      zodSchema: ListConflictsInputSchema,
      sampleInput: () => ({}),
      execute: (rawInput) => {
        const parsed = parseInput(ListConflictsInputSchema, rawInput)
        if (!parsed.success) return parsed.result

        const state = store.getState()
        const targetWeekStart = parsed.data.weekStart
          ? getWeekStart(parsed.data.weekStart)
          : state.weekStart
        const targetLocationId = parsed.data.locationId ?? state.locationId

        if (!validateLocationExists(store, targetLocationId, true)) {
          return {
            ok: false,
            code: "NOT_FOUND",
            error: `Location "${targetLocationId}" does not exist.`,
          } satisfies DomainToolErrorResult
        }

        const empMap = new Map(state.employees.map((e) => [e.id, e]))
        const scopedShiftIds =
          targetLocationId === "all"
            ? null
            : new Set(
                state.shifts
                  .filter((s) => s.locationId === targetLocationId)
                  .map((s) => s.id),
              )

        const allConflicts = detectConflicts(
          state.shifts,
          state.employees,
          state.timeOff,
        )

        const filtered = allConflicts.filter((conflict) => {
          if (!parsed.data.allWeeks && conflict.weekStart !== targetWeekStart) {
            return false
          }
          if (
            scopedShiftIds &&
            !conflict.shiftIds.some((id) => scopedShiftIds.has(id))
          ) {
            return false
          }
          if (
            parsed.data.severity &&
            conflict.severity !== parsed.data.severity
          ) {
            return false
          }
          if (parsed.data.type && conflict.type !== parsed.data.type) {
            return false
          }
          if (
            parsed.data.employeeId &&
            conflict.employeeId !== parsed.data.employeeId
          ) {
            return false
          }
          return true
        })

        const hardConflictCount = filtered.filter(
          (c) => c.severity === "error",
        ).length
        const warningCount = filtered.filter(
          (c) => c.severity === "warning",
        ).length

        return {
          ok: true,
          weekStart: parsed.data.allWeeks ? null : targetWeekStart,
          locationId: targetLocationId,
          totalCount: filtered.length,
          hardConflictCount,
          warningCount,
          conflicts: filtered.map((conflict) => ({
            ...conflict,
            employeeName:
              empMap.get(conflict.employeeId)?.name ?? conflict.employeeId,
          })),
        }
      },
    },
  ]
}

/**
 * Registers all 14 domain scheduling tools onto `document.modelContext`
 * (bootstrapping the WebMCP polyfill when native support is absent).
 * Returns a cleanup function that unregisters all registered domain tools.
 */
export function registerSchedulingTools(
  options: RegisterSchedulingToolsOptions = {},
): () => void {
  ensureModelContext()
  const tools = createSchedulingTools(options.store ?? scheduleStore)
  const controller = new AbortController()

  const externalSignal = options.signal
  const onExternalAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort()
      return () => {}
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true })
  }

  for (const tool of tools) {
    registerBridgeTool(tool, {
      signal: controller.signal,
      source: "domain",
    }).catch((error: unknown) => {
      if (
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "NotAllowedError")
      ) {
        return
      }
      // Swallow unexpected registration errors cleanly in non-native environments
    })
  }

  return () => {
    externalSignal?.removeEventListener("abort", onExternalAbort)
    controller.abort()
  }
}
