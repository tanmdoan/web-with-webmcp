import type { ReactNode } from "react"
import {
  Cancel01Icon,
  Rows3Icon,
  Rows4Icon,
  Search01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Icon, type IconData } from "@/components/ui/icon"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import {
  FILTER_STATUSES,
  ROLES,
  ROLE_LABELS,
  type FilterStatus,
  type Role,
  type ScheduleFilters,
  type ViewDensity,
} from "@/lib/schedule/types"
import { cn } from "@/lib/utils"

export interface FilterBarProps {
  /** Active multi-facet schedule filters. */
  filters: ScheduleFilters
  /** Called with a partial patch whenever search, roles, status, or density changes. */
  onFiltersChange: (patch: Partial<ScheduleFilters>) => void
  /** Called when the user clicks Clear Filters. Defaults to clearing search, roles, and status. */
  onResetFilters?: () => void
  /** Optional counts shown next to status segments (e.g. open, conflicts, draft). */
  statusCounts?: Partial<Record<FilterStatus, number>>
  /** Optional right-hand slot for Bulk Actions (Copy Previous Week, Auto-Fill, etc.). */
  bulkActionsSlot?: ReactNode
  className?: string
}

const STATUS_LABELS: Record<FilterStatus, string> = {
  all: "All",
  published: "Published",
  draft: "Draft",
  conflicts: "Conflicts",
  open: "Open",
}

const ROLE_CHIP_STYLES: Record<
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

const DENSITY_OPTIONS: readonly {
  value: ViewDensity
  label: string
  icon: IconData
}[] = [
  { value: "comfortable", label: "Comfortable", icon: Rows3Icon },
  { value: "compact", label: "Compact", icon: Rows4Icon },
]

/**
 * Counts active data filter facets (search query, selected role chips, non-default status).
 * View density is a presentation preference and does not count as an active filter.
 */
export function countActiveFilters(filters: ScheduleFilters): number {
  let count = 0
  if (filters.search.trim().length > 0) {
    count += 1
  }
  count += filters.roles.length
  if (filters.status !== "all") {
    count += 1
  }
  return count
}

