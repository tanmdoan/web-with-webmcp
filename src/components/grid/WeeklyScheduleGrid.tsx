import { useCallback, useEffect, useId, useMemo, useState } from "react"
import {
  DndContext,
  DragOverlay,
  KeyboardCode,
  KeyboardSensor,
  PointerSensor,
  defaultDropAnimationSideEffects,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragCancelEvent,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
} from "@dnd-kit/core"
import {
  Alert02Icon,
  AlertCircleIcon,
  CalendarOffIcon,
  Copy01Icon,
  PlusSignIcon,
  SparklesIcon,
  UserMultiple02Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "@/components/ui/icon"
import {
  ROLE_VISUAL_STYLES,
  ShiftCard,
  ShiftCardView,
  formatCompactHours,
} from "@/components/shifts"
import {
  executeShiftDrop,
  getDropHoverPreview,
  makeCellDropId,
  makeOpenDropId,
  parseDropTargetId,
  parseShiftDragId,
  scheduleCollisionDetection,
  type DropHoverPreview,
  type DropTargetData,
  type ParsedDropTarget,
  type ShiftDropAction,
} from "@/lib/dnd"
import {
  DAY_LABELS,
  OVERTIME_THRESHOLD_HOURS,
  ROLE_LABELS,
  computeDayMetrics,
  computeEmployeeMetrics,
  detectConflicts,
  formatIsoDate,
  getWeekDays,
  hasApprovedPtoOnDate,
  parseIsoDate,
  type DayMetrics,
  type Employee,
  type EmployeeWeekMetrics,
  type ScheduleConflict,
  type Shift,
  type TimeOffRequest,
  type ViewDensity,
  type WeekMetrics,
} from "@/lib/schedule"
import { cn } from "@/lib/utils"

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

const SPRING_DROP_ANIMATION: DropAnimation = {
  duration: 220,
  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: "0.4",
      },
    },
  }),
}

export function formatLaborCurrency(amount: number): string {
  const hasCents = Math.abs(amount - Math.round(amount)) >= 0.005
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount)
}

function formatDayHeaderDate(isoDate: string): {
  month: string
  dayNum: number
} {
  const parsed = parseIsoDate(isoDate)
  return {
    month: SHORT_MONTHS[parsed.getUTCMonth()],
    dayNum: parsed.getUTCDate(),
  }
}

function getLocalTodayIsoDate(): string {
  const now = new Date()
  return formatIsoDate(
    new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())),
  )
}

function sortShiftsForCell(shifts: readonly Shift[]): Shift[] {
  return [...shifts].sort((a, b) => {
    if (a.startTime !== b.startTime) {
      return a.startTime.localeCompare(b.startTime)
    }
    if (a.endTime !== b.endTime) {
      return a.endTime.localeCompare(b.endTime)
    }
    return a.id.localeCompare(b.id)
  })
}

function hasAltModifier(event: Event | null | undefined): boolean {
  if (!event) return false
  return "altKey" in event && Boolean((event as MouseEvent | KeyboardEvent).altKey)
}

// ---------------------------------------------------------------------------
// Employee Rail Cell (Sticky 220px left column)
// ---------------------------------------------------------------------------

export interface EmployeeRailCellProps {
  employee: Employee
  metrics: EmployeeWeekMetrics
  density: ViewDensity
}

