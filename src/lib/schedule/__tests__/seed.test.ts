import { describe, expect, it } from "vitest"
import {
  autoFillOpenShifts,
  computeWeekMetrics,
  detectConflicts,
  getWeekStart,
  shiftWeek,
} from "../engine"
import { createSeedData } from "../seed"
import {
  EmployeeSchema,
  LocationSchema,
  ROLES,
  ShiftSchema,
  TimeOffRequestSchema,
} from "../types"

describe("Roast & Hearth Bakery seed dataset", () => {
  const anchor = "2026-04-08" // Wednesday
  const seed = createSeedData(anchor)

  it("contains 2 locations, 10 employees across all 4 roles, and ~75 shifts across 3 weeks", () => {
    expect(seed.locations).toHaveLength(2)
    expect(seed.locations.map((l) => l.name)).toEqual([
      "Downtown Roastery",
      "Riverside Cafe",
    ])

    expect(seed.employees).toHaveLength(10)
    const primaryRoles = new Set(seed.employees.map((e) => e.primaryRole))
    for (const role of ROLES) {
      expect(primaryRoles.has(role)).toBe(true)
    }

    expect(seed.shifts.length).toBeGreaterThanOrEqual(70)
    expect(seed.shifts.length).toBeLessThanOrEqual(85)
    expect(seed.currentWeekStart).toBe("2026-04-06")

    const prevWeek = shiftWeek(seed.currentWeekStart, -1)
    const nextWeek = shiftWeek(seed.currentWeekStart, 1)
    const weeks = new Set(seed.shifts.map((s) => getWeekStart(s.date)))
    expect(weeks).toEqual(new Set([prevWeek, seed.currentWeekStart, nextWeek]))
  })

  it("passes strict Zod validation on every generated entity", () => {
    for (const loc of seed.locations) {
      expect(() => LocationSchema.parse(loc)).not.toThrow()
    }
    for (const emp of seed.employees) {
      expect(() => EmployeeSchema.parse(emp)).not.toThrow()
    }
    for (const shift of seed.shifts) {
      expect(() => ShiftSchema.parse(shift)).not.toThrow()
    }
    for (const pto of seed.timeOff) {
      expect(() => TimeOffRequestSchema.parse(pto)).not.toThrow()
    }
  })

  it("includes intentional alerts in the current week and clean history in the previous week", () => {
    const conflicts = detectConflicts(seed.shifts, seed.employees, seed.timeOff)
    const currConflicts = conflicts.filter(
      (c) => c.weekStart === seed.currentWeekStart,
    )
    const currTypes = new Set(currConflicts.map((c) => c.type))

    expect(currTypes.has("overtime")).toBe(true)
    expect(currTypes.has("overtime-warning")).toBe(true)
    expect(currTypes.has("overlap")).toBe(true)
    expect(currTypes.has("short-turnaround")).toBe(true)
    expect(currTypes.has("pto")).toBe(true)

    const prevWeek = shiftWeek(seed.currentWeekStart, -1)
    const prevHardConflicts = conflicts.filter(
      (c) => c.weekStart === prevWeek && c.severity === "error",
    )
    expect(prevHardConflicts).toHaveLength(0)
  })

  it("includes open shifts and drafts in current week that can be auto-filled", () => {
    const downtownMetrics = computeWeekMetrics(
      seed.shifts,
      seed.employees,
      seed.locations,
      seed.timeOff,
      seed.currentWeekStart,
      "loc-downtown",
    )
    expect(downtownMetrics.openShiftCount).toBe(3)
    expect(downtownMetrics.draftShiftCount).toBeGreaterThan(0)
    expect(downtownMetrics.publishedShiftCount).toBeGreaterThan(0)

    const autoFilled = autoFillOpenShifts(
      seed.shifts,
      seed.employees,
      seed.timeOff,
      seed.currentWeekStart,
      "loc-downtown",
    )
    expect(autoFilled.proposals.length).toBeGreaterThan(0)
  })
})
