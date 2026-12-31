import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react"
import {
  Alert02Icon,
  AlertCircleIcon,
  Calendar03Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Coffee02Icon,
  Copy01Icon,
  Delete02Icon,
  File02Icon,
  Location01Icon,
  SparklesIcon,
  Tick02Icon,
  UserAdd01Icon,
  UserIcon,
} from "@hugeicons/core-free-icons"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Icon } from "@/components/ui/icon"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  getIsoDayOfWeek,
  parseIsoDate,
  parseTimeToMinutes,
  previewShiftMove,
  roundCurrency,
  shiftDurationHours,
} from "@/lib/schedule/engine"
import {
  BREAK_MINUTE_OPTIONS,
  DAY_LABELS,
  ISO_DATE_REGEX,
  OVERTIME_THRESHOLD_HOURS,
  ROLES,
  ROLE_LABELS,
  SHIFT_PRESETS,
  TIME_24_REGEX,
  type CreateShiftInput,
  type Employee,
  type Location,
  type Role,
  type Shift,
  type ShiftMovePreview,
  type ShiftPreset,
  type ShiftStatus,
  type TimeOffRequest,
  type UpdateShiftInput,
} from "@/lib/schedule/types"
import { cn } from "@/lib/utils"

const OPEN_SHIFT_SELECT_VALUE = "__open__"
const NEW_SHIFT_PREVIEW_ID = "__shift_editor_preview__"
const EMPTY_LOCATIONS: readonly Location[] = []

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

const ROLE_PILL_STYLES: Record<
  Role,
  {
    selected: string
    unselected: string
    dot: string
  }
> = {
  barista: {
    selected:
      "border-role-barista-border bg-role-barista-bg text-role-barista-ink ring-1 ring-role-barista-border",
    unselected:
      "border-border bg-background text-on-surface-muted hover:border-role-barista-border hover:bg-role-barista-bg/50 hover:text-role-barista-ink",
    dot: "bg-role-barista-ink",
  },
  kitchen: {
    selected:
      "border-role-kitchen-border bg-role-kitchen-bg text-role-kitchen-ink ring-1 ring-role-kitchen-border",
    unselected:
      "border-border bg-background text-on-surface-muted hover:border-role-kitchen-border hover:bg-role-kitchen-bg/50 hover:text-role-kitchen-ink",
    dot: "bg-role-kitchen-ink",
  },
  frontdesk: {
    selected:
      "border-role-frontdesk-border bg-role-frontdesk-bg text-role-frontdesk-ink ring-1 ring-role-frontdesk-border",
    unselected:
      "border-border bg-background text-on-surface-muted hover:border-role-frontdesk-border hover:bg-role-frontdesk-bg/50 hover:text-role-frontdesk-ink",
    dot: "bg-role-frontdesk-ink",
  },
  manager: {
    selected:
      "border-role-manager-border bg-role-manager-bg text-role-manager-ink ring-1 ring-role-manager-border",
    unselected:
      "border-border bg-background text-on-surface-muted hover:border-role-manager-border hover:bg-role-manager-bg/50 hover:text-role-manager-ink",
    dot: "bg-role-manager-ink",
  },
}

/**
 * Generates 15-minute increment 24-hour time options ("00:00" .. "23:45").
 */
