import { describe, expect, it } from "vitest"
import {
  addDays,
  applyFilters,
  autoFillOpenShifts,
  computeDayMetrics,
  computeEmployeeMetrics,
  computeWeekMetrics,
  copyPreviousWeek,
  detectConflicts,
  formatMinutesToTime,
  formatWeekRange,
  getIsoDayOfWeek,
  getWeekDays,
  getWeekStart,
  parseTimeToMinutes,
  previewShiftDraft,
  previewShiftMove,
  publishWeekShifts,
  shiftDurationHours,
  shiftWeek,
} from "../engine"
import {
  DEFAULT_SCHEDULE_FILTERS,
  type Employee,
  type Location,
  type Shift,
  type TimeOffRequest,
} from "../types"

const LOCATIONS: Location[] = [
  {
    id: "loc-1",
    name: "Downtown Roastery",
    address: "412 Market St",
    timezone: "America/Los_Angeles",
    weeklyLaborBudget: 2000,
    openTime: "06:00",
    closeTime: "22:00",
  },
  {
    id: "loc-2",
    name: "Riverside Cafe",
    address: "88 Embarcadero",
    timezone: "America/Los_Angeles",
    weeklyLaborBudget: 1000,
    openTime: "06:30",
    closeTime: "20:00",
  },
]

const EMPLOYEES: Employee[] = [
  {
    id: "emp-alice",
    name: "Alice Park",
    initials: "AP",
    email: "alice@example.com",
    locationIds: ["loc-1"],
    primaryLocationId: "loc-1",
    primaryRole: "barista",
    roles: ["barista", "frontdesk"],
    hourlyRate: 20,
    maxWeeklyHours: 40,
    availability: [0, 1, 2, 3, 4, 5].map((dayOfWeek) => ({
      dayOfWeek,
      startTime: "06:00",
      endTime: "22:00",
    })),
  },
  {
    id: "emp-bob",
    name: "Bob Morales",
    initials: "BM",
    email: "bob@example.com",
    locationIds: ["loc-1"],
    primaryLocationId: "loc-1",
    primaryRole: "kitchen",
    roles: ["kitchen", "barista"],
    hourlyRate: 24,
    maxWeeklyHours: 40,
    availability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek,
      startTime: "06:00",
      endTime: "22:00",
    })),
  },
  {
    id: "emp-cara",
    name: "Cara Lin",
    initials: "CL",
    email: "cara@example.com",
    locationIds: ["loc-2"],
    primaryLocationId: "loc-2",
    primaryRole: "manager",
    roles: ["manager", "barista"],
    hourlyRate: 30,
    maxWeeklyHours: 40,
    availability: [0, 1, 2, 3, 4].map((dayOfWeek) => ({
      dayOfWeek,
      startTime: "07:00",
      endTime: "19:00",
    })),
  },
]

function makeShift(overrides: Partial<Shift> & { id: string }): Shift {
  return {
    locationId: "loc-1",
    employeeId: "emp-alice",
    date: "2026-04-06", // Monday
    startTime: "08:00",
    endTime: "16:00",
    role: "barista",
    status: "published",
    breakMinutes: 30,
    notes: "",
    ...overrides,
  }
}

describe("ISO week & time helpers", () => {
  it("computes ISO week start (Monday) accurately including Sundays and year boundaries", () => {
    expect(getWeekStart("2026-04-06")).toBe("2026-04-06") // Mon
    expect(getWeekStart("2026-04-08")).toBe("2026-04-06") // Wed
    expect(getWeekStart("2026-04-12")).toBe("2026-04-06") // Sun
    expect(getWeekStart("2027-01-01")).toBe("2026-12-28") // Cross-year Fri
    expect(getWeekStart(new Date("2026-12-31T00:00:00Z"))).toBe("2026-12-28")
  })

  it("returns 7 consecutive days Mon..Sun and shifts weeks cleanly", () => {
    const days = getWeekDays("2026-04-08")
    expect(days).toEqual([
      "2026-04-06",
      "2026-04-07",
      "2026-04-08",
      "2026-04-09",
      "2026-04-10",
      "2026-04-11",
      "2026-04-12",
    ])
    expect(getIsoDayOfWeek("2026-04-06")).toBe(0)
    expect(getIsoDayOfWeek("2026-04-12")).toBe(6)
    expect(shiftWeek("2026-04-06", -1)).toBe("2026-03-30")
    expect(shiftWeek("2026-04-06", 2)).toBe("2026-04-20")
  })

  it("formats week ranges within a month, across months, and across years", () => {
    expect(formatWeekRange("2026-04-06")).toBe("Apr 6 \u2013 12, 2026")
    expect(formatWeekRange("2026-03-30")).toBe("Mar 30 \u2013 Apr 5, 2026")
    expect(formatWeekRange("2026-12-28")).toBe(
      "Dec 28, 2026 \u2013 Jan 3, 2027",
    )
  })

  it("parses times, formats minutes, and calculates paid shift duration minus unpaid break", () => {
    expect(parseTimeToMinutes("07:30")).toBe(450)
    expect(formatMinutesToTime(450)).toBe("07:30")
    expect(
      shiftDurationHours({ startTime: "06:00", endTime: "14:00", breakMinutes: 30 }),
    ).toBe(7.5)
    expect(
      shiftDurationHours({ startTime: "09:00", endTime: "13:00", breakMinutes: 0 }),
    ).toBe(4)
    expect(
      shiftDurationHours({ startTime: "09:00", endTime: "09:30", breakMinutes: 45 }),
    ).toBe(0)
    expect(() => parseTimeToMinutes("25:00")).toThrow()
  })
})

