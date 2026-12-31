import { useCallback, useState } from "react"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { resetModelContextBridge } from "@/lib/webmcp"
import {
  ShiftStudioWorkspace,
  validateScheduleSearch,
  type ScheduleRouteSearch,
} from "@/routes/index"
import { createScheduleStore, type ScheduleStore } from "@/store/scheduleStore"

const FIXED_ANCHOR = "2026-01-07" // Wednesday of week starting Monday 2026-01-05

function createTestStore(): ScheduleStore {
  return createScheduleStore({
    persist: false,
    anchorDate: FIXED_ANCHOR,
  })
}

function StatefulUrlHarness({
  store,
  initialSearch = {},
  onSyncSpy,
}: {
  store: ScheduleStore
  initialSearch?: ScheduleRouteSearch
  onSyncSpy?: (next: ScheduleRouteSearch) => void
}) {
  const [search, setSearch] = useState<ScheduleRouteSearch>(initialSearch)

  const handleSearchSync = useCallback(
    (next: ScheduleRouteSearch) => {
      onSyncSpy?.(next)
      setSearch(next)
    },
    [onSyncSpy],
  )

  return (
    <ShiftStudioWorkspace
      store={store}
      search={search}
      onSearchSync={handleSearchSync}
      todayDate={FIXED_ANCHOR}
    />
  )
}

