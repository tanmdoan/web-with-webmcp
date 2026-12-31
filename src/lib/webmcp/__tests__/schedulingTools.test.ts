import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { addDays, shiftWeek } from "@/lib/schedule/engine"
import { createScheduleStore, type ScheduleStore } from "@/store/scheduleStore"

import {
  getRegisteredTools,
  invokeRegisteredTool,
  resetModelContextBridge,
} from "../modelContext"
import {
  DOMAIN_TOOL_NAMES,
  registerSchedulingTools,
} from "../schedulingTools"

const ANCHOR_DATE = "2026-04-06" // Monday

describe("WebMCP domain scheduling tools", () => {
  let store: ScheduleStore
  let unregister: () => void

  beforeEach(() => {
    resetModelContextBridge({ clearGlobals: true })
    store = createScheduleStore({
      persist: false,
      anchorDate: ANCHOR_DATE,
    })
    unregister = registerSchedulingTools({ store })
  })

  afterEach(() => {
    unregister()
    resetModelContextBridge({ clearGlobals: true })
  })

  it("registers all 14 domain tools with JSON schemas and cleanly unregisters them", () => {
    const registered = getRegisteredTools()
    expect(registered).toHaveLength(DOMAIN_TOOL_NAMES.length)
    expect(registered.every((t) => t.source === "domain")).toBe(true)

    const names = registered.map((t) => t.name)
    for (const expectedName of DOMAIN_TOOL_NAMES) {
      expect(names).toContain(expectedName)
      const tool = registered.find((t) => t.name === expectedName)!
      expect(tool.description.length).toBeGreaterThan(15)
      expect(tool.inputSchema).toMatchObject({ type: "object" })
    }

    unregister()
    expect(getRegisteredTools()).toHaveLength(0)
  })

  it("returns structured Zod validation errors for invalid inputs", async () => {
    const badCreate = (await invokeRegisteredTool("create_shift", {
      date: "not-a-date",
      startTime: "14:00",
      endTime: "10:00",
      role: "invalid-role",
    })) as { ok: boolean; code: string; issues: unknown[] }

    expect(badCreate.ok).toBe(false)
    expect(badCreate.code).toBe("VALIDATION_ERROR")
    expect(badCreate.issues.length).toBeGreaterThanOrEqual(2)

    const badSwap = (await invokeRegisteredTool("swap_shifts", {
      shiftIdA: "same",
      shiftIdB: "same",
    })) as { ok: boolean; code: string }
    expect(badSwap.ok).toBe(false)
    expect(badSwap.code).toBe("VALIDATION_ERROR")

    const emptyUpdate = (await invokeRegisteredTool("update_shift", {
      shiftId: "shift-1",
    })) as { ok: boolean; code: string }
    expect(emptyUpdate.ok).toBe(false)
    expect(emptyUpdate.code).toBe("VALIDATION_ERROR")

    const strictExtra = (await invokeRegisteredTool("get_schedule_summary", {
      unexpectedKey: 123,
    })) as { ok: boolean; code: string }
    expect(strictExtra.ok).toBe(false)
    expect(strictExtra.code).toBe("VALIDATION_ERROR")
  })

  it("executes get_schedule_summary and list_shifts with rich filtering", async () => {
    const summary = (await invokeRegisteredTool("get_schedule_summary", {})) as {
      ok: boolean
      weekStart: string
      locationId: string
      metrics: {
        assignedShiftCount: number
        openShiftCount: number
        totalScheduledHours: number
      }
      employees: Array<{ id: string; name: string }>
    }

    expect(summary.ok).toBe(true)
    expect(summary.weekStart).toBe(ANCHOR_DATE)
    expect(summary.locationId).toBe("loc-downtown")
    expect(summary.metrics.assignedShiftCount).toBeGreaterThan(0)
    expect(summary.metrics.openShiftCount).toBeGreaterThan(0)
    expect(summary.employees.length).toBeGreaterThan(0)

    const openList = (await invokeRegisteredTool("list_shifts", {
      openOnly: true,
    })) as {
      ok: boolean
      totalCount: number
      shifts: Array<{ employeeId: string | null }>
    }

    expect(openList.ok).toBe(true)
    expect(openList.totalCount).toBe(summary.metrics.openShiftCount)
    expect(openList.shifts.every((s) => s.employeeId === null)).toBe(true)

    const monBaristas = (await invokeRegisteredTool("list_shifts", {
      day: "Mon",
      role: "barista",
    })) as {
      ok: boolean
      shifts: Array<{ role: string; dayLabel: string }>
    }
    expect(monBaristas.ok).toBe(true)
    expect(
      monBaristas.shifts.every(
        (s) => s.role === "barista" && s.dayLabel === "Mon",
      ),
    ).toBe(true)
  })

  it("creates, updates, previews/moves, swaps, deletes, and undoes shifts directly on scheduleStore", async () => {
    const initialCount = store.getState().shifts.length
    const tuesday = addDays(ANCHOR_DATE, 1)

    // 1. create_shift (open shift)
    const created = (await invokeRegisteredTool("create_shift", {
      employeeId: null,
      date: tuesday,
      startTime: "08:00",
      endTime: "12:00",
      role: "barista",
      breakMinutes: 15,
      notes: "Morning rush",
    })) as { ok: boolean; shift: { id: string; notes: string; employeeId: string | null } }

    expect(created.ok).toBe(true)
    expect(created.shift.employeeId).toBeNull()
    expect(store.getState().shifts).toHaveLength(initialCount + 1)

    // 2. update_shift
    const updated = (await invokeRegisteredTool("update_shift", {
      shiftId: created.shift.id,
      endTime: "13:00",
      notes: "Extended rush",
    })) as { ok: boolean; shift: { endTime: string; notes: string } }

    expect(updated.ok).toBe(true)
    expect(updated.shift.endTime).toBe("13:00")
    expect(updated.shift.notes).toBe("Extended rush")

    // Invalid cross-field time update (endTime <= existing startTime)
    const invalidTime = (await invokeRegisteredTool("update_shift", {
      shiftId: created.shift.id,
      endTime: "07:00",
    })) as { ok: boolean; code: string }
    expect(invalidTime.ok).toBe(false)
    expect(invalidTime.code).toBe("VALIDATION_ERROR")

    // 3. move_shift (previewOnly first, then commit)
    const wednesday = addDays(ANCHOR_DATE, 2)
    const previewRes = (await invokeRegisteredTool("move_shift", {
      shiftId: created.shift.id,
      targetEmployeeId: "emp-devon",
      targetDate: wednesday,
      previewOnly: true,
    })) as { ok: boolean; previewOnly: boolean; preview: { valid: boolean } }

    expect(previewRes.ok).toBe(true)
    expect(previewRes.previewOnly).toBe(true)
    // State did not mutate during previewOnly
    expect(
      store.getState().shifts.find((s) => s.id === created.shift.id)?.date,
    ).toBe(tuesday)

    const movedRes = (await invokeRegisteredTool("move_shift", {
      shiftId: created.shift.id,
      targetEmployeeId: "emp-devon",
      targetDate: wednesday,
    })) as { ok: boolean; shift: { employeeId: string; date: string } }

    expect(movedRes.ok).toBe(true)
    expect(movedRes.shift.employeeId).toBe("emp-devon")
    expect(movedRes.shift.date).toBe(wednesday)

    // 4. swap_shifts with a second newly created shift
    const createdB = (await invokeRegisteredTool("create_shift", {
      employeeId: "emp-marcus",
      date: addDays(ANCHOR_DATE, 3),
      startTime: "10:00",
      endTime: "14:00",
      role: "barista",
    })) as { ok: boolean; shift: { id: string } }

    const swapped = (await invokeRegisteredTool("swap_shifts", {
      shiftIdA: created.shift.id,
      shiftIdB: createdB.shift.id,
    })) as {
      ok: boolean
      shiftA: { employeeId: string }
      shiftB: { employeeId: string }
    }
    expect(swapped.ok).toBe(true)
    expect(swapped.shiftA.employeeId).toBe("emp-marcus")
    expect(swapped.shiftB.employeeId).toBe("emp-devon")

    // 5. delete_shift
    const deleted = (await invokeRegisteredTool("delete_shift", {
      shiftId: createdB.shift.id,
    })) as { ok: boolean; deletedShiftId: string; canUndo: boolean }
    expect(deleted.ok).toBe(true)
    expect(deleted.deletedShiftId).toBe(createdB.shift.id)
    expect(
      store.getState().shifts.some((s) => s.id === createdB.shift.id),
    ).toBe(false)

    // 6. undo_last_action restores the deleted shift
    const undone = (await invokeRegisteredTool("undo_last_action", {})) as {
      ok: boolean
      undoneAction: string
    }
    expect(undone.ok).toBe(true)
    expect(undone.undoneAction).toContain("Deleted")
    expect(
      store.getState().shifts.some((s) => s.id === createdB.shift.id),
    ).toBe(true)
  })

  it("executes set_filters, navigate_week, list_conflicts, auto_fill_open_shifts, copy_previous_week, and publish_schedule", async () => {
    // set_filters
    const filterRes = (await invokeRegisteredTool("set_filters", {
      search: "Maya",
      roles: ["manager"],
      status: "draft",
      density: "compact",
      locationId: "all",
    })) as {
      ok: boolean
      locationId: string
      filters: { search: string; roles: string[]; status: string; density: string }
    }

    expect(filterRes.ok).toBe(true)
    expect(filterRes.locationId).toBe("all")
    expect(filterRes.filters).toEqual({
      search: "Maya",
      roles: ["manager"],
      status: "draft",
      density: "compact",
    })

    // reset filters
    await invokeRegisteredTool("set_filters", {
      reset: true,
      locationId: "loc-downtown",
    })
    expect(store.getState().filters.search).toBe("")
    expect(store.getState().locationId).toBe("loc-downtown")

    // list_conflicts
    const conflictsRes = (await invokeRegisteredTool("list_conflicts", {})) as {
      ok: boolean
      totalCount: number
      conflicts: Array<{ employeeName: string; severity: string }>
    }
    expect(conflictsRes.ok).toBe(true)
    expect(conflictsRes.totalCount).toBeGreaterThan(0)
    expect(conflictsRes.conflicts[0].employeeName.length).toBeGreaterThan(0)

    // auto_fill_open_shifts
    const autoFillRes = (await invokeRegisteredTool(
      "auto_fill_open_shifts",
      {},
    )) as {
      ok: boolean
      assignedCount: number
      proposals: Array<{ shiftId: string; employeeId: string }>
    }
    expect(autoFillRes.ok).toBe(true)
    expect(autoFillRes.assignedCount).toBeGreaterThan(0)

    // publish_schedule
    const publishRes = (await invokeRegisteredTool("publish_schedule", {})) as {
      ok: boolean
      publishedCount: number
    }
    expect(publishRes.ok).toBe(true)
    expect(publishRes.publishedCount).toBeGreaterThan(0)

    // navigate_week (next -> copy_previous_week -> today -> specific date)
    const nextRes = (await invokeRegisteredTool("navigate_week", {
      target: "next",
    })) as { ok: boolean; weekStart: string }
    expect(nextRes.ok).toBe(true)
    expect(nextRes.weekStart).toBe(shiftWeek(ANCHOR_DATE, 1))

    // Move two weeks ahead into an empty future week to verify copy_previous_week copies shifts
    const futureWeek = shiftWeek(ANCHOR_DATE, 2)
    await invokeRegisteredTool("navigate_week", { target: futureWeek })
    expect(store.getState().weekStart).toBe(futureWeek)

    const copyRes = (await invokeRegisteredTool("copy_previous_week", {
      skipPtoConflicts: true,
    })) as { ok: boolean; copiedCount: number }
    expect(copyRes.ok).toBe(true)
    expect(copyRes.copiedCount).toBeGreaterThan(0)

    const todayRes = (await invokeRegisteredTool("navigate_week", {
      target: "today",
    })) as { ok: boolean; weekStart: string }
    expect(todayRes.ok).toBe(true)
    expect(todayRes.weekStart).toBe(ANCHOR_DATE)
  })

  it("returns NOTHING_TO_UNDO when undo stack is empty", async () => {
    const res = (await invokeRegisteredTool("undo_last_action", {})) as {
      ok: boolean
      code: string
    }
    expect(res.ok).toBe(false)
    expect(res.code).toBe("NOTHING_TO_UNDO")
  })
})