describe("detectConflicts", () => {
  it("detects overlapping shifts but allows back-to-back touching shifts", () => {
    const shifts = [
      makeShift({ id: "s1", startTime: "08:00", endTime: "14:00" }),
      makeShift({ id: "s2", startTime: "12:00", endTime: "17:00" }),
      makeShift({
        id: "s3",
        date: "2026-04-07",
        startTime: "08:00",
        endTime: "12:00",
      }),
      makeShift({
        id: "s4",
        date: "2026-04-07",
        startTime: "12:00",
        endTime: "16:00",
      }),
    ]

    const conflicts = detectConflicts(shifts, EMPLOYEES, [])
    const overlaps = conflicts.filter((c) => c.type === "overlap")
    expect(overlaps).toHaveLength(1)
    expect(overlaps[0].severity).toBe("error")
    expect(overlaps[0].shiftIds).toEqual(["s1", "s2"])
  })

  it("detects approved PTO conflicts and ignores pending/denied requests", () => {
    const shifts = [
      makeShift({ id: "s1", date: "2026-04-06" }),
      makeShift({ id: "s2", date: "2026-04-07" }),
      makeShift({ id: "s3", date: "2026-04-08" }),
    ]
    const timeOff: TimeOffRequest[] = [
      {
        id: "pto-1",
        employeeId: "emp-alice",
        startDate: "2026-04-06",
        endDate: "2026-04-06",
        status: "approved",
        reason: "Doctor",
        type: "pto",
      },
      {
        id: "pto-2",
        employeeId: "emp-alice",
        startDate: "2026-04-07",
        endDate: "2026-04-07",
        status: "pending",
        reason: "Pending trip",
        type: "pto",
      },
      {
        id: "pto-3",
        employeeId: "emp-alice",
        startDate: "2026-04-08",
        endDate: "2026-04-08",
        status: "denied",
        reason: "Busy week",
        type: "unpaid",
      },
    ]

    const conflicts = detectConflicts(shifts, EMPLOYEES, timeOff)
    const ptoConflicts = conflicts.filter((c) => c.type === "pto")
    expect(ptoConflicts).toHaveLength(1)
    expect(ptoConflicts[0].shiftIds).toEqual(["s1"])
    expect(ptoConflicts[0].severity).toBe("error")
  })

  it("detects >35h overtime-warning and >40h overtime error accurately", () => {
    // 5 shifts * 7.5h = 37.5h -> overtime-warning
    const warningShifts = [0, 1, 2, 3, 4].map((d) =>
      makeShift({
        id: `w-${d}`,
        date: addDays("2026-04-06", d),
        startTime: "08:00",
        endTime: "16:00",
        breakMinutes: 30,
      }),
    )
    const warnConflicts = detectConflicts(warningShifts, EMPLOYEES, [])
    expect(warnConflicts.map((c) => c.type)).toEqual(["overtime-warning"])
    expect(warnConflicts[0].severity).toBe("warning")

    // Add 6th shift (5h) -> 42.5h -> overtime error (not warning)
    const otShifts = [
      ...warningShifts,
      makeShift({
        id: "w-5",
        date: addDays("2026-04-06", 5),
        startTime: "09:00",
        endTime: "14:00",
        breakMinutes: 0,
      }),
    ]
    const otConflicts = detectConflicts(otShifts, EMPLOYEES, [])
    expect(otConflicts.map((c) => c.type)).toEqual(["overtime"])
    expect(otConflicts[0].severity).toBe("error")
  })

  it("detects overnight <10h short-turnaround without flagging same-day split shifts", () => {
    const shifts = [
      // Clopening: ends 22:00 Mon, starts 06:00 Tue = 8h rest -> short-turnaround
      makeShift({ id: "s1", date: "2026-04-06", startTime: "14:00", endTime: "22:00" }),
      makeShift({ id: "s2", date: "2026-04-07", startTime: "06:00", endTime: "12:00" }),
      // Same-day split shift (2h gap) -> NOT a clopening
      makeShift({ id: "s3", date: "2026-04-09", startTime: "07:00", endTime: "11:00", breakMinutes: 0 }),
      makeShift({ id: "s4", date: "2026-04-09", startTime: "13:00", endTime: "17:00", breakMinutes: 0 }),
    ]

    const conflicts = detectConflicts(shifts, EMPLOYEES, [])
    const turnarounds = conflicts.filter((c) => c.type === "short-turnaround")
    expect(turnarounds).toHaveLength(1)
    expect(turnarounds[0].shiftIds).toEqual(["s1", "s2"])
    expect(turnarounds[0].severity).toBe("warning")
  })

  it("detects unavailable window warnings when scheduled on unavailable day or hours", () => {
    // Alice is unavailable on Sunday (dayOfWeek 6)
    const sundayShift = makeShift({
      id: "s-sun",
      employeeId: "emp-alice",
      date: "2026-04-12",
      startTime: "09:00",
      endTime: "15:00",
    })
    const conflicts = detectConflicts([sundayShift], EMPLOYEES, [])
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0].type).toBe("unavailable")
    expect(conflicts[0].severity).toBe("warning")
  })
})

