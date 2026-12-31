import { describe, expect, it } from "vitest"
import {
  AvailabilityWindowSchema,
  CreateShiftInputSchema,
  DEFAULT_SCHEDULE_FILTERS,
  EmployeeSchema,
  LocationSchema,
  ScheduleFiltersSchema,
  ShiftSchema,
  TimeOffRequestSchema,
  UpdateShiftInputSchema,
} from "../types"

describe("schedule Zod v4 schemas", () => {
  it("validates LocationSchema", () => {
    const valid = LocationSchema.parse({
      id: "loc-1",
      name: "Downtown Roastery",
      address: "412 Market St",
      timezone: "America/Los_Angeles",
      weeklyLaborBudget: 5000,
      openTime: "06:00",
      closeTime: "22:00",
    })
    expect(valid.weeklyLaborBudget).toBe(5000)

    expect(() =>
      LocationSchema.parse({
        id: "loc-1",
        name: "Bad",
        address: "123",
        timezone: "UTC",
        weeklyLaborBudget: -100,
        openTime: "06:00",
        closeTime: "22:00",
      }),
    ).toThrow()
  })

  it("validates AvailabilityWindowSchema ordering and day bounds", () => {
    expect(
      AvailabilityWindowSchema.parse({
        dayOfWeek: 0,
        startTime: "06:00",
        endTime: "18:00",
      }),
    ).toEqual({ dayOfWeek: 0, startTime: "06:00", endTime: "18:00" })

    expect(() =>
      AvailabilityWindowSchema.parse({
        dayOfWeek: 7,
        startTime: "06:00",
        endTime: "18:00",
      }),
    ).toThrow()

    expect(() =>
      AvailabilityWindowSchema.parse({
        dayOfWeek: 2,
        startTime: "14:00",
        endTime: "10:00",
      }),
    ).toThrow()
  })

  it("validates EmployeeSchema and defaults maxWeeklyHours", () => {
    const emp = EmployeeSchema.parse({
      id: "emp-1",
      name: "Maya Chen",
      initials: "MC",
      email: "maya@roastandhearth.com",
      locationIds: ["loc-1"],
      primaryLocationId: "loc-1",
      primaryRole: "manager",
      roles: ["manager", "barista"],
      hourlyRate: 30,
      availability: [{ dayOfWeek: 0, startTime: "06:00", endTime: "22:00" }],
    })
    expect(emp.maxWeeklyHours).toBe(40)
  })

  it("validates ShiftSchema, CreateShiftInputSchema, and UpdateShiftInputSchema", () => {
    const shift = ShiftSchema.parse({
      id: "s-1",
      locationId: "loc-1",
      employeeId: null,
      date: "2026-04-06",
      startTime: "07:00",
      endTime: "15:00",
      role: "barista",
      status: "draft",
      breakMinutes: 30,
      notes: "Open slot",
    })
    expect(shift.employeeId).toBeNull()

    // Rejects endTime <= startTime
    expect(() =>
      ShiftSchema.parse({
        ...shift,
        startTime: "15:00",
        endTime: "15:00",
      }),
    ).toThrow()

    // Rejects invalid time format
    expect(() =>
      ShiftSchema.parse({
        ...shift,
        startTime: "7:00",
      }),
    ).toThrow()

    const created = CreateShiftInputSchema.parse({
      locationId: "loc-1",
      employeeId: "emp-1",
      date: "2026-04-06",
      startTime: "08:00",
      endTime: "16:00",
      role: "kitchen",
    })
    expect(created.status).toBe("draft")
    expect(created.breakMinutes).toBe(0)
    expect(created.notes).toBe("")

    expect(() =>
      UpdateShiftInputSchema.parse({
        startTime: "16:00",
        endTime: "12:00",
      }),
    ).toThrow()
  })

  it("validates TimeOffRequestSchema date ordering", () => {
    const req = TimeOffRequestSchema.parse({
      id: "pto-1",
      employeeId: "emp-1",
      startDate: "2026-04-08",
      endDate: "2026-04-09",
      status: "approved",
      reason: "Vacation",
    })
    expect(req.type).toBe("pto")

    expect(() =>
      TimeOffRequestSchema.parse({
        id: "pto-bad",
        employeeId: "emp-1",
        startDate: "2026-04-10",
        endDate: "2026-04-09",
        status: "approved",
        reason: "Invalid",
      }),
    ).toThrow()
  })

  it("applies defaults to ScheduleFiltersSchema", () => {
    expect(ScheduleFiltersSchema.parse({})).toEqual(DEFAULT_SCHEDULE_FILTERS)
  })
})
