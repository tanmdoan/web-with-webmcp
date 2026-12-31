import { describe, expect, it, vi } from "vitest"
import {
  executeShiftDrop,
  getDropHoverPreview,
  makeCellDropId,
  makeOpenDropId,
  makeShiftDragId,
  makeShiftDropId,
  parseDropTargetId,
  parseShiftDragId,
  resolveShiftDrop,
  shiftsOverlapInTime,
} from "@/lib/dnd"
import type { Employee, Shift, TimeOffRequest } from "@/lib/schedule"

const EMPLOYEES: Employee[] = [
  {
    id: "emp-alice",
    name: "Alice Lin",
    initials: "AL",
    email: "alice@roastandhearth.com",
    locationIds: ["loc-downtown"],
    primaryLocationId: "loc-downtown",
    primaryRole: "barista",
    roles: ["barista", "frontdesk"],
    hourlyRate: 20,
    maxWeeklyHours: 40,
    availability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek,
      startTime: "06:00",
      endTime: "22:00",
    })),
  },
  {
    id: "emp-bob",
    name: "Bob Cruz",
    initials: "BC",
    email: "bob@roastandhearth.com",
    locationIds: ["loc-downtown"],
    primaryLocationId: "loc-downtown",
    primaryRole: "kitchen",
    roles: ["kitchen", "barista"],
    hourlyRate: 22,
    maxWeeklyHours: 40,
    availability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek,
      startTime: "06:00",
      endTime: "22:00",
    })),
  },
]

function makeShift(overrides: Partial<Shift> & { id: string }): Shift {
  return {
    locationId: "loc-downtown",
    employeeId: "emp-alice",
    date: "2026-04-06",
    startTime: "06:00",
    endTime: "14:00",
    role: "barista",
    status: "published",
    breakMinutes: 0,
    notes: "",
    ...overrides,
  }
}

describe("scheduleDnd ID helpers", () => {
  it("builds and parses shift drag IDs", () => {
    const id = makeShiftDragId("shift-123")
    expect(id).toBe("shift:shift-123")
    expect(parseShiftDragId(id)).toBe("shift-123")
    expect(parseShiftDragId("shift:")).toBeNull()
    expect(parseShiftDragId("cell:emp-1:2026-04-06")).toBeNull()
  })

  it("builds and parses cell, open, and shift-target drop IDs", () => {
    expect(parseDropTargetId(makeCellDropId("emp-alice", "2026-04-06"))).toEqual({
      kind: "cell",
      employeeId: "emp-alice",
      date: "2026-04-06",
    })

    expect(parseDropTargetId(makeOpenDropId("2026-04-07"))).toEqual({
      kind: "open",
      date: "2026-04-07",
    })

    expect(parseDropTargetId(makeShiftDropId("shift-99"))).toEqual({
      kind: "shift",
      shiftId: "shift-99",
    })

    expect(parseDropTargetId("unknown:foo")).toBeNull()
    expect(parseDropTargetId("cell:invalid")).toBeNull()
  })
})

describe("shiftsOverlapInTime", () => {
  it("detects overlapping vs adjacent non-overlapping shifts", () => {
    expect(
      shiftsOverlapInTime(
        { startTime: "06:00", endTime: "14:00" },
        { startTime: "10:00", endTime: "18:00" },
      ),
    ).toBe(true)

    expect(
      shiftsOverlapInTime(
        { startTime: "06:00", endTime: "14:00" },
        { startTime: "06:00", endTime: "14:00" },
      ),
    ).toBe(true)

    // Back-to-back shifts do not overlap
    expect(
      shiftsOverlapInTime(
        { startTime: "06:00", endTime: "14:00" },
        { startTime: "14:00", endTime: "22:00" },
      ),
    ).toBe(false)
  })
})

