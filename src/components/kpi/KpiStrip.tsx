import {
  Alert02Icon,
  CalendarAdd01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Dollar01Icon,
} from "@hugeicons/core-free-icons"

import { Badge } from "@/components/ui/badge"
import { Icon } from "@/components/ui/icon"
import type { FilterStatus, WeekMetrics } from "@/lib/schedule/types"
import { cn } from "@/lib/utils"

export interface KpiStripProps {
  /** Computed weekly labor, hours, open shift, and conflict metrics. */
  metrics: WeekMetrics
  /** Current active status filter so clickable cards show pressed/active state. */
  activeStatusFilter?: FilterStatus
  /** Called when the Open Shifts KPI card is clicked. */
  onOpenShiftsClick?: () => void
  /** Called when the Conflicts & Overtime KPI card is clicked. */
  onConflictsClick?: () => void
  className?: string
}

export type BudgetHealthStatus = "ok" | "warning" | "over"

export function formatKpiHours(hours: number): string {
  const safe = Number.isFinite(hours) ? Math.max(0, hours) : 0
  const rounded = Math.round(safe * 100) / 100
  const formatted = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(rounded * 10 === Math.round(rounded * 10) ? 1 : 2)
  return `${formatted}h`
}

export function formatKpiCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0
  const hasCents = Math.abs(Math.round(safe * 100) % 100) > 0
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe)
}

export function getBudgetHealthStatus(
  estimatedLaborCost: number,
  weeklyBudget: number,
  utilizationPct: number,
): BudgetHealthStatus {
  if (weeklyBudget > 0 && estimatedLaborCost > weeklyBudget) {
    return "over"
  }
  if (utilizationPct >= 90) {
    return "warning"
  }
  return "ok"
}

