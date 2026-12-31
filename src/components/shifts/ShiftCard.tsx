import {
  useCallback,
  type HTMLAttributes,
  type KeyboardEvent,
  type KeyboardEventHandler,
  type MouseEvent,
  type Ref,
} from "react"
import { useDraggable, useDroppable } from "@dnd-kit/core"
import {
  Alert02Icon,
  AlertCircleIcon,
  ArrowLeftRightIcon,
  Coffee02Icon,
  Copy01Icon,
  StickyNote01Icon,
} from "@hugeicons/core-free-icons"
import { Icon } from "@/components/ui/icon"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  makeShiftDragId,
  makeShiftDropId,
  type DropHoverPreview,
  type DropTargetData,
  type ShiftDragData,
} from "@/lib/dnd/scheduleDnd"
import {
  ROLE_LABELS,
  shiftDurationHours,
  type Role,
  type ScheduleConflict,
  type Shift,
  type ViewDensity,
} from "@/lib/schedule"
import { cn } from "@/lib/utils"

export interface RoleVisualStyle {
  cardBg: string
  cardInk: string
  cardBorder: string
  accentBar: string
  badgeBg: string
  badgeInk: string
  badgeBorder: string
}

/**
 * Role washes strictly following DESIGN.md:
 * - Barista:    #f1ecff bg / #40137c ink / #c4b0f5 border
 * - Kitchen:    #fef3c7 bg / #78350f ink / #f5d08a border
 * - Front Desk: #dcfce7 bg / #14532d ink / #86efac border
 * - Manager:    #fce7f3 bg / #831843 ink / #f5a9d0 border
 */
export const ROLE_VISUAL_STYLES: Record<Role, RoleVisualStyle> = {
  barista: {
    cardBg: "bg-role-barista-bg",
    cardInk: "text-role-barista-ink",
    cardBorder: "border-role-barista-border",
    accentBar: "bg-[#7e3dd4]",
    badgeBg: "bg-role-barista-bg",
    badgeInk: "text-role-barista-ink",
    badgeBorder: "border-role-barista-border",
  },
  kitchen: {
    cardBg: "bg-role-kitchen-bg",
    cardInk: "text-role-kitchen-ink",
    cardBorder: "border-role-kitchen-border",
    accentBar: "bg-[#b45309]",
    badgeBg: "bg-role-kitchen-bg",
    badgeInk: "text-role-kitchen-ink",
    badgeBorder: "border-role-kitchen-border",
  },
  frontdesk: {
    cardBg: "bg-role-frontdesk-bg",
    cardInk: "text-role-frontdesk-ink",
    cardBorder: "border-role-frontdesk-border",
    accentBar: "bg-[#15803d]",
    badgeBg: "bg-role-frontdesk-bg",
    badgeInk: "text-role-frontdesk-ink",
    badgeBorder: "border-role-frontdesk-border",
  },
  manager: {
    cardBg: "bg-role-manager-bg",
    cardInk: "text-role-manager-ink",
    cardBorder: "border-role-manager-border",
    accentBar: "bg-[#b8248f]",
    badgeBg: "bg-role-manager-bg",
    badgeInk: "text-role-manager-ink",
    badgeBorder: "border-role-manager-border",
  },
}

export function formatShiftTimeRange(
  startTime: string,
  endTime: string,
): string {
  return `${startTime}\u2013${endTime}`
}

export function formatCompactHours(hours: number): string {
  const formatted = Number.isInteger(hours)
    ? String(hours)
    : hours.toFixed(1).replace(/\.0$/, "")
  return `${formatted}h`
}

export interface ShiftCardViewProps {
  shift: Shift
  conflicts?: readonly ScheduleConflict[]
  density?: ViewDensity
  isOpenShift?: boolean
  isDragging?: boolean
  isOverlay?: boolean
  isDuplicating?: boolean
  isSelected?: boolean
  isHighlighted?: boolean
  dropPreview?: DropHoverPreview | null
  onClick?: (shift: Shift) => void
  className?: string
  /** Internal ref & interaction bindings provided by draggable `ShiftCard` */
  cardRef?: Ref<HTMLDivElement>
  dragAttributes?: HTMLAttributes<HTMLDivElement>
  dragListeners?: Record<string, unknown>
}

/**
 * Pure presentational tactile shift card adhering to Homebase DESIGN.md.
 * Used directly inside DragOverlay and wrapped by draggable `ShiftCard`.
 */