describe("resolveShiftDrop", () => {
  const shiftAliceMon = makeShift({
    id: "s-alice-mon",
    employeeId: "emp-alice",
    date: "2026-04-06",
    startTime: "06:00",
    endTime: "14:00",
  })

  const shiftBobMonOverlap = makeShift({
    id: "s-bob-mon",
    employeeId: "emp-bob",
    date: "2026-04-06",
    startTime: "08:00",
    endTime: "16:00",
    role: "kitchen",
  })

  const shiftBobMonEvening = makeShift({
    id: "s-bob-eve",
    employeeId: "emp-bob",
    date: "2026-04-06",
    startTime: "14:00",
    endTime: "20:00",
    role: "kitchen",
  })

  const shiftOpenTue = makeShift({
    id: "s-open-tue",
    employeeId: null,
    date: "2026-04-07",
    startTime: "09:00",
    endTime: "15:00",
    status: "draft",
  })

  const shifts = [
    shiftAliceMon,
    shiftBobMonOverlap,
    shiftBobMonEvening,
    shiftOpenTue,
  ]

  it("moves a shift to another employee+date cell", () => {
    const action = resolveShiftDrop({
      shifts,
      draggedShiftId: "s-alice-mon",
      target: { kind: "cell", employeeId: "emp-bob", date: "2026-04-07" },
    })

    expect(action).toEqual({
      type: "move",
      shiftId: "s-alice-mon",
      targetEmployeeId: "emp-bob",
      targetDate: "2026-04-07",
    })
  })

  it("returns noop when dropping onto the same employee+date cell without Alt", () => {
    const action = resolveShiftDrop({
      shifts,
      draggedShiftId: "s-alice-mon",
      target: { kind: "cell", employeeId: "emp-alice", date: "2026-04-06" },
    })

    expect(action.type).toBe("noop")
  })

  it("unassigns an assigned shift when dropped onto Open Shifts lane", () => {
    const action = resolveShiftDrop({
      shifts,
      draggedShiftId: "s-alice-mon",
      target: { kind: "open", date: "2026-04-08" },
    })

    expect(action).toEqual({
      type: "unassign",
      shiftId: "s-alice-mon",
      targetDate: "2026-04-08",
    })
  })

  it("assigns an open shift when dropped onto an employee cell", () => {
    const action = resolveShiftDrop({
      shifts,
      draggedShiftId: "s-open-tue",
      target: { kind: "cell", employeeId: "emp-alice", date: "2026-04-07" },
    })

    expect(action).toEqual({
      type: "move",
      shiftId: "s-open-tue",
      targetEmployeeId: "emp-alice",
      targetDate: "2026-04-07",
    })
  })

  it("duplicates a shift when Alt key is held on cell, open lane, or shift target", () => {
    expect(
      resolveShiftDrop({
        shifts,
        draggedShiftId: "s-alice-mon",
        target: { kind: "cell", employeeId: "emp-bob", date: "2026-04-08" },
        altKey: true,
      }),
    ).toEqual({
      type: "duplicate",
      shiftId: "s-alice-mon",
      targetEmployeeId: "emp-bob",
      targetDate: "2026-04-08",
    })

    expect(
      resolveShiftDrop({
        shifts,
        draggedShiftId: "s-alice-mon",
        target: { kind: "open", date: "2026-04-08" },
        altKey: true,
      }),
    ).toEqual({
      type: "duplicate",
      shiftId: "s-alice-mon",
      targetEmployeeId: null,
      targetDate: "2026-04-08",
    })

    expect(
      resolveShiftDrop({
        shifts,
        draggedShiftId: "s-alice-mon",
        target: { kind: "shift", shiftId: "s-bob-mon" },
        altKey: true,
      }),
    ).toEqual({
      type: "duplicate",
      shiftId: "s-alice-mon",
      targetEmployeeId: "emp-bob",
      targetDate: "2026-04-06",
    })
  })

  it("swaps when dropping onto another shift of overlapping/same time slot", () => {
    const action = resolveShiftDrop({
      shifts,
      draggedShiftId: "s-alice-mon",
      target: { kind: "shift", shiftId: "s-bob-mon" },
    })

    expect(action).toEqual({
      type: "swap",
      shiftIdA: "s-alice-mon",
      shiftIdB: "s-bob-mon",
    })
  })

  it("stacks cleanly (moves) when dropping onto a non-overlapping shift", () => {
    const action = resolveShiftDrop({
      shifts,
      draggedShiftId: "s-alice-mon",
      target: { kind: "shift", shiftId: "s-bob-eve" },
    })

    expect(action).toEqual({
      type: "move",
      shiftId: "s-alice-mon",
      targetEmployeeId: "emp-bob",
      targetDate: "2026-04-06",
    })
  })
})

