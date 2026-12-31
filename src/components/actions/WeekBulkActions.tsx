import { useCallback, useMemo, useState } from "react"
import {
  Alert02Icon,
  AlertCircleIcon,
  ArrowDown01Icon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Copy01Icon,
  Dollar01Icon,
  MagicWand01Icon,
  SentIcon,
  SparklesIcon,
  Undo02Icon,
  UserCheck01Icon,
} from "@hugeicons/core-free-icons"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Icon } from "@/components/ui/icon"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import {
  addDays,
  autoFillOpenShifts as runAutoFillPreview,
  computeWeekMetrics,
  copyPreviousWeek as runCopyPreviousWeekPreview,
  detectConflicts,
  formatWeekRange,
  getIsoDayOfWeek,
  getWeekStart,
  hasApprovedPtoOnDate,
  parseIsoDate,
  shiftWeek,
} from "@/lib/schedule/engine"
import {
  DAY_LABELS,
  ROLE_LABELS,
  type AutoFillProposal,
  type Employee,
  type Location,
  type Role,
  type Shift,
  type TimeOffRequest,
  type WeekMetrics,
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

const ROLE_PILL_CLASSES: Record<Role, string> = {
  barista:
    "border-role-barista-border bg-role-barista-bg text-role-barista-ink",
  kitchen:
    "border-role-kitchen-border bg-role-kitchen-bg text-role-kitchen-ink",
  frontdesk:
    "border-role-frontdesk-border bg-role-frontdesk-bg text-role-frontdesk-ink",
  manager:
    "border-role-manager-border bg-role-manager-bg text-role-manager-ink",
}

export type BulkActionDialogKind =
  | "copy-previous-week"
  | "auto-fill"
  | "publish"
  | "reset-demo"
  | null

export interface WeekBulkActionsProps {
  /** All shifts across weeks (used to compute live Copy Previous Week & Auto-Fill previews). */
  shifts: readonly Shift[]
  /** Available employees (used for Auto-Fill preview and labor metrics). */
  employees: readonly Employee[]
  /** Available locations (used for labor budget summary). */
  locations: readonly Location[]
  /** Time-off requests (used for PTO conflict previews and Auto-Fill eligibility). */
  timeOff: readonly TimeOffRequest[]
  /** Active ISO week start date (YYYY-MM-DD, Monday). */
  weekStart: string
  /** Active location ID or "all". */
  locationId: string
  /** Optional pre-computed metrics for the active week/location. Computed automatically if omitted. */
  metrics?: WeekMetrics
  /** Visual layout: compact dropdown popover (default, fits FilterBar slot) or inline action bar. */
  layout?: "dropdown" | "bar"
  /** Optional externally controlled active confirmation dialog (e.g. opening Publish from TopNavBar). */
  activeDialog?: BulkActionDialogKind
  /** Called whenever the active confirmation dialog opens or closes. */
  onActiveDialogChange?: (dialog: BulkActionDialogKind) => void
  /** Called when the manager confirms Copy Previous Week. */
  onCopyPreviousWeek: (options: { skipPtoConflicts: boolean }) => void
  /** Called when the manager confirms Auto-Fill Open Shifts. */
  onAutoFillOpenShifts: (proposals: readonly AutoFillProposal[]) => void
  /** Called when the manager confirms Publish Schedule. */
  onPublishSchedule: () => void
  /** Called when the manager confirms Reset Demo Data. */
  onResetDemoData: () => void
  /** Optional callback to open the Conflict Inspector directly from the Publish dialog warning. */
  onOpenConflictInspector?: () => void
  className?: string
}

function formatHours(hours: number): string {
  const safe = Number.isFinite(hours) ? Math.max(0, hours) : 0
  const rounded = Math.round(safe * 100) / 100
  const text = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(rounded * 10 === Math.round(rounded * 10) ? 1 : 2)
  return `${text}h`
}

function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0
  const hasCents = Math.abs(Math.round(safe * 100) % 100) > 0
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe)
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

