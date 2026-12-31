import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { getRegisteredTools, resetModelContextBridge } from "@/lib/webmcp"
import {
  BASELINE_DATASET_ID,
  BaselineShiftStudioWorkspace,
  Route as BaselineRoute,
} from "@/routes/baseline"
import { openScheduleDatabase } from "@/server/db.server"
import {
  loadDataset,
  resetDataset,
  saveDatasetDomainData,
} from "@/server/scheduleRepository.server"
import { MAIN_DATASET_ID, type DatasetId } from "@/server/scheduleSchemas"
import {
  createScheduleStore,
  type SchedulePersistenceAdapter,
  type ScheduleStore,
} from "@/store/scheduleStore"

const FIXED_ANCHOR = "2026-01-07" // Wednesday of week starting Monday 2026-01-05

function createBaselineTestStore(): ScheduleStore {
  return createScheduleStore({
    persist: false,
    anchorDate: FIXED_ANCHOR,
  })
}

function createSqliteTestAdapter(
  db: ReturnType<typeof openScheduleDatabase>,
  datasetId: DatasetId,
): SchedulePersistenceAdapter {
  return {
    load: async () => loadDataset(db, datasetId, FIXED_ANCHOR),
    save: async (snapshot) => {
      saveDatasetDomainData(db, datasetId, snapshot)
    },
    reset: async (anchorDate) =>
      resetDataset(db, datasetId, anchorDate ?? FIXED_ANCHOR),
  }
}

describe("Baseline route (/baseline) isolation", () => {
  beforeEach(() => {
    resetModelContextBridge({ clearGlobals: true })
  })

  afterEach(() => {
    cleanup()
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

  it("uses a dedicated SQLite dataset isolated from the main / route", async () => {
    expect(BASELINE_DATASET_ID).toBe("baseline")
    expect(MAIN_DATASET_ID).toBe("main")
    expect(BASELINE_DATASET_ID).not.toBe(MAIN_DATASET_ID)

    const db = openScheduleDatabase(":memory:")
    try {
      const baselineAdapter = createSqliteTestAdapter(db, BASELINE_DATASET_ID)
      const mainAdapter = createSqliteTestAdapter(db, MAIN_DATASET_ID)

      const baselineStore = createScheduleStore({
        persistence: baselineAdapter,
        saveDebounceMs: 0,
        initialDataset: await baselineAdapter.load!(),
      })
      const mainStore = createScheduleStore({
        persistence: mainAdapter,
        saveDebounceMs: 0,
        initialDataset: await mainAdapter.load!(),
      })

      // Editing a shift on /baseline persists only under the baseline dataset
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
      await baselineStore.flushPendingSave()

      const reloadedMainStore = createScheduleStore({
        persistence: mainAdapter,
        initialDataset: await mainAdapter.load!(),
      })
      expect(
        reloadedMainStore
          .getState()
          .shifts.some((s) => s.id === baselineCreated.id),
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
      await mainStore.flushPendingSave()

      const reloadedBaselineStore = createScheduleStore({
        persistence: baselineAdapter,
        initialDataset: await baselineAdapter.load!(),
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

      // Resetting /baseline restores only the baseline dataset
      baselineStore.resetDemoData(FIXED_ANCHOR)
      await baselineStore.flushPendingSave()

      const baselineAfterReset = await baselineAdapter.load!()
      const mainAfterBaselineReset = await mainAdapter.load!()
      expect(
        baselineAfterReset.shifts.some((s) => s.id === baselineCreated.id),
      ).toBe(false)
      expect(
        mainAfterBaselineReset.shifts.some((s) => s.id === mainCreated.id),
      ).toBe(true)
    } finally {
      db.close()
    }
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
