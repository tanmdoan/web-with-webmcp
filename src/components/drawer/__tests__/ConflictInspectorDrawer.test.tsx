import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import {
  ConflictInspectorDrawer,
  resolvePrimaryConflictShiftId,
} from "@/components/drawer/ConflictInspectorDrawer"
import {
  createSeedData,
  detectConflicts,
  getWeekStart,
  type ScheduleConflict,
} from "@/lib/schedule"

const ANCHOR_DATE = "2026-04-06"

function getCurrentWeekConflictFixture() {
  const dataset = createSeedData(ANCHOR_DATE)
  const weekShifts = dataset.shifts.filter(
    (s) => getWeekStart(s.date) === dataset.currentWeekStart,
  )
  const weekShiftIds = new Set(weekShifts.map((s) => s.id))
  const conflicts = detectConflicts(
    dataset.shifts,
    dataset.employees,
    dataset.timeOff,
  ).filter(
    (c) =>
      c.weekStart === dataset.currentWeekStart &&
      c.shiftIds.some((id) => weekShiftIds.has(id)),
  )
  return { dataset, conflicts }
}

describe("ConflictInspectorDrawer", () => {
  it("groups current-week conflicts into Hard Conflicts and Warnings with clear descriptions", () => {
    const { dataset, conflicts } = getCurrentWeekConflictFixture()

    render(
      <ConflictInspectorDrawer
        open
        onOpenChange={vi.fn()}
        conflicts={conflicts}
        shifts={dataset.shifts}
        employees={dataset.employees}
        weekStart={dataset.currentWeekStart}
        onInspectShift={vi.fn()}
        onUnassignShift={vi.fn()}
      />,
    )

    const hardSection = screen.getByTestId("hard-conflicts-section")
    const warningSection = screen.getByTestId("warnings-section")

    // Seed has 3 hard conflicts: Priya PTO, Marcus overlap, Devon overtime
    expect(hardSection).toHaveTextContent("Priya Patel")
    expect(hardSection).toHaveTextContent("Approved PTO")
    expect(hardSection).toHaveTextContent("Marcus Reid")
    expect(hardSection).toHaveTextContent("Overlaps 08:00–14:00 & 12:00–17:00")
    expect(hardSection).toHaveTextContent("Devon Brooks")
    expect(hardSection).toHaveTextContent(/Overtime: 43\.5h/)

    // Seed has 2 warnings: Maya approaching OT, Sofia short turnaround
    expect(warningSection).toHaveTextContent("Maya Chen")
    expect(warningSection).toHaveTextContent(/Approaching OT: 37\.5h/)
    expect(warningSection).toHaveTextContent("Sofia Ramirez")
    expect(warningSection).toHaveTextContent(/Short turnaround \(8h rest\)/)
  })

  it("triggers one-click Inspect Shift and Unassign to Open quick fixes targeting the draft shift", () => {
    const { dataset, conflicts } = getCurrentWeekConflictFixture()
    const onInspectShift = vi.fn()
    const onUnassignShift = vi.fn()

    const overlapConflict = conflicts.find(
      (c) => c.type === "overlap",
    ) as ScheduleConflict
    expect(overlapConflict).toBeDefined()

    render(
      <ConflictInspectorDrawer
        open
        onOpenChange={vi.fn()}
        conflicts={conflicts}
        shifts={dataset.shifts}
        employees={dataset.employees}
        weekStart={dataset.currentWeekStart}
        onInspectShift={onInspectShift}
        onUnassignShift={onUnassignShift}
      />,
    )

    const overlapCard = screen.getByTestId(`conflict-item-${overlapConflict.id}`)

    // Click "Inspect Shift" -> should target curr-d17 (the draft overlapping shift)
    fireEvent.click(
      within(overlapCard).getByRole("button", {
        name: "Inspect Shift",
        hidden: true,
      }),
    )
    expect(onInspectShift).toHaveBeenCalledWith("curr-d17", overlapConflict)

    // Click "Unassign to Open" -> should target curr-d17
    fireEvent.click(
      within(overlapCard).getByRole("button", {
        name: "Unassign to Open",
        hidden: true,
      }),
    )
    expect(onUnassignShift).toHaveBeenCalledWith("curr-d17", overlapConflict)
  })

  it("filters between Hard Conflicts and Warnings tabs", () => {
    const { dataset, conflicts } = getCurrentWeekConflictFixture()

    render(
      <ConflictInspectorDrawer
        open
        onOpenChange={vi.fn()}
        conflicts={conflicts}
        shifts={dataset.shifts}
        employees={dataset.employees}
        weekStart={dataset.currentWeekStart}
        onInspectShift={vi.fn()}
        onUnassignShift={vi.fn()}
      />,
    )

    // Filter to Hard only
    fireEvent.click(screen.getByRole("button", { name: /Hard/i, hidden: true }))
    expect(screen.getByTestId("hard-conflicts-section")).toBeInTheDocument()
    expect(screen.queryByTestId("warnings-section")).not.toBeInTheDocument()

    // Filter to Warnings only
    fireEvent.click(
      screen.getByRole("button", { name: /Warnings/i, hidden: true }),
    )
    expect(
      screen.queryByTestId("hard-conflicts-section"),
    ).not.toBeInTheDocument()
    expect(screen.getByTestId("warnings-section")).toBeInTheDocument()
  })

  it("renders a clean empty state when there are no conflicts", () => {
    const dataset = getCurrentWeekConflictFixture().dataset

    render(
      <ConflictInspectorDrawer
        open
        onOpenChange={vi.fn()}
        conflicts={[]}
        shifts={dataset.shifts}
        employees={dataset.employees}
        weekStart={dataset.currentWeekStart}
        onInspectShift={vi.fn()}
        onUnassignShift={vi.fn()}
      />,
    )

    expect(screen.getByTestId("conflict-inspector-empty")).toBeInTheDocument()
    expect(screen.getByText("No conflicts this week")).toBeInTheDocument()
  })

  it("resolves primary shift ID preferring the latest draft shift", () => {
    const { dataset, conflicts } = getCurrentWeekConflictFixture()
    const shiftMap = new Map(dataset.shifts.map((s) => [s.id, s]))

    const devonOt = conflicts.find((c) => c.type === "overtime")!
    // Devon's 6th shift (Saturday draft curr-d11) should be selected
    expect(resolvePrimaryConflictShiftId(devonOt, shiftMap)).toBe("curr-d11")
  })
})
