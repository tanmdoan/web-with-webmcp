import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { shiftWeek } from "../../lib/schedule/engine"
import { createSeedData } from "../../lib/schedule/seed"
import type { ScheduleDataset } from "../../lib/schedule/types"
import {
  createScheduleStore,
  DEFAULT_SAVE_DEBOUNCE_MS,
  MAX_HISTORY_SIZE,
  selectFilteredSchedule,
  selectLocationEmployees,
  selectWeekConflicts,
  selectWeekMetrics,
  selectWeekShifts,
  useScheduleStore,
  type ScheduleDomainSnapshot,
  type SchedulePersistenceAdapter,
} from "../scheduleStore"

const TEST_ANCHOR = "2026-04-08" // Week of 2026-04-06

function createInMemoryAdapter(anchorDate: string = TEST_ANCHOR): {
  adapter: SchedulePersistenceAdapter
  getStored: () => ScheduleDataset
  saveSpy: ReturnType<typeof vi.fn<(snapshot: ScheduleDomainSnapshot) => Promise<void>>>
  resetSpy: ReturnType<typeof vi.fn<(anchor?: Date | string) => Promise<ScheduleDataset>>>
} {
  let stored: ScheduleDataset = createSeedData(anchorDate)

  const saveSpy = vi.fn(async (snapshot: ScheduleDomainSnapshot) => {
    stored = {
      ...stored,
      shifts: snapshot.shifts.map((s) => ({ ...s })),
      timeOff: snapshot.timeOff.map((t) => ({ ...t })),
    }
  })

  const resetSpy = vi.fn(async (anchor?: Date | string) => {
    stored = createSeedData(anchor ?? anchorDate)
    return stored
  })

  return {
    adapter: {
      load: async () => stored,
      save: saveSpy,
      reset: resetSpy,
    },
    getStored: () => stored,
    saveSpy,
    resetSpy,
  }
}

describe("scheduleStore", () => {
  afterEach(() => {
    vi.useRealTimers()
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

  it("debounces domain saves via persistence adapter, ignores view-only updates, and resets via adapter", async () => {
    vi.useFakeTimers()
    const { adapter, getStored, saveSpy, resetSpy } =
      createInMemoryAdapter(TEST_ANCHOR)

    const store1 = createScheduleStore({
      persistence: adapter,
      saveDebounceMs: DEFAULT_SAVE_DEBOUNCE_MS,
      anchorDate: TEST_ANCHOR,
    })

    // View-only updates (location, filters, week) must NOT trigger persistence
    store1.setLocationId("loc-riverside")
    store1.setFilters({ search: "Maya" })
    store1.navigateWeek("next")
    await vi.advanceTimersByTimeAsync(DEFAULT_SAVE_DEBOUNCE_MS * 2)
    expect(saveSpy).not.toHaveBeenCalled()

    // Rapid burst of domain mutations coalesces into a single debounced save
    const added = store1.createShift({
      locationId: "loc-downtown",
      employeeId: "emp-liam",
      date: "2026-04-08",
      startTime: "09:00",
      endTime: "13:00",
      role: "kitchen",
      notes: "First draft",
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(saveSpy).not.toHaveBeenCalled()

    store1.updateShift(added.id, { notes: "Coalesced final note" })
    await vi.advanceTimersByTimeAsync(DEFAULT_SAVE_DEBOUNCE_MS)
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(
      getStored().shifts.find((s) => s.id === added.id)?.notes,
    ).toBe("Coalesced final note")

    // Undo and redo both persist their resulting shifts
    store1.undo()
    await vi.advanceTimersByTimeAsync(DEFAULT_SAVE_DEBOUNCE_MS)
    expect(saveSpy).toHaveBeenCalledTimes(2)
    expect(
      getStored().shifts.find((s) => s.id === added.id)?.notes,
    ).toBe("First draft")

    store1.redo()
    await vi.advanceTimersByTimeAsync(DEFAULT_SAVE_DEBOUNCE_MS)
    expect(saveSpy).toHaveBeenCalledTimes(3)
    expect(
      getStored().shifts.find((s) => s.id === added.id)?.notes,
    ).toBe("Coalesced final note")

    // New store hydrated from adapter sees persisted shift (but default location)
    const store2 = createScheduleStore({
      persistence: adapter,
      initialDataset: await adapter.load!(),
    })
    expect(store2.getState().shifts.some((s) => s.id === added.id)).toBe(true)
    expect(store2.getState().locationId).toBe("loc-downtown")

    // Reset demo data delegates to adapter.reset and restores seed
    store2.resetDemoData(TEST_ANCHOR)
    await store2.flushPendingSave()
    expect(resetSpy).toHaveBeenCalledTimes(1)
    expect(store2.getState().shifts.some((s) => s.id === added.id)).toBe(false)
    expect(getStored().shifts.some((s) => s.id === added.id)).toBe(false)
  })

  it("keeps at most one save in flight at a time and ensures last write wins", async () => {
    vi.useFakeTimers()

    let inFlightCount = 0
    let maxConcurrent = 0
    const savedNotes: string[] = []
    const resolvers: Array<() => void> = []

    const adapter: SchedulePersistenceAdapter = {
      save: async (snapshot) => {
        inFlightCount += 1
        maxConcurrent = Math.max(maxConcurrent, inFlightCount)
        const target = snapshot.shifts.find((s) => s.id === "tracked-1")
        savedNotes.push(target?.notes ?? "")
        await new Promise<void>((resolve) => {
          resolvers.push(resolve)
        })
        inFlightCount -= 1
      },
      reset: async () => createSeedData(TEST_ANCHOR),
    }

    const store = createScheduleStore({
      persistence: adapter,
      saveDebounceMs: 250,
      anchorDate: TEST_ANCHOR,
      idGenerator: () => "tracked-1",
    })

    // First mutation starts save #1 after 250ms
    store.createShift({
      locationId: "loc-downtown",
      employeeId: "emp-liam",
      date: "2026-04-08",
      startTime: "09:00",
      endTime: "13:00",
      role: "kitchen",
      notes: "v1",
    })
    await vi.advanceTimersByTimeAsync(250)
    expect(savedNotes).toEqual(["v1"])
    expect(inFlightCount).toBe(1)

    // While save #1 is still in flight, perform two more edits (v2, v3)
    store.updateShift("tracked-1", { notes: "v2" })
    await vi.advanceTimersByTimeAsync(100)
    store.updateShift("tracked-1", { notes: "v3" })
    await vi.advanceTimersByTimeAsync(300)

    // Save #2 must NOT start while save #1 is still running
    expect(savedNotes).toEqual(["v1"])
    expect(maxConcurrent).toBe(1)

    // Complete save #1 -> save #2 immediately starts with v3 (v2 coalesced)
    resolvers.shift()!()
    await vi.advanceTimersByTimeAsync(0)
    expect(savedNotes).toEqual(["v1", "v3"])
    expect(maxConcurrent).toBe(1)

    // Complete save #2
    resolvers.shift()!()
    await store.flushPendingSave()
    expect(inFlightCount).toBe(0)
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