export function EmployeeRailCell({
  employee,
  metrics,
  density,
}: EmployeeRailCellProps) {
  const roleStyle = ROLE_VISUAL_STYLES[employee.primaryRole]
  const isCompact = density === "compact"
  const progressPct = Math.min(
    100,
    Math.round((metrics.scheduledHours / OVERTIME_THRESHOLD_HOURS) * 100),
  )

  const barFillClass =
    metrics.status === "overtime"
      ? "bg-[#b91c1c]"
      : metrics.status === "warning"
        ? "bg-[#b45309]"
        : "bg-[#7e3dd4]"

  const barTrackClass =
    metrics.status === "overtime"
      ? "bg-[#fee2e2]"
      : metrics.status === "warning"
        ? "bg-[#fef3c7]"
        : "bg-[#e5d8f6]/70"

  const hoursTextClass =
    metrics.status === "overtime"
      ? "text-[#b91c1c] font-semibold"
      : metrics.status === "warning"
        ? "text-[#b45309] font-semibold"
        : "text-[#1e0b3a]"

  return (
    <div
      data-slot="employee-rail-cell"
      data-employee-id={employee.id}
      data-hours-status={metrics.status}
      className={cn(
        "sticky left-0 z-20 flex flex-col justify-center border-r border-b border-[#e5d8f6] bg-[#faf9fa]",
        isCompact ? "gap-1.5 px-3 py-2" : "gap-2 px-3.5 py-2.5",
      )}
    >
      {/* Avatar + Name + Primary Role */}
      <div className="flex items-center gap-2.5">
        <div
          aria-hidden="true"
          className={cn(
            "flex shrink-0 items-center justify-center rounded-lg border font-bold tracking-tight",
            isCompact ? "size-7 text-[11px]" : "size-8 text-xs",
            roleStyle.badgeBg,
            roleStyle.badgeInk,
            roleStyle.badgeBorder,
          )}
        >
          {employee.initials}
        </div>

        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold leading-tight text-[#1e0b3a]">
            {employee.name}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-1.5 py-px text-[10px] font-bold tracking-[0.04em]",
                roleStyle.badgeBg,
                roleStyle.badgeInk,
                roleStyle.badgeBorder,
              )}
            >
              {ROLE_LABELS[employee.primaryRole]}
            </span>
            {metrics.status === "overtime" && (
              <span
                data-testid={`employee-ot-badge-${employee.id}`}
                className="inline-flex items-center rounded-full bg-[#fee2e2] px-1.5 py-px text-[9px] font-bold tracking-[0.05em] text-[#7f1d1d] uppercase"
              >
                OT
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Weekly Hours Progress Bar + Tabular Metrics */}
      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2 text-metric-sm">
          <span
            data-testid={`employee-hours-${employee.id}`}
            className={cn("tabular-nums", hoursTextClass)}
          >
            {formatCompactHours(metrics.scheduledHours)}
            <span className="font-normal text-[#6b6580]">
              /{OVERTIME_THRESHOLD_HOURS}h
            </span>
          </span>
          <span
            data-testid={`employee-cost-${employee.id}`}
            className="tabular-nums text-[#6b6580]"
          >
            {formatLaborCurrency(metrics.totalCost)}
          </span>
        </div>

        <div
          role="progressbar"
          aria-label={`${employee.name} weekly hours`}
          aria-valuemin={0}
          aria-valuemax={OVERTIME_THRESHOLD_HOURS}
          aria-valuenow={metrics.scheduledHours}
          data-testid={`employee-hours-bar-${employee.id}`}
          data-bar-status={metrics.status}
          className={cn(
            "h-1.5 w-full overflow-hidden rounded-full",
            barTrackClass,
          )}
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width,background-color] duration-200 ease-standard",
              barFillClass,
            )}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Open Shifts Day Cell (Pinned Open Shifts Lane)
// ---------------------------------------------------------------------------

export interface OpenShiftDayCellProps {
  date: string
  shifts: readonly Shift[]
  conflictsByShiftId: ReadonlyMap<string, readonly ScheduleConflict[]>
  density: ViewDensity
  isWeekend: boolean
  isToday: boolean
  isDraggingAny: boolean
  dropPreview: DropHoverPreview | null
  activeOverShiftId: string | null
  shiftDropPreview: DropHoverPreview | null
  selectedShiftId?: string | null
  highlightedShiftIds?: ReadonlySet<string>
  onShiftClick?: (shift: Shift) => void
  onCreateShift?: (employeeId: string | null, date: string) => void
}

