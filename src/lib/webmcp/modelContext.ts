import { useSyncExternalStore } from "react"

export type WebMcpMode = "native" | "polyfill" | "unavailable"
export type WebMcpToolSource = "ui-sdk" | "domain" | "external"

export interface ModelContextToolAnnotations {
  readOnlyHint?: boolean
  destructiveHint?: boolean
  idempotentHint?: boolean
  openWorldHint?: boolean
  untrustedContentHint?: boolean
  consequentialHint?: boolean
}

export interface ModelContextClient {
  signal?: AbortSignal
  requestUserInteraction?: <T>(
    callback: () => Promise<T> | T,
  ) => Promise<T>
}

export interface ModelContextTool {
  name: string
  description: string
  inputSchema?: Record<string, unknown>
  annotations?: ModelContextToolAnnotations
  execute: (
    input: Record<string, unknown>,
    client?: ModelContextClient,
  ) => Promise<unknown> | unknown
}

export interface ModelContextRegisterOptions {
  signal?: AbortSignal
}

export interface ModelContext {
  registerTool: (
    tool: ModelContextTool,
    options?: ModelContextRegisterOptions,
  ) => Promise<void>
  unregisterTool?: (name: string) => Promise<void> | void
  provideContext?: (options: {
    tools?: ModelContextTool[]
  }) => Promise<void> | void
  clearContext?: () => Promise<void> | void
  listTools?: () => RegisteredWebMcpTool[]
  callTool?: (
    name: string,
    input?: Record<string, unknown>,
    client?: ModelContextClient,
  ) => Promise<unknown>
}

declare global {
  interface Document {
    modelContext?: ModelContext
  }

  interface Navigator {
    modelContext?: ModelContext
  }
}

export interface RegisteredWebMcpTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: ModelContextToolAnnotations
  source: WebMcpToolSource
  registeredAt: number
}

export interface ToolInvocationTrace {
  id: string
  timestamp: number
  toolName: string
  source: WebMcpToolSource
  args: unknown
  status: "success" | "error"
  result?: unknown
  error?: string
  durationMs: number
}

export interface WebMcpSnapshot {
  mode: WebMcpMode
  nativeAvailable: boolean
  tools: readonly RegisteredWebMcpTool[]
  traces: readonly ToolInvocationTrace[]
}

export interface EnsureModelContextOptions {
  maxTraces?: number
}

export interface RegisterBridgeToolOptions extends ModelContextRegisterOptions {
  source?: WebMcpToolSource
}

interface InternalToolRecord {
  info: RegisteredWebMcpTool
  rawTool: ModelContextTool
  wrappedExecute: (
    input: Record<string, unknown>,
    client?: ModelContextClient,
  ) => Promise<unknown>
  token: symbol
}

const POLYFILL_MARKER = Symbol.for("web-with-webmcp.modelContext.polyfill")
const BRIDGE_MARKER = Symbol.for("web-with-webmcp.modelContext.bridge")
const UI_SDK_TOOL_NAMES = new Set(["act", "query", "snapshot"])
const DEFAULT_MAX_TRACES = 100

interface TaggedModelContext extends ModelContext {
  [POLYFILL_MARKER]?: boolean
  [BRIDGE_MARKER]?: boolean
}

let activeMode: WebMcpMode = "unavailable"
let nativeDelegate: ModelContext | null = null
let activeBridge: TaggedModelContext | null = null
let maxTracesLimit = DEFAULT_MAX_TRACES
let traceCounter = 0

const registeredTools = new Map<string, InternalToolRecord>()
let traceBuffer: ToolInvocationTrace[] = []
const listeners = new Set<() => void>()

const SERVER_SNAPSHOT: WebMcpSnapshot = Object.freeze({
  mode: "unavailable",
  nativeAvailable: false,
  tools: Object.freeze([]),
  traces: Object.freeze([]),
})

let cachedSnapshot: WebMcpSnapshot = SERVER_SNAPSHOT

function rebuildSnapshot(): void {
  const tools = [...registeredTools.values()]
    .map((record) => record.info)
    .sort((a, b) => {
      if (a.source !== b.source) {
        const rank: Record<WebMcpToolSource, number> = {
          domain: 0,
          "ui-sdk": 1,
          external: 2,
        }
        return rank[a.source] - rank[b.source]
      }
      return a.name.localeCompare(b.name)
    })

  cachedSnapshot = Object.freeze({
    mode: activeMode,
    nativeAvailable: activeMode === "native",
    tools: Object.freeze(tools),
    traces: Object.freeze([...traceBuffer]),
  })
}

