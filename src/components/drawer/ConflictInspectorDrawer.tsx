import { useMemo, useState } from "react"
import {
  Alert02Icon,
  AlertCircleIcon,
  ArrowUpRight01Icon,
  CalendarOffIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Layers01Icon,
  UserMinus01Icon,
} from "@hugeicons/core-free-icons"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Icon, type IconData } from "@/components/ui/icon"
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
  formatWeekRange,
  getIsoDayOfWeek,
  parseIsoDate,
} from "@/lib/schedule/engine"
import {
  DAY_LABELS,
  ROLE_LABELS,
  type ConflictType,
  type Employee,
  type Role,
  type ScheduleConflict,
  type Shift,
} from "@/lib/schedule/types"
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

const CONFLICT_TYPE_META: Record<
  ConflictType,
  {
    label: string
    icon: IconData
  }
> = {
  overlap: { label: "Overlap", icon: Layers01Icon },
  pto: { label: "Approved PTO", icon: CalendarOffIcon },
  overtime: { label: "Overtime (>40h)", icon: Clock01Icon },
  "overtime-warning": { label: "Approaching OT", icon: Clock01Icon },
  "short-turnaround": { label: "Short Turnaround", icon: Alert02Icon },
  unavailable: { label: "Outside Availability", icon: CalendarOffIcon },
}

const ROLE_BADGE_CLASSES: Record<Role, string> = {
  barista:
    "border-role-barista-border bg-role-barista-bg text-role-barista-ink",
  kitchen:
    "border-role-kitchen-border bg-role-kitchen-bg text-role-kitchen-ink",
  frontdesk:
    "border-role-frontdesk-border bg-role-frontdesk-bg text-role-frontdesk-ink",
  manager:
    "border-role-manager-border bg-role-manager-bg text-role-manager-ink",
}

export type ConflictSeverityFilter = "all" | "error" | "warning"

export interface ConflictInspectorDrawerProps {
  /** Controls whether the right-hand slide-over inspector is open. */
  open: boolean
  /** Called when the drawer opens or closes. */
  onOpenChange: (open: boolean) => void
  /** Conflicts for the active week (and location). */
  conflicts: readonly ScheduleConflict[]
  /** Schedule shifts used to show shift times, roles, and resolve quick-fix targets. */
  shifts: readonly Shift[]
  /** Employees used to display names and initials. */
  employees: readonly Employee[]
  /** Active ISO week start (YYYY-MM-DD) for header context. */
  weekStart?: string
  /** Called when the manager clicks "Inspect Shift" on a conflict or individual shift pill. */
  onInspectShift: (shiftId: string, conflict: ScheduleConflict) => void
  /** Called when the manager clicks "Unassign to Open" on a conflict. */
  onUnassignShift: (shiftId: string, conflict: ScheduleConflict) => void
  className?: string
}

function formatShortDate(dateStr: string): string {
  try {
    const date = parseIsoDate(dateStr)
    const dow = getIsoDayOfWeek(dateStr)
    return `${DAY_LABELS[dow]} ${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`
  } catch {
    return dateStr
  }
}

/**
 * Picks the most actionable shift to inspect or unassign for a conflict:
 * prefers the latest draft shift involved (e.g., an added double-booked or Saturday OT shift),
 * otherwise falls back to the last shift listed in `conflict.shiftIds`.
 */
export function resolvePrimaryConflictShiftId(
  conflict: ScheduleConflict,
  shiftMap: ReadonlyMap<string, Shift>,
): string {
  const matched = conflict.shiftIds
    .map((id) => shiftMap.get(id))
    .filter((s): s is Shift => s !== undefined)

  for (let i = matched.length - 1; i >= 0; i -= 1) {
    if (matched[i].status === "draft") {
      return matched[i].id
    }
  }

  return conflict.shiftIds[conflict.shiftIds.length - 1]
}

