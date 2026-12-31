// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { DatabaseSync } from "node:sqlite"

import { createSeedData } from "@/lib/schedule/seed"
import type { Shift, TimeOffRequest } from "@/lib/schedule/types"

import { openScheduleDatabase } from "../db.server"
import {
  loadDataset,
  resetDataset,
  saveDatasetDomainData,
} from "../scheduleRepository.server"

const FIXED_ANCHOR = "2026-04-08" // Week of 2026-04-06

describe("scheduleRepository (node:sqlite :memory:)", () => {
  let db: DatabaseSync

  beforeEach(() => {
    db = openScheduleDatabase(":memory:")
  })

  afterEach(() => {
    db.close()
  })

  it("auto-seeds normalized tables on first load and matches createSeedData()", () => {
    const loaded = loadDataset(db, "main", FIXED_ANCHOR)
    const expected = createSeedData(FIXED_ANCHOR)

    expect(loaded.currentWeekStart).toBe(expected.currentWeekStart)
    expect(loaded.locations).toEqual(expected.locations)
    expect(loaded.employees).toEqual(expected.employees)
    expect(loaded.shifts).toEqual(expected.shifts)
    expect(loaded.timeOff).toEqual(expected.timeOff)

    // Verify every normalized table is populated with dataset_id = 'main'
    const tables = [
      "locations",
      "employees",
      "employee_locations",
      "employee_roles",
      "availability",
      "shifts",
      "time_off",
    ] as const

    for (const table of tables) {
      const row = db
        .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE dataset_id = ?`)
        .get("main") as { count: number }
      expect(row.count).toBeGreaterThan(0)
    }
  })

  it("round-trips saved shifts and time off in a single transaction", () => {
    const initial = loadDataset(db, "main", FIXED_ANCHOR)

    const addedShift: Shift = {
      id: "shift-sqlite-roundtrip-1",
      locationId: "loc-downtown",
      employeeId: "emp-liam",
      date: "2026-04-08",
      startTime: "09:00",
      endTime: "15:00",
      role: "kitchen",
      status: "draft",
      breakMinutes: 30,
      notes: "Persisted in SQLite",
    }

    const addedTimeOff: TimeOffRequest = {
      id: "pto-sqlite-roundtrip-1",
      employeeId: "emp-devon",
      startDate: "2026-04-11",
      endDate: "2026-04-12",
      status: "approved",
      reason: "Weekend getaway",
      type: "pto",
    }

    const updatedShifts = [
      ...initial.shifts.filter((s) => s.id !== initial.shifts[0].id),
      addedShift,
    ]
    const updatedTimeOff = [...initial.timeOff, addedTimeOff]

    const result = saveDatasetDomainData(db, "main", {
      shifts: updatedShifts,
      timeOff: updatedTimeOff,
    })

    expect(result.datasetId).toBe("main")
    expect(result.shiftCount).toBe(updatedShifts.length)
    expect(result.timeOffCount).toBe(updatedTimeOff.length)

    const reloaded = loadDataset(db, "main", FIXED_ANCHOR)
    expect(reloaded.shifts).toEqual(updatedShifts)
    expect(reloaded.timeOff).toEqual(updatedTimeOff)
    expect(reloaded.locations).toEqual(initial.locations)
    expect(reloaded.employees).toEqual(initial.employees)
  })

  it("does not re-seed when all shifts are intentionally cleared", () => {
    const initial = loadDataset(db, "main", FIXED_ANCHOR)
    saveDatasetDomainData(db, "main", {
      shifts: [],
      timeOff: initial.timeOff,
    })

    const reloaded = loadDataset(db, "main", FIXED_ANCHOR)
    expect(reloaded.shifts).toEqual([])
    expect(reloaded.locations).toEqual(initial.locations)
    expect(reloaded.employees).toEqual(initial.employees)
  })

  it("isolates main and baseline datasets across edits and resets", () => {
    const mainInitial = loadDataset(db, "main", FIXED_ANCHOR)
    const baselineInitial = loadDataset(db, "baseline", FIXED_ANCHOR)

    const mainOnlyShift: Shift = {
      id: "shift-main-only",
      locationId: "loc-downtown",
      employeeId: null,
      date: "2026-04-07",
      startTime: "10:00",
      endTime: "14:00",
      role: "barista",
      status: "draft",
      breakMinutes: 0,
      notes: "Only in main",
    }

    const baselineOnlyShift: Shift = {
      id: "shift-baseline-only",
      locationId: "loc-downtown",
      employeeId: null,
      date: "2026-04-09",
      startTime: "11:00",
      endTime: "15:00",
      role: "kitchen",
      status: "draft",
      breakMinutes: 0,
      notes: "Only in baseline",
    }

    saveDatasetDomainData(db, "main", {
      shifts: [...mainInitial.shifts, mainOnlyShift],
      timeOff: mainInitial.timeOff,
    })
    saveDatasetDomainData(db, "baseline", {
      shifts: [...baselineInitial.shifts, baselineOnlyShift],
      timeOff: baselineInitial.timeOff,
    })

    // Cross-dataset isolation
    const mainReloaded = loadDataset(db, "main", FIXED_ANCHOR)
    const baselineReloaded = loadDataset(db, "baseline", FIXED_ANCHOR)
    expect(mainReloaded.shifts.some((s) => s.id === mainOnlyShift.id)).toBe(true)
    expect(mainReloaded.shifts.some((s) => s.id === baselineOnlyShift.id)).toBe(
      false,
    )
    expect(
      baselineReloaded.shifts.some((s) => s.id === baselineOnlyShift.id),
    ).toBe(true)
    expect(
      baselineReloaded.shifts.some((s) => s.id === mainOnlyShift.id),
    ).toBe(false)

    // Resetting baseline restores baseline ONLY; main retains its custom shift
    const resetBaseline = resetDataset(db, "baseline", FIXED_ANCHOR)
    expect(
      resetBaseline.shifts.some((s) => s.id === baselineOnlyShift.id),
    ).toBe(false)
    expect(resetBaseline.shifts).toHaveLength(baselineInitial.shifts.length)

    const mainAfterBaselineReset = loadDataset(db, "main", FIXED_ANCHOR)
    expect(
      mainAfterBaselineReset.shifts.some((s) => s.id === mainOnlyShift.id),
    ).toBe(true)

    // Resetting main restores main cleanly
    const resetMain = resetDataset(db, "main", FIXED_ANCHOR)
    expect(resetMain.shifts.some((s) => s.id === mainOnlyShift.id)).toBe(false)
    expect(resetMain.shifts).toHaveLength(mainInitial.shifts.length)
  })

  it("rolls back transaction if saving violates a foreign key constraint", () => {
    const initial = loadDataset(db, "main", FIXED_ANCHOR)

    const invalidShift: Shift = {
      id: "shift-bad-fk",
      locationId: "loc-does-not-exist",
      employeeId: null,
      date: "2026-04-08",
      startTime: "09:00",
      endTime: "13:00",
      role: "barista",
      status: "draft",
      breakMinutes: 0,
      notes: "",
    }

    expect(() =>
      saveDatasetDomainData(db, "main", {
        shifts: [invalidShift],
        timeOff: initial.timeOff,
      }),
    ).toThrow()

    // Original shifts must remain intact after rollback
    const afterFailedSave = loadDataset(db, "main", FIXED_ANCHOR)
    expect(afterFailedSave.shifts).toEqual(initial.shifts)
  })

  it("validates rows with Zod schemas when reading from SQLite", () => {
    loadDataset(db, "main", FIXED_ANCHOR)

    // Corrupt a shift role directly in SQLite
    db.prepare(
      "UPDATE shifts SET role = 'invalid-role' WHERE dataset_id = ? AND id = ?",
    ).run("main", "curr-d1")

    expect(() => loadDataset(db, "main", FIXED_ANCHOR)).toThrow()
  })
})