function emitChange(): void {
  rebuildSnapshot()
  for (const listener of listeners) {
    listener()
  }
}

function inferToolSource(
  name: string,
  explicitSource?: WebMcpToolSource,
): WebMcpToolSource {
  if (explicitSource) return explicitSource
  if (UI_SDK_TOOL_NAMES.has(name)) return "ui-sdk"
  return "external"
}

function nowMs(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now()
  }
  return Date.now()
}

function cloneForTrace(value: unknown): unknown {
  if (value === undefined) return undefined
  try {
    return JSON.parse(JSON.stringify(value)) as unknown
  } catch {
    return String(value)
  }
}

function extractResultError(result: unknown): string | undefined {
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    return undefined
  }
  const record = result as Record<string, unknown>
  if (record.ok === false) {
    if (typeof record.error === "string") return record.error
    if (
      typeof record.error === "object" &&
      record.error !== null &&
      "message" in record.error &&
      typeof (record.error as { message?: unknown }).message === "string"
    ) {
      return (record.error as { message: string }).message
    }
    return "Tool returned ok: false"
  }
  if (typeof record.error === "string" && record.error.length > 0) {
    return record.error
  }
  return undefined
}

function recordTrace(entry: Omit<ToolInvocationTrace, "id">): void {
  traceCounter += 1
  const fullEntry: ToolInvocationTrace = {
    id: `trace-${Date.now().toString(36)}-${traceCounter}`,
    ...entry,
  }
  traceBuffer = [fullEntry, ...traceBuffer].slice(0, maxTracesLimit)
  emitChange()
}

function createAbortError(): Error {
  if (typeof DOMException !== "undefined") {
    return new DOMException("Tool registration aborted.", "AbortError")
  }
  const err = new Error("Tool registration aborted.")
  err.name = "AbortError"
  return err
}

function isTaggedContext(
  ctx: ModelContext | undefined,
): ctx is TaggedModelContext {
  if (!ctx || typeof ctx !== "object") return false
  const tagged = ctx as TaggedModelContext
  return Boolean(tagged[POLYFILL_MARKER] || tagged[BRIDGE_MARKER])
}

function isValidModelContext(ctx: unknown): ctx is ModelContext {
  return (
    typeof ctx === "object" &&
    ctx !== null &&
    typeof (ctx as ModelContext).registerTool === "function"
  )
}

function tryAssignProperty<T extends object>(
  target: T,
  key: "modelContext",
  value: ModelContext | undefined,
): boolean {
  try {
    Object.defineProperty(target, key, {
      value,
      configurable: true,
      writable: true,
      enumerable: true,
    })
    return true
  } catch {
    try {
      ;(target as Record<string, unknown>)[key] = value
      return true
    } catch {
      return false
    }
  }
}

async function internalRegisterTool(
  tool: ModelContextTool,
  options?: RegisterBridgeToolOptions,
): Promise<void> {
  if (options?.signal?.aborted) {
    throw createAbortError()
  }

  const source = inferToolSource(tool.name, options?.source)
  const token = Symbol(tool.name)

  const wrappedExecute = async (
    rawInput: Record<string, unknown>,
    client?: ModelContextClient,
  ): Promise<unknown> => {
    const started = nowMs()
    const input = rawInput ?? {}
    const effectiveClient: ModelContextClient = {
      ...client,
      requestUserInteraction:
        client?.requestUserInteraction ??
        (async <T>(cb: () => Promise<T> | T): Promise<T> => await cb()),
    }

    try {
      const result = await tool.execute(input, effectiveClient)
      const durationMs = Math.round((nowMs() - started) * 100) / 100
      const softError = extractResultError(result)
      recordTrace({
        timestamp: Date.now(),
        toolName: tool.name,
        source,
        args: cloneForTrace(input),
        status: softError ? "error" : "success",
        result: cloneForTrace(result),
        ...(softError ? { error: softError } : {}),
        durationMs,
      })
      return result
    } catch (thrown) {
      const durationMs = Math.round((nowMs() - started) * 100) / 100
      const message =
        thrown instanceof Error ? thrown.message : String(thrown)
      recordTrace({
        timestamp: Date.now(),
        toolName: tool.name,
        source,
        args: cloneForTrace(input),
        status: "error",
        error: message,
        durationMs,
      })
      throw thrown
    }
  }

  const info: RegisteredWebMcpTool = {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema ?? { type: "object", properties: {} },
    ...(tool.annotations ? { annotations: tool.annotations } : {}),
    source,
    registeredAt: Date.now(),
  }

  const record: InternalToolRecord = {
    info,
    rawTool: tool,
    wrappedExecute,
    token,
  }

  registeredTools.set(tool.name, record)
  emitChange()

  const forwardedTool: ModelContextTool = {
    ...tool,
    inputSchema: info.inputSchema,
    execute: wrappedExecute,
  }

  const registerOptions = options?.signal
    ? { signal: options.signal }
    : undefined

  if (options?.signal) {
    const onAbort = () => {
      const current = registeredTools.get(tool.name)
      if (current?.token === token) {
        registeredTools.delete(tool.name)
        emitChange()
      }
    }
    options.signal.addEventListener("abort", onAbort, { once: true })
  }

  if (nativeDelegate) {
    try {
      await nativeDelegate.registerTool(forwardedTool, registerOptions)
    } catch (error) {
      const current = registeredTools.get(tool.name)
      if (current?.token === token) {
        registeredTools.delete(tool.name)
        emitChange()
      }
      throw error
    }
  }
}