describe("getDropHoverPreview", () => {
  const timeOff: TimeOffRequest[] = [
    {
      id: "pto-bob-wed",
      employeeId: "emp-bob",
      startDate: "2026-04-08",
      endDate: "2026-04-08",
      status: "approved",
      reason: "Dentist appointment",
      type: "pto",
    },
  ]

  it("returns valid status for conflict-free move", () => {
    const shifts = [
      makeShift({
        id: "s-1",
        employeeId: "emp-alice",
        date: "2026-04-06",
        startTime: "06:00",
        endTime: "14:00",
      }),
    ]

    const preview = getDropHoverPreview({
      shifts,
      employees: EMPLOYEES,
      timeOff,
      draggedShiftId: "s-1",
      target: { kind: "cell", employeeId: "emp-bob", date: "2026-04-06" },
    })

    expect(preview.status).toBe("valid")
    expect(preview.valid).toBe(true)
    expect(preview.hardConflicts).toHaveLength(0)
    expect(preview.projectedWeeklyHours).toBe(8)
  })

  it("returns conflict status with reason when dropping onto approved PTO", () => {
    const shifts = [
      makeShift({
        id: "s-1",
        employeeId: "emp-alice",
        date: "2026-04-06",
        startTime: "06:00",
        endTime: "14:00",
      }),
    ]

    const preview = getDropHoverPreview({
      shifts,
      employees: EMPLOYEES,
      timeOff,
      draggedShiftId: "s-1",
      target: { kind: "cell", employeeId: "emp-bob", date: "2026-04-08" },
    })

    expect(preview.status).toBe("conflict")
    expect(preview.valid).toBe(false)
    expect(preview.reason).toContain("Approved PTO")
    expect(preview.hardConflicts[0]?.type).toBe("pto")
  })

  it("returns conflict status when dropping onto a cell with an overlapping shift", () => {
    const shifts = [
      makeShift({
        id: "s-1",
        employeeId: "emp-alice",
        date: "2026-04-06",
        startTime: "06:00",
        endTime: "14:00",
      }),
      makeShift({
        id: "s-2",
        employeeId: "emp-bob",
        date: "2026-04-06",
        startTime: "10:00",
        endTime: "18:00",
      }),
    ]

    const preview = getDropHoverPreview({
      shifts,
      employees: EMPLOYEES,
      timeOff,
      draggedShiftId: "s-1",
      target: { kind: "cell", employeeId: "emp-bob", date: "2026-04-06" },
    })

    expect(preview.status).toBe("conflict")
    expect(preview.valid).toBe(false)
    expect(preview.reason).toContain("Overlaps")
  })

  it("returns conflict status when move pushes employee over 40h overtime", () => {
    const shifts = [
      // Bob already has 36h across Mon-Thu (4 x 9h)
      makeShift({
        id: "bob-mon",
        employeeId: "emp-bob",
        date: "2026-04-06",
        startTime: "07:00",
        endTime: "16:00",
      }),
      makeShift({
        id: "bob-tue",
        employeeId: "emp-bob",
        date: "2026-04-07",
        startTime: "07:00",
        endTime: "16:00",
      }),
      makeShift({
        id: "bob-thu",
        employeeId: "emp-bob",
        date: "2026-04-09",
        startTime: "07:00",
        endTime: "16:00",
      }),
      makeShift({
        id: "bob-fri",
        employeeId: "emp-bob",
        date: "2026-04-10",
        startTime: "07:00",
        endTime: "16:00",
      }),
      makeShift({
        id: "alice-sat",
        employeeId: "emp-alice",
        date: "2026-04-11",
        startTime: "07:00",
        endTime: "15:00",
      }),
    ]

    const preview = getDropHoverPreview({
      shifts,
      employees: EMPLOYEES,
      timeOff,
      draggedShiftId: "alice-sat",
      target: { kind: "cell", employeeId: "emp-bob", date: "2026-04-11" },
    })

    expect(preview.status).toBe("conflict")
    expect(preview.valid).toBe(false)
    expect(preview.projectedWeeklyHours).toBe(44)
    expect(preview.reason).toContain("Overtime")
  })

  it("returns swap status for valid overlapping shift swap and conflict if swap hits PTO", () => {
    const shifts = [
      makeShift({
        id: "s-alice-wed",
        employeeId: "emp-alice",
        date: "2026-04-08",
        startTime: "08:00",
        endTime: "16:00",
      }),
      makeShift({
        id: "s-bob-mon",
        employeeId: "emp-bob",
        date: "2026-04-06",
        startTime: "08:00",
        endTime: "16:00",
      }),
      makeShift({
        id: "s-alice-tue",
        employeeId: "emp-alice",
        date: "2026-04-07",
        startTime: "08:00",
        endTime: "16:00",
      }),
    ]

    // Valid swap: Alice Tue <-> Bob Mon (neither on PTO)
    const validSwap = getDropHoverPreview({
      shifts,
      employees: EMPLOYEES,
      timeOff,
      draggedShiftId: "s-alice-tue",
      target: { kind: "shift", shiftId: "s-bob-mon" },
    })
    expect(validSwap.status).toBe("swap")
    expect(validSwap.valid).toBe(true)

    // Invalid swap: Alice Wed (Bob has PTO Wed!) <-> Bob Mon
    const conflictSwap = getDropHoverPreview({
      shifts,
      employees: EMPLOYEES,
      timeOff,
      draggedShiftId: "s-alice-wed",
      target: { kind: "shift", shiftId: "s-bob-mon" },
    })
    expect(conflictSwap.status).toBe("conflict")
    expect(conflictSwap.valid).toBe(false)
    expect(conflictSwap.reason).toContain("Approved PTO")
  })

  it("returns duplicate status for valid Alt-drag and conflict if duplicating onto same slot", () => {
    const shifts = [
      makeShift({
        id: "s-1",
        employeeId: "emp-alice",
        date: "2026-04-06",
        startTime: "06:00",
        endTime: "14:00",
      }),
    ]

    const validDup = getDropHoverPreview({
      shifts,
      employees: EMPLOYEES,
      timeOff,
      draggedShiftId: "s-1",
      target: { kind: "cell", employeeId: "emp-alice", date: "2026-04-07" },
      altKey: true,
    })
    expect(validDup.status).toBe("duplicate")
    expect(validDup.valid).toBe(true)
    expect(validDup.projectedWeeklyHours).toBe(16)

    const overlapDup = getDropHoverPreview({
      shifts,
      employees: EMPLOYEES,
      timeOff,
      draggedShiftId: "s-1",
      target: { kind: "cell", employeeId: "emp-alice", date: "2026-04-06" },
      altKey: true,
    })
    expect(overlapDup.status).toBe("conflict")
    expect(overlapDup.valid).toBe(false)
    expect(overlapDup.reason).toContain("Overlaps")
  })
})

