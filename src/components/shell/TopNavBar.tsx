import { useEffect, useMemo, type ReactNode } from "react"
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowTurnBackwardIcon,
  ArrowTurnForwardIcon,
  CheckmarkCircle02Icon,
  Fire02Icon,
  Location01Icon,
  SentIcon,
} from "@hugeicons/core-free-icons"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Icon } from "@/components/ui/icon"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { formatWeekRange } from "@/lib/schedule/engine"
import type { Location } from "@/lib/schedule/types"
import { cn } from "@/lib/utils"

export type WeekNavigationDirection = "prev" | "next" | "today"

export interface TopNavBarProps {
  /** Brand title displayed on the left (defaults to "Roast & Hearth"). */
  brandName?: string
  /** Available locations for the location switcher. */
  locations: readonly Location[]
  /** Currently selected location ID, or "all" for all locations. */
  locationId: string
  /** Called when a location is chosen in the switcher. */
  onLocationChange: (locationId: string) => void
  /** Include an "All Locations" option in the switcher (defaults to true). */
  allowAllLocations?: boolean
  /** ISO Monday date (YYYY-MM-DD) for the active schedule week. */
  weekStart: string
  /** Optional custom formatted week label (defaults to formatWeekRange(weekStart)). */
  weekRangeLabel?: string
  /** Highlights Today when the displayed week is the current week. */
  isCurrentWeek?: boolean
  /** Called when navigating via buttons or '[', ']', 't' shortcuts. */
  onNavigateWeek: (direction: WeekNavigationDirection) => void
  /** Enable global '[', ']', 't' keyboard shortcuts (defaults to true). */
  enableKeyboardShortcuts?: boolean
  /** Whether undo is available. */
  canUndo: boolean
  /** Description of the action that will be undone (shown in tooltip). */
  undoLabel?: string | null
  /** Called when Undo is clicked. */
  onUndo: () => void
  /** Whether redo is available. */
  canRedo: boolean
  /** Description of the action that will be redone (shown in tooltip). */
  redoLabel?: string | null
  /** Called when Redo is clicked. */
  onRedo: () => void
  /** Number of unpublished draft shifts in the active week/location. */
  unpublishedCount: number
  /** Called when the Publish primary CTA is clicked. */
  onPublish: () => void
  /** Optional disabled override for the Publish button. */
  publishDisabled?: boolean
  /** Optional right-hand slot (e.g., Bulk Actions menu). */
  actionsSlot?: ReactNode
  className?: string
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  if (target.isContentEditable) {
    return true
  }
  const tagName = target.tagName
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") {
    return true
  }
  return Boolean(
    target.closest(
      "input, textarea, select, [contenteditable='true'], [contenteditable='']",
    ),
  )
}

