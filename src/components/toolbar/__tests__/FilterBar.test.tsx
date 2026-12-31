import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  FilterBar,
  countActiveFilters,
  type FilterBarProps,
} from "@/components/toolbar"
import {
  DEFAULT_SCHEDULE_FILTERS,
  type ScheduleFilters,
} from "@/lib/schedule/types"

function createProps(overrides: Partial<FilterBarProps> = {}): FilterBarProps {
  return {
    filters: { ...DEFAULT_SCHEDULE_FILTERS },
    onFiltersChange: vi.fn(),
    ...overrides,
  }
}

describe("countActiveFilters", () => {
  it("counts search, each selected role, and non-default status while ignoring density", () => {
    expect(countActiveFilters(DEFAULT_SCHEDULE_FILTERS)).toBe(0)
    expect(
      countActiveFilters({
        ...DEFAULT_SCHEDULE_FILTERS,
        density: "compact",
      }),
    ).toBe(0)
    expect(
      countActiveFilters({
        search: "  Maya ",
        roles: ["barista", "kitchen"],
        status: "conflicts",
        density: "compact",
      }),
    ).toBe(4)
  })
})

describe("FilterBar", () => {
  it("updates employee search and provides a clear search button when non-empty", () => {
    const onFiltersChange = vi.fn()
    const { rerender } = render(
      <FilterBar {...createProps({ onFiltersChange })} />,
    )

    const searchInput = screen.getByRole("searchbox", {
      name: "Search employees",
    })
    fireEvent.change(searchInput, { target: { value: "Maya" } })
    expect(onFiltersChange).toHaveBeenCalledWith({ search: "Maya" })

    rerender(
      <FilterBar
        {...createProps({
          filters: { ...DEFAULT_SCHEDULE_FILTERS, search: "Maya" },
          onFiltersChange,
        })}
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }))
    expect(onFiltersChange).toHaveBeenLastCalledWith({ search: "" })
  })

  it("toggles multi-select role filter chips using DESIGN.md role washes", () => {
    const onFiltersChange = vi.fn()
    const { rerender } = render(
      <FilterBar {...createProps({ onFiltersChange })} />,
    )

    const baristaChip = screen.getByRole("button", { name: "Barista" })
    const kitchenChip = screen.getByRole("button", { name: "Kitchen" })

    expect(baristaChip).toHaveAttribute("aria-pressed", "false")
    fireEvent.click(baristaChip)
    expect(onFiltersChange).toHaveBeenCalledWith({ roles: ["barista"] })

    rerender(
      <FilterBar
        {...createProps({
          filters: { ...DEFAULT_SCHEDULE_FILTERS, roles: ["barista"] },
          onFiltersChange,
        })}
      />,
    )

    expect(screen.getByRole("button", { name: "Barista" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(screen.getByRole("button", { name: "Barista" }).className).toContain(
      "bg-role-barista-bg",
    )

    fireEvent.click(kitchenChip)
    expect(onFiltersChange).toHaveBeenLastCalledWith({
      roles: ["barista", "kitchen"],
    })

    fireEvent.click(screen.getByRole("button", { name: "Barista" }))
    expect(onFiltersChange).toHaveBeenLastCalledWith({ roles: [] })
  })

  it("renders status segmented filter options and emits status updates", () => {
    const onFiltersChange = vi.fn()
    render(
      <FilterBar
        {...createProps({
          onFiltersChange,
          statusCounts: { draft: 5, conflicts: 2, open: 3 },
        })}
      />,
    )

    const allButton = screen.getByRole("button", { name: "All" })
    const draftButton = screen.getByRole("button", { name: /Draft/ })
    const conflictsButton = screen.getByRole("button", { name: /Conflicts/ })
    const openButton = screen.getByRole("button", { name: /Open/ })

    expect(allButton).toHaveAttribute("aria-pressed", "true")
    expect(draftButton).toHaveTextContent("5")
    expect(conflictsButton).toHaveTextContent("2")
    expect(openButton).toHaveTextContent("3")

    fireEvent.click(conflictsButton)
    expect(onFiltersChange).toHaveBeenCalledWith({ status: "conflicts" })

    fireEvent.click(openButton)
    expect(onFiltersChange).toHaveBeenCalledWith({ status: "open" })
  })

  it("switches density between Comfortable and Compact", () => {
    const onFiltersChange = vi.fn()
    render(<FilterBar {...createProps({ onFiltersChange })} />)

    const comfortableBtn = screen.getByRole("button", { name: "Comfortable" })
    const compactBtn = screen.getByRole("button", { name: "Compact" })

    expect(comfortableBtn).toHaveAttribute("aria-pressed", "true")
    expect(compactBtn).toHaveAttribute("aria-pressed", "false")

    fireEvent.click(compactBtn)
    expect(onFiltersChange).toHaveBeenCalledWith({ density: "compact" })
  })

  it("displays active filter count and clears filters via onResetFilters or fallback", () => {
    const onFiltersChange = vi.fn()
    const onResetFilters = vi.fn()
    const activeFilters: ScheduleFilters = {
      search: "Devon",
      roles: ["barista", "frontdesk"],
      status: "draft",
      density: "compact",
    }

    const { rerender } = render(
      <FilterBar
        {...createProps({
          filters: activeFilters,
          onFiltersChange,
          onResetFilters,
        })}
      />,
    )

    expect(screen.getByTestId("active-filter-count")).toHaveTextContent(
      "4 filters",
    )

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))
    expect(onResetFilters).toHaveBeenCalledTimes(1)

    // Without custom onResetFilters, falls back to clearing search/roles/status
    rerender(
      <FilterBar
        {...createProps({
          filters: activeFilters,
          onFiltersChange,
        })}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))
    expect(onFiltersChange).toHaveBeenCalledWith({
      search: "",
      roles: [],
      status: "all",
    })
  })

  it("renders optional bulkActionsSlot", () => {
    render(
      <FilterBar
        {...createProps({
          bulkActionsSlot: <button type="button">Copy Previous Week</button>,
        })}
      />,
    )

    expect(
      screen.getByRole("button", { name: "Copy Previous Week" }),
    ).toBeInTheDocument()
  })
})
