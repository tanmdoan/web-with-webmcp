import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"
import {
  EmployeeDayCell,
  OpenShiftDayCell,
  WeeklyScheduleGrid,
} from "@/components/grid"
import type { DropHoverPreview } from "@/lib/dnd"
import type { Employee, Shift, TimeOffRequest } from "@/lib/schedule"

const WEEK_START = "2026-04-06" // Monday Apr 6 – Sunday Apr 12, 2026

const EMPLOYEES: Employee[] = [
  {
    id: "emp-normal",
    name: "Maya Chen",
    initials: "MC",
    email: "maya@roastandhearth.com",
    locationIds: ["loc-downtown"],
    primaryLocationId: "loc-downtown",
    primaryRole: "manager",
    roles: ["manager", "barista"],
    hourlyRate: 30,
    maxWeeklyHours: 40,
    availability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek,
      startTime: "06:00",
      endTime: "22:00",
    })),
  },
  {
    id: "emp-amber",
    name: "Devon Brooks",
    initials: "DB",
    email: "devon@roastandhearth.com",
    locationIds: ["loc-downtown"],
    primaryLocationId: "loc-downtown",
    primaryRole: "barista",
    roles: ["barista"],
    hourlyRate: 20,
    maxWeeklyHours: 40,
    availability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek,
      startTime: "06:00",
      endTime: "22:00",
    })),
  },
  {
    id: "emp-ot",
    name: "Sofia Ramirez",
    initials: "SR",
    email: "sofia@roastandhearth.com",
    locationIds: ["loc-downtown"],
    primaryLocationId: "loc-downtown",
    primaryRole: "kitchen",
    roles: ["kitchen"],
    hourlyRate: 24,
    maxWeeklyHours: 40,
    availability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek,
      startTime: "06:00",
      endTime: "22:00",
    })),
  },
]

const SHIFTS: Shift[] = [
  // Maya: 16h (normal)
  {
    id: "s-maya-mon",
    locationId: "loc-downtown",
    employeeId: "emp-normal",
    date: "2026-04-06",
    startTime: "07:00",
    endTime: "15:00",
    role: "manager",
    status: "published",
    breakMinutes: 0,
    notes: "",
  },
  {
    id: "s-maya-tue",
    locationId: "loc-downtown",
    employeeId: "emp-normal",
    date: "2026-04-07",
    startTime: "07:00",
    endTime: "15:00",
    role: "manager",
    status: "draft",
    breakMinutes: 0,
    notes: "",
  },
  // Devon: 36h (>35h -> warning/amber)
  ...["2026-04-06", "2026-04-07", "2026-04-08", "2026-04-09"].map((date, i) => ({
    id: `s-devon-${i}`,
    locationId: "loc-downtown",
    employeeId: "emp-amber",
    date,
    startTime: "07:00",
    endTime: "16:00",
    role: "barista" as const,
    status: "published" as const,
    breakMinutes: 0,
    notes: "",
  })),
  // Sofia: 44h (>40h -> overtime/red)
  ...[
    "2026-04-06",
    "2026-04-07",
    "2026-04-08",
    "2026-04-09",
    "2026-04-10",
  ].map((date, i) => ({
    id: `s-sofia-${i}`,
    locationId: "loc-downtown",
    employeeId: "emp-ot",
    date,
    startTime: "06:00",
    endTime: i === 4 ? "14:00" : "15:00",
    role: "kitchen" as const,
    status: "published" as const,
    breakMinutes: 0,
    notes: "",
  })),
  // Open shift on Wednesday
  {
    id: "s-open-wed",
    locationId: "loc-downtown",
    employeeId: null,
    date: "2026-04-08",
    startTime: "10:00",
    endTime: "16:00",
    role: "frontdesk",
    status: "draft",
    breakMinutes: 30,
    notes: "Lunch rush coverage",
  },
]

const TIME_OFF: TimeOffRequest[] = [
  {
    id: "pto-maya-thu",
    employeeId: "emp-normal",
    startDate: "2026-04-09",
    endDate: "2026-04-09",
    status: "approved",
    reason: "Family appointment",
    type: "pto",
  },
]