export function WeekBulkActions({
  shifts,
  employees,
  locations,
  timeOff,
  weekStart,
  locationId,
  metrics: providedMetrics,
  layout = "dropdown",
  activeDialog: controlledDialog,
  onActiveDialogChange,
  onCopyPreviousWeek,
  onAutoFillOpenShifts,
  onPublishSchedule,
  onResetDemoData,
  onOpenConflictInspector,
  className,
}: WeekBulkActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [internalDialog, setInternalDialog] =
    useState<BulkActionDialogKind>(null)
  const [skipPtoConflicts, setSkipPtoConflicts] = useState(true)

  const activeDialog =
    controlledDialog !== undefined ? controlledDialog : internalDialog

  const setActiveDialog = useCallback(
    (next: BulkActionDialogKind) => {
      if (controlledDialog === undefined) {
        setInternalDialog(next)
      }
      onActiveDialogChange?.(next)
    },
    [controlledDialog, onActiveDialogChange],
  )

  const openDialog = (kind: Exclude<BulkActionDialogKind, null>) => {
    setMenuOpen(false)
    setActiveDialog(kind)
  }

  const closeDialog = () => {
    setActiveDialog(null)
  }

  const metrics = useMemo(
    () =>
      providedMetrics ??
      computeWeekMetrics(
        shifts,
        employees,
        locations,
        timeOff,
        weekStart,
        locationId,
      ),
    [providedMetrics, shifts, employees, locations, timeOff, weekStart, locationId],
  )

  const previousWeekStart = useMemo(
    () => shiftWeek(weekStart, -1),
    [weekStart],
  )

  // Live preview for Copy Previous Week dialog
  const copyPreview = useMemo(() => {
    if (activeDialog !== "copy-previous-week") return null
    return runCopyPreviousWeekPreview(shifts, timeOff, weekStart, {
      locationId,
      skipPtoConflicts,
    })
  }, [activeDialog, shifts, timeOff, weekStart, locationId, skipPtoConflicts])

  // Count how many source shifts collide with approved PTO in the target week (even when checkbox is off)
  const ptoCollisionCount = useMemo(() => {
    if (activeDialog !== "copy-previous-week") return 0
    const normalizedPrev = getWeekStart(previousWeekStart)
    const isAll = !locationId || locationId === "all"
    let count = 0
    for (const shift of shifts) {
      if (shift.employeeId === null) continue
      if (getWeekStart(shift.date) !== normalizedPrev) continue
      if (!isAll && shift.locationId !== locationId) continue
      const targetDate = addDays(shift.date, 7)
      if (hasApprovedPtoOnDate(timeOff, shift.employeeId, targetDate)) {
        count += 1
      }
    }
    return count
  }, [activeDialog, shifts, timeOff, previousWeekStart, locationId])

  // Live preview for Auto-Fill Open Shifts dialog
  const autoFillPreview = useMemo(() => {
    if (activeDialog !== "auto-fill") return null
    return runAutoFillPreview(shifts, employees, timeOff, weekStart, locationId)
  }, [activeDialog, shifts, employees, timeOff, weekStart, locationId])

  // Current-week hard conflicts for Publish confirmation warning
  const publishHardConflicts = useMemo(() => {
    if (activeDialog !== "publish") return []
    const normalizedWeek = getWeekStart(weekStart)
    const isAll = !locationId || locationId === "all"
    const scopedShiftIds = new Set(
      shifts
        .filter(
          (s) =>
            getWeekStart(s.date) === normalizedWeek &&
            (isAll || s.locationId === locationId),
        )
        .map((s) => s.id),
    )
    return detectConflicts(shifts, employees, timeOff).filter(
      (c) =>
        c.severity === "error" &&
        c.weekStart === normalizedWeek &&
        c.shiftIds.some((id) => scopedShiftIds.has(id)),
    )
  }, [activeDialog, shifts, employees, timeOff, weekStart, locationId])

  const locationLabel = useMemo(() => {
    if (locationId === "all") return "All Locations"
    return locations.find((l) => l.id === locationId)?.name ?? locationId
  }, [locationId, locations])

  const handleConfirmCopy = () => {
    onCopyPreviousWeek({ skipPtoConflicts })
    closeDialog()
  }

  const handleConfirmAutoFill = () => {
    if (!autoFillPreview) return
    onAutoFillOpenShifts(autoFillPreview.proposals)
    closeDialog()
  }

  const handleConfirmPublish = () => {
    onPublishSchedule()
    closeDialog()
  }

  const handleConfirmReset = () => {
    onResetDemoData()
    closeDialog()
  }

  return (
    <div className={cn("inline-flex items-center gap-1.5", className)}>
      {layout === "bar" ? (
        <div
          role="group"
          aria-label="Week bulk actions"
          className="flex flex-wrap items-center gap-1.5"
        >
          <Button
            type="button"
            variant="soft"
            size="sm"
            onClick={() => openDialog("copy-previous-week")}
            className="h-8 rounded-lg text-xs font-semibold"
          >
            <Icon icon={Copy01Icon} className="size-3.5" aria-hidden="true" />
            Copy Previous Week
          </Button>
          <Button
            type="button"
            variant="soft"
            size="sm"
            onClick={() => openDialog("auto-fill")}
            className="h-8 rounded-lg text-xs font-semibold"
          >
            <Icon
              icon={MagicWand01Icon}
              className="size-3.5"
              aria-hidden="true"
            />
            Auto-Fill Open Shifts
            {metrics.openShiftCount > 0 ? (
              <Badge
                variant="volt"
                className="h-4 min-w-4 px-1 font-mono text-[10px] tracking-normal tabular-nums"
              >
                {metrics.openShiftCount}
              </Badge>
            ) : null}
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => openDialog("publish")}
            className="h-8 rounded-lg text-xs font-semibold"
          >
            <Icon icon={SentIcon} className="size-3.5" aria-hidden="true" />
            Publish Schedule
            {metrics.draftShiftCount > 0 ? (
              <Badge
                variant="volt"
                className="h-4 min-w-4 px-1 font-mono text-[10px] tracking-normal tabular-nums"
              >
                {metrics.draftShiftCount}
              </Badge>
            ) : null}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => openDialog("reset-demo")}
            className="h-8 rounded-lg text-xs font-medium text-on-surface-muted hover:text-error"
          >
            <Icon icon={Undo02Icon} className="size-3.5" aria-hidden="true" />
            Reset Demo
          </Button>
        </div>
      ) : (
        <Popover open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="soft"
                size="sm"
                data-testid="bulk-actions-trigger"
                aria-label="Week actions"
                className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
              />
            }
          >
            <Icon
              icon={SparklesIcon}
              className="size-3.5 text-primary"
              aria-hidden="true"
            />
            <span>Week Actions</span>
            <Icon
              icon={ArrowDown01Icon}
              className="size-3.5 opacity-75"
              aria-hidden="true"
            />
          </PopoverTrigger>

          <PopoverContent
            align="end"
            sideOffset={6}
            data-testid="bulk-actions-menu"
            className="z-40 w-72 rounded-xl border border-border bg-background p-1.5 text-foreground shadow-drag ring-0"
          >
            <PopoverHeader className="px-2.5 pt-1.5 pb-1">
              <PopoverTitle className="text-label-caps text-on-surface-muted">
                Week Workflows
              </PopoverTitle>
              <PopoverDescription className="text-caption text-on-surface-muted">
                {formatWeekRange(weekStart)} · {locationLabel}
              </PopoverDescription>
            </PopoverHeader>

            <div className="mt-1 flex flex-col gap-0.5">
              <button
                type="button"
                onClick={() => openDialog("copy-previous-week")}
                className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-120 hover:bg-primary-container/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary-container text-on-primary-container">
                  <Icon icon={Copy01Icon} className="size-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-foreground">
                    Copy Previous Week
                  </span>
                  <span className="text-caption block text-on-surface-muted">
                    Clone last week&apos;s shifts as drafts
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => openDialog("auto-fill")}
                className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-120 hover:bg-primary-container/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary-container text-on-primary-container">
                  <Icon
              icon={MagicWand01Icon}
              className="size-3.5"
              aria-hidden="true"
            />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Auto-Fill Open Shifts
                    </span>
                    {metrics.openShiftCount > 0 ? (
                      <Badge
                        variant="volt"
                        className="h-4 min-w-4 px-1.5 font-mono text-[10px] tracking-normal tabular-nums"
                      >
                        {metrics.openShiftCount}
                      </Badge>
                    ) : null}
                  </span>
                  <span className="text-caption block text-on-surface-muted">
                    Preview OT-safe coverage assignments
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => openDialog("publish")}
                className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-120 hover:bg-primary-container/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                  <Icon icon={SentIcon} className="size-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Publish Schedule
                    </span>
                    {metrics.draftShiftCount > 0 ? (
                      <Badge
                        variant="volt"
                        className="h-4 min-w-4 px-1.5 font-mono text-[10px] tracking-normal tabular-nums"
                      >
                        {metrics.draftShiftCount}
                      </Badge>
                    ) : null}
                  </span>
                  <span className="text-caption block text-on-surface-muted">
                    Notify staff &amp; review labor summary
                  </span>
                </span>
              </button>

              <Separator className="my-1 bg-border/80" />

              <button
                type="button"
                onClick={() => openDialog("reset-demo")}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-error transition-colors duration-120 hover:bg-error-container/60 focus-visible:ring-2 focus-visible:ring-destructive/40 focus-visible:outline-none"
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-error-container text-on-error-container">
                  <Icon icon={Undo02Icon} className="size-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold">
                    Reset Demo Data
                  </span>
                  <span className="text-caption block text-on-error-container/80">
                    Restore Roast &amp; Hearth 3-week seed
                  </span>
                </span>
              </button>
            </div>
          </PopoverContent>
        </Popover>
      )}

      {/* ===================================================================
          Dialog 1: Copy Previous Week
         =================================================================== */}
      <Dialog
        open={activeDialog === "copy-previous-week"}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeDialog()
        }}
      >
        <DialogContent
          data-testid="copy-previous-week-dialog"
          className="z-50 border border-border bg-background p-5 text-foreground shadow-drag ring-0 sm:max-w-[460px]"
        >
          <DialogHeader>
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary-container text-on-primary-container">
                <Icon icon={Copy01Icon} className="size-4" aria-hidden="true" />
              </span>
              <div>
                <DialogTitle className="text-headline-md text-[17px] font-bold text-foreground">
                  Copy Previous Week
                </DialogTitle>
                <DialogDescription className="text-caption mt-0.5 text-on-surface-muted">
                  Clone shifts as drafts into {locationLabel}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-3.5">
            {/* Week Transition Pill */}
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-subtle px-3 py-2 text-xs font-semibold">
              <span className="font-mono text-on-surface-muted tabular-nums">
                {formatWeekRange(previousWeekStart)}
              </span>
              <Icon
                icon={ArrowRight02Icon}
                className="size-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span className="font-mono text-foreground tabular-nums">
                {formatWeekRange(weekStart)}
              </span>
            </div>

            {/* Preview Counts */}
            {copyPreview ? (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-border bg-background px-3 py-2.5">
                  <span className="text-label-caps block text-on-surface-muted">
                    To Copy
                  </span>
                  <span
                    data-testid="copy-preview-count"
                    className="text-metric-md mt-1 block text-primary"
                  >
                    {copyPreview.copiedShifts.length}
                  </span>
                  <span className="text-caption text-on-surface-muted">
                    as drafts
                  </span>
                </div>

                <div className="rounded-lg border border-border bg-background px-3 py-2.5">
                  <span className="text-label-caps block text-on-surface-muted">
                    Duplicates
                  </span>
                  <span className="text-metric-md mt-1 block text-foreground">
                    {copyPreview.skippedDuplicateShifts.length}
                  </span>
                  <span className="text-caption text-on-surface-muted">
                    skipped
                  </span>
                </div>

                <div className="rounded-lg border border-border bg-background px-3 py-2.5">
                  <span className="text-label-caps block text-on-surface-muted">
                    PTO Conflicts
                  </span>
                  <span
                    data-testid="copy-preview-pto-count"
                    className={cn(
                      "text-metric-md mt-1 block",
                      ptoCollisionCount > 0 ? "text-warning" : "text-foreground",
                    )}
                  >
                    {skipPtoConflicts
                      ? copyPreview.skippedPtoShifts.length
                      : ptoCollisionCount}
                  </span>
                  <span className="text-caption text-on-surface-muted">
                    {skipPtoConflicts ? "will skip" : "will warn"}
                  </span>
                </div>
              </div>
            ) : null}

            {/* Skip Approved PTO Checkbox */}
            <label
              htmlFor="copy-skip-pto-checkbox"
              className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface-subtle p-3 transition-colors hover:border-primary/50"
            >
              <Checkbox
                id="copy-skip-pto-checkbox"
                checked={skipPtoConflicts}
                onCheckedChange={(checked) =>
                  setSkipPtoConflicts(checked === true)
                }
                className="mt-0.5"
              />
              <span className="space-y-0.5">
                <span className="block text-sm font-semibold text-foreground">
                  Skip approved PTO conflicts
                </span>
                <span className="text-caption block text-on-surface-muted">
                  {ptoCollisionCount > 0
                    ? `${ptoCollisionCount} ${ptoCollisionCount === 1 ? "shift" : "shifts"} from last week ${ptoCollisionCount === 1 ? "collides" : "collide"} with approved time off.`
                    : "Automatically omit shifts where an employee has approved time off."}
                </span>
              </span>
            </label>

            {copyPreview && copyPreview.copiedShifts.length === 0 ? (
              <p className="text-caption rounded-lg border border-border bg-surface-warm px-3 py-2 text-on-surface-muted">
                No new shifts to copy from {formatWeekRange(previousWeekStart)}.
                All eligible shifts are already scheduled or skipped.
              </p>
            ) : null}
          </div>

          <DialogFooter className="-mx-5 -mb-5 border-t border-border bg-surface-subtle px-5 py-3.5">
            <Button type="button" variant="outline" onClick={closeDialog}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="default"
              disabled={!copyPreview || copyPreview.copiedShifts.length === 0}
              onClick={handleConfirmCopy}
              className="rounded-xl bg-primary font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              Copy{" "}
              <span className="font-mono tabular-nums">
                {copyPreview?.copiedShifts.length ?? 0}
              </span>{" "}
              {copyPreview?.copiedShifts.length === 1 ? "Shift" : "Shifts"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===================================================================
          Dialog 2: Auto-Fill Open Shifts (Preview Before Applying)
         =================================================================== */}
      <Dialog
        open={activeDialog === "auto-fill"}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeDialog()
        }}
      >
        <DialogContent
          data-testid="auto-fill-dialog"
          className="z-50 border border-border bg-background p-5 text-foreground shadow-drag ring-0 sm:max-w-[520px]"
        >
          <DialogHeader>
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary-container text-on-primary-container">
                <Icon
                  icon={MagicWand01Icon}
                  className="size-4"
                  aria-hidden="true"
                />
              </span>
              <div>
                <DialogTitle className="text-headline-md text-[17px] font-bold text-foreground">
                  Auto-Fill Open Shifts
                </DialogTitle>
                <DialogDescription className="text-caption mt-0.5 text-on-surface-muted">
                  Proposed assignments matching role, availability, PTO, and 40h
                  overtime cap
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {autoFillPreview ? (
            <div className="space-y-3">
              {/* Proposal Summary Bar */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-subtle px-3 py-2">
                <div className="flex items-center gap-2">
                  <Icon
                    icon={UserCheck01Icon}
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-foreground">
                    <span
                      data-testid="autofill-proposal-count"
                      className="font-mono tabular-nums"
                    >
                      {autoFillPreview.proposals.length}
                    </span>{" "}
                    proposed{" "}
                    {autoFillPreview.proposals.length === 1
                      ? "assignment"
                      : "assignments"}
                  </span>
                </div>
                {autoFillPreview.unfilledShiftIds.length > 0 ? (
                  <Badge
                    variant="warning"
                    className="font-mono tracking-normal normal-case tabular-nums"
                  >
                    {autoFillPreview.unfilledShiftIds.length} unfilled
                  </Badge>
                ) : autoFillPreview.proposals.length > 0 ? (
                  <Badge variant="published">100% Covered</Badge>
                ) : null}
              </div>

              {/* Proposals List */}
              {autoFillPreview.proposals.length > 0 ? (
                <ul
                  aria-label="Proposed open shift assignments"
                  className="max-h-64 space-y-2 overflow-y-auto pr-0.5"
                >
                  {autoFillPreview.proposals.map((proposal) => (
                    <li
                      key={proposal.shiftId}
                      data-testid={`autofill-proposal-${proposal.shiftId}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2.5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground">
                            {formatShortDate(proposal.date)}
                          </span>
                          <span className="text-metric-sm font-semibold text-foreground">
                            {proposal.startTime}–{proposal.endTime}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2 py-px text-[10px] font-bold tracking-[0.04em] uppercase",
                              ROLE_PILL_CLASSES[proposal.role],
                            )}
                          >
                            {ROLE_LABELS[proposal.role]}
                          </span>
                        </div>
                        <p className="text-caption truncate text-on-surface-muted">
                          {proposal.reason}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="text-xs font-bold text-primary">
                          {proposal.employeeName}
                        </p>
                        <p className="text-metric-sm text-on-surface-muted">
                          {formatHours(proposal.projectedWeeklyHours)}/wk
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex flex-col items-center rounded-xl border border-border bg-surface-subtle px-4 py-6 text-center">
                  <Icon
                    icon={CheckmarkCircle02Icon}
                    className="size-6 text-success"
                    aria-hidden="true"
                  />
                  <p className="text-body-medium mt-2 font-semibold text-foreground">
                    {metrics.openShiftCount === 0
                      ? "No open shifts to fill"
                      : "No eligible candidates found"}
                  </p>
                  <p className="text-caption mt-0.5 max-w-[320px] text-on-surface-muted">
                    {metrics.openShiftCount === 0
                      ? `All shifts for ${formatWeekRange(weekStart)} are already assigned.`
                      : "Remaining open shifts cannot be auto-assigned without violating availability, PTO, turnaround, or overtime caps."}
                  </p>
                </div>
              )}

              {autoFillPreview.unfilledShiftIds.length > 0 &&
              autoFillPreview.proposals.length > 0 ? (
                <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning-container px-3 py-2 text-xs text-on-warning-container">
                  <Icon
                    icon={Alert02Icon}
                    className="mt-0.5 size-3.5 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-mono tabular-nums">
                      {autoFillPreview.unfilledShiftIds.length}
                    </strong>{" "}
                    open{" "}
                    {autoFillPreview.unfilledShiftIds.length === 1
                      ? "shift"
                      : "shifts"}{" "}
                    will stay unassigned because no available team member can
                    cover without a conflict or overtime.
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          <DialogFooter className="-mx-5 -mb-5 border-t border-border bg-surface-subtle px-5 py-3.5">
            <Button type="button" variant="outline" onClick={closeDialog}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="default"
              disabled={
                !autoFillPreview || autoFillPreview.proposals.length === 0
              }
              onClick={handleConfirmAutoFill}
              className="rounded-xl bg-primary font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              Apply{" "}
              <span className="font-mono tabular-nums">
                {autoFillPreview?.proposals.length ?? 0}
              </span>{" "}
              {autoFillPreview?.proposals.length === 1
                ? "Assignment"
                : "Assignments"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===================================================================
          Dialog 3: Publish Schedule Confirmation
         =================================================================== */}
      <Dialog
        open={activeDialog === "publish"}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeDialog()
        }}
      >
        <DialogContent
          data-testid="publish-schedule-dialog"
          className="z-50 border border-border bg-background p-5 text-foreground shadow-drag ring-0 sm:max-w-[480px]"
        >
          <DialogHeader>
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Icon icon={SentIcon} className="size-4" aria-hidden="true" />
              </span>
              <div>
                <DialogTitle className="text-headline-md text-[17px] font-bold text-foreground">
                  Publish Schedule
                </DialogTitle>
                <DialogDescription className="text-caption mt-0.5 text-on-surface-muted">
                  {formatWeekRange(weekStart)} · {locationLabel}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-3.5">
            {/* Summary Metrics Grid */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2.5">
                <span className="text-label-caps block text-on-surface-muted">
                  Draft Shifts
                </span>
                <div className="mt-1 flex items-center gap-1.5">
                  <span
                    data-testid="publish-draft-summary-count"
                    className="text-metric-md text-foreground"
                  >
                    {metrics.draftShiftCount}
                  </span>
                  {metrics.draftShiftCount > 0 ? (
                    <Badge variant="volt" className="px-1.5 text-[9px]">
                      New
                    </Badge>
                  ) : null}
                </div>
                <span className="text-caption text-on-surface-muted">
                  to publish
                </span>
              </div>

              <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2.5">
                <span className="text-label-caps flex items-center gap-1 text-on-surface-muted">
                  <Icon icon={Clock01Icon} className="size-3" aria-hidden="true" />
                  Total Hours
                </span>
                <span
                  data-testid="publish-hours-summary"
                  className="text-metric-md mt-1 block text-foreground"
                >
                  {formatHours(metrics.totalScheduledHours)}
                </span>
                <span className="text-caption text-on-surface-muted">
                  {metrics.totalOvertimeHours > 0
                    ? `+${formatHours(metrics.totalOvertimeHours)} OT`
                    : "Within 40h cap"}
                </span>
              </div>

              <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2.5">
                <span className="text-label-caps flex items-center gap-1 text-on-surface-muted">
                  <Icon
                    icon={Dollar01Icon}
                    className="size-3"
                    aria-hidden="true"
                  />
                  Est. Labor
                </span>
                <span
                  data-testid="publish-labor-cost-summary"
                  className="text-metric-md mt-1 block text-foreground"
                >
                  {formatCurrency(metrics.estimatedLaborCost)}
                </span>
                <span className="text-caption text-on-surface-muted">
                  {metrics.weeklyBudget > 0
                    ? `of ${formatCurrency(metrics.weeklyBudget)}`
                    : "projected"}
                </span>
              </div>
            </div>

            {/* Hard Conflict Warning Banner */}
            {metrics.hardConflictCount > 0 ? (
              <div
                role="alert"
                data-testid="publish-conflict-warning"
                className="rounded-lg border border-error/35 bg-error-container p-3 text-on-error-container"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Icon
                      icon={AlertCircleIcon}
                      className="mt-0.5 size-4 shrink-0 text-error"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="text-xs font-bold">
                        {metrics.hardConflictCount} unresolved hard{" "}
                        {metrics.hardConflictCount === 1
                          ? "conflict"
                          : "conflicts"}{" "}
                        remain
                      </p>
                      <p className="text-xs opacity-90">
                        Publishing now will notify employees with overlapping
                        shifts, approved PTO collisions, or overtime over 40h.
                      </p>
                    </div>
                  </div>
                </div>

                {publishHardConflicts.length > 0 ? (
                  <ul className="mt-2 space-y-0.5 border-t border-error/20 pt-2 text-xs">
                    {publishHardConflicts.slice(0, 3).map((conflict) => (
                      <li key={conflict.id} className="truncate font-medium">
                        • {conflict.message}
                      </li>
                    ))}
                    {publishHardConflicts.length > 3 ? (
                      <li className="text-[11px] opacity-80">
                        +{publishHardConflicts.length - 3} more hard conflicts
                      </li>
                    ) : null}
                  </ul>
                ) : null}

                {onOpenConflictInspector ? (
                  <div className="mt-2.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        closeDialog()
                        onOpenConflictInspector()
                      }}
                      className="border-error/40 bg-background text-on-error-container hover:bg-background/80"
                    >
                      Review Conflicts
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : metrics.warningCount > 0 ? (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning-container p-3 text-xs text-on-warning-container"
              >
                <Icon
                  icon={Alert02Icon}
                  className="mt-0.5 size-4 shrink-0 text-warning"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-mono tabular-nums">
                    {metrics.warningCount}
                  </strong>{" "}
                  scheduling{" "}
                  {metrics.warningCount === 1 ? "warning" : "warnings"}{" "}
                  (approaching OT, short turnaround, or availability). No hard
                  conflicts detected.
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-success-container/55 px-3 py-2.5 text-xs font-medium text-on-success-container">
                <Icon
                  icon={CheckmarkCircle02Icon}
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />
                <span>All clear — no scheduling conflicts detected.</span>
              </div>
            )}

            {metrics.draftShiftCount === 0 ? (
              <p className="text-caption text-on-surface-muted">
                Every shift in this week is already published.
              </p>
            ) : null}
          </div>

          <DialogFooter className="-mx-5 -mb-5 border-t border-border bg-surface-subtle px-5 py-3.5">
            <Button type="button" variant="outline" onClick={closeDialog}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="default"
              disabled={metrics.draftShiftCount === 0}
              onClick={handleConfirmPublish}
              className="rounded-xl bg-primary font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <Icon icon={SentIcon} className="size-3.5" aria-hidden="true" />
              Publish{" "}
              <span className="font-mono tabular-nums">
                {metrics.draftShiftCount}
              </span>{" "}
              {metrics.draftShiftCount === 1 ? "Draft" : "Drafts"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===================================================================
          Dialog 4: Reset Demo Data Confirmation
         =================================================================== */}
      <Dialog
        open={activeDialog === "reset-demo"}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeDialog()
        }}
      >
        <DialogContent
          data-testid="reset-demo-dialog"
          className="z-50 border border-border bg-background p-5 text-foreground shadow-drag ring-0 sm:max-w-[420px]"
        >
          <DialogHeader>
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-error-container text-on-error-container">
                <Icon icon={Undo02Icon} className="size-4" aria-hidden="true" />
              </span>
              <div>
                <DialogTitle className="text-headline-md text-[17px] font-bold text-foreground">
                  Reset Demo Data?
                </DialogTitle>
                <DialogDescription className="text-caption mt-0.5 text-on-surface-muted">
                  Restore the default Roast &amp; Hearth Bakery schedule
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <p className="text-body-base text-sm text-on-surface-muted">
            This clears all locally saved shift edits, filters, and undo history,
            and resets the workspace to the original 3-week demo dataset.
          </p>

          <DialogFooter className="-mx-5 -mb-5 border-t border-border bg-surface-subtle px-5 py-3.5">
            <Button type="button" variant="outline" onClick={closeDialog}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmReset}
              className="rounded-xl font-semibold"
            >
              Reset Demo Data
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
