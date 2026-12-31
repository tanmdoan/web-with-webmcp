import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import {
  ShiftEditorDrawer,
  validateShiftDraft,
} from "@/components/drawer/ShiftEditorDrawer"
import { addDays, createSeedData, type Shift } from "@/lib/schedule"

const ANCHOR_DATE = "2026-04-06" // Monday

function getSeedFixture() {
  return createSeedData(ANCHOR_DATE)
}

describe("ShiftEditorDrawer", () => {
  it("creates a new shift with preset chips, break selector, role pill, status toggle, and notes", () => {
    const dataset = getSeedFixture()
    const onCreateShift = vi.fn()
    const onOpenChange = vi.fn()
    const tueDate = addDays(dataset.currentWeekStart, 1)

    render(
      <ShiftEditorDrawer
        open
        onOpenChange={onOpenChange}
        shifts={dataset.shifts}
        employees={dataset.employees}
        timeOff={dataset.timeOff}
        locations={dataset.locations}
        defaultLocationId="loc-downtown"
        defaultDate={tueDate}
        onCreateShift={onCreateShift}
      />,
    )

    expect(screen.getByText("New Shift")).toBeInTheDocument()
    // Default create mode is Open Shift (Unassigned)
    expect(screen.getByLabelText("Assignee")).toHaveTextContent(
      "Open Shift (Unassigned)",
    )

    // Apply "Close" preset chip (14:00–22:00, 30m break)
    const closeChip = screen.getByRole("button", {
      name: /Close 14:00/i,
      hidden: true,
    })
    fireEvent.click(closeChip)
    expect(closeChip).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByLabelText("Start time")).toHaveTextContent("14:00")
    expect(screen.getByLabelText("End time")).toHaveTextContent("22:00")
    expect(screen.getByTestId("shift-paid-summary")).toHaveTextContent("7.5h paid")

    // Change unpaid break to 45m -> 7.25h paid
    const break45 = screen.getByRole("button", { name: "45m", hidden: true })
    fireEvent.click(break45)
    expect(break45).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByTestId("shift-paid-summary")).toHaveTextContent("7.25h paid")

    // Pick Kitchen role pill
    const kitchenBtn = screen.getByRole("button", {
      name: "Kitchen",
      hidden: true,
    })
    fireEvent.click(kitchenBtn)
    expect(kitchenBtn).toHaveAttribute("aria-pressed", "true")

    // Toggle to Published
    const publishedBtn = screen.getByRole("button", {
      name: "Published",
      hidden: true,
    })
    fireEvent.click(publishedBtn)
    expect(publishedBtn).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByTestId("shift-editor-status-badge")).toHaveTextContent(
      "Published",
    )

    // Add notes
    fireEvent.change(screen.getByLabelText(/Shift Notes/i), {
      target: { value: "Prep sourdough starter" },
    })

    // Submit Create Shift
    fireEvent.click(
      screen.getByRole("button", { name: "Create Shift", hidden: true }),
    )

    expect(onCreateShift).toHaveBeenCalledTimes(1)
    expect(onCreateShift).toHaveBeenCalledWith({
      locationId: "loc-downtown",
      employeeId: null,
      date: tueDate,
      startTime: "14:00",
      endTime: "22:00",
      role: "kitchen",
      status: "published",
      breakMinutes: 45,
      notes: "Prep sourdough starter",
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("supports all three preset chips (Open, Mid, Close)", () => {
    const dataset = getSeedFixture()

    render(
      <ShiftEditorDrawer
        open
        onOpenChange={vi.fn()}
        shifts={dataset.shifts}
        employees={dataset.employees}
        timeOff={dataset.timeOff}
        defaultLocationId="loc-downtown"
        defaultDate={dataset.currentWeekStart}
      />,
    )

    fireEvent.click(
      screen.getByRole("button", { name: /Open 06:00/i, hidden: true }),
    )
    expect(screen.getByLabelText("Start time")).toHaveTextContent("06:00")
    expect(screen.getByLabelText("End time")).toHaveTextContent("14:00")

    fireEvent.click(
      screen.getByRole("button", { name: /Mid 10:00/i, hidden: true }),
    )
    expect(screen.getByLabelText("Start time")).toHaveTextContent("10:00")
    expect(screen.getByLabelText("End time")).toHaveTextContent("18:00")

    fireEvent.click(
      screen.getByRole("button", { name: /Close 14:00/i, hidden: true }),
    )
    expect(screen.getByLabelText("Start time")).toHaveTextContent("14:00")
    expect(screen.getByLabelText("End time")).toHaveTextContent("22:00")
  })

  it("shows live hard conflict preview (approved PTO + projected hours) before saving", () => {
    const dataset = getSeedFixture()
    // Priya has approved PTO on Thursday (dayOffset 3)
    const priyaThuDate = addDays(dataset.currentWeekStart, 3)

    render(
      <ShiftEditorDrawer
        open
        onOpenChange={vi.fn()}
        initialValues={{
          locationId: "loc-downtown",
          employeeId: "emp-priya",
          date: priyaThuDate,
          startTime: "09:00",
          endTime: "17:00",
          role: "frontdesk",
          breakMinutes: 30,
        }}
        shifts={dataset.shifts.filter((s) => s.id !== "curr-d20")}
        employees={dataset.employees}
        timeOff={dataset.timeOff}
      />,
    )

    const hardBanner = screen.getByTestId("preview-hard-conflicts")
    expect(hardBanner).toBeInTheDocument()
    expect(hardBanner).toHaveTextContent(/Approved PTO/i)
    expect(screen.getByTestId("projected-weekly-hours")).toHaveTextContent(
      /21\.5h \/ 40h/,
    )
  })

  it("shows live warning preview (short turnaround) in amber banner", () => {
    const dataset = getSeedFixture()
    // Sofia closes Tue 14:00-22:00; editing her Wed opener 06:00-14:00 triggers short-turnaround warning
    const sofiaWedShift = dataset.shifts.find((s) => s.id === "curr-d13")
    expect(sofiaWedShift).toBeDefined()

    render(
      <ShiftEditorDrawer
        open
        onOpenChange={vi.fn()}
        shift={sofiaWedShift}
        shifts={dataset.shifts}
        employees={dataset.employees}
        timeOff={dataset.timeOff}
      />,
    )

    const warningBanner = screen.getByTestId("preview-warnings")
    expect(warningBanner).toBeInTheDocument()
    expect(warningBanner).toHaveTextContent(/Short turnaround \(8h rest\)/i)
    expect(screen.getByTestId("projected-weekly-hours")).toHaveTextContent(
      /22\.5h \/ 40h/,
    )
    expect(screen.queryByTestId("preview-hard-conflicts")).not.toBeInTheDocument()
  })

  it("validates invalid time ranges and break duration and disables submit", () => {
    const dataset = getSeedFixture()

    render(
      <ShiftEditorDrawer
        open
        onOpenChange={vi.fn()}
        initialValues={{
          locationId: "loc-downtown",
          employeeId: "emp-liam",
          date: addDays(dataset.currentWeekStart, 2),
          startTime: "16:00",
          endTime: "12:00",
          role: "kitchen",
          breakMinutes: 30,
        }}
        shifts={dataset.shifts}
        employees={dataset.employees}
        timeOff={dataset.timeOff}
      />,
    )

    expect(screen.getByTestId("shift-time-error")).toHaveTextContent(
      "End time must be after start time.",
    )
    expect(
      screen.getByRole("button", { name: "Create Shift", hidden: true }),
    ).toBeDisabled()

    // Pure validator check for break >= shift length
    const breakValidation = validateShiftDraft({
      locationId: "loc-downtown",
      employeeId: null,
      date: "2026-04-08",
      startTime: "09:00",
      endTime: "09:30",
      role: "barista",
      status: "draft",
      breakMinutes: 30,
      notes: "",
    })
    expect(breakValidation.breakMinutes).toMatch(/shorter than shift length/i)
  })

  it("supports Edit mode Save, Duplicate, and Delete actions", () => {
    const dataset = getSeedFixture()
    const targetShift = dataset.shifts.find((s) => s.id === "curr-d22") as Shift
    const onUpdateShift = vi.fn()
    const onDuplicateShift = vi.fn()
    const onDeleteShift = vi.fn()
    const onOpenChange = vi.fn()

    render(
      <ShiftEditorDrawer
        open
        onOpenChange={onOpenChange}
        shift={targetShift}
        shifts={dataset.shifts}
        employees={dataset.employees}
        timeOff={dataset.timeOff}
        onUpdateShift={onUpdateShift}
        onDuplicateShift={onDuplicateShift}
        onDeleteShift={onDeleteShift}
      />,
    )

    expect(screen.getByText("Edit Shift")).toBeInTheDocument()

    // Click Duplicate
    fireEvent.click(
      screen.getByRole("button", { name: "Duplicate shift", hidden: true }),
    )
    expect(onDuplicateShift).toHaveBeenCalledWith(targetShift)

    // Update note and Save Changes
    fireEvent.change(screen.getByLabelText(/Shift Notes/i), {
      target: { value: "Updated hearth checklist" },
    })
    fireEvent.click(
      screen.getByRole("button", { name: "Save Changes", hidden: true }),
    )

    expect(onUpdateShift).toHaveBeenCalledWith(
      targetShift.id,
      expect.objectContaining({
        notes: "Updated hearth checklist",
        employeeId: targetShift.employeeId,
        startTime: targetShift.startTime,
        endTime: targetShift.endTime,
      }),
    )

    // Click Delete
    fireEvent.click(
      screen.getByRole("button", { name: "Delete shift", hidden: true }),
    )
    expect(onDeleteShift).toHaveBeenCalledWith(targetShift.id)
  })

  it("updates live preview when switching assignee via Select", () => {
    const dataset = getSeedFixture()
    const marcusOverlapShift = dataset.shifts.find(
      (s) => s.id === "curr-d17",
    ) as Shift

    render(
      <ShiftEditorDrawer
        open
        onOpenChange={vi.fn()}
        shift={marcusOverlapShift}
        shifts={dataset.shifts}
        employees={dataset.employees}
        timeOff={dataset.timeOff}
      />,
    )

    // Initially shows overlap hard conflict for Marcus
    expect(screen.getByTestId("preview-hard-conflicts")).toHaveTextContent(
      /Overlaps 08:00–14:00 & 12:00–17:00/,
    )

    // Switch assignee to Open Shift (Unassigned)
    fireEvent.click(screen.getByLabelText("Assignee"))
    const openOption = within(document.body).getByText("Open Shift (Unassigned)")
    fireEvent.click(openOption)

    expect(
      screen.queryByTestId("preview-hard-conflicts"),
    ).not.toBeInTheDocument()
    expect(screen.getByTestId("live-conflict-preview")).toHaveTextContent(
      /Open Shift — unassigned/i,
    )
  })
})