export function ConflictInspectorDrawer({
  open,
  onOpenChange,
  conflicts,
  shifts,
  employees,
  weekStart,
  onInspectShift,
  onUnassignShift,
  className,
}: ConflictInspectorDrawerProps) {
  const [severityFilter, setSeverityFilter] =
    useState<ConflictSeverityFilter>("all")

  const shiftMap = useMemo(() => {
    const map = new Map<string, Shift>()
    for (const shift of shifts) {
      map.set(shift.id, shift)
    }
    return map
  }, [shifts])

  const employeeMap = useMemo(() => {
    const map = new Map<string, Employee>()
    for (const emp of employees) {
      map.set(emp.id, emp)
    }
    return map
  }, [employees])

  const hardConflicts = useMemo(
    () => conflicts.filter((c) => c.severity === "error"),
    [conflicts],
  )
  const warnings = useMemo(
    () => conflicts.filter((c) => c.severity === "warning"),
    [conflicts],
  )

  const showHardSection =
    severityFilter !== "warning" && hardConflicts.length > 0
  const showWarningSection =
    severityFilter !== "error" && warnings.length > 0

  const renderConflictCard = (conflict: ScheduleConflict) => {
    const isError = conflict.severity === "error"
    const employee = employeeMap.get(conflict.employeeId)
    const empName = employee?.name ?? conflict.employeeId
    const empInitials =
      employee?.initials ?? empName.slice(0, 2).toUpperCase()
    const meta = CONFLICT_TYPE_META[conflict.type]
    const primaryShiftId = resolvePrimaryConflictShiftId(conflict, shiftMap)
    const affectedShifts = conflict.shiftIds
      .map((id) => shiftMap.get(id))
      .filter((s): s is Shift => s !== undefined)

    return (
      <article
        key={conflict.id}
        data-testid={`conflict-item-${conflict.id}`}
        data-severity={conflict.severity}
        data-conflict-type={conflict.type}
        className={cn(
          "rounded-lg border bg-background p-3.5 transition-colors duration-150 ease-standard",
          isError
            ? "border-error/30 bg-error-container/15"
            : "border-warning/35 bg-warning-container/20",
        )}
      >
        {/* Top Row: Employee + Conflict Type Badge */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                isError
                  ? "bg-error-container text-on-error-container ring-1 ring-error/25"
                  : "bg-warning-container text-on-warning-container ring-1 ring-warning/25",
              )}
            >
              {empInitials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {empName}
              </p>
              <p className="text-caption text-on-surface-muted">
                {formatShortDate(conflict.date)}
              </p>
            </div>
          </div>

          <Badge
            variant={isError ? "destructive" : "warning"}
            className="shrink-0 gap-1"
          >
            <Icon icon={meta.icon} className="size-3" aria-hidden="true" />
            {meta.label}
          </Badge>
        </div>

        {/* Conflict Message & Details */}
        <div className="mt-2.5 space-y-0.5">
          <p
            className={cn(
              "text-sm font-semibold leading-snug",
              isError ? "text-on-error-container" : "text-on-warning-container",
            )}
          >
            {conflict.message}
          </p>
          {conflict.details ? (
            <p className="text-caption text-on-surface-muted">
              {conflict.details}
            </p>
          ) : null}
        </div>

        {/* Affected Shifts Summary Pills */}
        {affectedShifts.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {affectedShifts.slice(0, 3).map((shift) => (
              <button
                key={shift.id}
                type="button"
                onClick={() => onInspectShift(shift.id, conflict)}
                title={`Inspect ${ROLE_LABELS[shift.role]} shift (${shift.startTime}\u2013${shift.endTime})`}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                  ROLE_BADGE_CLASSES[shift.role],
                )}
              >
                <span className="font-mono tabular-nums">
                  {formatShortDate(shift.date)} · {shift.startTime}–
                  {shift.endTime}
                </span>
                <span className="font-semibold">{ROLE_LABELS[shift.role]}</span>
                {shift.status === "draft" ? (
                  <span className="rounded bg-accent-volt px-1 text-[9px] font-bold text-on-accent-volt uppercase">
                    Draft
                  </span>
                ) : null}
              </button>
            ))}
            {affectedShifts.length > 3 ? (
              <span className="text-caption self-center text-on-surface-muted">
                +{affectedShifts.length - 3} more
              </span>
            ) : null}
          </div>
        ) : null}

        {/* One-Click Quick Fix Actions */}
        <div className="mt-3 flex items-center gap-2 border-t border-border/60 pt-2.5">
          <Button
            type="button"
            variant="soft"
            size="sm"
            onClick={() => onInspectShift(primaryShiftId, conflict)}
            className="h-8 flex-1 rounded-lg text-xs font-semibold"
          >
            <Icon
              icon={ArrowUpRight01Icon}
              className="size-3.5"
              aria-hidden="true"
            />
            Inspect Shift
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onUnassignShift(primaryShiftId, conflict)}
            className="h-8 flex-1 rounded-lg border-border text-xs font-semibold hover:border-foreground hover:bg-surface-subtle"
          >
            <Icon
              icon={UserMinus01Icon}
              className="size-3.5"
              aria-hidden="true"
            />
            Unassign to Open
          </Button>
        </div>
      </article>
    )
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="conflict-inspector-drawer"
        className={cn(
          "w-full gap-0 border-l border-border bg-background p-0 text-foreground sm:max-w-[420px]",
          className,
        )}
      >
        {/* Header */}
        <SheetHeader className="border-b border-border bg-surface-subtle px-5 py-4 pr-12">
          <div className="flex items-center gap-2">
            <SheetTitle className="text-headline-md text-[18px] font-bold text-foreground">
              Conflict Inspector
            </SheetTitle>
            {conflicts.length > 0 ? (
              <Badge
                variant={hardConflicts.length > 0 ? "destructive" : "warning"}
                className="font-mono tracking-normal tabular-nums"
              >
                {conflicts.length}
              </Badge>
            ) : (
              <Badge variant="published">All Clear</Badge>
            )}
          </div>
          <SheetDescription className="text-caption text-on-surface-muted">
            {weekStart
              ? `Schedule alerts for ${formatWeekRange(weekStart)}`
              : "Review current-week conflicts and apply one-click quick fixes."}
          </SheetDescription>

          {/* Summary Severity Filter Tabs */}
          {conflicts.length > 0 ? (
            <div
              role="group"
              aria-label="Filter conflicts by severity"
              className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg border border-border/70 bg-surface-warm-strong p-0.5"
            >
              {(
                [
                  { id: "all", label: "All", count: conflicts.length },
                  { id: "error", label: "Hard", count: hardConflicts.length },
                  { id: "warning", label: "Warnings", count: warnings.length },
                ] as const
              ).map((tab) => {
                const isSelected = severityFilter === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={isSelected}
                    data-severity-filter={tab.id}
                    onClick={() => setSeverityFilter(tab.id)}
                    className={cn(
                      "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs transition-[color,background-color,box-shadow] duration-120 ease-standard outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                      isSelected
                        ? "bg-background font-semibold text-foreground ring-1 ring-border"
                        : "font-medium text-on-surface-muted hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[11px] tabular-nums opacity-80">
                      {tab.count}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </SheetHeader>

        {/* Scrollable Conflicts List */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {conflicts.length === 0 ? (
            <div
              data-testid="conflict-inspector-empty"
              className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface-subtle px-5 py-10 text-center"
            >
              <div className="flex size-11 items-center justify-center rounded-full bg-success-container text-on-success-container">
                <Icon
                  icon={CheckmarkCircle02Icon}
                  className="size-5"
                  aria-hidden="true"
                />
              </div>
              <h3 className="text-title-sm mt-3 text-foreground">
                No conflicts this week
              </h3>
              <p className="text-caption mt-1 max-w-[260px] text-on-surface-muted">
                Every shift respects approved PTO, availability windows, 10h
                rest turnarounds, and the 40h overtime cap.
              </p>
            </div>
          ) : !showHardSection && !showWarningSection ? (
            <div className="rounded-xl border border-border bg-surface-subtle px-4 py-8 text-center">
              <p className="text-body-medium text-foreground">
                No {severityFilter === "error" ? "hard conflicts" : "warnings"}{" "}
                in this view.
              </p>
              <Button
                type="button"
                variant="soft"
                size="sm"
                onClick={() => setSeverityFilter("all")}
                className="mt-3 rounded-lg"
              >
                Show all {conflicts.length} alerts
              </Button>
            </div>
          ) : (
            <>
              {showHardSection ? (
                <section
                  aria-label="Hard conflicts"
                  data-testid="hard-conflicts-section"
                  className="space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Icon
                        icon={AlertCircleIcon}
                        className="size-4 text-error"
                        aria-hidden="true"
                      />
                      <h3 className="text-label-caps text-on-error-container">
                        Hard Conflicts
                      </h3>
                    </div>
                    <Badge
                      variant="destructive"
                      className="font-mono tracking-normal tabular-nums"
                    >
                      {hardConflicts.length}
                    </Badge>
                  </div>
                  <div className="space-y-2.5">
                    {hardConflicts.map(renderConflictCard)}
                  </div>
                </section>
              ) : null}

              {showHardSection && showWarningSection ? (
                <Separator className="bg-border/70" />
              ) : null}

              {showWarningSection ? (
                <section
                  aria-label="Warnings"
                  data-testid="warnings-section"
                  className="space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Icon
                        icon={Alert02Icon}
                        className="size-4 text-warning"
                        aria-hidden="true"
                      />
                      <h3 className="text-label-caps text-on-warning-container">
                        Warnings
                      </h3>
                    </div>
                    <Badge
                      variant="warning"
                      className="font-mono tracking-normal tabular-nums"
                    >
                      {warnings.length}
                    </Badge>
                  </div>
                  <div className="space-y-2.5">
                    {warnings.map(renderConflictCard)}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>

        {/* Footer */}
        <SheetFooter className="border-t border-border bg-surface-subtle px-5 py-3">
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-caption text-on-surface-muted">
              <span className="text-metric-sm font-semibold text-foreground">
                {hardConflicts.length}
              </span>{" "}
              hard ·{" "}
              <span className="text-metric-sm font-semibold text-foreground">
                {warnings.length}
              </span>{" "}
              {warnings.length === 1 ? "warning" : "warnings"}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Done
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