async function internalUnregisterTool(name: string): Promise<void> {
  const existed = registeredTools.delete(name)
  if (existed) {
    emitChange()
  }
  if (nativeDelegate && typeof nativeDelegate.unregisterTool === "function") {
    await nativeDelegate.unregisterTool(name)
  }
}

async function internalProvideContext(options: {
  tools?: ModelContextTool[]
}): Promise<void> {
  await internalClearContext()
  const nextTools = options.tools ?? []
  for (const tool of nextTools) {
    await internalRegisterTool(tool)
  }
}

async function internalClearContext(): Promise<void> {
  const hadTools = registeredTools.size > 0
  registeredTools.clear()
  if (hadTools) {
    emitChange()
  }
  if (nativeDelegate && typeof nativeDelegate.clearContext === "function") {
    await nativeDelegate.clearContext()
  }
}

function createBridgeContext(isPolyfill: boolean): TaggedModelContext {
  const bridge: TaggedModelContext = {
    registerTool: (tool, options) => internalRegisterTool(tool, options),
    unregisterTool: (name) => internalUnregisterTool(name),
    provideContext: (options) => internalProvideContext(options),
    clearContext: () => internalClearContext(),
    listTools: () => getRegisteredTools(),
    callTool: (name, input, client) => invokeRegisteredTool(name, input, client),
  }

  Object.defineProperty(bridge, BRIDGE_MARKER, {
    value: true,
    enumerable: false,
    configurable: true,
  })
  if (isPolyfill) {
    Object.defineProperty(bridge, POLYFILL_MARKER, {
      value: true,
      enumerable: false,
      configurable: true,
    })
  }

  return bridge
}

/**
 * Bootstraps WebMCP support by feature-detecting native `document.modelContext`
 * or `navigator.modelContext`, delegating cleanly when native support exists,
 * and installing a lightweight spec-compliant polyfill on both when absent.
 */