export function KpiStrip({
  metrics,
  activeStatusFilter = "all",
  onOpenShiftsClick,
  onConflictsClick,
  className,
}: KpiStripProps) {
  const budgetStatus = getBudgetHealthStatus(
    metrics.estimatedLaborCost,
    metrics.weeklyBudget,
    metrics.budgetUtilizationPct,
  )

  const clampedProgressPct = Math.min(
    100,
    Math.max(0, Number.isFinite(metrics.budgetUtilizationPct) ? metrics.budgetUtilizationPct : 0),
  )

  const isOpenFilterActive = activeStatusFilter === "open"
  const isConflictsFilterActive = activeStatusFilter === "conflicts"

  const progressBarFillClass =
    budgetStatus === "over"
      ? "bg-error"
      : budgetStatus === "warning"
        ? "bg-warning"
        : "bg-primary"

  const budgetVarianceText =
    metrics.weeklyBudget <= 0
      ? "No weekly budget set"
      : budgetStatus === "over"
        ? `Over budget by ${formatKpiCurrency(Math.abs(metrics.budgetVariance))}`
        : `${formatKpiCurrency(Math.max(0, metrics.budgetVariance))} remaining`

  const hasHardConflicts = metrics.hardConflictCount > 0
  const hasWarnings = metrics.warningCount > 0
  const hasAnyConflict = metrics.conflictCount > 0

  return (
    <section
      aria-label="Weekly schedule KPIs"
      className={cn(
        "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4",
        className,
      )}
    >
      {/* 1. Scheduled Hours */}
      <div
        data-testid="kpi-scheduled-hours"
        className="flex flex-col justify-between rounded-lg border border-border bg-background px-4 py-3"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-label-caps text-on-surface-muted">
            Scheduled Hours
          </span>
          <Icon
            icon={Clock01Icon}
            className="size-3.5 shrink-0 text-on-surface-muted"
            aria-hidden="true"
          />
        </div>

        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <span className="text-metric-md text-foreground">
            {formatKpiHours(metrics.totalScheduledHours)}
          </span>
          {metrics.totalOvertimeHours > 0 ? (
            <Badge
              variant="warning"
              className="font-mono text-[11px] tracking-normal normal-case tabular-nums"
            >
              +{formatKpiHours(metrics.totalOvertimeHours)} OT
            </Badge>
          ) : null}
        </div>

        <p className="text-caption mt-1 text-on-surface-muted">
          <span className="text-metric-sm text-foreground">
            {metrics.assignedShiftCount}
          </span>{" "}
          assigned {metrics.assignedShiftCount === 1 ? "shift" : "shifts"}
          {metrics.totalOvertimeHours > 0 ? " · Overtime active" : " · Within 40h cap"}
        </p>
      </div>

      {/* 2. Est. Labor Cost vs Weekly Budget */}
      <div
        data-testid="kpi-labor-cost"
        data-budget-status={budgetStatus}
        className="flex flex-col justify-between rounded-lg border border-border bg-background px-4 py-3"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-label-caps text-on-surface-muted">
            Est. Labor Cost
          </span>
          <span
            className={cn(
              "text-metric-sm inline-flex items-center gap-1 font-semibold",
              budgetStatus === "over"
                ? "text-error"
                : budgetStatus === "warning"
                  ? "text-warning"
                  : "text-on-surface-muted",
            )}
          >
            <Icon
              icon={Dollar01Icon}
              className="size-3 shrink-0"
              aria-hidden="true"
            />
            {metrics.weeklyBudget > 0
              ? `${metrics.budgetUtilizationPct.toFixed(1)}%`
              : "—"}
          </span>
        </div>

        <div className="mt-1.5 flex items-baseline gap-1.5">
          <span className="text-metric-md text-foreground">
            {formatKpiCurrency(metrics.estimatedLaborCost)}
          </span>
          {metrics.weeklyBudget > 0 ? (
            <span className="text-metric-sm text-on-surface-muted">
              / {formatKpiCurrency(metrics.weeklyBudget)}
            </span>
          ) : null}
        </div>

        <div className="mt-2 space-y-1">
          <div
            role="progressbar"
            aria-label="Weekly labor budget utilization"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(metrics.budgetUtilizationPct)}
            className="h-1.5 w-full overflow-hidden rounded-full bg-surface-warm-strong"
          >
            <div
              data-testid="kpi-budget-bar-fill"
              data-budget-status={budgetStatus}
              className={cn(
                "h-full rounded-full transition-[width,background-color] duration-150 ease-standard",
                progressBarFillClass,
              )}
              style={{ width: `${clampedProgressPct}%` }}
            />
          </div>

          <p
            className={cn(
              "text-caption",
              budgetStatus === "over"
                ? "font-semibold text-error"
                : budgetStatus === "warning"
                  ? "font-medium text-warning"
                  : "text-on-surface-muted",
            )}
          >
            {budgetVarianceText}
          </p>
        </div>
      </div>

      {/* 3. Open Shifts (Clickable to filter open shifts) */}
      <button
        type="button"
        data-testid="kpi-open-shifts"
        onClick={onOpenShiftsClick}
        aria-pressed={isOpenFilterActive}
        aria-label={`Open Shifts: ${metrics.openShiftCount}. Click to filter open shifts.`}
        className={cn(
          "group flex cursor-pointer flex-col justify-between rounded-lg border px-4 py-3 text-left transition-[border-color,background-color,box-shadow] duration-150 ease-standard outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/50",
          isOpenFilterActive
            ? "border-primary bg-primary-container/60 ring-1 ring-primary"
            : "border-border bg-background hover:border-primary/60 hover:bg-surface-subtle",
        )}
      >
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-label-caps text-on-surface-muted">
            Open Shifts
          </span>
          {metrics.openShiftCount > 0 ? (
            <Badge variant="volt">Needs cover</Badge>
          ) : (
            <Badge variant="published">Covered</Badge>
          )}
        </div>

        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <span className="text-metric-md text-foreground">
            {metrics.openShiftCount}
          </span>
          <Icon
            icon={CalendarAdd01Icon}
            className={cn(
              "size-4 shrink-0 transition-colors duration-150",
              isOpenFilterActive
                ? "text-primary"
                : "text-on-surface-muted group-hover:text-primary",
            )}
            aria-hidden="true"
          />
        </div>

        <p className="text-caption mt-1 text-on-surface-muted">
          {metrics.openShiftCount > 0 ? (
            <>
              <span className="text-metric-sm text-foreground">
                {formatKpiHours(metrics.totalOpenHours)}
              </span>{" "}
              unassigned · {isOpenFilterActive ? "Filter active" : "Filter open"}
            </>
          ) : (
            "All weekly shifts assigned"
          )}
        </p>
      </button>

      {/* 4. Conflicts & Overtime (Clickable to toggle conflicts filter / open inspector) */}
      <button
        type="button"
        data-testid="kpi-conflicts"
        onClick={onConflictsClick}
        aria-pressed={isConflictsFilterActive}
        aria-label={`Conflicts and Overtime: ${metrics.conflictCount}. Click to view conflicts.`}
        className={cn(
          "group flex cursor-pointer flex-col justify-between rounded-lg border px-4 py-3 text-left transition-[border-color,background-color,box-shadow] duration-150 ease-standard outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/50",
          isConflictsFilterActive
            ? "border-primary bg-primary-container/60 ring-1 ring-primary"
            : hasHardConflicts
              ? "border-error/40 bg-background hover:border-error hover:bg-error-container/25"
              : hasWarnings
                ? "border-warning/40 bg-background hover:border-warning hover:bg-warning-container/25"
                : "border-border bg-background hover:border-primary/60 hover:bg-surface-subtle",
        )}
      >
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-label-caps text-on-surface-muted">
            Conflicts / OT
          </span>
          {hasHardConflicts ? (
            <Badge variant="destructive">
              {metrics.hardConflictCount}{" "}
              {metrics.hardConflictCount === 1 ? "error" : "errors"}
            </Badge>
          ) : hasWarnings ? (
            <Badge variant="warning">
              {metrics.warningCount}{" "}
              {metrics.warningCount === 1 ? "warning" : "warnings"}
            </Badge>
          ) : (
            <Badge variant="published">All clear</Badge>
          )}
        </div>

        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <span
            className={cn(
              "text-metric-md",
              hasHardConflicts
                ? "text-error"
                : hasWarnings
                  ? "text-warning"
                  : "text-foreground",
            )}
          >
            {metrics.conflictCount}
          </span>
          {hasAnyConflict ? (
            <Icon
              icon={Alert02Icon}
              className={cn(
                "size-4 shrink-0",
                hasHardConflicts ? "text-error" : "text-warning",
              )}
              aria-hidden="true"
            />
          ) : (
            <Icon
              icon={CheckmarkCircle02Icon}
              className="size-4 shrink-0 text-success"
              aria-hidden="true"
            />
          )}
        </div>

        <p className="text-caption mt-1 text-on-surface-muted">
          {hasAnyConflict ? (
            <>
              <span className="text-metric-sm text-foreground">
                {metrics.hardConflictCount}
              </span>{" "}
              hard ·{" "}
              <span className="text-metric-sm text-foreground">
                {metrics.warningCount}
              </span>{" "}
              {metrics.warningCount === 1 ? "warn" : "warns"}
              {metrics.totalOvertimeHours > 0
                ? ` · ${formatKpiHours(metrics.totalOvertimeHours)} OT`
                : ""}
            </>
          ) : (
            "No overlaps, PTO, or OT alerts"
          )}
        </p>
      </button>
    </section>
  )
}
