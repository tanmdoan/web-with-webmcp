import { z } from "zod"

export const ROLES = ["barista", "kitchen", "frontdesk", "manager"] as const
export const RoleSchema = z.enum(ROLES)
export type Role = z.infer<typeof RoleSchema>

export const ROLE_LABELS: Record<Role, string> = {
  barista: "Barista",
  kitchen: "Kitchen",
  frontdesk: "Front Desk",
  manager: "Manager",
}

export const SHIFT_STATUSES = ["draft", "published"] as const
export const ShiftStatusSchema = z.enum(SHIFT_STATUSES)
export type ShiftStatus = z.infer<typeof ShiftStatusSchema>

export const TIME_OFF_STATUSES = ["pending", "approved", "denied"] as const
export const TimeOffStatusSchema = z.enum(TIME_OFF_STATUSES)
export type TimeOffStatus = z.infer<typeof TimeOffStatusSchema>

export const TIME_OFF_TYPES = ["pto", "sick", "unpaid"] as const
export const TimeOffTypeSchema = z.enum(TIME_OFF_TYPES)
export type TimeOffType = z.infer<typeof TimeOffTypeSchema>

export const CONFLICT_TYPES = [
  "overlap",
  "pto",
  "overtime",
  "overtime-warning",
  "short-turnaround",
  "unavailable",
] as const
export const ConflictTypeSchema = z.enum(CONFLICT_TYPES)
export type ConflictType = z.infer<typeof ConflictTypeSchema>

export const CONFLICT_SEVERITIES = ["error", "warning"] as const
export const ConflictSeveritySchema = z.enum(CONFLICT_SEVERITIES)
export type ConflictSeverity = z.infer<typeof ConflictSeveritySchema>

export const FILTER_STATUSES = [
  "all",
  "published",
  "draft",
  "conflicts",
  "open",
] as const
export const FilterStatusSchema = z.enum(FILTER_STATUSES)
export type FilterStatus = z.infer<typeof FilterStatusSchema>

export const VIEW_DENSITIES = ["comfortable", "compact"] as const
export const ViewDensitySchema = z.enum(VIEW_DENSITIES)
export type ViewDensity = z.infer<typeof ViewDensitySchema>

export const DAY_LABELS = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const

export const BREAK_MINUTE_OPTIONS = [0, 15, 30, 45, 60] as const

export const OVERTIME_THRESHOLD_HOURS = 40
export const OVERTIME_WARNING_HOURS = 35
export const OVERTIME_MULTIPLIER = 1.5
export const MIN_TURNAROUND_HOURS = 10

export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/
export const TIME_24_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/

export const IsoDateSchema = z
  .string()
  .regex(ISO_DATE_REGEX, "Expected ISO date in YYYY-MM-DD format")

export const Time24Schema = z
  .string()
  .regex(TIME_24_REGEX, "Expected 24-hour time in HH:MM format")

/**
 * ISO day of week: 0 = Monday .. 6 = Sunday.
 */
export const IsoDayOfWeekSchema = z.number().int().min(0).max(6)
export type IsoDayOfWeek = z.infer<typeof IsoDayOfWeekSchema>

export const AvailabilityWindowSchema = z
  .object({
    dayOfWeek: IsoDayOfWeekSchema,
    startTime: Time24Schema,
    endTime: Time24Schema,
  })
  .refine((w) => w.endTime > w.startTime, {
    message: "Availability endTime must be after startTime",
    path: ["endTime"],
  })
export type AvailabilityWindow = z.infer<typeof AvailabilityWindowSchema>

export const LocationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  address: z.string().min(1),
  timezone: z.string().min(1),
  weeklyLaborBudget: z.number().positive(),
  openTime: Time24Schema,
  closeTime: Time24Schema,
})
export type Location = z.infer<typeof LocationSchema>

