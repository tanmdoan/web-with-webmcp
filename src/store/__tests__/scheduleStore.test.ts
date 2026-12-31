import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { shiftWeek } from "../../lib/schedule/engine"
import {
  createScheduleStore,
  MAX_HISTORY_SIZE,
  selectFilteredSchedule,
  selectLocationEmployees,
  selectWeekConflicts,
  selectWeekMetrics,
  selectWeekShifts,
  useScheduleStore,
} from "../scheduleStore"

const TEST_ANCHOR = "2026-04-08" // Week of 2026-04-06

describe("scheduleStore", () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it("supports full CRUD lifecycle (create, update, move, duplicate, swap, delete)", () => {
    let seq = 0
    const store = createScheduleStore({
      persist: false,
      anchorDate: TEST_ANCHOR,
      idGenerator: () => `test-${++seq}`,
    })

    const initialCount = store.getState().shifts.length

    // Create
    const created = store.createShift({
      locationId: "loc-downtown",
      employeeId: "emp-liam",
      date: "2026-04-07",
      startTime: "08:00",
      endTime: "14:00",
      role: "kitchen",
      breakMinutes: 30,
      notes: "Prep",
    })
    expect(created.id).toBe("test-1")
    expect(store.getState().shifts).toHaveLength(initialCount + 1)
    expect(store.getState().lastActionLabel).toContain("Created Kitchen shift")

    // Update
    const updated = store.updateShift(created.id, {
      endTime: "15:00",
      status: "published",
    })
    expect(updated?.endTime).toBe("15:00")
    expect(updated?.status).toBe("published")

    // Move
    const moved = store.moveShift(created.id, "emp-sofia", "2026-04-09")
    expect(moved?.employeeId).toBe("emp-sofia")
    expect(moved?.date).toBe("2026-04-09")

    // Unassign to Open Shifts
    const unassigned = store.moveShift(created.id, null, "2026-04-09")
    expect(unassigned?.employeeId).toBeNull()
    expect(store.getState().lastActionLabel).toContain("Open Shifts")

    // Duplicate
    const dup = store.duplicateShift(created.id, {
      employeeId: "emp-liam",
      date: "2026-04-10",
    })
    expect(dup?.id).toBe("test-2")
    expect(dup?.employeeId).toBe("emp-liam")
    expect(dup?.date).toBe("2026-04-10")

    // Swap two shifts (created is open, dup is emp-liam)
    const swapped = store.swapShifts(created.id, dup!.id)
    expect(swapped?.shiftA.employeeId).toBe("emp-liam")
    expect(swapped?.shiftB.employeeId).toBeNull()

    // Delete
    expect(store.deleteShift(created.id)).toBe(true)
    expect(store.deleteShift("non-existent")).toBe(false)
    expect(store.getState().shifts).toHaveLength(initialCount + 1)
  })

  it("maintains Undo/Redo stack with descriptive labels and caps history at 50 entries", () => {
    let seq = 0
    const store = createScheduleStore({
      persist: false,
      anchorDate: TEST_ANCHOR,
      idGenerator: () => `h-${++seq}`,
    })

    expect(store.getState().canUndo).toBe(false)
    expect(store.undo()).toEqual({ ok: false, label: null })

    const s1 = store.createShift({
      locationId: "loc-downtown",
      employeeId: "emp-liam",
      date: "2026-04-07",
      startTime: "08:00",
      endTime: "12:00",
      role: "kitchen",
    })
    store.updateShift(s1.id, { notes: "Updated note" })

    expect(store.getState().canUndo).toBe(true)
    expect(store.getState().undoLabel).toContain("Updated Kitchen shift")

    // Undo update
    const undo1 = store.undo()
    expect(undo1.ok).toBe(true)
    expect(store.getState().shifts.find((s) => s.id === s1.id)?.notes).toBe("")
    expect(store.getState().canRedo).toBe(true)
    expect(store.getState().redoLabel).toContain("Updated Kitchen shift")

    // Redo update
    const redo1 = store.redo()
    expect(redo1.ok).toBe(true)
    expect(store.getState().shifts.find((s) => s.id === s1.id)?.notes).toBe(
      "Updated note",
    )
    expect(store.getState().canRedo).toBe(false)

    // Undo once then mutate -> clears redo stack
    store.undo()
    expect(store.getState().canRedo).toBe(true)
    store.deleteShift(s1.id)
    expect(store.getState().canRedo).toBe(false)
    expect(store.getState().future).toHaveLength(0)

    // Cap history at MAX_HISTORY_SIZE (50)
    for (let i = 0; i < MAX_HISTORY_SIZE + 15; i++) {
      store.createShift({
        locationId: "loc-downtown",
        employeeId: null,
        date: "2026-04-12",
        startTime: "08:00",
        endTime: "10:00",
        role: "barista",
      })
    }
    expect(store.getState().past).toHaveLength(MAX_HISTORY_SIZE)
  })

  it("supports view filters, week navigation, location switching, and bulk actions with undo", () => {
    const store = createScheduleStore({
      persist: false,
      anchorDate: TEST_ANCHOR,
    })

    // Filters
    store.setFilters({ search: "Maya", roles: ["manager"], status: "draft" })
    expect(store.getState().filters).toMatchObject({
      search: "Maya",
      roles: ["manager"],
      status: "draft",
    })
    store.resetFilters()
    expect(store.getState().filters.search).toBe("")

    // Week navigation
    const nextW = store.navigateWeek("next")
    expect(nextW).toBe(shiftWeek("2026-04-06", 1))
    const prevW = store.navigateWeek("prev")
    expect(prevW).toBe("2026-04-06")

    // Auto-fill open shifts (current week, Downtown)
    const beforeOpen = selectWeekMetrics(store.getState()).openShiftCount
    const fillRes = store.autoFillOpenShifts()
    expect(fillRes.proposals.length).toBeGreaterThan(0)
    expect(selectWeekMetrics(store.getState()).openShiftCount).toBeLessThan(
      beforeOpen,
    )

    // Undo restores open shifts
    store.undo()
    expect(selectWeekMetrics(store.getState()).openShiftCount).toBe(beforeOpen)

    // Publish week
    const pubRes = store.publishWeek()
    expect(pubRes.publishedCount).toBeGreaterThan(0)
    expect(selectWeekMetrics(store.getState()).draftShiftCount).toBe(0)

    // Copy previous week into week + 2 (empty week)
    store.setWeekStart(shiftWeek("2026-04-06", 2))
    const copyRes = store.copyPreviousWeek({ skipPtoConflicts: true })
    expect(copyRes.copiedShifts.length).toBeGreaterThan(0)

    // Location switching
    store.setLocationId("loc-riverside")
    expect(store.getState().locationId).toBe("loc-riverside")
    expect(selectLocationEmployees(store.getState()).length).toBeGreaterThan(0)
  })

  it("persists to localStorage, recovers gracefully from corrupted JSON, and resets demo data", () => {
    const key = "test-schedule-persist-v1"
    const store1 = createScheduleStore({
      persist: true,
      storageKey: key,
      anchorDate: TEST_ANCHOR,
    })

    const added = store1.createShift({
      locationId: "loc-downtown",
      employeeId: "emp-liam",
      date: "2026-04-08",
      startTime: "09:00",
      endTime: "13:00",
      role: "kitchen",
    })
    store1.setLocationId("loc-riverside")

    // New store instance hydrates persisted shifts & location
    const store2 = createScheduleStore({
      persist: true,
      storageKey: key,
      anchorDate: TEST_ANCHOR,
    })
    expect(store2.getState().shifts.some((s) => s.id === added.id)).toBe(true)
    expect(store2.getState().locationId).toBe("loc-riverside")

    // Reset demo data clears custom changes
    store2.resetDemoData(TEST_ANCHOR)
    expect(store2.getState().shifts.some((s) => s.id === added.id)).toBe(false)
    expect(store2.getState().locationId).toBe("loc-downtown")

    // Corrupted localStorage falls back cleanly to seed data
    window.localStorage.setItem(key, "{invalid-json")
    const store3 = createScheduleStore({
      persist: true,
      storageKey: key,
      anchorDate: TEST_ANCHOR,
    })
    expect(store3.getState().shifts.length).toBeGreaterThan(70)
  })

  it("integrates cleanly with React via useScheduleStore and derived selectors", () => {
    const store = createScheduleStore({
      persist: false,
      anchorDate: TEST_ANCHOR,
    })

    const { result } = renderHook(() =>
      useScheduleStore((s) => s.weekStart, store),
    )
    expect(result.current).toBe("2026-04-06")

    act(() => {
      store.navigateWeek("next")
    })
    expect(result.current).toBe("2026-04-13")

    // Full state hook + derived selectors
    const { result: fullResult } = renderHook(() =>
      useScheduleStore((s) => s, store),
    )
    act(() => {
      store.navigateWeek("today")
    })

    const weekShifts = selectWeekShifts(fullResult.current)
    const weekConflicts = selectWeekConflicts(fullResult.current)
    const filtered = selectFilteredSchedule(fullResult.current)

    expect(weekShifts.length).toBeGreaterThan(0)
    expect(weekConflicts.length).toBeGreaterThan(0)
    expect(filtered.shifts.length).toBe(weekShifts.length)
    expect(store.getServerState()).toBe(store.getServerState())
  })
})
