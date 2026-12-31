import { afterEach, describe, expect, it, vi } from "vitest"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { AgentAction } from "@ui-sdk/react/agent"

import { Button } from "@/components/ui/button"
import {
  DOMAIN_TOOL_NAMES,
  getRegisteredTools,
  resetModelContextBridge,
  type ModelContext,
} from "@/lib/webmcp"
import { createScheduleStore } from "@/store/scheduleStore"

import {
  WebMcpInspector,
  WebMcpProvider,
  createDefaultAgentAllowGuard,
  isDestructiveAgentStep,
} from "../index"

const ANCHOR_DATE = "2026-04-06"

describe("WebMcpProvider & WebMcpInspector", () => {
  afterEach(() => {
    cleanup()
    resetModelContextBridge({ clearGlobals: true })
  })

  it("registers @ui-sdk/react/agent tools (snapshot, query, act) plus all 14 domain tools and unregisters cleanly on unmount", async () => {
    const store = createScheduleStore({
      persist: false,
      anchorDate: ANCHOR_DATE,
    })

    const { unmount } = render(
      <WebMcpProvider store={store}>
        <Button>Publish Schedule</Button>
      </WebMcpProvider>,
    )

    await waitFor(() => {
      expect(getRegisteredTools().length).toBe(DOMAIN_TOOL_NAMES.length + 3)
    })

    const names = getRegisteredTools().map((t) => t.name)
    expect(names).toContain("snapshot")
    expect(names).toContain("query")
    expect(names).toContain("act")
    for (const domainName of DOMAIN_TOOL_NAMES) {
      expect(names).toContain(domainName)
    }

    // Calling UI SDK snapshot tool through document.modelContext works live
    let snapshotResult: unknown
    await act(async () => {
      snapshotResult = await document.modelContext!.callTool!("snapshot", {})
    })
    expect(Array.isArray(snapshotResult)).toBe(true)

    // Unmounting cleanly unregisters both UI SDK and domain tools
    unmount()
    expect(getRegisteredTools()).toHaveLength(0)
  })

  it("delegates to native document.modelContext and displays Native WebMCP status badge", async () => {
    const nativeMock: ModelContext = {
      registerTool: vi.fn(async () => {}),
      unregisterTool: vi.fn(async () => {}),
    }

    Object.defineProperty(document, "modelContext", {
      value: nativeMock,
      configurable: true,
      writable: true,
    })

    const store = createScheduleStore({
      persist: false,
      anchorDate: ANCHOR_DATE,
    })

    render(
      <WebMcpProvider store={store} defaultInspectorOpen>
        <WebMcpInspector store={store} />
      </WebMcpProvider>,
    )

    await waitFor(() => {
      expect(nativeMock.registerTool).toHaveBeenCalledTimes(
        DOMAIN_TOOL_NAMES.length + 3,
      )
    })

    expect(screen.getByTestId("webmcp-status-badge")).toHaveTextContent(
      "Native WebMCP",
    )
  })

  it("gates destructive UI SDK agent actions cleanly via createDefaultAgentAllowGuard", async () => {
    const controller = new AbortController()
    const safeStep: AgentAction = {
      ref: "c1",
      component: "select",
      label: "Status filter",
      action: "setValue",
      args: ["draft"],
    }
    const destructiveStep: AgentAction = {
      ref: "c2",
      component: "button",
      label: "Delete Shift",
      action: "press",
      args: ["Delete Shift"],
    }
    const confirmedStep: AgentAction = {
      ref: "c3",
      component: "button",
      label: "Apply",
      action: "press",
      args: [],
      confirm: "Publish schedule to all employees",
    }

    expect(isDestructiveAgentStep(safeStep)).toBe(false)
    expect(isDestructiveAgentStep(destructiveStep)).toBe(true)
    expect(isDestructiveAgentStep(confirmedStep)).toBe(true)

    const onConfirmAction = vi.fn().mockResolvedValue(false)
    const guard = createDefaultAgentAllowGuard({ onConfirmAction })

    expect(await guard(safeStep, { signal: controller.signal })).toBe(true)
    expect(onConfirmAction).not.toHaveBeenCalled()

    expect(await guard(destructiveStep, { signal: controller.signal })).toBe(
      false,
    )
    expect(onConfirmAction).toHaveBeenCalledTimes(1)

    // Without onConfirmAction and with browser confirm disabled, destructive actions deny safely
    const safeDenyGuard = createDefaultAgentAllowGuard({
      useBrowserConfirm: false,
    })
    expect(
      await safeDenyGuard(confirmedStep, { signal: controller.signal }),
    ).toBe(false)
  })

  it("toggles the Dev Inspector via pill and Cmd/Ctrl+Shift+M, expands schemas, runs tools live, and logs traces", async () => {
    const store = createScheduleStore({
      persist: false,
      anchorDate: ANCHOR_DATE,
    })

    render(
      <WebMcpProvider store={store}>
        <WebMcpInspector store={store} />
      </WebMcpProvider>,
    )

    const trigger = screen.getByTestId("webmcp-inspector-trigger")
    await waitFor(() => {
      expect(screen.getByTestId("webmcp-tool-count")).toHaveTextContent("17")
    })

    // Open via Cmd+Shift+M shortcut
    fireEvent.keyDown(window, { key: "M", metaKey: true, shiftKey: true })

    await waitFor(() => {
      expect(screen.getByTestId("webmcp-inspector-drawer")).toBeInTheDocument()
    })

    expect(screen.getByTestId("webmcp-status-badge")).toHaveTextContent(
      "Polyfill Active",
    )

    // Filter tools and expand JSON schema for create_shift
    const filterInput = screen.getByLabelText("Filter registered tools")
    fireEvent.change(filterInput, { target: { value: "set_filters" } })

    const toolCard = screen.getByTestId("webmcp-tool-card-set_filters")
    expect(toolCard).toBeInTheDocument()

    const schemaButton = within(toolCard).getByRole("button", {
      name: /JSON Schema/i,
      hidden: true,
    })
    fireEvent.click(schemaButton)
    expect(screen.getByTestId("webmcp-schema-set_filters")).toHaveTextContent(
      '"density"',
    )

    // Jump into interactive Run Tool tab via "Test" button
    const testButton = within(toolCard).getByRole("button", {
      name: "Test set_filters",
      hidden: true,
    })
    fireEvent.click(testButton)

    const argsEditor = screen.getByLabelText("Tool arguments JSON")
    fireEvent.change(argsEditor, {
      target: { value: JSON.stringify({ search: "Devon", density: "compact" }) },
    })

    const runButton = screen.getByTestId("webmcp-run-tool-button")
    fireEvent.click(runButton)

    await waitFor(() => {
      expect(screen.getByTestId("webmcp-runner-result")).toHaveTextContent(
        '"ok": true',
      )
    })

    // Verify store actually mutated from running the tool in the Inspector!
    expect(store.getState().filters.search).toBe("Devon")
    expect(store.getState().filters.density).toBe("compact")

    // Switch to Trace Log tab and verify invocation trace was recorded
    const tracesTab = screen.getByRole("tab", {
      name: /Trace Log/i,
      hidden: true,
    })
    fireEvent.click(tracesTab)

    expect(screen.getByTestId("webmcp-trace-set_filters")).toBeInTheDocument()

    // Clear trace log
    const clearButton = screen.getByRole("button", {
      name: /Clear Log/i,
      hidden: true,
    })
    fireEvent.click(clearButton)
    expect(
      screen.getByText(/No tool invocations recorded yet/i),
    ).toBeInTheDocument()

    // Close via Ctrl+Shift+M shortcut
    fireEvent.keyDown(window, { key: "m", ctrlKey: true, shiftKey: true })
    await waitFor(() => {
      expect(trigger).toHaveAttribute("aria-expanded", "false")
    })
  })
})