describe("previewShiftMove & previewShiftDraft", () => {
  it("evaluates valid moves, unassign to open, hard conflicts, and soft warnings", () => {
    const shifts = [
      makeShift({ id: "s1", employeeId: "emp-alice", date: "2026-04-06", startTime: "08:00", endTime: "16:00" }),
      makeShift({ id: "s2", employeeId: "emp-bob", date: "2026-04-06", startTime: "10:00", endTime: "18:00" }),
    ]
    const timeOff: TimeOffRequest[] = [
      {
        id: "pto-bob",
        employeeId: "emp-bob",
        startDate: "2026-04-08",
        endDate: "2026-04-08",
        status: "approved",
        reason: "PTO",
        type: "pto",
      },
    ]

    // Overlap with Bob on Mon -> invalid
    const overlapPreview = previewShiftMove(
      shifts,
      EMPLOYEES,
      timeOff,
      "s1",
      "emp-bob",
      "2026-04-06",
    )
    expect(overlapPreview.valid).toBe(false)
    expect(overlapPreview.hardConflicts.map((c) => c.type)).toContain("overlap")
    expect(overlapPreview.projectedWeeklyHours).toBe(15)

    // PTO on Wed for Bob -> invalid
    const ptoPreview = previewShiftMove(
      shifts,
      EMPLOYEES,
      timeOff,
      "s1",
      "emp-bob",
      "2026-04-08",
    )
    expect(ptoPreview.valid).toBe(false)
    expect(ptoPreview.hardConflicts.map((c) => c.type)).toContain("pto")

    // Unassign to Open Shifts -> valid, null projected hours
    const unassignPreview = previewShiftMove(
      shifts,
      EMPLOYEES,
      timeOff,
      "s1",
      null,
      "2026-04-06",
    )
    expect(unassignPreview.valid).toBe(true)
    expect(unassignPreview.projectedWeeklyHours).toBeNull()

    // Move Alice to Sunday -> valid (no hard conflict), warning (unavailable)
    const unavailablePreview = previewShiftMove(
      shifts,
      EMPLOYEES,
      timeOff,
      "s1",
      "emp-alice",
      "2026-04-12",
    )
    expect(unavailablePreview.valid).toBe(true)
    expect(unavailablePreview.warnings.map((c) => c.type)).toContain("unavailable")

    // Draft preview for a brand-new shift colliding with Bob on Mon
    const draftPreview = previewShiftDraft(shifts, EMPLOYEES, timeOff, {
      locationId: "loc-1",
      employeeId: "emp-bob",
      date: "2026-04-06",
      startTime: "12:00",
      endTime: "16:00",
      role: "kitchen",
      status: "draft",
      breakMinutes: 0,
      notes: "",
    })
    expect(draftPreview.valid).toBe(false)
    expect(draftPreview.hardConflicts[0].type).toBe("overlap")
  })
})