export function TopNavBar({
  brandName = "Roast & Hearth",
  locations,
  locationId,
  onLocationChange,
  allowAllLocations = true,
  weekStart,
  weekRangeLabel,
  isCurrentWeek = false,
  onNavigateWeek,
  enableKeyboardShortcuts = true,
  canUndo,
  undoLabel = null,
  onUndo,
  canRedo,
  redoLabel = null,
  onRedo,
  unpublishedCount,
  onPublish,
  publishDisabled = false,
  actionsSlot,
  className,
}: TopNavBarProps) {
  useEffect(() => {
    if (!enableKeyboardShortcuts) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return
      }
      if (isEditableTarget(event.target)) {
        return
      }

      if (event.key === "[") {
        event.preventDefault()
        onNavigateWeek("prev")
      } else if (event.key === "]") {
        event.preventDefault()
        onNavigateWeek("next")
      } else if (event.key === "t" || event.key === "T") {
        event.preventDefault()
        onNavigateWeek("today")
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [enableKeyboardShortcuts, onNavigateWeek])

  const formattedRange = useMemo(
    () => weekRangeLabel ?? formatWeekRange(weekStart),
    [weekRangeLabel, weekStart],
  )

  const selectedLocationName = useMemo(() => {
    if (locationId === "all") {
      return "All Locations"
    }
    return (
      locations.find((loc) => loc.id === locationId)?.name ??
      locations[0]?.name ??
      "Select location"
    )
  }, [locationId, locations])

  const undoTooltipText =
    canUndo && undoLabel
      ? `Undo: ${undoLabel}`
      : canUndo
        ? "Undo last change"
        : "Nothing to undo"

  const redoTooltipText =
    canRedo && redoLabel
      ? `Redo: ${redoLabel}`
      : canRedo
        ? "Redo last change"
        : "Nothing to redo"

  const safeUnpublishedCount = Math.max(0, Math.floor(unpublishedCount))

  return (
    <header
      className={cn(
        "sticky top-0 z-30 h-14 w-full border-b border-border bg-background text-foreground",
        className,
      )}
    >
      <div className="mx-auto grid h-full w-full max-w-[1600px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 sm:px-6">
        {/* Left: Roast & Hearth Brand Mark + Location Switcher */}
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="flex shrink-0 items-center gap-2.5">
            <div
              className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground"
              aria-hidden="true"
            >
              <Icon icon={Fire02Icon} className="size-4 text-accent-volt" />
            </div>
            <div className="hidden min-w-0 sm:block">
              <span className="text-title-sm block truncate font-bold tracking-[-0.02em] text-foreground">
                {brandName}
              </span>
            </div>
          </div>

          <Separator
            orientation="vertical"
            className="hidden h-5 bg-border sm:block"
          />

          <Select
            value={locationId}
            onValueChange={(nextValue) => {
              if (nextValue) {
                onLocationChange(nextValue)
              }
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label="Select location"
              className="h-8 max-w-[148px] rounded-lg border-border bg-background px-2 text-xs font-semibold text-foreground hover:bg-surface-subtle focus-visible:border-primary focus-visible:ring-primary/40 xl:max-w-[200px] xl:px-2.5"
            >
              <Icon
                icon={Location01Icon}
                className="size-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <SelectValue placeholder="Location" className="truncate">
                {selectedLocationName}
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="start" className="min-w-[200px]">
              {allowAllLocations ? (
                <SelectItem value="all" label="All Locations">
                  All Locations
                </SelectItem>
              ) : null}
              {locations.map((loc) => (
                <SelectItem key={loc.id} value={loc.id} label={loc.name}>
                  {loc.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Center: Week Navigator (< Range > + Today) */}
        <nav
          aria-label="Week navigation"
          className="flex items-center gap-1.5"
        >
          <div className="inline-flex items-center rounded-lg border border-border bg-surface-warm-strong/70 p-0.5">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onNavigateWeek("prev")}
                    aria-label="Previous week"
                    className="size-7 rounded-md text-foreground hover:bg-background"
                  >
                    <Icon
                      icon={ArrowLeft01Icon}
                      className="size-4"
                      aria-hidden="true"
                    />
                  </Button>
                }
              />
              <TooltipContent side="bottom">
                <span>Previous week</span>
                <kbd
                  data-slot="kbd"
                  className="rounded bg-background/15 px-1.5 py-0.5 font-mono text-[10px]"
                >
                  [
                </kbd>
              </TooltipContent>
            </Tooltip>

            <span
              data-testid="week-range-label"
              aria-live="polite"
              className="min-w-[152px] px-2.5 text-center text-sm font-semibold tracking-[-0.01em] text-foreground tabular-nums select-none sm:min-w-[178px]"
            >
              {formattedRange}
            </span>

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onNavigateWeek("next")}
                    aria-label="Next week"
                    className="size-7 rounded-md text-foreground hover:bg-background"
                  >
                    <Icon
                      icon={ArrowRight01Icon}
                      className="size-4"
                      aria-hidden="true"
                    />
                  </Button>
                }
              />
              <TooltipContent side="bottom">
                <span>Next week</span>
                <kbd
                  data-slot="kbd"
                  className="rounded bg-background/15 px-1.5 py-0.5 font-mono text-[10px]"
                >
                  ]
                </kbd>
              </TooltipContent>
            </Tooltip>
          </div>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant={isCurrentWeek ? "outline" : "soft"}
                  size="sm"
                  onClick={() => onNavigateWeek("today")}
                  aria-current={isCurrentWeek ? "date" : undefined}
                  className={cn(
                    "h-8 rounded-lg px-2.5 text-xs font-semibold",
                    isCurrentWeek && "border-border text-on-surface-muted",
                  )}
                >
                  Today
                </Button>
              }
            />
            <TooltipContent side="bottom">
              <span>Jump to current week</span>
              <kbd
                data-slot="kbd"
                className="rounded bg-background/15 px-1.5 py-0.5 font-mono text-[10px]"
              >
                t
              </kbd>
            </TooltipContent>
          </Tooltip>
        </nav>

        {/* Right: Undo/Redo + Optional Actions Slot + Publish CTA */}
        <div className="flex items-center justify-end gap-2">
          <div
            role="group"
            aria-label="History controls"
            className="inline-flex items-center gap-0.5"
          >
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-disabled={!canUndo}
                    onClick={() => {
                      if (canUndo) {
                        onUndo()
                      }
                    }}
                    aria-label={undoTooltipText}
                    title={undoTooltipText}
                    className={cn(
                      "size-8 rounded-lg text-foreground hover:bg-primary-container hover:text-on-primary-container",
                      !canUndo &&
                        "cursor-not-allowed opacity-45 hover:bg-transparent hover:text-foreground",
                    )}
                  >
                    <Icon
                      icon={ArrowTurnBackwardIcon}
                      className="size-4"
                      aria-hidden="true"
                    />
                  </Button>
                }
              />
              <TooltipContent side="bottom">{undoTooltipText}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-disabled={!canRedo}
                    onClick={() => {
                      if (canRedo) {
                        onRedo()
                      }
                    }}
                    aria-label={redoTooltipText}
                    title={redoTooltipText}
                    className={cn(
                      "size-8 rounded-lg text-foreground hover:bg-primary-container hover:text-on-primary-container",
                      !canRedo &&
                        "cursor-not-allowed opacity-45 hover:bg-transparent hover:text-foreground",
                    )}
                  >
                    <Icon
                      icon={ArrowTurnForwardIcon}
                      className="size-4"
                      aria-hidden="true"
                    />
                  </Button>
                }
              />
              <TooltipContent side="bottom">{redoTooltipText}</TooltipContent>
            </Tooltip>
          </div>

          {actionsSlot ? (
            <>
              <Separator orientation="vertical" className="h-5 bg-border" />
              <div className="flex items-center">{actionsSlot}</div>
            </>
          ) : null}

          <Separator
            orientation="vertical"
            className="hidden h-5 bg-border sm:block"
          />

          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={publishDisabled}
            onClick={onPublish}
            aria-label={
              safeUnpublishedCount > 0
                ? `Publish ${safeUnpublishedCount} unpublished ${safeUnpublishedCount === 1 ? "shift" : "shifts"}`
                : "Publish schedule"
            }
            className="h-9 gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            {safeUnpublishedCount > 0 ? (
              <Icon icon={SentIcon} className="size-3.5" aria-hidden="true" />
            ) : (
              <Icon
                icon={CheckmarkCircle02Icon}
                className="size-3.5"
                aria-hidden="true"
              />
            )}
            <span>Publish</span>
            {safeUnpublishedCount > 0 ? (
              <Badge
                variant="volt"
                data-testid="publish-draft-count"
                className="h-5 min-w-5 px-1.5 font-mono text-[11px] font-bold tracking-normal tabular-nums"
              >
                {safeUnpublishedCount}
              </Badge>
            ) : null}
          </Button>
        </div>
      </div>
    </header>
  )
}