export const EmployeeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  initials: z.string().min(1).max(3),
  email: z.string().email(),
  locationIds: z.array(z.string().min(1)).min(1),
  primaryLocationId: z.string().min(1),
  primaryRole: RoleSchema,
  roles: z.array(RoleSchema).min(1),
  hourlyRate: z.number().positive(),
  maxWeeklyHours: z.number().positive().default(40),
  availability: z.array(AvailabilityWindowSchema),
})
export type Employee = z.infer<typeof EmployeeSchema>

export const ShiftBaseSchema = z.object({
  id: z.string().min(1),
  locationId: z.string().min(1),
  employeeId: z.string().min(1).nullable(),
  date: IsoDateSchema,
  startTime: Time24Schema,
  endTime: Time24Schema,
  role: RoleSchema,
  status: ShiftStatusSchema,
  breakMinutes: z.number().int().min(0).max(180).default(0),
  notes: z.string().default(""),
})

export const ShiftSchema = ShiftBaseSchema.refine(
  (s) => s.endTime > s.startTime,
  {
    message: "Shift endTime must be after startTime",
    path: ["endTime"],
  },
)
export type Shift = z.infer<typeof ShiftSchema>

export const CreateShiftInputSchema = ShiftBaseSchema.omit({ id: true })
  .extend({
    status: ShiftStatusSchema.optional().default("draft"),
    breakMinutes: z.number().int().min(0).max(180).optional().default(0),
    notes: z.string().optional().default(""),
  })
  .refine((s) => s.endTime > s.startTime, {
    message: "Shift endTime must be after startTime",
    path: ["endTime"],
  })
export type CreateShiftInput = z.input<typeof CreateShiftInputSchema>

export const UpdateShiftInputSchema = ShiftBaseSchema.omit({ id: true })
  .partial()
  .refine(
    (s) =>
      s.startTime === undefined ||
      s.endTime === undefined ||
      s.endTime > s.startTime,
    {
      message: "Shift endTime must be after startTime",
      path: ["endTime"],
    },
  )
export type UpdateShiftInput = z.infer<typeof UpdateShiftInputSchema>

export const TimeOffRequestSchema = z
  .object({
    id: z.string().min(1),
    employeeId: z.string().min(1),
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    status: TimeOffStatusSchema,
    reason: z.string(),
    type: TimeOffTypeSchema.default("pto"),
  })
  .refine((r) => r.endDate >= r.startDate, {
    message: "TimeOffRequest endDate must be on or after startDate",
    path: ["endDate"],
  })
export type TimeOffRequest = z.infer<typeof TimeOffRequestSchema>

export const ScheduleConflictSchema = z.object({
  id: z.string().min(1),
  type: ConflictTypeSchema,
  severity: ConflictSeveritySchema,
  employeeId: z.string().min(1),
  shiftIds: z.array(z.string().min(1)).min(1),
  date: IsoDateSchema,
  weekStart: IsoDateSchema,
  message: z.string().min(1),
  details: z.string().optional(),
})
export type ScheduleConflict = z.infer<typeof ScheduleConflictSchema>

export const ScheduleFiltersSchema = z.object({
  search: z.string().default(""),
  roles: z.array(RoleSchema).default([]),
  status: FilterStatusSchema.default("all"),
  density: ViewDensitySchema.default("comfortable"),
})
export type ScheduleFilters = z.infer<typeof ScheduleFiltersSchema>

export const DEFAULT_SCHEDULE_FILTERS: ScheduleFilters = {
  search: "",
  roles: [],
  status: "all",
  density: "comfortable",
}

export const EmployeeWeekMetricsSchema = z.object({
  employeeId: z.string().min(1),
  shiftCount: z.number().int().nonnegative(),
  scheduledHours: z.number().nonnegative(),
  regularHours: z.number().nonnegative(),
  overtimeHours: z.number().nonnegative(),
  regularCost: z.number().nonnegative(),
  overtimeCost: z.number().nonnegative(),
  totalCost: z.number().nonnegative(),
  utilizationPct: z.number().nonnegative(),
  status: z.enum(["normal", "warning", "overtime"]),
})
export type EmployeeWeekMetrics = z.infer<typeof EmployeeWeekMetricsSchema>