export const TIME_SLOT_OPTIONS_15M: readonly string[] = Array.from(
  { length: 24 * 4 },
  (_, index) => {
    const totalMinutes = index * 15
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`
  },
)

export interface ShiftEditorDraft {
  locationId: string
  employeeId: string | null
  date: string
  startTime: string
  endTime: string
  role: Role
  status: ShiftStatus
  breakMinutes: number
  notes: string
}

export interface ShiftEditorDrawerProps {
  /** Controls whether the right-hand slide-over drawer is open. */
  open: boolean
  /** Called when the drawer requests an open/close state change. */
  onOpenChange: (open: boolean) => void
  /** Existing shift to edit. When null or undefined, opens in Create mode. */
  shift?: Shift | null
  /** Optional initial values when creating a new shift (e.g., clicked grid cell). */
  initialValues?: Partial<ShiftEditorDraft>
  /** All shifts across the schedule (used for live previewShiftMove conflict checks). */
  shifts: readonly Shift[]
  /** Available employees for assignment. */
  employees: readonly Employee[]
  /** Time-off requests (used for live PTO conflict checks). */
  timeOff: readonly TimeOffRequest[]
  /** Optional list of locations (shows a location selector when >1 location exists). */
  locations?: readonly Location[]
  /** Active location ID fallback for Create mode (falls back to first location when "all"). */
  defaultLocationId?: string
  /** Fallback ISO date (YYYY-MM-DD) for Create mode. */
  defaultDate?: string
  /** Called on submit in Create mode. */
  onCreateShift?: (input: CreateShiftInput) => void
  /** Called on submit in Edit mode. */
  onUpdateShift?: (shiftId: string, patch: UpdateShiftInput) => void
  /** Called when Duplicate is clicked in Edit mode. */
  onDuplicateShift?: (shift: Shift) => void
  /** Called when Delete is clicked in Edit mode. */
  onDeleteShift?: (shiftId: string) => void
  className?: string
}

interface ShiftFormErrors {
  date?: string
  time?: string
  breakMinutes?: string
  locationId?: string
}

function formatHoursLabel(hours: number): string {
  const safe = Number.isFinite(hours) ? Math.max(0, hours) : 0
  const rounded = Math.round(safe * 100) / 100
  const text = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(rounded * 10 === Math.round(rounded * 10) ? 1 : 2)
  return `${text}h`
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

function formatReadableDate(dateStr: string): string | null {
  if (!ISO_DATE_REGEX.test(dateStr)) return null
  try {
    const parsed = parseIsoDate(dateStr)
    const dow = getIsoDayOfWeek(dateStr)
    const month = SHORT_MONTHS[parsed.getUTCMonth()]
    const day = parsed.getUTCDate()
    return `${DAY_LABELS[dow]}, ${month} ${day}`
  } catch {
    return null
  }
}

function resolveDefaultLocationId(
  shift: Shift | null | undefined,
  initialValues: Partial<ShiftEditorDraft> | undefined,
  defaultLocationId: string | undefined,
  locations: readonly Location[] | undefined,
  employees: readonly Employee[],
): string {
  if (shift?.locationId) return shift.locationId
  if (initialValues?.locationId && initialValues.locationId !== "all") {
    return initialValues.locationId
  }
  if (defaultLocationId && defaultLocationId !== "all") {
    return defaultLocationId
  }
  if (locations && locations.length > 0) {
    return locations[0].id
  }
  if (employees.length > 0) {
    return employees[0].primaryLocationId
  }
  return "loc-downtown"
}

function buildInitialDraft(
  shift: Shift | null | undefined,
  initialValues: Partial<ShiftEditorDraft> | undefined,
  defaultLocationId: string | undefined,
  defaultDate: string | undefined,
  locations: readonly Location[] | undefined,
  employees: readonly Employee[],
): ShiftEditorDraft {
  const locationId = resolveDefaultLocationId(
    shift,
    initialValues,
    defaultLocationId,
    locations,
    employees,
  )

  if (shift) {
    return {
      locationId: shift.locationId,
      employeeId: shift.employeeId,
      date: shift.date,
      startTime: shift.startTime,
      endTime: shift.endTime,
      role: shift.role,
      status: shift.status,
      breakMinutes: shift.breakMinutes,
      notes: shift.notes,
    }
  }

  const assignedEmployee = initialValues?.employeeId
    ? employees.find((e) => e.id === initialValues.employeeId)
    : undefined

  return {
    locationId,
    employeeId: initialValues?.employeeId ?? null,
    date:
      initialValues?.date ??
      defaultDate ??
      new Date().toISOString().slice(0, 10),
    startTime: initialValues?.startTime ?? "09:00",
    endTime: initialValues?.endTime ?? "17:00",
    role: initialValues?.role ?? assignedEmployee?.primaryRole ?? "barista",
    status: initialValues?.status ?? "draft",
    breakMinutes: initialValues?.breakMinutes ?? 30,
    notes: initialValues?.notes ?? "",
  }
}

export function validateShiftDraft(draft: ShiftEditorDraft): ShiftFormErrors {
  const errors: ShiftFormErrors = {}

  if (!draft.locationId.trim()) {
    errors.locationId = "Select a location."
  }

  if (!ISO_DATE_REGEX.test(draft.date)) {
    errors.date = "Choose a valid shift date (YYYY-MM-DD)."
  } else {
    try {
      parseIsoDate(draft.date)
    } catch {
      errors.date = "Choose a valid calendar date."
    }
  }

  if (!TIME_24_REGEX.test(draft.startTime) || !TIME_24_REGEX.test(draft.endTime)) {
    errors.time = "Select valid start and end times."
  } else {
    const startMin = parseTimeToMinutes(draft.startTime)
    const endMin = parseTimeToMinutes(draft.endTime)
    if (endMin <= startMin) {
      errors.time = "End time must be after start time."
    } else if (draft.breakMinutes >= endMin - startMin) {
      errors.breakMinutes = "Unpaid break must be shorter than shift length."
    }
  }

  return errors
}

function getTimeOptionsWithCustom(currentValue: string): string[] {
  if (
    TIME_24_REGEX.test(currentValue) &&
    !TIME_SLOT_OPTIONS_15M.includes(currentValue)
  ) {
    return [...TIME_SLOT_OPTIONS_15M, currentValue].sort()
  }
  return [...TIME_SLOT_OPTIONS_15M]
}

export function ShiftEditorDrawer({
  open,
  onOpenChange,
  shift = null,
  initialValues,
  shifts,
  employees,
  timeOff,
  locations = EMPTY_LOCATIONS,
  defaultLocationId,
  defaultDate,
  onCreateShift,
  onUpdateShift,
  onDuplicateShift,
  onDeleteShift,
  className,
}: ShiftEditorDrawerProps) {
  const isEditMode = shift !== null && shift !== undefined

  const [draft, setDraft] = useState<ShiftEditorDraft>(() =>
    buildInitialDraft(
      shift,
      initialValues,
      defaultLocationId,
      defaultDate,
      locations,
      employees,
    ),
  )
  const [hasSubmitted, setHasSubmitted] = useState(false)

  // Build a stable primitive key so form state resets only when opening or targeting a different shift/draft
  const formResetKey = useMemo(
    () =>
      JSON.stringify([
        open,
        shift?.id ?? null,
        shift?.locationId ?? null,
        shift?.employeeId ?? null,
        shift?.date ?? null,
        shift?.startTime ?? null,
        shift?.endTime ?? null,
        shift?.role ?? null,
        shift?.status ?? null,
        shift?.breakMinutes ?? null,
        shift?.notes ?? null,
        initialValues?.locationId ?? null,
        initialValues?.employeeId ?? null,
        initialValues?.date ?? null,
        initialValues?.startTime ?? null,
        initialValues?.endTime ?? null,
        initialValues?.role ?? null,
        initialValues?.status ?? null,
        initialValues?.breakMinutes ?? null,
        initialValues?.notes ?? null,
        defaultLocationId ?? null,
        defaultDate ?? null,
      ]),
    [
      open,
      shift?.id,
      shift?.locationId,
      shift?.employeeId,
      shift?.date,
      shift?.startTime,
      shift?.endTime,
      shift?.role,
      shift?.status,
      shift?.breakMinutes,
      shift?.notes,
      initialValues?.locationId,
      initialValues?.employeeId,
      initialValues?.date,
      initialValues?.startTime,
      initialValues?.endTime,
      initialValues?.role,
      initialValues?.status,
      initialValues?.breakMinutes,
      initialValues?.notes,
      defaultLocationId,
      defaultDate,
    ],
  )

  const prevResetKeyRef = useRef(formResetKey)
  useEffect(() => {
    if (!open || prevResetKeyRef.current === formResetKey) return
    prevResetKeyRef.current = formResetKey
    setDraft(
      buildInitialDraft(
        shift,
        initialValues,
        defaultLocationId,
        defaultDate,
        locations,
        employees,
      ),
    )
    setHasSubmitted(false)
  }, [formResetKey, open]) // eslint-disable-line react-hooks/exhaustive-deps

  const errors = useMemo(() => validateShiftDraft(draft), [draft])
  const isFormValid = Object.keys(errors).length === 0

  const selectedEmployee = useMemo(
    () =>
      draft.employeeId
        ? (employees.find((emp) => emp.id === draft.employeeId) ?? null)
        : null,
    [draft.employeeId, employees],
  )

  const selectedLocationName = useMemo(() => {
    return (
      locations.find((loc) => loc.id === draft.locationId)?.name ??
      draft.locationId
    )
  }, [draft.locationId, locations])

  const startTimeOptions = useMemo(
    () => getTimeOptionsWithCustom(draft.startTime),
    [draft.startTime],
  )
  const endTimeOptions = useMemo(
    () => getTimeOptionsWithCustom(draft.endTime),
    [draft.endTime],
  )

  const paidHours = useMemo(() => {
    if (errors.time) return 0
    return shiftDurationHours({
      startTime: draft.startTime,
      endTime: draft.endTime,
      breakMinutes: draft.breakMinutes,
    })
  }, [draft.startTime, draft.endTime, draft.breakMinutes, errors.time])

  const estimatedShiftCost = useMemo(() => {
    if (!selectedEmployee || paidHours <= 0) return null
    return roundCurrency(paidHours * selectedEmployee.hourlyRate)
  }, [paidHours, selectedEmployee])

  // Live inline conflict preview computed from previewShiftMove before saving
  const livePreview: ShiftMovePreview | null = useMemo(() => {
    if (!isFormValid) return null

    if (isEditMode && shift) {
      const existsInList = shifts.some((s) => s.id === shift.id)
      const baseShifts = existsInList ? shifts : [...shifts, shift]
      return previewShiftMove(
        baseShifts,
        employees,
        timeOff,
        shift.id,
        draft.employeeId,
        draft.date,
        {
          startTime: draft.startTime,
          endTime: draft.endTime,
          breakMinutes: draft.breakMinutes,
          role: draft.role,
          locationId: draft.locationId,
        },
      )
    }

    const candidateShift: Shift = {
      id: NEW_SHIFT_PREVIEW_ID,
      locationId: draft.locationId,
      employeeId: draft.employeeId,
      date: draft.date,
      startTime: draft.startTime,
      endTime: draft.endTime,
      role: draft.role,
      status: draft.status,
      breakMinutes: draft.breakMinutes,
      notes: draft.notes,
    }

    return previewShiftMove(
      [...shifts, candidateShift],
      employees,
      timeOff,
      NEW_SHIFT_PREVIEW_ID,
      draft.employeeId,
      draft.date,
      {
        startTime: draft.startTime,
        endTime: draft.endTime,
        breakMinutes: draft.breakMinutes,
        role: draft.role,
        locationId: draft.locationId,
      },
    )
  }, [isFormValid, isEditMode, shift, shifts, employees, timeOff, draft])

  const roleMismatchWarning =
    selectedEmployee && !selectedEmployee.roles.includes(draft.role)
      ? `${selectedEmployee.name} is normally trained for ${selectedEmployee.roles.map((r) => ROLE_LABELS[r]).join(", ")}.`
      : null

  const readableDate = formatReadableDate(draft.date)

  const handleApplyPreset = (preset: ShiftPreset) => {
    setDraft((prev) => ({
      ...prev,
      startTime: preset.startTime,
      endTime: preset.endTime,
      breakMinutes: preset.breakMinutes,
    }))
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setHasSubmitted(true)
    if (!isFormValid) return

    if (isEditMode && shift) {
      onUpdateShift?.(shift.id, {
        locationId: draft.locationId,
        employeeId: draft.employeeId,
        date: draft.date,
        startTime: draft.startTime,
        endTime: draft.endTime,
        role: draft.role,
        status: draft.status,
        breakMinutes: draft.breakMinutes,
        notes: draft.notes.trim(),
      })
    } else {
      onCreateShift?.({
        locationId: draft.locationId,
        employeeId: draft.employeeId,
        date: draft.date,
        startTime: draft.startTime,
        endTime: draft.endTime,
        role: draft.role,
        status: draft.status,
        breakMinutes: draft.breakMinutes,
        notes: draft.notes.trim(),
      })
    }
    onOpenChange(false)
  }

  const handleDuplicate = () => {
    if (!shift) return
    onDuplicateShift?.(shift)
  }

  const handleDelete = () => {
    if (!shift) return
    onDeleteShift?.(shift.id)
    onOpenChange(false)
  }

  const assigneeSelectValue = draft.employeeId ?? OPEN_SHIFT_SELECT_VALUE
  const assigneeDisplayLabel = selectedEmployee
    ? `${selectedEmployee.name} (${ROLE_LABELS[selectedEmployee.primaryRole]})`
    : "Open Shift (Unassigned)"

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="shift-editor-drawer"
        className={cn(
          "w-full gap-0 border-l border-border bg-background p-0 text-foreground sm:max-w-[420px]",
          className,
        )}
      >
        {/* Header Band */}
        <SheetHeader className="border-b border-border bg-surface-subtle px-5 py-4 pr-12">
          <div className="flex items-center gap-2">
            <SheetTitle className="text-headline-md text-[18px] font-bold text-foreground">
              {isEditMode ? "Edit Shift" : "New Shift"}
            </SheetTitle>
            <Badge
              variant={draft.status === "published" ? "published" : "volt"}
              data-testid="shift-editor-status-badge"
            >
              {draft.status === "published" ? "Published" : "Draft"}
            </Badge>
          </div>
          <SheetDescription className="text-caption text-on-surface-muted">
            {isEditMode
              ? "Adjust timing, coverage, or notes. Conflicts update live before saving."
              : "Schedule a shift or post an open slot to the weekly grid."}
          </SheetDescription>
        </SheetHeader>

        {/* Scrollable Form */}
        <form
          id="shift-editor-form"
          onSubmit={handleSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {/* Live Inline Conflict Preview Banner */}
            <section
              aria-label="Live schedule conflict preview"
              aria-live="polite"
              data-testid="live-conflict-preview"
            >
              {!isFormValid ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-error/30 bg-error-container px-3 py-2.5 text-on-error-container"
                >
                  <Icon
                    icon={AlertCircleIcon}
                    className="mt-0.5 size-4 shrink-0 text-error"
                    aria-hidden="true"
                  />
                  <div className="text-caption space-y-0.5">
                    <p className="font-semibold">Fix form details to preview</p>
                    <p>
                      {errors.date ??
                        errors.time ??
                        errors.breakMinutes ??
                        errors.locationId}
                    </p>
                  </div>
                </div>
              ) : draft.employeeId === null ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-primary-container/50 px-3 py-2.5 text-on-primary-container">
                  <div className="flex items-center gap-2">
                    <Icon
                      icon={UserAdd01Icon}
                      className="size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span className="text-caption font-medium">
                      Open Shift — unassigned in Open Shifts lane
                    </span>
                  </div>
                  <span className="text-metric-sm font-semibold text-on-primary-container">
                    {formatHoursLabel(paidHours)}
                  </span>
                </div>
              ) : livePreview ? (
                <div className="space-y-2">
                  {/* Projected Weekly Hours Summary Strip */}
                  <div
                    data-testid="projected-weekly-hours"
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-lg border px-3 py-2",
                      livePreview.hardConflicts.length > 0
                        ? "border-error/30 bg-error-container/50 text-on-error-container"
                        : livePreview.warnings.length > 0
                          ? "border-warning/35 bg-warning-container/60 text-on-warning-container"
                          : "border-border bg-surface-subtle text-foreground",
                    )}
                  >
                    <div className="flex items-center gap-2">
                      {livePreview.hardConflicts.length > 0 ? (
                        <Icon
                          icon={AlertCircleIcon}
                          className="size-4 shrink-0 text-error"
                          aria-hidden="true"
                        />
                      ) : livePreview.warnings.length > 0 ? (
                        <Icon
                          icon={Alert02Icon}
                          className="size-4 shrink-0 text-warning"
                          aria-hidden="true"
                        />
                      ) : (
                        <Icon
                          icon={CheckmarkCircle02Icon}
                          className="size-4 shrink-0 text-success"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-caption font-semibold">
                        {livePreview.hardConflicts.length > 0
                          ? `${livePreview.hardConflicts.length} hard ${livePreview.hardConflicts.length === 1 ? "conflict" : "conflicts"} detected`
                          : livePreview.warnings.length > 0
                            ? `${livePreview.warnings.length} ${livePreview.warnings.length === 1 ? "warning" : "warnings"} detected`
                            : "No scheduling conflicts"}
                      </span>
                    </div>

                    {livePreview.projectedWeeklyHours !== null ? (
                      <span className="text-metric-sm font-semibold">
                        {formatHoursLabel(livePreview.projectedWeeklyHours)} /{" "}
                        {OVERTIME_THRESHOLD_HOURS}h
                      </span>
                    ) : null}
                  </div>

                  {/* Hard Conflicts Banner (Error Rose) */}
                  {livePreview.hardConflicts.length > 0 ? (
                    <div
                      role="alert"
                      data-testid="preview-hard-conflicts"
                      className="rounded-lg border border-error/35 bg-error-container px-3 py-2.5 text-on-error-container"
                    >
                      <div className="mb-1 flex items-center gap-1.5">
                        <Icon
                          icon={AlertCircleIcon}
                          className="size-3.5 shrink-0 text-error"
                          aria-hidden="true"
                        />
                        <span className="text-label-caps text-on-error-container">
                          Hard Conflicts
                        </span>
                      </div>
                      <ul className="space-y-1 text-xs leading-snug">
                        {livePreview.hardConflicts.map((conflict) => (
                          <li key={conflict.id} className="flex flex-col">
                            <span className="font-semibold">
                              {conflict.message}
                            </span>
                            {conflict.details ? (
                              <span className="opacity-85">
                                {conflict.details}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {/* Warnings Banner (Amber) */}
                  {livePreview.warnings.length > 0 ? (
                    <div
                      role="status"
                      data-testid="preview-warnings"
                      className="rounded-lg border border-warning/35 bg-warning-container px-3 py-2.5 text-on-warning-container"
                    >
                      <div className="mb-1 flex items-center gap-1.5">
                        <Icon
                          icon={Alert02Icon}
                          className="size-3.5 shrink-0 text-warning"
                          aria-hidden="true"
                        />
                        <span className="text-label-caps text-on-warning-container">
                          Warnings
                        </span>
                      </div>
                      <ul className="space-y-1 text-xs leading-snug">
                        {livePreview.warnings.map((warning) => (
                          <li key={warning.id} className="flex flex-col">
                            <span className="font-semibold">
                              {warning.message}
                            </span>
                            {warning.details ? (
                              <span className="opacity-85">
                                {warning.details}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>

            {/* Assignee Selector */}
            <div className="space-y-1.5">
              <label
                htmlFor="shift-assignee-trigger"
                className="text-label-caps flex items-center gap-1.5 text-on-surface-muted"
              >
                <Icon icon={UserIcon} className="size-3.5" aria-hidden="true" />
                Assignee
              </label>
              <Select
                value={assigneeSelectValue}
                onValueChange={(nextValue) => {
                  if (!nextValue) return
                  const nextEmployeeId =
                    nextValue === OPEN_SHIFT_SELECT_VALUE ? null : nextValue
                  setDraft((prev) => ({
                    ...prev,
                    employeeId: nextEmployeeId,
                  }))
                }}
              >
                <SelectTrigger
                  id="shift-assignee-trigger"
                  aria-label="Assignee"
                  className="h-9 w-full rounded-md border-input bg-background px-3 text-sm font-medium text-foreground"
                >
                  <SelectValue placeholder="Select team member">
                    {assigneeDisplayLabel}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent align="start" className="max-h-64">
                  <SelectItem
                    value={OPEN_SHIFT_SELECT_VALUE}
                    label="Open Shift (Unassigned)"
                  >
                    Open Shift (Unassigned)
                  </SelectItem>
                  {employees.map((emp) => (
                    <SelectItem
                      key={emp.id}
                      value={emp.id}
                      label={`${emp.name} (${ROLE_LABELS[emp.primaryRole]})`}
                    >
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="font-medium text-foreground">
                          {emp.name}
                        </span>
                        <span className="text-metric-sm text-on-surface-muted">
                          {ROLE_LABELS[emp.primaryRole]} · ${emp.hourlyRate}/hr
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Optional Location Selector when multiple locations exist */}
            {locations.length > 1 ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="shift-location-trigger"
                  className="text-label-caps flex items-center gap-1.5 text-on-surface-muted"
                >
                  <Icon
                    icon={Location01Icon}
                    className="size-3.5"
                    aria-hidden="true"
                  />
                  Location
                </label>
                <Select
                  value={draft.locationId}
                  onValueChange={(nextValue) => {
                    if (!nextValue) return
                    setDraft((prev) => ({ ...prev, locationId: nextValue }))
                  }}
                >
                  <SelectTrigger
                    id="shift-location-trigger"
                    aria-label="Location"
                    className="h-9 w-full rounded-md border-input bg-background px-3 text-sm font-medium text-foreground"
                  >
                    <SelectValue placeholder="Select location">
                      {selectedLocationName}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent align="start">
                    {locations.map((loc) => (
                      <SelectItem key={loc.id} value={loc.id} label={loc.name}>
                        {loc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {/* Date Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="shift-date-input"
                  className="text-label-caps flex items-center gap-1.5 text-on-surface-muted"
                >
                  <Icon
                    icon={Calendar03Icon}
                    className="size-3.5"
                    aria-hidden="true"
                  />
                  Date
                </label>
                {readableDate ? (
                  <span className="text-caption font-medium text-on-surface-muted">
                    {readableDate}
                  </span>
                ) : null}
              </div>
              <Input
                id="shift-date-input"
                type="date"
                aria-label="Shift date"
                aria-invalid={Boolean(errors.date)}
                value={draft.date}
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, date: event.target.value }))
                }
                className="font-mono text-sm tabular-nums"
              />
              {errors.date && hasSubmitted ? (
                <p className="text-xs font-medium text-error">{errors.date}</p>
              ) : null}
            </div>

            {/* Time Range + One-Click Preset Chips */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-label-caps flex items-center gap-1.5 text-on-surface-muted">
                  <Icon
                    icon={Clock01Icon}
                    className="size-3.5"
                    aria-hidden="true"
                  />
                  Shift Time
                </span>
                <span
                  data-testid="shift-paid-summary"
                  className="text-metric-sm font-semibold text-foreground"
                >
                  {formatHoursLabel(paidHours)} paid
                  {estimatedShiftCost !== null
                    ? ` · ${formatCurrency(estimatedShiftCost)}`
                    : ""}
                </span>
              </div>

              {/* One-Click Preset Chips */}
              <div
                role="group"
                aria-label="Shift time presets"
                className="grid grid-cols-3 gap-1.5"
              >
                {SHIFT_PRESETS.map((preset) => {
                  const isActive =
                    draft.startTime === preset.startTime &&
                    draft.endTime === preset.endTime
                  const presetRange = `${preset.startTime}\u2013${preset.endTime}`
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={isActive}
                      aria-label={`${preset.label} ${presetRange}`}
                      data-preset-chip={preset.id}
                      onClick={() => handleApplyPreset(preset)}
                      className={cn(
                        "flex cursor-pointer flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-[color,background-color,border-color,box-shadow] duration-120 ease-standard outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50",
                        isActive
                          ? "border-primary bg-primary-container text-on-primary-container ring-1 ring-primary/40"
                          : "border-border bg-surface-subtle text-foreground hover:border-primary/50 hover:bg-primary-container/40",
                      )}
                    >
                      <span className="text-xs font-semibold leading-tight">
                        {preset.label}
                      </span>
                      <span className="text-metric-sm mt-0.5 text-[11px] opacity-85">
                        {presetRange}
                      </span>
                    </button>
                  )
                })}
              </div>

              {/* Start / End Time 15-min Increment Pickers */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="shift-start-time-trigger"
                    className="text-caption block text-on-surface-muted"
                  >
                    Start time
                  </label>
                  <Select
                    value={draft.startTime}
                    onValueChange={(nextValue) => {
                      if (!nextValue) return
                      setDraft((prev) => ({ ...prev, startTime: nextValue }))
                    }}
                  >
                    <SelectTrigger
                      id="shift-start-time-trigger"
                      aria-label="Start time"
                      aria-invalid={Boolean(errors.time)}
                      className="h-9 w-full rounded-md border-input bg-background px-3 font-mono text-sm tabular-nums"
                    >
                      <SelectValue placeholder="Start">
                        {draft.startTime}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent align="start" className="max-h-60">
                      {startTimeOptions.map((slot) => (
                        <SelectItem
                          key={slot}
                          value={slot}
                          label={slot}
                          className="font-mono tabular-nums"
                        >
                          {slot}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="shift-end-time-trigger"
                    className="text-caption block text-on-surface-muted"
                  >
                    End time
                  </label>
                  <Select
                    value={draft.endTime}
                    onValueChange={(nextValue) => {
                      if (!nextValue) return
                      setDraft((prev) => ({ ...prev, endTime: nextValue }))
                    }}
                  >
                    <SelectTrigger
                      id="shift-end-time-trigger"
                      aria-label="End time"
                      aria-invalid={Boolean(errors.time)}
                      className="h-9 w-full rounded-md border-input bg-background px-3 font-mono text-sm tabular-nums"
                    >
                      <SelectValue placeholder="End">
                        {draft.endTime}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent align="start" className="max-h-60">
                      {endTimeOptions.map((slot) => (
                        <SelectItem
                          key={slot}
                          value={slot}
                          label={slot}
                          className="font-mono tabular-nums"
                        >
                          {slot}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {errors.time ? (
                <p
                  data-testid="shift-time-error"
                  className="text-xs font-medium text-error"
                >
                  {errors.time}
                </p>
              ) : null}
            </div>

            {/* Unpaid Break Selector (0 / 15 / 30 / 45 / 60m) */}
            <div className="space-y-1.5">
              <span className="text-label-caps flex items-center gap-1.5 text-on-surface-muted">
                <Icon
                  icon={Coffee02Icon}
                  className="size-3.5"
                  aria-hidden="true"
                />
                Unpaid Break
              </span>
              <div
                role="group"
                aria-label="Unpaid break duration"
                className="grid grid-cols-5 gap-1 rounded-lg border border-border/70 bg-surface-warm-strong p-1"
              >
                {BREAK_MINUTE_OPTIONS.map((minutes) => {
                  const isSelected = draft.breakMinutes === minutes
                  return (
                    <button
                      key={minutes}
                      type="button"
                      aria-pressed={isSelected}
                      data-break-option={minutes}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          breakMinutes: minutes,
                        }))
                      }
                      className={cn(
                        "h-8 cursor-pointer rounded-md font-mono text-xs tabular-nums transition-[color,background-color,box-shadow] duration-120 ease-standard outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                        isSelected
                          ? "bg-background font-semibold text-foreground ring-1 ring-border"
                          : "font-medium text-on-surface-muted hover:text-foreground",
                      )}
                    >
                      {minutes}m
                    </button>
                  )
                })}
              </div>
              {errors.breakMinutes ? (
                <p
                  data-testid="shift-break-error"
                  className="text-xs font-medium text-error"
                >
                  {errors.breakMinutes}
                </p>
              ) : null}
            </div>

            {/* Role Picker with DESIGN.md Role Pills */}
            <div className="space-y-1.5">
              <span className="text-label-caps flex items-center gap-1.5 text-on-surface-muted">
                <Icon
                  icon={SparklesIcon}
                  className="size-3.5"
                  aria-hidden="true"
                />
                Role
              </span>
              <div
                role="group"
                aria-label="Shift role"
                className="grid grid-cols-2 gap-2"
              >
                {ROLES.map((role) => {
                  const isSelected = draft.role === role
                  const styles = ROLE_PILL_STYLES[role]
                  return (
                    <button
                      key={role}
                      type="button"
                      aria-pressed={isSelected}
                      data-role-option={role}
                      onClick={() => setDraft((prev) => ({ ...prev, role }))}
                      className={cn(
                        "inline-flex h-9 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 text-xs font-semibold transition-[color,background-color,border-color,box-shadow] duration-120 ease-standard outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50",
                        isSelected ? styles.selected : styles.unselected,
                      )}
                    >
                      <span className="inline-flex items-center gap-2">
                        <span
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            styles.dot,
                          )}
                          aria-hidden="true"
                        />
                        <span>{ROLE_LABELS[role]}</span>
                      </span>
                      {isSelected ? (
                        <Icon
                          icon={Tick02Icon}
                          className="size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  )
                })}
              </div>
              {roleMismatchWarning ? (
                <p className="text-caption text-warning">
                  {roleMismatchWarning}
                </p>
              ) : null}
            </div>

            <Separator className="bg-border/70" />

            {/* Draft / Published Toggle */}
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <span className="text-label-caps block text-on-surface-muted">
                  Publication Status
                </span>
                <p className="text-caption text-on-surface-muted">
                  {draft.status === "published"
                    ? "Visible to team members immediately."
                    : "Kept private until you publish the week."}
                </p>
              </div>
              <div
                role="group"
                aria-label="Shift status"
                className="inline-flex shrink-0 items-center rounded-lg border border-border/70 bg-surface-warm-strong p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={draft.status === "draft"}
                  data-status-toggle="draft"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, status: "draft" }))
                  }
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs transition-[color,background-color,box-shadow] duration-120 ease-standard outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    draft.status === "draft"
                      ? "bg-background font-semibold text-foreground ring-1 ring-border"
                      : "font-medium text-on-surface-muted hover:text-foreground",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-accent-volt ring-1 ring-foreground/40"
                  />
                  Draft
                </button>
                <button
                  type="button"
                  aria-pressed={draft.status === "published"}
                  data-status-toggle="published"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, status: "published" }))
                  }
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs transition-[color,background-color,box-shadow] duration-120 ease-standard outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    draft.status === "published"
                      ? "bg-background font-semibold text-foreground ring-1 ring-border"
                      : "font-medium text-on-surface-muted hover:text-foreground",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-success"
                  />
                  Published
                </button>
              </div>
            </div>

            {/* Notes Textarea */}
            <div className="space-y-1.5">
              <label
                htmlFor="shift-notes-textarea"
                className="text-label-caps flex items-center gap-1.5 text-on-surface-muted"
              >
                <Icon
                  icon={File02Icon}
                  className="size-3.5"
                  aria-hidden="true"
                />
                Shift Notes
              </label>
              <textarea
                id="shift-notes-textarea"
                rows={3}
                value={draft.notes}
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, notes: event.target.value }))
                }
                placeholder="Opening checklist, station assignment, or handoff notes..."
                className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground transition-[border-color,box-shadow] duration-150 ease-standard outline-none placeholder:text-on-surface-muted focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              />
            </div>
          </div>

          {/* Sticky Footer Actions */}
          <SheetFooter className="border-t border-border bg-surface-subtle px-5 py-3.5">
            {isEditMode ? (
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="soft"
                    size="sm"
                    onClick={handleDuplicate}
                    aria-label="Duplicate shift"
                    className="rounded-xl px-3"
                  >
                    <Icon
                      icon={Copy01Icon}
                      className="size-3.5"
                      aria-hidden="true"
                    />
                    Duplicate
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleDelete}
                    aria-label="Delete shift"
                    className="rounded-xl px-2.5 text-error hover:bg-error-container hover:text-on-error-container"
                  >
                    <Icon
                      icon={Delete02Icon}
                      className="size-3.5"
                      aria-hidden="true"
                    />
                    Delete
                  </Button>
                </div>

                <Button
                  type="submit"
                  variant="default"
                  size="default"
                  disabled={!isFormValid}
                  className="rounded-xl bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  Save Changes
                </Button>
              </div>
            ) : (
              <div className="flex w-full items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="default"
                  onClick={() => onOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="default"
                  size="default"
                  disabled={!isFormValid}
                  className="rounded-xl bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  Create Shift
                </Button>
              </div>
            )}
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