describe("executeShiftDrop", () => {
  it("dispatches move, unassign, duplicate, swap, and skips noop", () => {
    const onMoveShift = vi.fn()
    const onDuplicateShift = vi.fn()
    const onSwapShifts = vi.fn()
    const handlers = { onMoveShift, onDuplicateShift, onSwapShifts }

    expect(
      executeShiftDrop(
        {
          type: "move",
          shiftId: "s-1",
          targetEmployeeId: "emp-bob",
          targetDate: "2026-04-07",
        },
        handlers,
      ),
    ).toBe(true)
    expect(onMoveShift).toHaveBeenCalledWith("s-1", "emp-bob", "2026-04-07")

    expect(
      executeShiftDrop(
        { type: "unassign", shiftId: "s-1", targetDate: "2026-04-07" },
        handlers,
      ),
    ).toBe(true)
    expect(onMoveShift).toHaveBeenCalledWith("s-1", null, "2026-04-07")

    expect(
      executeShiftDrop(
        {
          type: "duplicate",
          shiftId: "s-1",
          targetEmployeeId: "emp-alice",
          targetDate: "2026-04-08",
        },
        handlers,
      ),
    ).toBe(true)
    expect(onDuplicateShift).toHaveBeenCalledWith(
      "s-1",
      "emp-alice",
      "2026-04-08",
    )

    expect(
      executeShiftDrop(
        { type: "swap", shiftIdA: "s-1", shiftIdB: "s-2" },
        handlers,
      ),
    ).toBe(true)
    expect(onSwapShifts).toHaveBeenCalledWith("s-1", "s-2")

    expect(
      executeShiftDrop({ type: "noop", reason: "same cell" }, handlers),
    ).toBe(false)
  })
})
