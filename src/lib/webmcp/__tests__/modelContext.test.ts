import { afterEach, describe, expect, it, vi } from "vitest"

import {
  clearToolTraces,
  ensureModelContext,
  getRegisteredTools,
  getToolTraces,
  getWebMcpSnapshot,
  invokeRegisteredTool,
  registerBridgeTool,
  resetModelContextBridge,
  subscribeWebMcp,
  type ModelContext,
  type ModelContextTool,
} from "../modelContext"

describe("modelContext WebMCP bridge & polyfill", () => {
  afterEach(() => {
    resetModelContextBridge({ clearGlobals: true })
  })

  it("installs a spec-compliant polyfill on document.modelContext and navigator.modelContext when absent", async () => {
    expect(document.modelContext).toBeUndefined()
    expect(navigator.modelContext).toBeUndefined()

    const result = ensureModelContext()
    expect(result.mode).toBe("polyfill")
    expect(result.nativeAvailable).toBe(false)
    expect(document.modelContext).toBeDefined()
    expect(navigator.modelContext).toBe(document.modelContext)

    await document.modelContext!.registerTool({
      name: "echo_test",
      description: "Echoes input",
      inputSchema: {
        type: "object",
        properties: { message: { type: "string" } },
      },
      execute: (input) => ({ echoed: input.message }),
    })

    const tools = getRegisteredTools()
    expect(tools).toHaveLength(1)
    expect(tools[0].name).toBe("echo_test")
    expect(tools[0].source).toBe("external")

    const output = await document.modelContext!.callTool!("echo_test", {
      message: "hello webmcp",
    })
    expect(output).toEqual({ echoed: "hello webmcp" })

    const traces = getToolTraces()
    expect(traces).toHaveLength(1)
    expect(traces[0].toolName).toBe("echo_test")
    expect(traces[0].status).toBe("success")
    expect(traces[0].args).toEqual({ message: "hello webmcp" })
    expect(traces[0].result).toEqual({ echoed: "hello webmcp" })
    expect(traces[0].durationMs).toBeGreaterThanOrEqual(0)
  })

  it("detects and delegates cleanly to native document.modelContext when present", async () => {
    const nativeRegistered = new Map<string, ModelContextTool>()
    const nativeMock: ModelContext = {
      registerTool: vi.fn(async (tool, options) => {
        nativeRegistered.set(tool.name, tool)
        options?.signal?.addEventListener("abort", () => {
          nativeRegistered.delete(tool.name)
        })
      }),
      unregisterTool: vi.fn(async (name) => {
        nativeRegistered.delete(name)
      }),
      clearContext: vi.fn(async () => {
        nativeRegistered.clear()
      }),
    }

    Object.defineProperty(document, "modelContext", {
      value: nativeMock,
      configurable: true,
      writable: true,
    })

    const result = ensureModelContext()
    expect(result.mode).toBe("native")
    expect(result.nativeAvailable).toBe(true)

    const controller = new AbortController()
    await registerBridgeTool(
      {
        name: "native_ping",
        description: "Ping via native WebMCP",
        execute: () => ({ ok: true, pong: 1 }),
      },
      { source: "domain", signal: controller.signal },
    )

    expect(nativeMock.registerTool).toHaveBeenCalledTimes(1)
    expect(nativeRegistered.has("native_ping")).toBe(true)
    expect(getRegisteredTools().map((t) => t.name)).toContain("native_ping")

    // Executing through the native delegate's registered tool records a trace too!
    const nativeTool = nativeRegistered.get("native_ping")!
    const response = await nativeTool.execute({})
    expect(response).toEqual({ ok: true, pong: 1 })
    expect(getToolTraces()[0].toolName).toBe("native_ping")
    expect(getToolTraces()[0].status).toBe("success")

    // Aborting unregisters from both local registry and native signal listener
    controller.abort()
    expect(getRegisteredTools()).toHaveLength(0)
    expect(nativeRegistered.has("native_ping")).toBe(false)

    await document.modelContext!.unregisterTool!("native_ping")
    expect(nativeMock.unregisterTool).toHaveBeenCalledWith("native_ping")
  })

  it("bridges native navigator.modelContext onto document.modelContext when only navigator is present", async () => {
    const navMock: ModelContext = {
      registerTool: vi.fn(async () => {}),
    }

    Object.defineProperty(navigator, "modelContext", {
      value: navMock,
      configurable: true,
      writable: true,
    })

    const result = ensureModelContext()
    expect(result.mode).toBe("native")
    expect(document.modelContext).toBeDefined()

    await document.modelContext!.registerTool({
      name: "snapshot",
      description: "UI SDK snapshot",
      execute: () => [],
    })

    expect(navMock.registerTool).toHaveBeenCalledTimes(1)
    expect(getRegisteredTools()[0].source).toBe("ui-sdk")
  })

  it("rejects pre-aborted signals with AbortError and enforces ring buffer maxTraces", async () => {
    ensureModelContext({ maxTraces: 3 })

    const abortedController = new AbortController()
    abortedController.abort()

    await expect(
      registerBridgeTool(
        {
          name: "aborted_tool",
          description: "Should not register",
          execute: () => ({ ok: true }),
        },
        { signal: abortedController.signal },
      ),
    ).rejects.toMatchObject({ name: "AbortError" })

    expect(getRegisteredTools()).toHaveLength(0)

    await registerBridgeTool(
      {
        name: "counter_tool",
        description: "Counts calls",
        execute: (input) => ({ n: input.n }),
      },
      { source: "domain" },
    )

    for (let i = 1; i <= 5; i++) {
      await invokeRegisteredTool("counter_tool", { n: i })
    }

    const traces = getToolTraces()
    expect(traces).toHaveLength(3)
    // Newest trace is at index 0
    expect(traces.map((t) => (t.args as { n: number }).n)).toEqual([5, 4, 3])

    const listener = vi.fn()
    const unsubscribe = subscribeWebMcp(listener)
    clearToolTraces()
    expect(getToolTraces()).toHaveLength(0)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it("captures soft errors ({ ok: false }), thrown errors, and unknown tools in trace log", async () => {
    ensureModelContext()

    await registerBridgeTool({
      name: "soft_fail",
      description: "Returns ok: false",
      execute: () => ({ ok: false, error: "Validation failed" }),
    })

    await registerBridgeTool({
      name: "hard_fail",
      description: "Throws an error",
      execute: () => {
        throw new Error("Boom!")
      },
    })

    const soft = await invokeRegisteredTool("soft_fail", {})
    expect(soft).toEqual({ ok: false, error: "Validation failed" })
    expect(getToolTraces()[0].status).toBe("error")
    expect(getToolTraces()[0].error).toBe("Validation failed")

    await expect(invokeRegisteredTool("hard_fail", {})).rejects.toThrow("Boom!")
    expect(getToolTraces()[0].status).toBe("error")
    expect(getToolTraces()[0].error).toBe("Boom!")

    await expect(invokeRegisteredTool("missing_tool", {})).rejects.toThrow(
      'WebMCP tool "missing_tool" is not registered.',
    )
    expect(getWebMcpSnapshot().traces[0].toolName).toBe("missing_tool")
  })
})
