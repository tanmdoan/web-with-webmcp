import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { WeekBulkActions } from "@/components/actions/WeekBulkActions"
import { createSeedData, shiftWeek } from "@/lib/schedule"

const ANCHOR_DATE = "2026-04-06"

describe("WeekBulkActions", () => {
  it("opens the Copy Previous Week dialog with live preview and toggles Skip Approved PTO", () => {
    const dataset = createSeedData(ANCHOR_DATE)
    // Next week has Liam's approved PTO on Mon & Tue, colliding with current week's Mon shift (curr-d22)
    const nextWeekStart = shiftWeek(dataset.currentWeekStart, 1)
    const onCopyPreviousWeek = vi.fn()

    render(
      <WeekBulkActions
        shifts={dataset.shifts}
        employees={dataset.employees}
        locations={dataset.locations}
        timeOff={dataset.timeOff}
        weekStart={nextWeekStart}
        locationId="loc-downtown"
        onCopyPreviousWeek={onCopyPreviousWeek}
        onAutoFillOpenShifts={vi.fn()}
        onPublishSchedule={vi.fn()}
        onResetDemoData={vi.fn()}
      />,
    )

    // Open dropdown menu and launch Copy Previous Week dialog
    fireEvent.click(screen.getByTestId("bulk-actions-trigger"))
    fireEvent.click(
      screen.getByRole("button", {
        name: /Copy Previous Week/i,
        hidden: true,
      }),
    )

    expect(screen.getByTestId("copy-previous-week-dialog")).toBeInTheDocument()

    // Checkbox defaults to checked (skipPtoConflicts = true)
    const countWithSkip = Number(
      screen.getByTestId("copy-preview-count").textContent,
    )
    expect(countWithSkip).toBeGreaterThan(0)
    expect(screen.getByTestId("copy-preview-pto-count")).toHaveTextContent("1")

    // Uncheck "Skip approved PTO conflicts" -> count increases by 1
    const skipCheckbox = screen.getByLabelText(/Skip approved PTO conflicts/i)
    fireEvent.click(skipCheckbox)

    const countWithoutSkip = Number(
      screen.getByTestId("copy-preview-count").textContent,
    )
    expect(countWithoutSkip).toBe(countWithSkip + 1)

    // Confirm Copy
    fireEvent.click(
      screen.getByRole("button", {
        name: new RegExp(`Copy ${countWithoutSkip} Shifts`, "i"),
        hidden: true,
      }),
    )

    expect(onCopyPreviousWeek).toHaveBeenCalledTimes(1)
    expect(onCopyPreviousWeek).toHaveBeenCalledWith({
      skipPtoConflicts: false,
    })
  })

  it("previews Auto-Fill Open Shifts proposals before applying", () => {
    const dataset = createSeedData(ANCHOR_DATE)
    const onAutoFillOpenShifts = vi.fn()

    render(
      <WeekBulkActions
        shifts={dataset.shifts}
        employees={dataset.employees}
        locations={dataset.locations}
        timeOff={dataset.timeOff}
        weekStart={dataset.currentWeekStart}
        locationId="loc-downtown"
        onCopyPreviousWeek={vi.fn()}
        onAutoFillOpenShifts={onAutoFillOpenShifts}
        onPublishSchedule={vi.fn()}
        onResetDemoData={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByTestId("bulk-actions-trigger"))
    fireEvent.click(
      screen.getByRole("button", {
        name: /Auto-Fill Open Shifts/i,
        hidden: true,
      }),
    )

    expect(screen.getByTestId("auto-fill-dialog")).toBeInTheDocument()

    const proposalCount = Number(
      screen.getByTestId("autofill-proposal-count").textContent,
    )
    expect(proposalCount).toBeGreaterThan(0)

    // Proposed shift items should show assigned employee names & weekly hours
    expect(screen.getByTestId("autofill-proposal-curr-open-d2")).toBeInTheDocument()

    // Apply proposed assignments
    fireEvent.click(
      screen.getByRole("button", {
        name: new RegExp(`Apply ${proposalCount} Assignment`, "i"),
        hidden: true,
      }),
    )

    expect(onAutoFillOpenShifts).toHaveBeenCalledTimes(1)
    const [proposals] = onAutoFillOpenShifts.mock.calls[0]
    expect(proposals).toHaveLength(proposalCount)
  })

  it("summarizes drafts, hours, labor cost, and hard conflict warning in Publish Schedule dialog", () => {
    const dataset = createSeedData(ANCHOR_DATE)
    const onPublishSchedule = vi.fn()
    const onOpenConflictInspector = vi.fn()

    render(
      <WeekBulkActions
        shifts={dataset.shifts}
        employees={dataset.employees}
        locations={dataset.locations}
        timeOff={dataset.timeOff}
        weekStart={dataset.currentWeekStart}
        locationId="loc-downtown"
        onCopyPreviousWeek={vi.fn()}
        onAutoFillOpenShifts={vi.fn()}
        onPublishSchedule={onPublishSchedule}
        onResetDemoData={vi.fn()}
        onOpenConflictInspector={onOpenConflictInspector}
      />,
    )

    fireEvent.click(screen.getByTestId("bulk-actions-trigger"))
    fireEvent.click(
      screen.getByRole("button", { name: /Publish Schedule/i, hidden: true }),
    )

    expect(screen.getByTestId("publish-schedule-dialog")).toBeInTheDocument()
    expect(
      Number(screen.getByTestId("publish-draft-summary-count").textContent),
    ).toBeGreaterThan(0)
    expect(screen.getByTestId("publish-hours-summary")).toHaveTextContent(/h$/)
    expect(screen.getByTestId("publish-labor-cost-summary")).toHaveTextContent(
      /^\$/,
    )

    // Current week downtown has 3 hard conflicts -> warning banner must render
    const conflictBanner = screen.getByTestId("publish-conflict-warning")
    expect(conflictBanner).toHaveTextContent(/3 unresolved hard conflicts/i)

    // Confirm Publish
    fireEvent.click(
      screen.getByRole("button", {
        name: /Publish \d+ Draft/i,
        hidden: true,
      }),
    )
    expect(onPublishSchedule).toHaveBeenCalledTimes(1)
  })

  it("allows jumping to Conflict Inspector from Publish dialog warning", () => {
    const dataset = createSeedData(ANCHOR_DATE)
    const onOpenConflictInspector = vi.fn()

    render(
      <WeekBulkActions
        shifts={dataset.shifts}
        employees={dataset.employees}
        locations={dataset.locations}
        timeOff={dataset.timeOff}
        weekStart={dataset.currentWeekStart}
        locationId="loc-downtown"
        activeDialog="publish"
        onActiveDialogChange={vi.fn()}
        onCopyPreviousWeek={vi.fn()}
        onAutoFillOpenShifts={vi.fn()}
        onPublishSchedule={vi.fn()}
        onResetDemoData={vi.fn()}
        onOpenConflictInspector={onOpenConflictInspector}
      />,
    )

    fireEvent.click(
      screen.getByRole("button", { name: "Review Conflicts", hidden: true }),
    )
    expect(onOpenConflictInspector).toHaveBeenCalledTimes(1)
  })

  it("confirms Reset Demo Data via dialog", () => {
    const dataset = createSeedData(ANCHOR_DATE)
    const onResetDemoData = vi.fn()

    render(
      <WeekBulkActions
        shifts={dataset.shifts}
        employees={dataset.employees}
        locations={dataset.locations}
        timeOff={dataset.timeOff}
        weekStart={dataset.currentWeekStart}
        locationId="loc-downtown"
        layout="bar"
        onCopyPreviousWeek={vi.fn()}
        onAutoFillOpenShifts={vi.fn()}
        onPublishSchedule={vi.fn()}
        onResetDemoData={onResetDemoData}
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: /Reset Demo/i }))
    expect(screen.getByTestId("reset-demo-dialog")).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole("button", { name: "Reset Demo Data", hidden: true }),
    )
    expect(onResetDemoData).toHaveBeenCalledTimes(1)
  })
})