export function OpenShiftDayCell({
  date,
  shifts,
  conflictsByShiftId,
  density,
  isWeekend,
  isToday,
  isDraggingAny,
  dropPreview,
  activeOverShiftId,
  shiftDropPreview,
  selectedShiftId,
  highlightedShiftIds,
  onShiftClick,
  onCreateShift,
}: OpenShiftDayCellProps) {
  const dropData: DropTargetData = {
    kind: "open",
    date,
  }

  const { setNodeRef } = useDroppable({
    id: makeOpenDropId(date),
    data: dropData,
  })

  const sorted = sortShiftsForCell(shifts)
  const isCompact = density === "compact"
  const isHoverValid =
    dropPreview !== null &&
    (dropPreview.status === "valid" || dropPreview.status === "duplicate")

  return (
    <div
      ref={setNodeRef}
      data-slot="open-shift-cell"
      data-date={date}
      data-weekend={isWeekend ? "true" : "false"}
      data-today={isToday ? "true" : "false"}
      data-drop-status={dropPreview?.status ?? "idle"}
      className={cn(
        "group/cell relative flex flex-col border-r border-b border-[#e5d8f6] last:border-r-0",
        "transition-colors duration-120 ease-standard",
        isCompact ? "min-h-[54px] gap-1 p-1" : "min-h-[68px] gap-1.5 p-1.5",
        isWeekend ? "bg-[#f6f6f3]" : "bg-[#faf9fa]/75",
        isToday && "bg-[#f1ecff]/30",
        isHoverValid &&
          "bg-[#f1ecff] outline-2 outline-dashed -outline-offset-2 outline-[#7e3dd4]",
      )}
    >
      {sorted.map((shift) => (
        <ShiftCard
          key={shift.id}
          shift={shift}
          isOpenShift
          conflicts={conflictsByShiftId.get(shift.id)}
          density={density}
          isSelected={selectedShiftId === shift.id}
          isHighlighted={highlightedShiftIds?.has(shift.id)}
          dropPreview={
            activeOverShiftId === shift.id ? shiftDropPreview : null
          }
          onClick={onShiftClick}
        />
      ))}

      {isHoverValid && dropPreview && (
        <div
          role="status"
          data-testid={`open-drop-preview-${date}`}
          className="flex items-center justify-center gap-1 rounded-md bg-[#fffefe]/95 px-2 py-1 text-[11px] font-semibold text-[#40137c] ring-1 ring-[#7e3dd4]/35"
        >
          {dropPreview.status === "duplicate" ? (
            <Icon
              icon={Copy01Icon}
              className="size-3 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <Icon
              icon={SparklesIcon}
              className="size-3 shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="truncate">{dropPreview.headline}</span>
        </div>
      )}

      {/* Quick-create open shift button on hover */}
      {!isDraggingAny && onCreateShift && (
        <button
          type="button"
          aria-label={`Add open shift on ${date}`}
          data-testid={`quick-add-open-${date}`}
          onClick={() => onCreateShift(null, date)}
          className={cn(
            "flex cursor-pointer items-center justify-center gap-1 rounded-md border border-dashed border-[#c4b0f5] text-[11px] font-semibold text-[#40137c]",
            "bg-[#fffefe]/70 transition-all duration-120 ease-standard hover:border-[#7e3dd4] hover:bg-[#f1ecff]",
            "focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#7e3dd4]",
            sorted.length === 0
              ? "flex-1 min-h-[36px] opacity-0 group-hover/cell:opacity-100"
              : "h-6 opacity-0 group-hover/cell:opacity-100",
          )}
        >
          <Icon icon={PlusSignIcon} className="size-3.5" aria-hidden="true" />
          {sorted.length === 0 && !isCompact && <span>Open shift</span>}
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Employee × Day Grid Cell
// ---------------------------------------------------------------------------

export interface EmployeeDayCellProps {
  employee: Employee
  date: string
  shifts: readonly Shift[]
  approvedPto?: TimeOffRequest
  conflictsByShiftId: ReadonlyMap<string, readonly ScheduleConflict[]>
  density: ViewDensity
  isWeekend: boolean
  isToday: boolean
  isDraggingAny: boolean
  dropPreview: DropHoverPreview | null
  activeOverShiftId: string | null
  shiftDropPreview: DropHoverPreview | null
  selectedShiftId?: string | null
  highlightedShiftIds?: ReadonlySet<string>
  onShiftClick?: (shift: Shift) => void
  onCreateShift?: (employeeId: string | null, date: string) => void
}

export function EmployeeDayCell({
  employee,
  date,
  shifts,
  approvedPto,
  conflictsByShiftId,
  density,
  isWeekend,
  isToday,
  isDraggingAny,
  dropPreview,
  activeOverShiftId,
  shiftDropPreview,
  selectedShiftId,
  highlightedShiftIds,
  onShiftClick,
  onCreateShift,
}: EmployeeDayCellProps) {
  const dropData: DropTargetData = {
    kind: "cell",
    employeeId: employee.id,
    date,
  }

  const { setNodeRef } = useDroppable({
    id: makeCellDropId(employee.id, date),
    data: dropData,
  })

  const sorted = sortShiftsForCell(shifts)
  const isCompact = density === "compact"

  const previewStatus = dropPreview?.status ?? "idle"
  const isValidDrop =
    previewStatus === "valid" || previewStatus === "duplicate"
  const isWarningDrop = previewStatus === "warning"
  const isConflictDrop = previewStatus === "conflict"

  return (
    <div
      ref={setNodeRef}
      data-slot="schedule-day-cell"
      data-employee-id={employee.id}
      data-date={date}
      data-weekend={isWeekend ? "true" : "false"}
      data-today={isToday ? "true" : "false"}
      data-drop-status={previewStatus}
      className={cn(
        "group/cell relative flex flex-col border-r border-b border-[#e5d8f6] last:border-r-0",
        "transition-colors duration-120 ease-standard",
        isCompact ? "min-h-[54px] gap-1 p-1" : "min-h-[76px] gap-1.5 p-1.5",
        isWeekend ? "bg-[#f6f6f3]" : "bg-[#fffefe]",
        isToday && !isWeekend && "bg-[#f1ecff]/20",
        // DESIGN.md live drop-zone previews:
        // Valid -> Soft Lilac Drizzle (#f1ecff) wash + 2px dashed #7e3dd4 border
        isValidDrop &&
          "bg-[#f1ecff] outline-2 outline-dashed -outline-offset-2 outline-[#7e3dd4]",
        // Warning -> Soft amber wash + 2px dashed #b45309 border
        isWarningDrop &&
          "bg-[#fef3c7]/80 outline-2 outline-dashed -outline-offset-2 outline-[#b45309]",
        // Conflict -> Soft rose wash (#fee2e2) + 2px dashed #b91c1c border
        isConflictDrop &&
          "bg-[#fee2e2] outline-2 outline-dashed -outline-offset-2 outline-[#b91c1c]",
      )}
    >
      {/* Approved PTO Cell Chip */}
      {approvedPto && (
        <div
          data-testid={`pto-chip-${employee.id}-${date}`}
          title={`Approved ${approvedPto.type.toUpperCase()}: ${approvedPto.reason}`}
          className="flex items-center gap-1 rounded-md border border-[#f5d08a] bg-[#fef3c7]/90 px-2 py-0.5 text-[11px] font-medium text-[#78350f]"
        >
          <Icon
            icon={CalendarOffIcon}
            className="size-3 shrink-0"
            aria-hidden="true"
          />
          <span className="font-bold tracking-[0.04em] uppercase">PTO</span>
          {!isCompact && approvedPto.reason && (
            <span className="truncate opacity-85">{approvedPto.reason}</span>
          )}
        </div>
      )}

      {/* Scheduled Shifts */}
      {sorted.map((shift) => (
        <ShiftCard
          key={shift.id}
          shift={shift}
          conflicts={conflictsByShiftId.get(shift.id)}
          density={density}
          isSelected={selectedShiftId === shift.id}
          isHighlighted={highlightedShiftIds?.has(shift.id)}
          dropPreview={
            activeOverShiftId === shift.id ? shiftDropPreview : null
          }
          onClick={onShiftClick}
        />
      ))}

      {/* Live Drop-Zone Preview Inline Tooltip / Pill */}
      {dropPreview && previewStatus !== "idle" && (
        <div
          role="status"
          data-testid={`drop-preview-${employee.id}-${date}`}
          data-preview-status={previewStatus}
          className={cn(
            "z-10 flex items-start gap-1 rounded-md px-2 py-1 text-[11px] font-semibold leading-tight",
            isConflictDrop &&
              "bg-[#b91c1c] text-white shadow-sm",
            isWarningDrop &&
              "bg-[#fef3c7] text-[#78350f] ring-1 ring-[#b45309]/50",
            isValidDrop &&
              "bg-[#fffefe]/95 text-[#40137c] ring-1 ring-[#7e3dd4]/40",
          )}
        >
          {isConflictDrop && (
            <Icon
              icon={AlertCircleIcon}
              className="mt-px size-3 shrink-0"
              aria-hidden="true"
            />
          )}
          {isWarningDrop && (
            <Icon
              icon={Alert02Icon}
              className="mt-px size-3 shrink-0"
              aria-hidden="true"
            />
          )}
          {previewStatus === "duplicate" && (
            <Icon
              icon={Copy01Icon}
              className="mt-px size-3 shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="min-w-0 flex-1 break-words">
            {dropPreview.reason ??
              (previewStatus === "duplicate"
                ? "Duplicate shift (Alt)"
                : dropPreview.projectedWeeklyHours !== null
                  ? `Drop · ${formatCompactHours(dropPreview.projectedWeeklyHours)}/wk`
                  : "Drop to assign")}
          </span>
        </div>
      )}

      {/* Empty-cell (or cell-footer) Hover '+' Quick-Create Button */}
      {!isDraggingAny && onCreateShift && (
        <button
          type="button"
          aria-label={`Add shift for ${employee.name} on ${date}`}
          data-testid={`quick-add-${employee.id}-${date}`}
          onClick={() => onCreateShift(employee.id, date)}
          className={cn(
            "flex cursor-pointer items-center justify-center rounded-md text-[#40137c]",
            "transition-all duration-120 ease-standard",
            "focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#7e3dd4]",
            sorted.length === 0 && !approvedPto
              ? "flex-1 min-h-[44px] border border-dashed border-transparent opacity-0 group-hover/cell:border-[#c4b0f5] group-hover/cell:bg-[#f1ecff]/60 group-hover/cell:opacity-100 hover:bg-[#f1ecff]"
              : "mt-auto h-6 border border-dashed border-[#c4b0f5] bg-[#fffefe]/80 opacity-0 group-hover/cell:opacity-100 hover:border-[#7e3dd4] hover:bg-[#f1ecff]",
          )}
        >
          <Icon icon={PlusSignIcon} className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sticky Daily Labor & Coverage Footer
// ---------------------------------------------------------------------------

export interface DailyLaborFooterProps {
  weekDays: readonly string[]
  dayMetricsMap: Readonly<Record<string, DayMetrics>>
  totalHours: number
  totalCost: number
  todayDate: string
}

export function DailyLaborFooter({
  weekDays,
  dayMetricsMap,
  totalHours,
  totalCost,
  todayDate,
}: DailyLaborFooterProps) {
  return (
    <div
      data-slot="daily-labor-footer"
      data-testid="daily-labor-footer"
      className="sticky bottom-0 z-20 grid grid-cols-[220px_repeat(7,minmax(148px,1fr))] border-t-2 border-[#e5d8f6] bg-[#faf9fa]"
    >
      {/* Left Rail Weekly Totals */}
      <div className="sticky left-0 z-30 flex flex-col justify-center gap-0.5 border-r border-[#e5d8f6] bg-[#faf9fa] px-3.5 py-2.5">
        <span className="text-label-caps text-[#6b6580]">
          Daily Labor &amp; Coverage
        </span>
        <div className="flex items-baseline gap-2 text-metric-sm text-[#1e0b3a]">
          <span
            data-testid="footer-total-hours"
            className="font-semibold tabular-nums"
          >
            {formatCompactHours(totalHours)}
          </span>
          <span aria-hidden="true" className="text-[#c4b0f5]">
            &middot;
          </span>
          <span
            data-testid="footer-total-cost"
            className="font-semibold tabular-nums"
          >
            {formatLaborCurrency(totalCost)}
          </span>
        </div>
      </div>

      {/* 7 Daily Coverage Cells */}
      {weekDays.map((date, idx) => {
        const metrics = dayMetricsMap[date]
        const isWeekend = idx >= 5
        const isToday = date === todayDate

        return (
          <div
            key={date}
            data-testid={`day-footer-${date}`}
            data-weekend={isWeekend ? "true" : "false"}
            className={cn(
              "flex flex-col justify-center gap-0.5 border-r border-[#e5d8f6] px-2.5 py-2 last:border-r-0",
              isWeekend ? "bg-[#f6f6f3]" : "bg-[#faf9fa]",
              isToday && "bg-[#f1ecff]/40",
            )}
          >
            <div className="flex items-center justify-between gap-1 text-metric-sm text-[#1e0b3a]">
              <span
                data-testid={`day-footer-headcount-${date}`}
                className="inline-flex items-center gap-1 font-semibold tabular-nums"
                title={`${metrics?.headcount ?? 0} scheduled staff`}
              >
                <Icon
                  icon={UserMultiple02Icon}
                  className="size-3 text-[#6b6580]"
                  aria-hidden="true"
                />
                {metrics?.headcount ?? 0}
              </span>
              <span
                data-testid={`day-footer-hours-${date}`}
                className="font-medium tabular-nums text-[#1e0b3a]"
              >
                {formatCompactHours(metrics?.totalHours ?? 0)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-1 text-[11px]">
              <span
                data-testid={`day-footer-cost-${date}`}
                className="font-mono font-medium tabular-nums text-[#6b6580]"
              >
                {formatLaborCurrency(metrics?.laborCost ?? 0)}
              </span>
              {(metrics?.openShiftCount ?? 0) > 0 && (
                <span className="rounded-full bg-accent-volt px-1.5 py-px font-mono text-[9px] font-bold tabular-nums text-on-accent-volt">
                  +{metrics.openShiftCount} open
                </span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// WeeklyScheduleGrid (Main 8-Column Matrix + @dnd-kit/core DndContext)
// ---------------------------------------------------------------------------

export interface WeeklyScheduleGridProps {
  /** ISO Monday YYYY-MM-DD of the displayed week */
  weekStart: string
  /** Visible (filtered) employees for grid rows */
  employees: readonly Employee[]
  /** Visible (filtered) shifts for the week (assigned + open) */
  shifts: readonly Shift[]
  /** Complete unfiltered shifts dataset for accurate live conflict previews (defaults to `shifts`) */
  allShifts?: readonly Shift[]
  /** Complete unfiltered employees list for conflict evaluation (defaults to `employees`) */
  allEmployees?: readonly Employee[]
  /** Time-off requests for PTO chips and live drop conflict detection */
  timeOff: readonly TimeOffRequest[]
  /** Precomputed conflicts for the displayed week (computed automatically if omitted) */
  conflicts?: readonly ScheduleConflict[]
  /** Precomputed weekly metrics (computed automatically per employee/day if omitted) */
  weekMetrics?: WeekMetrics
  /** View density ('comfortable' | 'compact'), defaults to 'comfortable' */
  density?: ViewDensity
  /** ISO date YYYY-MM-DD treated as Today (defaults to local current date) */
  todayDate?: string
  /** Currently selected shift ID (e.g. open in Shift Editor drawer) */
  selectedShiftId?: string | null
  /** Highlighted shift IDs (e.g. focused from Conflict Inspector) */
  highlightedShiftIds?: ReadonlySet<string>
  /** Click handler to open the shift editor drawer */
  onShiftClick?: (shift: Shift) => void
  /** Quick-create handler when clicking '+' in an employee or open-shifts cell */
  onCreateShift?: (employeeId: string | null, date: string) => void
  /** Drag-and-drop mutation handlers */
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
  /** Optional callback fired after a drop resolves and executes */
  onDropComplete?: (action: ShiftDropAction, preview: DropHoverPreview) => void
  className?: string
}

export function WeeklyScheduleGrid({
  weekStart,
  employees,
  shifts,
  allShifts,
  allEmployees,
  timeOff,
  conflicts,
  weekMetrics,
  density = "comfortable",
  todayDate,
  selectedShiftId = null,
  highlightedShiftIds,
  onShiftClick,
  onCreateShift,
  onMoveShift,
  onDuplicateShift,
  onSwapShifts,
  onDropComplete,
  className,
}: WeeklyScheduleGridProps) {
  const dndContextId = useId()
  const effectiveAllShifts = allShifts ?? shifts
  const effectiveAllEmployees = allEmployees ?? employees
  const resolvedToday = todayDate ?? getLocalTodayIsoDate()
  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart])

  // DnD live interaction state
  const [activeShiftId, setActiveShiftId] = useState<string | null>(null)
  const [overTarget, setOverTarget] = useState<ParsedDropTarget | null>(
    null,
  )
  const [isAltPressed, setIsAltPressed] = useState(false)

  // Track Alt / Option key live while a drag is in progress for duplicate mode
  useEffect(() => {
    if (!activeShiftId) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Alt" || e.altKey) {
        setIsAltPressed(true)
      }
    }
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Alt" || !e.altKey) {
        setIsAltPressed(false)
      }
    }
    const handleWindowBlur = () => {
      setIsAltPressed(false)
    }

    window.addEventListener("keydown", handleKeyDown)
    window.addEventListener("keyup", handleKeyUp)
    window.addEventListener("blur", handleWindowBlur)

    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("keyup", handleKeyUp)
      window.removeEventListener("blur", handleWindowBlur)
    }
  }, [activeShiftId])

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    }),
    useSensor(KeyboardSensor, {
      keyboardCodes: {
        start: [KeyboardCode.Space],
        cancel: [KeyboardCode.Esc],
        end: [KeyboardCode.Space, KeyboardCode.Enter],
      },
    }),
  )

  // Derived conflicts map by shiftId
  const resolvedConflicts = useMemo(() => {
    if (conflicts) return conflicts
    return detectConflicts(effectiveAllShifts, effectiveAllEmployees, timeOff)
  }, [conflicts, effectiveAllShifts, effectiveAllEmployees, timeOff])

  const conflictsByShiftId = useMemo(() => {
    const map = new Map<string, ScheduleConflict[]>()
    for (const conflict of resolvedConflicts) {
      for (const shiftId of conflict.shiftIds) {
        const existing = map.get(shiftId)
        if (existing) {
          existing.push(conflict)
        } else {
          map.set(shiftId, [conflict])
        }
      }
    }
    return map
  }, [resolvedConflicts])

  // Partition visible shifts into Open Shifts by date and Assigned Shifts by (employeeId, date)
  const { openShiftsByDate, openShiftTotal, assignedByCell } =
    useMemo(() => {
      const openMap = new Map<string, Shift[]>()
      const cellMap = new Map<string, Shift[]>()
      let openCount = 0

      for (const shift of shifts) {
        if (shift.employeeId === null) {
          openCount += 1
          const list = openMap.get(shift.date)
          if (list) list.push(shift)
          else openMap.set(shift.date, [shift])
        } else {
          const key = `${shift.employeeId}:${shift.date}`
          const list = cellMap.get(key)
          if (list) list.push(shift)
          else cellMap.set(key, [shift])
        }
      }

      return {
        openShiftsByDate: openMap,
        openShiftTotal: openCount,
        assignedByCell: cellMap,
      }
    }, [shifts])

  // Per-employee & per-day metrics (prefer precomputed weekMetrics when supplied)
  const employeeMetricsMap = useMemo(() => {
    const map: Record<string, EmployeeWeekMetrics> = {}
    for (const emp of employees) {
      map[emp.id] =
        weekMetrics?.byEmployee[emp.id] ??
        computeEmployeeMetrics(effectiveAllShifts, emp, weekStart)
    }
    return map
  }, [employees, weekMetrics, effectiveAllShifts, weekStart])

  const { dayMetricsMap, footerTotalHours, footerTotalCost } =
    useMemo(() => {
      const map: Record<string, DayMetrics> = {}
      let sumHours = 0
      let sumCost = 0

      for (const date of weekDays) {
        const dayMetric =
          weekMetrics?.byDay[date] ??
          computeDayMetrics(effectiveAllShifts, effectiveAllEmployees, date)
        map[date] = dayMetric
        sumHours += dayMetric.totalHours
        sumCost += dayMetric.laborCost
      }

      return {
        dayMetricsMap: map,
        footerTotalHours: weekMetrics?.totalScheduledHours ?? sumHours,
        footerTotalCost: weekMetrics?.estimatedLaborCost ?? sumCost,
      }
    }, [weekDays, weekMetrics, effectiveAllShifts, effectiveAllEmployees])

  const activeShift = useMemo(
    () =>
      activeShiftId
        ? effectiveAllShifts.find((s) => s.id === activeShiftId) ?? null
        : null,
    [activeShiftId, effectiveAllShifts],
  )

  // Live hover drop-zone preview
  const liveDropPreview = useMemo<DropHoverPreview | null>(() => {
    if (!activeShiftId || !overTarget) return null
    return getDropHoverPreview({
      shifts: effectiveAllShifts,
      employees: effectiveAllEmployees,
      timeOff,
      draggedShiftId: activeShiftId,
      target: overTarget,
      altKey: isAltPressed,
    })
  }, [
    activeShiftId,
    overTarget,
    effectiveAllShifts,
    effectiveAllEmployees,
    timeOff,
    isAltPressed,
  ])

  // Accessibility screen-reader announcements
  const announcements = useMemo<Announcements>(
    () => ({
      onDragStart({ active }) {
        const shiftId = parseShiftDragId(active.id)
        const shift = shiftId
          ? effectiveAllShifts.find((s) => s.id === shiftId)
          : null
        if (!shift) return "Picked up shift."
        return `Picked up ${ROLE_LABELS[shift.role]} shift ${shift.startTime} to ${shift.endTime} on ${shift.date}.`
      },
      onDragOver({ over }) {
        if (!over) return "Shift is not over a drop zone."
        const parsed = parseDropTargetId(over.id)
        if (!parsed) return ""
        if (parsed.kind === "open") {
          return `Over Open Shifts on ${parsed.date}.`
        }
        if (parsed.kind === "cell") {
          const emp = effectiveAllEmployees.find(
            (e) => e.id === parsed.employeeId,
          )
          return `Over ${emp?.name ?? "employee"} on ${parsed.date}.`
        }
        return "Over another shift to swap or stack."
      },
      onDragEnd({ over }) {
        if (!over) return "Shift drop cancelled."
        return "Shift dropped."
      },
      onDragCancel() {
        return "Shift drag cancelled."
      },
    }),
    [effectiveAllShifts, effectiveAllEmployees],
  )

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const shiftId = parseShiftDragId(event.active.id)
    setActiveShiftId(shiftId)
    setOverTarget(null)
    setIsAltPressed(hasAltModifier(event.activatorEvent))
  }, [])

  const handleDragOver = useCallback((event: DragOverEvent) => {
    if (!event.over) {
      setOverTarget(null)
      return
    }
    setOverTarget(parseDropTargetId(event.over.id))
  }, [])

  const handleDragCancel = useCallback((_event: DragCancelEvent) => {
    setActiveShiftId(null)
    setOverTarget(null)
    setIsAltPressed(false)
  }, [])

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const draggedShiftId = parseShiftDragId(event.active.id)
      const parsedTarget = event.over ? parseDropTargetId(event.over.id) : null
      const altActive = isAltPressed || hasAltModifier(event.activatorEvent)

      setActiveShiftId(null)
      setOverTarget(null)
      setIsAltPressed(false)

      if (!draggedShiftId || !parsedTarget) return

      const preview = getDropHoverPreview({
        shifts: effectiveAllShifts,
        employees: effectiveAllEmployees,
        timeOff,
        draggedShiftId,
        target: parsedTarget,
        altKey: altActive,
      })

      const executed = executeShiftDrop(preview.action, {
        onMoveShift,
        onDuplicateShift,
        onSwapShifts,
      })

      if (executed) {
        onDropComplete?.(preview.action, preview)
      }
    },
    [
      isAltPressed,
      effectiveAllShifts,
      effectiveAllEmployees,
      timeOff,
      onMoveShift,
      onDuplicateShift,
      onSwapShifts,
      onDropComplete,
    ],
  )

  const activeOverShiftId =
    overTarget?.kind === "shift" ? overTarget.shiftId : null

  return (
    <DndContext
      id={dndContextId}
      sensors={sensors}
      collisionDetection={scheduleCollisionDetection}
      accessibility={{ announcements }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div
        data-slot="weekly-schedule-grid"
        data-testid="weekly-schedule-grid"
        data-density={density}
        className={cn(
          "relative isolate w-full overflow-x-auto rounded-xl border border-[#e5d8f6] bg-[#fffefe]",
          className,
        )}
      >
        <div className="min-w-[1256px]">
          {/* Row 1: Sticky Day Headers */}
          <div
            data-slot="grid-day-headers"
            className="sticky top-0 z-30 grid grid-cols-[220px_repeat(7,minmax(148px,1fr))] border-b border-[#e5d8f6] bg-[#fffefe]"
          >
            {/* Top-left Corner */}
            <div className="sticky left-0 z-40 flex flex-col justify-center border-r border-[#e5d8f6] bg-[#faf9fa] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-label-caps text-[#1e0b3a]">
                  Team Member
                </span>
                <span className="rounded-full bg-[#f1ecff] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#40137c]">
                  {employees.length}
                </span>
              </div>
              <span className="mt-0.5 text-[11px] text-[#6b6580]">
                Drag shifts &middot; Alt+Drag to copy
              </span>
            </div>

            {/* Mon–Sun Day Headers */}
            {weekDays.map((date, idx) => {
              const { month, dayNum } = formatDayHeaderDate(date)
              const dayLabel = DAY_LABELS[idx]
              const isWeekend = idx >= 5
              const isToday = date === resolvedToday

              return (
                <div
                  key={date}
                  data-testid={`day-header-${date}`}
                  data-weekend={isWeekend ? "true" : "false"}
                  data-today={isToday ? "true" : "false"}
                  className={cn(
                    "relative flex flex-col items-start justify-center border-r border-[#e5d8f6] px-3 py-2 last:border-r-0",
                    isWeekend ? "bg-[#f6f6f3]" : "bg-[#fffefe]",
                    isToday &&
                      "bg-[#f1ecff]/45 before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-[#7e3dd4]",
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className={cn(
                        "text-label-caps",
                        isToday ? "text-[#7e3dd4]" : "text-[#6b6580]",
                      )}
                    >
                      {dayLabel}
                    </span>
                    {isToday && (
                      <span
                        data-testid="today-indicator"
                        className="rounded-full bg-[#f1ecff] px-1.5 py-px text-[9px] font-bold tracking-[0.06em] text-[#40137c] uppercase ring-1 ring-[#7e3dd4]/30"
                      >
                        Today
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span
                      className={cn(
                        "font-mono text-[14px] font-semibold tabular-nums",
                        isToday ? "text-[#40137c]" : "text-[#1e0b3a]",
                      )}
                    >
                      {month} {dayNum}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Row 2: Pinned Open Shifts Lane */}
          <div
            data-slot="open-shifts-lane"
            data-testid="open-shifts-lane"
            className="grid grid-cols-[220px_repeat(7,minmax(148px,1fr))]"
          >
            {/* Open Shifts Lane Rail Header */}
            <div className="sticky left-0 z-20 flex flex-col justify-center gap-1 border-r border-b border-[#e5d8f6] bg-[#faf9fa] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold text-[#1e0b3a]">
                  Open Shifts
                </span>
                <span
                  data-testid="open-shifts-count"
                  className={cn(
                    "inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.04em] tabular-nums uppercase",
                    openShiftTotal > 0
                      ? "bg-accent-volt text-on-accent-volt"
                      : "bg-[#f2f2ec] text-[#6b6580]",
                  )}
                >
                  {openShiftTotal} open
                </span>
              </div>
              <span className="text-[11px] leading-snug text-[#6b6580]">
                Drag onto staff or drop to unassign
              </span>
            </div>

            {weekDays.map((date, idx) => {
              const cellOpenShifts = openShiftsByDate.get(date) ?? []
              const isOpenCellOver =
                overTarget?.kind === "open" && overTarget.date === date

              return (
                <OpenShiftDayCell
                  key={date}
                  date={date}
                  shifts={cellOpenShifts}
                  conflictsByShiftId={conflictsByShiftId}
                  density={density}
                  isWeekend={idx >= 5}
                  isToday={date === resolvedToday}
                  isDraggingAny={activeShiftId !== null}
                  dropPreview={isOpenCellOver ? liveDropPreview : null}
                  activeOverShiftId={activeOverShiftId}
                  shiftDropPreview={liveDropPreview}
                  selectedShiftId={selectedShiftId}
                  highlightedShiftIds={highlightedShiftIds}
                  onShiftClick={onShiftClick}
                  onCreateShift={onCreateShift}
                />
              )
            })}
          </div>

          {/* Employee Schedule Rows */}
          {employees.length === 0 ? (
            <div
              data-testid="grid-empty-state"
              className="flex items-center justify-center border-b border-[#e5d8f6] bg-[#fffefe] px-6 py-12 text-center"
            >
              <div className="max-w-sm">
                <p className="text-title-sm text-[#1e0b3a]">
                  No team members match these filters
                </p>
                <p className="mt-1 text-caption text-[#6b6580]">
                  Clear the search query or role filter to view the full weekly
                  schedule.
                </p>
              </div>
            </div>
          ) : (
            employees.map((employee) => {
              const empMetrics = employeeMetricsMap[employee.id]

              return (
                <div
                  key={employee.id}
                  data-slot="employee-row"
                  data-testid={`employee-row-${employee.id}`}
                  className="grid grid-cols-[220px_repeat(7,minmax(148px,1fr))]"
                >
                  <EmployeeRailCell
                    employee={employee}
                    metrics={empMetrics}
                    density={density}
                  />

                  {weekDays.map((date, idx) => {
                    const cellKey = `${employee.id}:${date}`
                    const cellShifts = assignedByCell.get(cellKey) ?? []
                    const approvedPto = hasApprovedPtoOnDate(
                      timeOff,
                      employee.id,
                      date,
                    )

                    const isDirectCellOver =
                      overTarget?.kind === "cell" &&
                      overTarget.employeeId === employee.id &&
                      overTarget.date === date

                    const isStackOverShiftInCell =
                      overTarget?.kind === "shift" &&
                      liveDropPreview?.action.type === "move" &&
                      liveDropPreview.action.targetEmployeeId === employee.id &&
                      liveDropPreview.action.targetDate === date

                    return (
                      <EmployeeDayCell
                        key={date}
                        employee={employee}
                        date={date}
                        shifts={cellShifts}
                        approvedPto={approvedPto}
                        conflictsByShiftId={conflictsByShiftId}
                        density={density}
                        isWeekend={idx >= 5}
                        isToday={date === resolvedToday}
                        isDraggingAny={activeShiftId !== null}
                        dropPreview={
                          isDirectCellOver || isStackOverShiftInCell
                            ? liveDropPreview
                            : null
                        }
                        activeOverShiftId={activeOverShiftId}
                        shiftDropPreview={
                          isStackOverShiftInCell ? null : liveDropPreview
                        }
                        selectedShiftId={selectedShiftId}
                        highlightedShiftIds={highlightedShiftIds}
                        onShiftClick={onShiftClick}
                        onCreateShift={onCreateShift}
                      />
                    )
                  })}
                </div>
              )
            })
          )}

          {/* Sticky Daily Labor & Coverage Footer */}
          <DailyLaborFooter
            weekDays={weekDays}
            dayMetricsMap={dayMetricsMap}
            totalHours={footerTotalHours}
            totalCost={footerTotalCost}
            todayDate={resolvedToday}
          />
        </div>
      </div>

      {/* Smooth DragOverlay */}
      <DragOverlay dropAnimation={SPRING_DROP_ANIMATION}>
        {activeShift ? (
          <div className="w-[156px]">
            <ShiftCardView
              shift={activeShift}
              density={density}
              isOverlay
              isDuplicating={isAltPressed}
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