describe("applyFilters", () => {
  it("filters by search, roles, and status while keeping employee rows visible for status filters", () => {
    const shifts = [
      makeShift({ id: "s1", employeeId: "emp-alice", role: "barista", status: "published" }),
      makeShift({ id: "s2", employeeId: "emp-alice", date: "2026-04-06", startTime: "12:00", endTime: "18:00", role: "barista", status: "draft" }),
      makeShift({ id: "s3", employeeId: "emp-bob", role: "kitchen", status: "published" }),
      makeShift({ id: "s4", employeeId: null, role: "barista", status: "draft", notes: "Espresso rush" }),
    ]
    const conflicts = detectConflicts(shifts, EMPLOYEES, [])

    // Conflicts filter shows only s1 & s2, keeps all employees
    const conflictView = applyFilters(shifts, EMPLOYEES, conflicts, {
      ...DEFAULT_SCHEDULE_FILTERS,
      status: "conflicts",
    })
    expect(conflictView.shifts.map((s) => s.id)).toEqual(["s1", "s2"])
    expect(conflictView.employees).toHaveLength(3)

    // Open filter shows only s4
    const openView = applyFilters(shifts, EMPLOYEES, conflicts, {
      ...DEFAULT_SCHEDULE_FILTERS,
      status: "open",
    })
    expect(openView.openShifts.map((s) => s.id)).toEqual(["s4"])
    expect(openView.assignedShifts).toHaveLength(0)

    // Role filter ['kitchen'] narrows shifts & employees
    const kitchenView = applyFilters(shifts, EMPLOYEES, conflicts, {
      ...DEFAULT_SCHEDULE_FILTERS,
      roles: ["kitchen"],
    })
    expect(kitchenView.shifts.map((s) => s.id)).toEqual(["s3"])
    expect(kitchenView.employees.map((e) => e.id)).toEqual(["emp-bob"])

    // Search by employee name
    const searchView = applyFilters(shifts, EMPLOYEES, conflicts, {
      ...DEFAULT_SCHEDULE_FILTERS,
      search: "alice",
    })
    expect(searchView.employees.map((e) => e.id)).toEqual(["emp-alice"])
    expect(searchView.shifts.map((s) => s.id)).toEqual(["s1", "s2"])
  })
})

describe("labor & cost metrics", () => {
  it("computes unpaid breaks, 1.5x OT cost, and matches daily sum to weekly total", () => {
    // Alice ($20/h): Mon-Fri 8h paid each (40h) + Sat 6h paid (6h OT @ $30/h) = $800 + $180 = $980
    const shifts: Shift[] = [
      ...[0, 1, 2, 3, 4].map((d) =>
        makeShift({
          id: `a-${d}`,
          employeeId: "emp-alice",
          date: addDays("2026-04-06", d),
          startTime: "08:00",
          endTime: "16:30",
          breakMinutes: 30,
        }),
      ),
      makeShift({
        id: "a-5",
        employeeId: "emp-alice",
        date: addDays("2026-04-06", 5),
        startTime: "08:00",
        endTime: "14:30",
        breakMinutes: 30,
      }),
      makeShift({
        id: "open-1",
        employeeId: null,
        date: "2026-04-06",
        startTime: "10:00",
        endTime: "14:00",
        breakMinutes: 0,
        status: "draft",
      }),
    ]

    const aliceMetrics = computeEmployeeMetrics(shifts, EMPLOYEES[0], "2026-04-06")
    expect(aliceMetrics.scheduledHours).toBe(46)
    expect(aliceMetrics.regularHours).toBe(40)
    expect(aliceMetrics.overtimeHours).toBe(6)
    expect(aliceMetrics.regularCost).toBe(800)
    expect(aliceMetrics.overtimeCost).toBe(180)
    expect(aliceMetrics.totalCost).toBe(980)
    expect(aliceMetrics.status).toBe("overtime")

    const satMetrics = computeDayMetrics(shifts, EMPLOYEES, "2026-04-11")
    expect(satMetrics.totalHours).toBe(6)
    expect(satMetrics.laborCost).toBe(180)

    const weekMetrics = computeWeekMetrics(
      shifts,
      EMPLOYEES,
      LOCATIONS,
      [],
      "2026-04-06",
      "loc-1",
    )
    expect(weekMetrics.totalScheduledHours).toBe(46)
    expect(weekMetrics.totalOpenHours).toBe(4)
    expect(weekMetrics.totalOvertimeHours).toBe(6)
    expect(weekMetrics.estimatedLaborCost).toBe(980)
    expect(weekMetrics.weeklyBudget).toBe(2000)
    expect(weekMetrics.budgetVariance).toBe(1020)
    expect(weekMetrics.openShiftCount).toBe(1)
    expect(weekMetrics.draftShiftCount).toBe(1)
    expect(weekMetrics.publishedShiftCount).toBe(6)

    const sumDailyCosts = Object.values(weekMetrics.byDay).reduce(
      (sum, d) => sum + d.laborCost,
      0,
    )
    expect(sumDailyCosts).toBe(weekMetrics.estimatedLaborCost)
  })
})