export function ensureModelContext(
  options: EnsureModelContextOptions = {},
): {
  mode: WebMcpMode
  modelContext: ModelContext | null
  nativeAvailable: boolean
} {
  if (typeof options.maxTraces === "number" && options.maxTraces > 0) {
    maxTracesLimit = Math.floor(options.maxTraces)
    if (traceBuffer.length > maxTracesLimit) {
      traceBuffer = traceBuffer.slice(0, maxTracesLimit)
    }
  }

  const doc = typeof document !== "undefined" ? document : undefined
  const nav = typeof navigator !== "undefined" ? navigator : undefined

  if (!doc && !nav) {
    activeMode = "unavailable"
    nativeDelegate = null
    activeBridge = null
    rebuildSnapshot()
    return { mode: "unavailable", modelContext: null, nativeAvailable: false }
  }

  const docCtx = doc?.modelContext
  const navCtx = nav?.modelContext

  // Check for a newly installed native context (not our own bridge/polyfill)
  const detectedNative =
    isValidModelContext(docCtx) && !isTaggedContext(docCtx)
      ? docCtx
      : isValidModelContext(navCtx) && !isTaggedContext(navCtx)
        ? navCtx
        : null

  if (detectedNative) {
    nativeDelegate = detectedNative
    activeMode = "native"
    activeBridge = createBridgeContext(false)

    if (doc) {
      tryAssignProperty(doc, "modelContext", activeBridge)
    }
    if (nav) {
      tryAssignProperty(nav, "modelContext", activeBridge)
    }

    emitChange()
    return {
      mode: activeMode,
      modelContext: activeBridge,
      nativeAvailable: true,
    }
  }

  // Already initialized in native or polyfill mode
  if (activeBridge && (docCtx === activeBridge || navCtx === activeBridge)) {
    if (doc && !doc.modelContext) {
      tryAssignProperty(doc, "modelContext", activeBridge)
    }
    if (nav && !nav.modelContext) {
      tryAssignProperty(nav, "modelContext", activeBridge)
    }
    return {
      mode: activeMode,
      modelContext: activeBridge,
      nativeAvailable: activeMode === "native",
    }
  }

  // No native WebMCP found: install spec-compliant polyfill on document & navigator
  nativeDelegate = null
  activeMode = "polyfill"
  activeBridge = createBridgeContext(true)

  if (doc) {
    tryAssignProperty(doc, "modelContext", activeBridge)
  }
  if (nav) {
    tryAssignProperty(nav, "modelContext", activeBridge)
  }

  emitChange()
  return {
    mode: activeMode,
    modelContext: activeBridge,
    nativeAvailable: false,
  }
}

/**
 * Registers a tool through the WebMCP bridge with explicit source tagging
 * (`"domain"`, `"ui-sdk"`, or `"external"`). Ensures modelContext is ready first.
 */
export function registerBridgeTool(
  tool: ModelContextTool,
  options?: RegisterBridgeToolOptions,
): Promise<void> {
  ensureModelContext()
  return internalRegisterTool(tool, options)
}

/**
 * Invokes any currently registered WebMCP tool by name (domain or UI SDK)
 * and records its invocation trace in the ring buffer.
 */
export async function invokeRegisteredTool(
  name: string,
  input: Record<string, unknown> = {},
  client?: ModelContextClient,
): Promise<unknown> {
  const record = registeredTools.get(name)
  if (!record) {
    const errorMessage = `WebMCP tool "${name}" is not registered.`
    recordTrace({
      timestamp: Date.now(),
      toolName: name,
      source: "external",
      args: cloneForTrace(input),
      status: "error",
      error: errorMessage,
      durationMs: 0,
    })
    throw new Error(errorMessage)
  }
  return record.wrappedExecute(input, client)
}

export function getRegisteredTools(): RegisteredWebMcpTool[] {
  return [...cachedSnapshot.tools]
}

export function getToolTraces(): ToolInvocationTrace[] {
  return [...cachedSnapshot.traces]
}

export function clearToolTraces(): void {
  if (traceBuffer.length === 0) return
  traceBuffer = []
  emitChange()
}

export function getWebMcpSnapshot(): WebMcpSnapshot {
  return cachedSnapshot
}

export function subscribeWebMcp(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * SSR-safe React hook subscribing to live WebMCP status, registered tools,
 * and the invocation trace ring buffer.
 */
export function useWebMcpState(): WebMcpSnapshot {
  return useSyncExternalStore(
    subscribeWebMcp,
    getWebMcpSnapshot,
    () => SERVER_SNAPSHOT,
  )
}

/**
 * Resets internal bridge state and optionally clears `document.modelContext`
 * and `navigator.modelContext` (intended for deterministic Vitest suites).
 */
export function resetModelContextBridge(options?: {
  clearGlobals?: boolean
}): void {
  registeredTools.clear()
  traceBuffer = []
  nativeDelegate = null
  activeBridge = null
  activeMode = "unavailable"
  maxTracesLimit = DEFAULT_MAX_TRACES
  traceCounter = 0

  if (options?.clearGlobals ?? true) {
    if (typeof document !== "undefined") {
      tryAssignProperty(document, "modelContext", undefined)
      try {
        delete document.modelContext
      } catch {
        // Ignore non-configurable environments
      }
    }
    if (typeof navigator !== "undefined") {
      tryAssignProperty(navigator, "modelContext", undefined)
      try {
        delete navigator.modelContext
      } catch {
        // Ignore non-configurable environments
      }
    }
  }

  emitChange()
}
