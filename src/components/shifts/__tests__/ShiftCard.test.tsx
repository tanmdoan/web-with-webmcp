import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { ShiftCard, ShiftCardView } from "@/components/shifts"
import type { Role, ScheduleConflict, Shift } from "@/lib/schedule"

function makeShift(overrides: Partial<Shift> = {}): Shift {
  return {
    id: "shift-1",
    locationId: "loc-downtown",
    employeeId: "emp-maya",
    date: "2026-04-06",
    startTime: "07:00",
    endTime: "15:00",
    role: "barista",
    status: "published",
    breakMinutes: 30,
    notes: "Open espresso bar",
    ...overrides,
  }
}

describe("ShiftCard & ShiftCardView", () => {
  it.each<[Role, string, string]>([
    ["barista", "Barista", "bg-role-barista-bg"],
    ["kitchen", "Kitchen", "bg-role-kitchen-bg"],
    ["frontdesk", "Front Desk", "bg-role-frontdesk-bg"],
    ["manager", "Manager", "bg-role-manager-bg"],
  ])(
    "renders DESIGN.md role wash and tabular time for %s",
    (role, label, expectedClass) => {
      render(<ShiftCard shift={makeShift({ role })} />)

      const card = screen.getByRole("button")
      expect(card).toHaveAttribute("data-role", role)
      expect(card.className).toContain(expectedClass)
      expect(screen.getByText("07:00\u201315:00")).toBeInTheDocument()
      expect(screen.getByText(label)).toBeInTheDocument()
      expect(screen.getByText("7.5h")).toBeInTheDocument()
    },
  )

  it("renders draft indicator in comfortable and compact densities", () => {
    const { rerender } = render(
      <ShiftCard shift={makeShift({ status: "draft" })} density="comfortable" />,
    )
    expect(screen.getByTestId("draft-indicator")).toHaveTextContent("Draft")

    rerender(
      <ShiftCard shift={makeShift({ status: "draft" })} density="compact" />,
    )
    expect(screen.getByTestId("draft-indicator")).toBeInTheDocument()
    expect(screen.getByRole("button")).toHaveAttribute(
      "data-density",
      "compact",
    )
  })

  it("renders dashed open shift styling with Volt Lime Open pill", () => {
    render(<ShiftCard shift={makeShift({ employeeId: null })} />)

    const card = screen.getByRole("button")
    expect(card).toHaveAttribute("data-open", "true")
    expect(card.className).toContain("border-dashed")
    expect(screen.getByTestId("open-shift-pill")).toHaveTextContent("Open")
  })

  it("renders conflict error and warning indicators with accessible messages", () => {
    const hardConflict: ScheduleConflict = {
      id: "c-overlap",
      type: "overlap",
      severity: "error",
      employeeId: "emp-maya",
      shiftIds: ["shift-1", "shift-2"],
      date: "2026-04-06",
      weekStart: "2026-04-06",
      message: "Overlaps 07:00\u201315:00 & 12:00\u201318:00",
    }

    const { rerender } = render(
      <ShiftCard shift={makeShift()} conflicts={[hardConflict]} />,
    )

    const errorBadge = screen.getByTestId("conflict-indicator")
    expect(errorBadge).toHaveAttribute("data-severity", "error")
    expect(errorBadge).toHaveAttribute("title", hardConflict.message)

    const warningConflict: ScheduleConflict = {
      id: "c-turnaround",
      type: "short-turnaround",
      severity: "warning",
      employeeId: "emp-maya",
      shiftIds: ["shift-1"],
      date: "2026-04-06",
      weekStart: "2026-04-06",
      message: "Short turnaround (8h rest)",
    }

    rerender(<ShiftCard shift={makeShift()} conflicts={[warningConflict]} />)
    const warnBadge = screen.getByTestId("conflict-indicator")
    expect(warnBadge).toHaveAttribute("data-severity", "warning")
    expect(warnBadge).toHaveAttribute("title", warningConflict.message)
  })

  it("renders source-ghost and elevated DragOverlay + Copy states", () => {
    const { rerender } = render(
      <ShiftCardView shift={makeShift()} isDragging />,
    )
    const ghost = screen.getByRole("button")
    expect(ghost).toHaveAttribute("data-dragging", "true")
    expect(ghost.className).toContain("opacity-40")
    expect(ghost.className).toContain("border-dashed")

    rerender(
      <ShiftCardView shift={makeShift()} isOverlay isDuplicating />,
    )
    const overlayBadge = screen.getByTestId("duplicate-overlay-badge")
    expect(overlayBadge).toHaveTextContent("Copy")
  })

  it("fires onClick when clicked or activated with Enter", () => {
    const onClick = vi.fn()
    const shift = makeShift()
    render(<ShiftCard shift={shift} onClick={onClick} />)

    const card = screen.getByRole("button")
    fireEvent.click(card)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onClick).toHaveBeenCalledWith(shift)

    fireEvent.keyDown(card, { key: "Enter" })
    expect(onClick).toHaveBeenCalledTimes(2)
  })
})