describe("Homebase Shift Studio workspace integration", () => {
  beforeEach(() => {
    resetModelContextBridge({ clearGlobals: true })
  })

  afterEach(() => {
    cleanup()
    resetModelContextBridge({ clearGlobals: true })
  })

  it("renders Roast & Hearth schedule data, KPIs, Open Shifts lane, and WebMCP inspector trigger", async () => {
    const store = createTestStore()
    render(<ShiftStudioWorkspace store={store} todayDate={FIXED_ANCHOR} />)

    expect(screen.getByTestId("shift-studio-workspace")).toBeInTheDocument()
    expect(screen.getByText("Roast & Hearth")).toBeInTheDocument()
    expect(screen.getByTestId("kpi-scheduled-hours")).toBeInTheDocument()
    expect(screen.getByTestId("kpi-labor-cost")).toBeInTheDocument()
    expect(screen.getByTestId("kpi-open-shifts")).toBeInTheDocument()
    expect(screen.getByTestId("kpi-conflicts")).toBeInTheDocument()

    // Seeded Downtown Roastery staff appear in the matrix
    expect(screen.getByTestId("employee-row-emp-maya")).toBeInTheDocument()
    expect(screen.getByTestId("employee-row-emp-devon")).toBeInTheDocument()
    expect(screen.getByTestId("employee-row-emp-sofia")).toBeInTheDocument()
    expect(screen.getByTestId("open-shifts-lane")).toBeInTheDocument()
    expect(screen.getByTestId("daily-labor-footer")).toBeInTheDocument()

    // WebMCP provider registers domain + UI SDK tools and updates floating badge
    await waitFor(() => {
      expect(document.modelContext).toBeDefined()
      expect(
        Number(screen.getByTestId("webmcp-tool-count").textContent),
      ).toBeGreaterThanOrEqual(14)
    })
  })

  it("filters visible shifts/staff and syncs URL search params without infinite loops", async () => {
    const store = createTestStore()
    const onSyncSpy = vi.fn()

    render(<StatefulUrlHarness store={store} onSyncSpy={onSyncSpy} />)

    // Filter by employee search "Sofia"
    const searchInput = screen.getByLabelText("Search employees")
    fireEvent.change(searchInput, { target: { value: "Sofia" } })

    await waitFor(() => {
      expect(screen.getByTestId("employee-row-emp-sofia")).toBeInTheDocument()
      expect(
        screen.queryByTestId("employee-row-emp-devon"),
      ).not.toBeInTheDocument()
    })

    // URL sync fired with { q: "Sofia" } and settled without looping
    expect(onSyncSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "Sofia" }),
    )
    const callCountAfterSearch = onSyncSpy.mock.calls.length
    expect(callCountAfterSearch).toBeLessThanOrEqual(3)

    // Clicking Open Shifts KPI toggles open status filter
    fireEvent.click(screen.getByTestId("kpi-open-shifts"))
    await waitFor(() => {
      expect(store.getState().filters.status).toBe("open")
      expect(onSyncSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: "Sofia", status: "open" }),
      )
    })

    // Clicking Open Shifts KPI again returns status to "all"
    fireEvent.click(screen.getByTestId("kpi-open-shifts"))
    await waitFor(() => {
      expect(store.getState().filters.status).toBe("all")
    })

    // Clear filters resets search and restores full staff list
    fireEvent.click(screen.getByRole("button", { name: /clear filters/i }))
    await waitFor(() => {
      expect(screen.getByTestId("employee-row-emp-devon")).toBeInTheDocument()
      expect(store.getState().filters.search).toBe("")
    })
  })

  it("hydrates initial state from validated URL search params", async () => {
    const store = createTestStore()
    const initialSearch = validateScheduleSearch({
      roles: "kitchen,barista",
      status: "draft",
      density: "compact",
      q: "Devon",
    })

    expect(initialSearch).toEqual({
      roles: ["barista", "kitchen"],
      status: "draft",
      density: "compact",
      q: "Devon",
    })

    render(
      <StatefulUrlHarness store={store} initialSearch={initialSearch} />,
    )

    await waitFor(() => {
      expect(store.getState().filters.search).toBe("Devon")
      expect(store.getState().filters.roles).toEqual(["barista", "kitchen"])
      expect(store.getState().filters.status).toBe("draft")
      expect(store.getState().filters.density).toBe("compact")
      expect(
        screen.getByTestId("weekly-schedule-grid").getAttribute("data-density"),
      ).toBe("compact")
    })
  })

  it("opens ShiftEditorDrawer on shift click and create '+' click, and opens Publish modal from TopNavBar", async () => {
    const store = createTestStore()
    render(<ShiftStudioWorkspace store={store} todayDate={FIXED_ANCHOR} />)

    // 1. Click an existing shift card -> opens ShiftEditorDrawer in Edit mode
    const firstShiftCard = screen
      .getByTestId("weekly-schedule-grid")
      .querySelector<HTMLElement>('[data-slot="shift-card"]')
    expect(firstShiftCard).not.toBeNull()
    fireEvent.click(firstShiftCard!)

    const drawer = await screen.findByTestId("shift-editor-drawer")
    expect(within(drawer).getByText("Edit Shift")).toBeInTheDocument()

    // Close edit drawer via Close button
    fireEvent.click(
      within(drawer).getByRole("button", { name: "Close", hidden: true }),
    )
    await waitFor(() => {
      expect(
        screen.queryByTestId("shift-editor-drawer"),
      ).not.toBeInTheDocument()
    })

    // 2. Click empty-cell '+' button -> opens ShiftEditorDrawer in Create mode
    const quickAddBtn = screen.getByTestId("quick-add-open-2026-01-05")
    fireEvent.click(quickAddBtn)

    const createDrawer = await screen.findByTestId("shift-editor-drawer")
    expect(within(createDrawer).getByText("New Shift")).toBeInTheDocument()

    fireEvent.click(
      within(createDrawer).getByRole("button", {
        name: "Cancel",
        hidden: true,
      }),
    )
    await waitFor(() => {
      expect(
        screen.queryByTestId("shift-editor-drawer"),
      ).not.toBeInTheDocument()
    })

    // 3. Click Publish CTA in TopNavBar -> opens Publish Schedule confirmation modal
    const publishButton = screen.getByRole("button", {
      name: /^publish (\d+ unpublished|schedule)/i,
    })
    fireEvent.click(publishButton)

    await waitFor(() => {
      expect(screen.getByTestId("publish-schedule-dialog")).toBeInTheDocument()
    })
  })

  it("opens ConflictInspectorDrawer from KPI card and supports Inspect Shift + Unassign to Open with Undo toast & keyboard shortcuts", async () => {
    const store = createTestStore()
    render(<ShiftStudioWorkspace store={store} todayDate={FIXED_ANCHOR} />)

    // Click Conflicts KPI card
    fireEvent.click(screen.getByTestId("kpi-conflicts"))

    const inspector = await screen.findByTestId("conflict-inspector-drawer")
    expect(within(inspector).getByText("Conflict Inspector")).toBeInTheDocument()

    // Click Inspect Shift on the first conflict -> opens ShiftEditorDrawer
    const inspectButtons = within(inspector).getAllByRole("button", {
      name: /inspect shift/i,
      hidden: true,
    })
    expect(inspectButtons.length).toBeGreaterThan(0)
    fireEvent.click(inspectButtons[0])

    await waitFor(() => {
      expect(screen.getByTestId("shift-editor-drawer")).toBeInTheDocument()
    })

    // Reopen Conflict Inspector and click "Unassign to Open"
    fireEvent.click(screen.getByTestId("kpi-conflicts"))
    const reopened = await screen.findByTestId("conflict-inspector-drawer")
    const openCountBefore = store
      .getState()
      .shifts.filter((s) => s.employeeId === null).length

    const unassignButtons = within(reopened).getAllByRole("button", {
      name: /unassign to open/i,
      hidden: true,
    })
    fireEvent.click(unassignButtons[0])

    await waitFor(() => {
      const openCountAfter = store
        .getState()
        .shifts.filter((s) => s.employeeId === null).length
      expect(openCountAfter).toBe(openCountBefore + 1)
      expect(screen.getByTestId("workspace-undo-toast")).toBeInTheDocument()
    })

    // Pressing Ctrl+Z inside an input must NOT trigger schedule undo
    const searchInput = screen.getByLabelText("Search employees")
    fireEvent.keyDown(searchInput, { key: "z", ctrlKey: true })
    expect(
      store.getState().shifts.filter((s) => s.employeeId === null).length,
    ).toBe(openCountBefore + 1)

    // Pressing Ctrl+Z on window DOES undo the unassign
    fireEvent.keyDown(window, { key: "z", ctrlKey: true })
    await waitFor(() => {
      expect(
        store.getState().shifts.filter((s) => s.employeeId === null).length,
      ).toBe(openCountBefore)
    })

    // Pressing Ctrl+Shift+Z redoes the unassign
    fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true })
    await waitFor(() => {
      expect(
        store.getState().shifts.filter((s) => s.employeeId === null).length,
      ).toBe(openCountBefore + 1)
    })
  })

  it("executes live WebMCP tools via document.modelContext and updates the rendered workspace UI", async () => {
    const store = createTestStore()
    render(<ShiftStudioWorkspace store={store} todayDate={FIXED_ANCHOR} />)

    await waitFor(() => {
      expect(document.modelContext?.callTool).toBeTypeOf("function")
    })

    // 1. Call get_schedule_summary
    const summary = (await act(async () =>
      document.modelContext!.callTool!("get_schedule_summary", {}),
    )) as { ok: boolean; metrics: { openShiftCount: number } }

    expect(summary.ok).toBe(true)
    const initialOpenCount = summary.metrics.openShiftCount

    // 2. Call create_shift to add a new open barista shift -> live Open Shifts count increases
    const created = (await act(async () =>
      document.modelContext!.callTool!("create_shift", {
        employeeId: null,
        date: "2026-01-05",
        startTime: "11:00",
        endTime: "16:00",
        role: "barista",
        breakMinutes: 0,
        status: "draft",
        notes: "WebMCP E2E test shift",
      }),
    )) as { ok: boolean; shift: { id: string } }

    expect(created.ok).toBe(true)

    await waitFor(() => {
      expect(screen.getByTestId("open-shifts-count").textContent).toContain(
        `${initialOpenCount + 1} open`,
      )
      expect(
        screen
          .getByTestId("weekly-schedule-grid")
          .querySelector(`[data-shift-id="${created.shift.id}"]`),
      ).not.toBeNull()
    })

    // 3. Call set_filters to filter to Manager role -> non-manager rows disappear in live DOM
    const filterResult = (await act(async () =>
      document.modelContext!.callTool!("set_filters", {
        roles: ["manager"],
      }),
    )) as { ok: boolean }

    expect(filterResult.ok).toBe(true)

    await waitFor(() => {
      expect(screen.getByTestId("employee-row-emp-maya")).toBeInTheDocument()
      expect(
        screen.queryByTestId("employee-row-emp-sofia"),
      ).not.toBeInTheDocument()
    })
  })
})