export function FilterBar({
  filters,
  onFiltersChange,
  onResetFilters,
  statusCounts,
  bulkActionsSlot,
  className,
}: FilterBarProps) {
  const activeFilterCount = countActiveFilters(filters)

  const handleToggleRole = (role: Role) => {
    const isSelected = filters.roles.includes(role)
    const nextRoles = isSelected
      ? filters.roles.filter((r) => r !== role)
      : ROLES.filter((r) => r === role || filters.roles.includes(r))
    onFiltersChange({ roles: nextRoles })
  }

  const handleClearFilters = () => {
    if (onResetFilters) {
      onResetFilters()
      return
    }
    onFiltersChange({
      search: "",
      roles: [],
      status: "all",
    })
  }

  return (
    <div
      role="toolbar"
      aria-label="Schedule filters and view controls"
      className={cn(
        "min-h-11 w-full border-b border-border bg-surface-subtle text-foreground",
        className,
      )}
    >
      <div className="mx-auto flex min-h-11 w-full max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4 py-1.5 sm:px-6">
        {/* Left: Search, Role Multi-Select Chips, Status Segmented Filter, Clear */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Employee Search Input */}
          <div className="relative flex items-center">
            <Icon
              icon={Search01Icon}
              className="pointer-events-none absolute left-2.5 size-3.5 text-on-surface-muted"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={filters.search}
              onChange={(event) =>
                onFiltersChange({ search: event.target.value })
              }
              placeholder="Search employees..."
              aria-label="Search employees"
              className="h-8 w-44 rounded-lg border-border bg-background pr-7 pl-8 text-xs placeholder:text-on-surface-muted sm:w-52"
            />
            {filters.search.length > 0 ? (
              <button
                type="button"
                onClick={() => onFiltersChange({ search: "" })}
                aria-label="Clear search"
                className="absolute right-1.5 inline-flex size-5 cursor-pointer items-center justify-center rounded text-on-surface-muted hover:bg-surface-subtle hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Icon icon={Cancel01Icon} className="size-3" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <Separator
            orientation="vertical"
            className="hidden h-5 bg-border md:block"
          />

          {/* Multi-Select Role Filter Chips */}
          <div
            role="group"
            aria-label="Filter by role"
            className="flex flex-wrap items-center gap-1.5"
          >
            {ROLES.map((role) => {
              const isSelected = filters.roles.includes(role)
              const styles = ROLE_CHIP_STYLES[role]
              return (
                <button
                  key={role}
                  type="button"
                  aria-pressed={isSelected}
                  data-role-chip={role}
                  onClick={() => handleToggleRole(role)}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-[color,background-color,border-color,box-shadow] duration-120 ease-standard outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50",
                    isSelected ? styles.selected : styles.unselected,
                  )}
                >
                  {isSelected ? (
                    <Icon
                      icon={Tick02Icon}
                      className="size-3 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      className={cn("size-1.5 shrink-0 rounded-full", styles.dot)}
                      aria-hidden="true"
                    />
                  )}
                  <span>{ROLE_LABELS[role]}</span>
                </button>
              )
            })}
          </div>

          <Separator
            orientation="vertical"
            className="hidden h-5 bg-border lg:block"
          />

          {/* Status Segmented Filter */}
          <div
            role="group"
            aria-label="Filter by status"
            className="inline-flex items-center rounded-lg border border-border/70 bg-surface-warm-strong p-0.5"
          >
            {FILTER_STATUSES.map((status) => {
              const isSelected = filters.status === status
              const count = statusCounts?.[status]
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={isSelected}
                  data-status-option={status}
                  onClick={() => onFiltersChange({ status })}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2.5 text-xs transition-[color,background-color,box-shadow] duration-120 ease-standard outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    isSelected
                      ? "bg-background font-semibold text-foreground ring-1 ring-border"
                      : "font-medium text-on-surface-muted hover:text-foreground",
                  )}
                >
                  <span>{STATUS_LABELS[status]}</span>
                  {typeof count === "number" && status !== "all" ? (
                    <span
                      className={cn(
                        "font-mono text-[11px] tabular-nums",
                        isSelected
                          ? "text-primary"
                          : "text-on-surface-muted",
                      )}
                    >
                      {count}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>

          {/* Active Filter Count & Clear Filters Button */}
          {activeFilterCount > 0 ? (
            <div className="inline-flex items-center gap-1.5">
              <Badge
                variant="soft"
                data-testid="active-filter-count"
                className="h-6 px-2 font-mono text-[11px] tracking-normal normal-case tabular-nums"
              >
                {activeFilterCount}{" "}
                {activeFilterCount === 1 ? "filter" : "filters"}
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={handleClearFilters}
                className="h-7 gap-1 rounded-lg px-2 text-xs font-semibold text-on-primary-container hover:bg-primary-container"
              >
                <Icon icon={Cancel01Icon} className="size-3" aria-hidden="true" />
                <span>Clear filters</span>
              </Button>
            </div>
          ) : null}
        </div>

        {/* Right: Density Toggle + Optional Bulk Actions Slot */}
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="View density"
            className="inline-flex items-center rounded-lg border border-border/70 bg-surface-warm-strong p-0.5"
          >
            {DENSITY_OPTIONS.map(({ value, label, icon }) => {
              const isSelected = filters.density === value
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={isSelected}
                  data-density-option={value}
                  onClick={() => onFiltersChange({ density: value })}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs transition-[color,background-color,box-shadow] duration-120 ease-standard outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    isSelected
                      ? "bg-background font-semibold text-foreground ring-1 ring-border"
                      : "font-medium text-on-surface-muted hover:text-foreground",
                  )}
                >
                  <Icon
                    icon={icon}
                    className="size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>

          {bulkActionsSlot ? (
            <>
              <Separator orientation="vertical" className="h-5 bg-border" />
              <div className="flex items-center">{bulkActionsSlot}</div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