describe("bulk operations: copyPreviousWeek, autoFillOpenShifts, publishWeekShifts", () => {
  it("copies previous week shifts as drafts, skips PTO when requested, and skips duplicates", () => {
    const prevShifts = [
      makeShift({ id: "p1", employeeId: "emp-alice", date: "2026-03-30", status: "published" }),
      makeShift({ id: "p2", employeeId: "emp-bob", date: "2026-03-31", role: "kitchen", status: "published" }),
    ]
    const timeOff: TimeOffRequest[] = [
      {
        id: "pto-bob",
        employeeId: "emp-bob",
        startDate: "2026-04-07",
        endDate: "2026-04-07",
        status: "approved",
        reason: "Day off",
        type: "pto",
      },
    ]

    const firstCopy = copyPreviousWeek(prevShifts, timeOff, "2026-04-06", {
      locationId: "loc-1",
      skipPtoConflicts: true,
    })
    expect(firstCopy.copiedShifts).toHaveLength(1)
    expect(firstCopy.copiedShifts[0].date).toBe("2026-04-06")
    expect(firstCopy.copiedShifts[0].status).toBe("draft")
    expect(firstCopy.skippedPtoShifts).toHaveLength(1)

    // Calling again skips duplicate
    const secondCopy = copyPreviousWeek(firstCopy.shifts, timeOff, "2026-04-06", {
      locationId: "loc-1",
      skipPtoConflicts: true,
    })
    expect(secondCopy.copiedShifts).toHaveLength(0)
    expect(secondCopy.skippedDuplicateShifts).toHaveLength(1)
  })

  it("auto-fills open shifts respecting role, location, PTO, availability, and OT limits", () => {
    const shifts: Shift[] = [
      // Open barista shift on Mon at loc-1 -> Alice is primary barista, Bob is cross-trained
      makeShift({ id: "open-1", employeeId: null, date: "2026-04-06", role: "barista", status: "draft" }),
      // Open kitchen shift on Tue at loc-1 -> only Bob is kitchen
      makeShift({ id: "open-2", employeeId: null, date: "2026-04-07", role: "kitchen", status: "draft" }),
      // Open manager shift at loc-1 -> nobody at loc-1 is manager -> stays unfilled
      makeShift({ id: "open-3", employeeId: null, date: "2026-04-08", role: "manager", status: "draft" }),
    ]

    const result = autoFillOpenShifts(shifts, EMPLOYEES, [], "2026-04-06", "loc-1")
    expect(result.proposals).toHaveLength(2)
    expect(result.proposals[0].shiftId).toBe("open-1")
    expect(result.proposals[0].employeeId).toBe("emp-alice")
    expect(result.proposals[1].shiftId).toBe("open-2")
    expect(result.proposals[1].employeeId).toBe("emp-bob")
    expect(result.unfilledShiftIds).toEqual(["open-3"])
  })

  it("publishes only draft shifts in the target week and location", () => {
    const shifts: Shift[] = [
      makeShift({ id: "s1", locationId: "loc-1", date: "2026-04-06", status: "draft" }),
      makeShift({ id: "s2", locationId: "loc-1", date: "2026-04-07", status: "published" }),
      makeShift({ id: "s3", locationId: "loc-2", date: "2026-04-06", status: "draft" }),
      makeShift({ id: "s4", locationId: "loc-1", date: "2026-04-13", status: "draft" }),
    ]

    const res = publishWeekShifts(shifts, "2026-04-06", "loc-1")
    expect(res.publishedCount).toBe(1)
    expect(res.publishedShiftIds).toEqual(["s1"])
    expect(res.shifts.find((s) => s.id === "s1")?.status).toBe("published")
    expect(res.shifts.find((s) => s.id === "s3")?.status).toBe("draft")
    expect(res.shifts.find((s) => s.id === "s4")?.status).toBe("draft")
  })
})