export const DayMetricsSchema = z.object({
  date: IsoDateSchema,
  dayOfWeek: IsoDayOfWeekSchema,
  headcount: z.number().int().nonnegative(),
  shiftCount: z.number().int().nonnegative(),
  openShiftCount: z.number().int().nonnegative(),
  totalHours: z.number().nonnegative(),
  openHours: z.number().nonnegative(),
  laborCost: z.number().nonnegative(),
})
export type DayMetrics = z.infer<typeof DayMetricsSchema>

export const WeekMetricsSchema = z.object({
  weekStart: IsoDateSchema,
  locationId: z.string().min(1),
  totalScheduledHours: z.number().nonnegative(),
  totalOpenHours: z.number().nonnegative(),
  totalOvertimeHours: z.number().nonnegative(),
  estimatedLaborCost: z.number().nonnegative(),
  weeklyBudget: z.number().nonnegative(),
  budgetVariance: z.number(),
  budgetUtilizationPct: z.number().nonnegative(),
  assignedShiftCount: z.number().int().nonnegative(),
  openShiftCount: z.number().int().nonnegative(),
  draftShiftCount: z.number().int().nonnegative(),
  publishedShiftCount: z.number().int().nonnegative(),
  conflictCount: z.number().int().nonnegative(),
  hardConflictCount: z.number().int().nonnegative(),
  warningCount: z.number().int().nonnegative(),
  byEmployee: z.record(z.string(), EmployeeWeekMetricsSchema),
  byDay: z.record(z.string(), DayMetricsSchema),
})
export type WeekMetrics = z.infer<typeof WeekMetricsSchema>

export interface ShiftMoveOverrides {
  startTime?: string
  endTime?: string
  breakMinutes?: number
  role?: Role
  locationId?: string
}

export interface ShiftMovePreview {
  valid: boolean
  conflicts: ScheduleConflict[]
  hardConflicts: ScheduleConflict[]
  warnings: ScheduleConflict[]
  projectedWeeklyHours: number | null
}

export interface FilteredScheduleResult {
  shifts: Shift[]
  assignedShifts: Shift[]
  openShifts: Shift[]
  employees: Employee[]
  matchingShiftIds: Set<string>
}

export interface CopyPreviousWeekOptions {
  locationId?: string
  skipPtoConflicts?: boolean
  idGenerator?: () => string
}

export interface CopyPreviousWeekResult {
  shifts: Shift[]
  copiedShifts: Shift[]
  skippedPtoShifts: Shift[]
  skippedDuplicateShifts: Shift[]
}

export interface AutoFillProposal {
  shiftId: string
  employeeId: string
  employeeName: string
  date: string
  startTime: string
  endTime: string
  role: Role
  projectedWeeklyHours: number
  reason: string
}

export interface AutoFillResult {
  shifts: Shift[]
  proposals: AutoFillProposal[]
  unfilledShiftIds: string[]
}

export interface PublishWeekResult {
  shifts: Shift[]
  publishedCount: number
  publishedShiftIds: string[]
}

export interface ShiftPreset {
  id: "open" | "mid" | "close"
  label: string
  startTime: string
  endTime: string
  breakMinutes: number
}

export const SHIFT_PRESETS: readonly ShiftPreset[] = [
  {
    id: "open",
    label: "Open",
    startTime: "06:00",
    endTime: "14:00",
    breakMinutes: 30,
  },
  {
    id: "mid",
    label: "Mid",
    startTime: "10:00",
    endTime: "18:00",
    breakMinutes: 30,
  },
  {
    id: "close",
    label: "Close",
    startTime: "14:00",
    endTime: "22:00",
    breakMinutes: 30,
  },
] as const

export interface ScheduleDataset {
  locations: Location[]
  employees: Employee[]
  shifts: Shift[]
  timeOff: TimeOffRequest[]
  currentWeekStart: string
}
