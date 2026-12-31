import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { getRegisteredTools, resetModelContextBridge } from "@/lib/webmcp"
import {
  BASELINE_STORAGE_KEY,
  BaselineShiftStudioWorkspace,
  Route as BaselineRoute,
} from "@/routes/baseline"
import {
  SCHEDULE_STORAGE_KEY,
  createScheduleStore,
  type ScheduleStore,
} from "@/store/scheduleStore"

const FIXED_ANCHOR = "2026-01-07" // Wednesday of week starting Monday 2026-01-05

function createBaselineTestStore(
  options: { persist?: boolean; storageKey?: string } = {},
): ScheduleStore {
  return createScheduleStore({
    persist: options.persist ?? false,
    storageKey: options.storageKey ?? BASELINE_STORAGE_KEY,
    anchorDate: FIXED_ANCHOR,
  })
}

describe("Baseline route (/baseline) isolation", () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetModelContextBridge({ clearGlobals: true })
  })

  afterEach(() => {
    cleanup()
    window.localStorage.clear()
    resetModelContextBridge({ clearGlobals: true })
  })

  it("renders the full Shift Studio schedule without the WebMCP pill or inspector", () => {
    const store = createBaselineTestStore()
    render(<BaselineShiftStudioWorkspace store={store} todayDate={FIXED_ANCHOR} />)

    // Core Shift Studio workspace elements render identically to /
    expect(screen.getByTestId("shift-studio-workspace")).toBeInTheDocument()
    expect(screen.getByText("Roast & Hearth")).toBeInTheDocument()
    expect(screen.getByTestId("kpi-scheduled-hours")).toBeInTheDocument()
    expect(screen.getByTestId("kpi-labor-cost")).toBeInTheDocument()
    expect(screen.getByTestId("kpi-open-shifts")).toBeInTheDocument()
    expect(screen.getByTestId("kpi-conflicts")).toBeInTheDocument()
    expect(screen.getByTestId("employee-row-emp-maya")).toBeInTheDocument()
    expect(screen.getByTestId("employee-row-emp-devon")).toBeInTheDocument()
    expect(screen.getByTestId("employee-row-emp-sofia")).toBeInTheDocument()
    expect(screen.getByTestId("open-shifts-lane")).toBeInTheDocument()
    expect(screen.getByTestId("daily-labor-footer")).toBeInTheDocument()

    // No WebMCP pill, badge, or inspector trigger exists
    expect(screen.queryByTestId("webmcp-inspector-trigger")).toBeNull()
    expect(screen.queryByTestId("webmcp-tool-count")).toBeNull()
    expect(screen.queryByText(/webmcp/i)).toBeNull()
  })

  it("registers zero WebMCP tools and leaves document/navigator modelContext untouched after mount", async () => {
    const store = createBaselineTestStore()
    render(<BaselineShiftStudioWorkspace store={store} todayDate={FIXED_ANCHOR} />)

    // Exercise an interactive filter update to ensure effects settle cleanly
    const searchInput = screen.getByLabelText("Search employees")
    fireEvent.change(searchInput, { target: { value: "Sofia" } })

    await waitFor(() => {
      expect(screen.getByTestId("employee-row-emp-sofia")).toBeInTheDocument()
      expect(screen.queryByTestId("employee-row-emp-devon")).toBeNull()
    })

    expect(getRegisteredTools()).toHaveLength(0)
    expect(document.modelContext).toBeUndefined()
    expect(navigator.modelContext).toBeUndefined()
  })

  it("uses a dedicated localStorage key isolated from the main / route", () => {
    expect(BASELINE_STORAGE_KEY).toBe("roast-hearth-schedule-baseline-v1")
    expect(BASELINE_STORAGE_KEY).not.toBe(SCHEDULE_STORAGE_KEY)

    const baselineStore = createBaselineTestStore({
      persist: true,
      storageKey: BASELINE_STORAGE_KEY,
    })
    const mainStore = createScheduleStore({
      persist: true,
      storageKey: SCHEDULE_STORAGE_KEY,
      anchorDate: FIXED_ANCHOR,
    })

    // Editing a shift on /baseline persists only under the baseline storage key
    const baselineCreated = baselineStore.createShift({
      employeeId: null,
      locationId: "loc-downtown",
      date: "2026-01-05",
      startTime: "10:00",
      endTime: "14:00",
      role: "barista",
      breakMinutes: 0,
      status: "draft",
      notes: "Baseline-only shift",
    })

    expect(window.localStorage.getItem(BASELINE_STORAGE_KEY)).toContain(
      baselineCreated.id,
    )
    expect(window.localStorage.getItem(SCHEDULE_STORAGE_KEY)).toBeNull()

    const reloadedMainStore = createScheduleStore({
      persist: true,
      storageKey: SCHEDULE_STORAGE_KEY,
      anchorDate: FIXED_ANCHOR,
    })
    expect(
      reloadedMainStore.getState().shifts.some((s) => s.id === baselineCreated.id),
    ).toBe(false)

    // Editing a shift on / does not leak into /baseline
    const mainCreated = mainStore.createShift({
      employeeId: null,
      locationId: "loc-downtown",
      date: "2026-01-06",
      startTime: "11:00",
      endTime: "15:00",
      role: "kitchen",
      breakMinutes: 0,
      status: "draft",
      notes: "Main-only shift",
    })

    expect(window.localStorage.getItem(SCHEDULE_STORAGE_KEY)).toContain(
      mainCreated.id,
    )

    const reloadedBaselineStore = createBaselineTestStore({
      persist: true,
      storageKey: BASELINE_STORAGE_KEY,
    })
    expect(
      reloadedBaselineStore
        .getState()
        .shifts.some((s) => s.id === baselineCreated.id),
    ).toBe(true)
    expect(
      reloadedBaselineStore
        .getState()
        .shifts.some((s) => s.id === mainCreated.id),
    ).toBe(false)
  })

  it("overrides the route meta description without mentioning WebMCP", async () => {
    const headResult = await BaselineRoute.options.head?.({} as never)
    const metaEntries = headResult?.meta ?? []
    const descriptionEntry = metaEntries.find(
      (entry): entry is { name: string; content: string } =>
        Boolean(entry && "name" in entry && entry.name === "description"),
    )

    expect(descriptionEntry).toBeDefined()
    expect(descriptionEntry?.content).toBeTruthy()
    expect(descriptionEntry?.content).not.toMatch(/webmcp/i)
  })
})