export function ShiftCardView({
  shift,
  conflicts = [],
  density = "comfortable",
  isOpenShift = shift.employeeId === null,
  isDragging = false,
  isOverlay = false,
  isDuplicating = false,
  isSelected = false,
  isHighlighted = false,
  dropPreview = null,
  onClick,
  className,
  cardRef,
  dragAttributes,
  dragListeners,
}: ShiftCardViewProps) {
  const roleStyle = ROLE_VISUAL_STYLES[shift.role]
  const durationHours = shiftDurationHours(shift)
  const timeRange = formatShiftTimeRange(shift.startTime, shift.endTime)
  const roleLabel = ROLE_LABELS[shift.role]
  const isCompact = density === "compact"
  const isDraft = shift.status === "draft"
  const hasNotes = shift.notes.trim().length > 0

  const hardConflicts = conflicts.filter((c) => c.severity === "error")
  const warningConflicts = conflicts.filter((c) => c.severity === "warning")
  const hasHardConflict = hardConflicts.length > 0
  const hasWarningOnly = !hasHardConflict && warningConflicts.length > 0
  const conflictSummary = conflicts.map((c) => c.message).join(" \u2022 ")

  const isSwapTarget = dropPreview?.status === "swap"
  const isConflictTarget = dropPreview?.status === "conflict"
  const isDuplicateTarget = dropPreview?.status === "duplicate"
  const isWarningTarget = dropPreview?.status === "warning"

  const ariaParts = [
    `${roleLabel} shift`,
    timeRange,
    formatCompactHours(durationHours),
    isOpenShift ? "open shift" : null,
    isDraft ? "draft" : "published",
    hasHardConflict
      ? `conflict: ${hardConflicts[0].message}`
      : hasWarningOnly
        ? `warning: ${warningConflicts[0].message}`
        : null,
  ].filter(Boolean)

  const handleClick = (e: MouseEvent<HTMLDivElement>) => {
    e.stopPropagation()
    onClick?.(shift)
  }

  const listenerKeyDown = dragListeners?.onKeyDown as
    | KeyboardEventHandler<HTMLDivElement>
    | undefined

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    listenerKeyDown?.(e)
    if (!e.defaultPrevented && e.key === "Enter") {
      e.preventDefault()
      e.stopPropagation()
      onClick?.(shift)
    }
  }

  return (
    <div
      ref={cardRef}
      {...dragAttributes}
      {...(dragListeners as HTMLAttributes<HTMLDivElement> | undefined)}
      role={isOverlay ? undefined : "button"}
      tabIndex={isOverlay ? -1 : 0}
      aria-label={isOverlay ? undefined : ariaParts.join(", ")}
      aria-hidden={isOverlay ? true : undefined}
      data-slot="shift-card"
      data-shift-id={shift.id}
      data-role={shift.role}
      data-status={shift.status}
      data-open={isOpenShift ? "true" : "false"}
      data-density={density}
      data-dragging={isDragging ? "true" : "false"}
      data-overlay={isOverlay ? "true" : "false"}
      data-conflict={
        hasHardConflict ? "error" : hasWarningOnly ? "warning" : "none"
      }
      data-drop-preview={dropPreview?.status ?? "idle"}
      onClick={isOverlay ? undefined : handleClick}
      onKeyDown={isOverlay ? undefined : handleKeyDown}
      className={cn(
        "group/shift relative flex w-full flex-col overflow-hidden rounded-[8px] border text-left select-none touch-none",
        "transition-[transform,box-shadow,border-color,opacity,background-color] duration-150 ease-standard",
        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7e3dd4]",
        roleStyle.cardBg,
        roleStyle.cardInk,
        roleStyle.cardBorder,
        isOpenShift && "border-dashed",
        isCompact ? "gap-0.5 py-1 pr-2 pl-2.5" : "gap-1 py-1.5 pr-2.5 pl-3",
        !isOverlay && !isDragging && "cursor-grab hover:brightness-[0.985]",
        // Source ghost state while being dragged (DESIGN.md: dashed #c4b0f5 outline at 40% opacity)
        isDragging &&
          !isOverlay &&
          "opacity-40 border-dashed border-[#c4b0f5] shadow-none",
        // DragOverlay elevated state (DESIGN.md: crisp shadow, 1.02 scale, 2px #7e3dd4 ring)
        isOverlay &&
          "cursor-grabbing scale-[1.02] shadow-drag ring-2 ring-[#7e3dd4]",
        // Selected / highlighted states
        isSelected && !isOverlay && "ring-2 ring-[#7e3dd4] ring-offset-1",
        isHighlighted &&
          !isSelected &&
          !isOverlay &&
          "ring-2 ring-[#b8248f] ring-offset-1",
        // Live hover drop-target feedback when dragging another shift onto this card
        isSwapTarget &&
          "ring-2 ring-[#7e3dd4] border-dashed border-[#7e3dd4]",
        isDuplicateTarget &&
          "ring-2 ring-[#7e3dd4] border-dashed border-[#7e3dd4]",
        isWarningTarget &&
          "ring-2 ring-[#b45309] border-dashed border-[#b45309]",
        isConflictTarget &&
          "ring-2 ring-[#b91c1c] border-dashed border-[#b91c1c]",
        className,
      )}
    >
      {/* 3px Left Accent Strip (DESIGN.md) */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-0 left-0 w-[3px]",
          hasHardConflict ? "bg-[#b91c1c]" : roleStyle.accentBar,
        )}
      />

      {/* Top Row: Tabular Time Range + Status / Conflict Indicators */}
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-metric-sm font-semibold leading-tight tracking-tight whitespace-nowrap">
          {timeRange}
        </span>

        <div className="flex shrink-0 items-center gap-1">
          {isOverlay && isDuplicating && (
            <span
              data-testid="duplicate-overlay-badge"
              className="inline-flex items-center gap-0.5 rounded-full bg-accent-volt px-1.5 py-0.5 text-[10px] font-bold tracking-[0.04em] text-on-accent-volt uppercase"
            >
              <Icon icon={Copy01Icon} className="size-2.5" aria-hidden="true" />
              Copy
            </span>
          )}

          {isOpenShift && !isOverlay && (
            <span
              data-testid="open-shift-pill"
              className="inline-flex items-center rounded-full bg-accent-volt px-1.5 py-px text-[9px] font-bold tracking-[0.06em] text-on-accent-volt uppercase"
            >
              Open
            </span>
          )}

          {isDraft &&
            (isCompact || isOpenShift ? (
              <span
                title="Draft shift (unpublished)"
                aria-label="Draft shift"
                data-testid="draft-indicator"
                className="inline-block size-2 rounded-full border border-[#1e0b3a]/60 bg-accent-volt"
              />
            ) : (
              <span
                title="Draft shift (unpublished)"
                data-testid="draft-indicator"
                className="inline-flex items-center gap-1 rounded-full bg-[#fffefe]/80 px-1.5 py-px text-[10px] font-bold tracking-[0.05em] text-[#1e0b3a] uppercase ring-1 ring-[#1e0b3a]/15"
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-accent-volt ring-1 ring-[#1e0b3a]/50"
                />
                Draft
              </span>
            ))}

          {(hasHardConflict || hasWarningOnly) && !isOverlay && (
            <Tooltip delay={120}>
              <TooltipTrigger
                render={
                  <span
                    role="img"
                    aria-label={conflictSummary}
                    title={conflictSummary}
                    data-testid="conflict-indicator"
                    data-severity={hasHardConflict ? "error" : "warning"}
                    onClick={(e) => e.stopPropagation()}
                    className={cn(
                      "inline-flex size-4 items-center justify-center rounded-full",
                      hasHardConflict
                        ? "bg-[#b91c1c] text-white"
                        : "bg-[#b45309] text-white",
                    )}
                  />
                }
              >
                {hasHardConflict ? (
                  <Icon
                    icon={AlertCircleIcon}
                    className="size-2.5"
                    aria-hidden="true"
                  />
                ) : (
                  <Icon
                    icon={Alert02Icon}
                    className="size-2.5"
                    aria-hidden="true"
                  />
                )}
              </TooltipTrigger>
              <TooltipContent
                side="top"
                className={cn(
                  "max-w-[240px] text-[11px] leading-snug",
                  hasHardConflict
                    ? "bg-[#7f1d1d] text-white"
                    : "bg-[#78350f] text-white",
                )}
              >
                <div className="flex flex-col gap-0.5">
                  {conflicts.map((conflict) => (
                    <span key={conflict.id}>{conflict.message}</span>
                  ))}
                </div>
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Bottom Row: Role Label + Duration / Metadata */}
      <div className="flex items-center justify-between gap-1.5 text-[11px] leading-tight">
        <span className="truncate font-semibold">{roleLabel}</span>

        <div className="flex shrink-0 items-center gap-1 opacity-80">
          {!isCompact && shift.breakMinutes > 0 && (
            <span
              title={`${shift.breakMinutes}m unpaid break`}
              className="inline-flex items-center gap-0.5 text-[10px]"
            >
              <Icon icon={Coffee02Icon} className="size-2.5" aria-hidden="true" />
              <span className="font-mono tabular-nums">
                {shift.breakMinutes}m
              </span>
            </span>
          )}

          {!isCompact && hasNotes && (
            <span title={shift.notes} className="inline-flex items-center">
              <Icon
                icon={StickyNote01Icon}
                className="size-2.5"
                aria-hidden="true"
              />
            </span>
          )}

          <span className="font-mono text-[11px] font-medium tabular-nums">
            {formatCompactHours(durationHours)}
          </span>
        </div>
      </div>

      {/* Inline Swap / Conflict Hover Badge when another shift hovers over this card */}
      {dropPreview && dropPreview.status !== "idle" && (
        <div
          role="status"
          data-testid="shift-drop-preview-pill"
          className={cn(
            "mt-0.5 flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-tight",
            dropPreview.status === "conflict" &&
              "bg-[#fee2e2] text-[#7f1d1d] ring-1 ring-[#b91c1c]/40",
            dropPreview.status === "warning" &&
              "bg-[#fef3c7] text-[#78350f] ring-1 ring-[#b45309]/40",
            (dropPreview.status === "swap" ||
              dropPreview.status === "valid" ||
              dropPreview.status === "duplicate") &&
              "bg-[#fffefe]/95 text-[#40137c] ring-1 ring-[#7e3dd4]/40",
          )}
        >
          {dropPreview.status === "swap" && (
            <Icon
              icon={ArrowLeftRightIcon}
              className="size-2.5 shrink-0"
              aria-hidden="true"
            />
          )}
          {dropPreview.status === "duplicate" && (
            <Icon
              icon={Copy01Icon}
              className="size-2.5 shrink-0"
              aria-hidden="true"
            />
          )}
          {dropPreview.status === "conflict" && (
            <Icon
              icon={AlertCircleIcon}
              className="size-2.5 shrink-0"
              aria-hidden="true"
            />
          )}
          {dropPreview.status === "warning" && (
            <Icon
              icon={Alert02Icon}
              className="size-2.5 shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="truncate">
            {dropPreview.reason ?? dropPreview.headline}
          </span>
        </div>
      )}
    </div>
  )
}

export interface ShiftCardProps
  extends Omit<
    ShiftCardViewProps,
    "isDragging" | "isOverlay" | "cardRef" | "dragAttributes" | "dragListeners"
  > {
  /** Disable drag-and-drop interactivity (defaults to false) */
  disabled?: boolean
  /** Whether another dragged shift can target this card for swap/stack (defaults to true) */
  enableDropTarget?: boolean
}

/**
 * Tactile draggable (and optionally swap-droppable) shift card connected to `@dnd-kit/core`.
 */
export function ShiftCard({
  shift,
  disabled = false,
  enableDropTarget = true,
  dropPreview = null,
  className,
  ...rest
}: ShiftCardProps) {
  const dragData: ShiftDragData = {
    kind: "shift",
    shiftId: shift.id,
    shift,
  }

  const dropData: DropTargetData = {
    kind: "shift",
    shiftId: shift.id,
    shift,
  }

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: makeShiftDragId(shift.id),
    data: dragData,
    disabled,
  })

  const { setNodeRef: setDropRef } = useDroppable({
    id: makeShiftDropId(shift.id),
    data: dropData,
    disabled: disabled || !enableDropTarget || isDragging,
  })

  const setCombinedRef = useCallback(
    (node: HTMLDivElement | null) => {
      setDragRef(node)
      setDropRef(node)
    },
    [setDragRef, setDropRef],
  )

  return (
    <ShiftCardView
      shift={shift}
      isDragging={isDragging}
      dropPreview={isDragging ? null : dropPreview}
      cardRef={setCombinedRef}
      dragAttributes={attributes as unknown as HTMLAttributes<HTMLDivElement>}
      dragListeners={listeners as Record<string, unknown> | undefined}
      className={className}
      {...rest}
    />
  )
}