describe("WeeklyScheduleGrid", () => {
  it("renders 7 Mon-Sun headers with weekend shading and Today indicator", () => {
    render(
      <WeeklyScheduleGrid
        weekStart={WEEK_START}
        employees={EMPLOYEES}
        shifts={SHIFTS}
        timeOff={TIME_OFF}
        todayDate="2026-04-08"
      />,
    )

    expect(screen.getByTestId("day-header-2026-04-06")).toHaveAttribute(
      "data-weekend",
      "false",
    )
    expect(screen.getByTestId("day-header-2026-04-11")).toHaveAttribute(
      "data-weekend",
      "true",
    )
    expect(screen.getByTestId("day-header-2026-04-12")).toHaveAttribute(
      "data-weekend",
      "true",
    )

    const todayHeader = screen.getByTestId("day-header-2026-04-08")
    expect(todayHeader).toHaveAttribute("data-today", "true")
    expect(within(todayHeader).getByTestId("today-indicator")).toHaveTextContent(
      "Today",
    )
  })

  it("renders employee rail with normal, amber (>35h), and red (>40h) hours bars and labor costs", () => {
    render(
      <WeeklyScheduleGrid
        weekStart={WEEK_START}
        employees={EMPLOYEES}
        shifts={SHIFTS}
        timeOff={TIME_OFF}
        todayDate="2026-04-08"
      />,
    )

    expect(screen.getByTestId("employee-hours-bar-emp-normal")).toHaveAttribute(
      "data-bar-status",
      "normal",
    )
    expect(screen.getByTestId("employee-hours-emp-normal")).toHaveTextContent(
      "16h/40h",
    )
    expect(screen.getByTestId("employee-cost-emp-normal")).toHaveTextContent(
      "$480",
    )

    expect(screen.getByTestId("employee-hours-bar-emp-amber")).toHaveAttribute(
      "data-bar-status",
      "warning",
    )
    expect(screen.getByTestId("employee-hours-emp-amber")).toHaveTextContent(
      "36h/40h",
    )

    expect(screen.getByTestId("employee-hours-bar-emp-ot")).toHaveAttribute(
      "data-bar-status",
      "overtime",
    )
    expect(screen.getByTestId("employee-ot-badge-emp-ot")).toHaveTextContent(
      "OT",
    )
    expect(screen.getByTestId("employee-hours-emp-ot")).toHaveTextContent(
      "44h/40h",
    )
  })

  it("renders pinned Open Shifts lane, approved PTO chips, and Daily Labor & Coverage footer", () => {
    render(
      <WeeklyScheduleGrid
        weekStart={WEEK_START}
        employees={EMPLOYEES}
        shifts={SHIFTS}
        timeOff={TIME_OFF}
        todayDate="2026-04-08"
      />,
    )

    expect(screen.getByTestId("open-shifts-count")).toHaveTextContent("1 open")
    const openLane = screen.getByTestId("open-shifts-lane")
    expect(within(openLane).getByText("10:00\u201316:00")).toBeInTheDocument()

    const ptoChip = screen.getByTestId("pto-chip-emp-normal-2026-04-09")
    expect(ptoChip).toHaveTextContent("PTO")
    expect(ptoChip).toHaveTextContent("Family appointment")

    // Monday footer: 3 staff (Maya 8h @ $30=$240, Devon 9h @ $20=$180, Sofia 9h @ $24=$216 => 26h, $636)
    expect(
      screen.getByTestId("day-footer-headcount-2026-04-06"),
    ).toHaveTextContent("3")
    expect(screen.getByTestId("day-footer-hours-2026-04-06")).toHaveTextContent(
      "26h",
    )
    expect(screen.getByTestId("day-footer-cost-2026-04-06")).toHaveTextContent(
      "$636",
    )
  })

  it("triggers onShiftClick and quick-create onCreateShift callbacks", () => {
    const onShiftClick = vi.fn()
    const onCreateShift = vi.fn()

    render(
      <WeeklyScheduleGrid
        weekStart={WEEK_START}
        employees={EMPLOYEES}
        shifts={SHIFTS}
        timeOff={TIME_OFF}
        todayDate="2026-04-08"
        onShiftClick={onShiftClick}
        onCreateShift={onCreateShift}
      />,
    )

    // Click Maya's Monday shift
    const shiftEl = document.querySelector('[data-shift-id="s-maya-mon"]')
    expect(shiftEl).not.toBeNull()
    fireEvent.click(shiftEl!)
    expect(onShiftClick).toHaveBeenCalledWith(SHIFTS[0])

    // Click quick-add '+' in Maya's empty Wednesday cell
    fireEvent.click(screen.getByTestId("quick-add-emp-normal-2026-04-08"))
    expect(onCreateShift).toHaveBeenCalledWith("emp-normal", "2026-04-08")

    // Click quick-add '+' in Open Shifts lane on Monday
    fireEvent.click(screen.getByTestId("quick-add-open-2026-04-06"))
    expect(onCreateShift).toHaveBeenCalledWith(null, "2026-04-06")
  })

  it("renders empty state cleanly when no employees match filters", () => {
    render(
      <WeeklyScheduleGrid
        weekStart={WEEK_START}
        employees={[]}
        shifts={[]}
        timeOff={[]}
        todayDate="2026-04-08"
      />,
    )

    expect(screen.getByTestId("grid-empty-state")).toHaveTextContent(
      "No team members match these filters",
    )
  })
})

describe("Live drop-zone preview states", () => {
  const emptyConflicts = new Map()

  it("renders soft lilac dashed ring for valid drop preview", () => {
    const validPreview: DropHoverPreview = {
      action: {
        type: "move",
        shiftId: "s-1",
        targetEmployeeId: "emp-normal",
        targetDate: "2026-04-08",
      },
      status: "valid",
      valid: true,
      preview: {
        valid: true,
        conflicts: [],
        hardConflicts: [],
        warnings: [],
        projectedWeeklyHours: 24,
      },
      headline: "Move shift",
      reason: null,
      conflicts: [],
      hardConflicts: [],
      warnings: [],
      projectedWeeklyHours: 24,
    }

    const { container } = render(
      <EmployeeDayCell
        employee={EMPLOYEES[0]}
        date="2026-04-08"
        shifts={[]}
        conflictsByShiftId={emptyConflicts}
        density="comfortable"
        isWeekend={false}
        isToday={false}
        isDraggingAny
        dropPreview={validPreview}
        activeOverShiftId={null}
        shiftDropPreview={null}
      />,
    )

    const cell = container.querySelector('[data-slot="schedule-day-cell"]')
    expect(cell).toHaveAttribute("data-drop-status", "valid")
    expect(cell?.className).toContain("outline-[#7e3dd4]")
    expect(cell?.className).toContain("bg-[#f1ecff]")
    expect(
      screen.getByTestId("drop-preview-emp-normal-2026-04-08"),
    ).toHaveTextContent("Drop · 24h/wk")
  })

  it("renders soft rose dashed ring + inline reason tooltip for conflict drop preview", () => {
    const conflictPreview: DropHoverPreview = {
      action: {
        type: "move",
        shiftId: "s-1",
        targetEmployeeId: "emp-normal",
        targetDate: "2026-04-09",
      },
      status: "conflict",
      valid: false,
      preview: {
        valid: false,
        conflicts: [],
        hardConflicts: [],
        warnings: [],
        projectedWeeklyHours: 24,
      },
      headline: "Scheduling conflict",
      reason: "Approved PTO (Family appointment)",
      conflicts: [],
      hardConflicts: [],
      warnings: [],
      projectedWeeklyHours: 24,
    }

    const { container } = render(
      <EmployeeDayCell
        employee={EMPLOYEES[0]}
        date="2026-04-09"
        shifts={[]}
        approvedPto={TIME_OFF[0]}
        conflictsByShiftId={emptyConflicts}
        density="comfortable"
        isWeekend={false}
        isToday={false}
        isDraggingAny
        dropPreview={conflictPreview}
        activeOverShiftId={null}
        shiftDropPreview={null}
      />,
    )

    const cell = container.querySelector('[data-slot="schedule-day-cell"]')
    expect(cell).toHaveAttribute("data-drop-status", "conflict")
    expect(cell?.className).toContain("outline-[#b91c1c]")
    expect(cell?.className).toContain("bg-[#fee2e2]")
    expect(
      screen.getByTestId("drop-preview-emp-normal-2026-04-09"),
    ).toHaveTextContent("Approved PTO (Family appointment)")
  })

  it("renders unassign drop preview on OpenShiftDayCell", () => {
    const unassignPreview: DropHoverPreview = {
      action: {
        type: "unassign",
        shiftId: "s-maya-mon",
        targetDate: "2026-04-06",
      },
      status: "valid",
      valid: true,
      preview: {
        valid: true,
        conflicts: [],
        hardConflicts: [],
        warnings: [],
        projectedWeeklyHours: null,
      },
      headline: "Move to Open Shifts",
      reason: null,
      conflicts: [],
      hardConflicts: [],
      warnings: [],
      projectedWeeklyHours: null,
    }

    const { container } = render(
      <OpenShiftDayCell
        date="2026-04-06"
        shifts={[]}
        conflictsByShiftId={emptyConflicts}
        density="comfortable"
        isWeekend={false}
        isToday={false}
        isDraggingAny
        dropPreview={unassignPreview}
        activeOverShiftId={null}
        shiftDropPreview={null}
      />,
    )

    const cell = container.querySelector('[data-slot="open-shift-cell"]')
    expect(cell).toHaveAttribute("data-drop-status", "valid")
    expect(cell?.className).toContain("outline-[#7e3dd4]")
    expect(
      screen.getByTestId("open-drop-preview-2026-04-06"),
    ).toHaveTextContent("Move to Open Shifts")
  })
})
