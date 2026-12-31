import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import {
  createAgent,
  registerTools,
  type AgentAction,
} from "@ui-sdk/react/agent"

import {
  clearToolTraces,
  ensureModelContext,
  invokeRegisteredTool,
  registerSchedulingTools,
  useWebMcpState,
  type ModelContextClient,
  type RegisteredWebMcpTool,
  type ToolInvocationTrace,
  type WebMcpMode,
} from "@/lib/webmcp"
import { scheduleStore, type ScheduleStore } from "@/store/scheduleStore"

export type UiSdkAgent = ReturnType<typeof createAgent>

export type AgentAllowGuard = (
  step: AgentAction,
  context: { signal: AbortSignal },
) => boolean | Promise<boolean>

export interface DefaultAgentGuardOptions {
  /** Optional custom confirmation handler for destructive/consequential UI actions. */
  onConfirmAction?: (
    step: AgentAction,
    context: { signal: AbortSignal },
  ) => boolean | Promise<boolean>
  /**
   * When no custom `onConfirmAction` is provided, falls back to `window.confirm`
   * in interactive browsers (defaults to true). Returns false if unavailable.
   */
  useBrowserConfirm?: boolean
}

const DESTRUCTIVE_ACTION_PATTERN =
  /\b(delete|remove|reset|clear\s+all|publish|destroy|wipe)\b/i

/**
 * Determines whether a UI SDK agent step is consequential or destructive
 * (either explicitly marked via `data-agent-confirm` or pressing a destructive button).
 */
export function isDestructiveAgentStep(step: AgentAction): boolean {
  if (step.confirm) {
    return true
  }
  if (step.action === "press") {
    const labelText = step.label ?? ""
    const firstArg = typeof step.args[0] === "string" ? step.args[0] : ""
    if (
      DESTRUCTIVE_ACTION_PATTERN.test(labelText) ||
      DESTRUCTIVE_ACTION_PATTERN.test(firstArg)
    ) {
      return true
    }
  }
  return false
}

/**
 * Creates a safe `allow` guard for `@ui-sdk/react/agent` `createAgent` & `registerTools`.
 * Non-destructive interactions (navigation, filtering, reading, editing fields) are allowed
 * automatically; destructive or `data-agent-confirm` steps require explicit approval.
 */
export function createDefaultAgentAllowGuard(
  options: DefaultAgentGuardOptions = {},
): AgentAllowGuard {
  const { onConfirmAction, useBrowserConfirm = true } = options

  return async (step, context) => {
    if (context.signal.aborted) {
      return false
    }

    if (!isDestructiveAgentStep(step)) {
      return true
    }

    if (onConfirmAction) {
      return await onConfirmAction(step, context)
    }

    if (
      useBrowserConfirm &&
      typeof window !== "undefined" &&
      typeof window.confirm === "function"
    ) {
      const target =
        step.confirm ??
        (typeof step.args[0] === "string"
          ? `${step.action} "${step.args[0]}"`
          : `${step.action} on ${step.label ?? step.component}`)
      try {
        return window.confirm(`Allow AI agent to perform: ${target}?`)
      } catch {
        // Non-interactive environments (e.g. jsdom) safely deny by default
        return false
      }
    }

    return false
  }
}

export interface WebMcpContextValue {
  agent: UiSdkAgent | null
  store: ScheduleStore
  mode: WebMcpMode
  nativeAvailable: boolean
  tools: readonly RegisteredWebMcpTool[]
  traces: readonly ToolInvocationTrace[]
  isInspectorOpen: boolean
  setInspectorOpen: (open: boolean) => void
  toggleInspector: () => void
  clearTraces: () => void
  invokeTool: (
    name: string,
    input?: Record<string, unknown>,
    client?: ModelContextClient,
  ) => Promise<unknown>
}

const WebMcpContext = createContext<WebMcpContextValue | null>(null)

export interface WebMcpProviderProps {
  children: ReactNode
  /** Schedule store instance to bind domain WebMCP tools to (defaults to singleton `scheduleStore`). */
  store?: ScheduleStore
  /** Override the `@ui-sdk/react/agent` `allow` policy completely. */
  allowAgentAction?: AgentAllowGuard
  /** Custom confirmation handler invoked by the default guard for destructive steps. */
  onConfirmAction?: DefaultAgentGuardOptions["onConfirmAction"]
  /** Maximum number of tool invocation traces retained in the ring buffer (default 100). */
  maxTraces?: number
  /** Disable registering the Vercel UI SDK agent tools (`snapshot`, `query`, `act`). */
  enableUiSdkAgent?: boolean
  /** Disable registering domain scheduling tools. */
  enableDomainTools?: boolean
  /** Controlled or initial open state for the Dev Inspector drawer. */
  defaultInspectorOpen?: boolean
}

/**
 * React provider that bootstraps `document.modelContext` / `navigator.modelContext`,
 * initializes Vercel UI SDK's `createAgent()` + `registerTools(agent, { allow })`,
 * registers all 14 Zod-validated domain scheduling tools, and cleanly unregisters
 * everything on unmount.
 */
export function WebMcpProvider({
  children,
  store = scheduleStore,
  allowAgentAction,
  onConfirmAction,
  maxTraces,
  enableUiSdkAgent = true,
  enableDomainTools = true,
  defaultInspectorOpen = false,
}: WebMcpProviderProps) {
  const snapshot = useWebMcpState()
  const [isInspectorOpen, setInspectorOpen] = useState(
    defaultInspectorOpen,
  )

  const guardRef = useRef<AgentAllowGuard>(
    allowAgentAction ?? createDefaultAgentAllowGuard({ onConfirmAction }),
  )

  useEffect(() => {
    guardRef.current =
      allowAgentAction ?? createDefaultAgentAllowGuard({ onConfirmAction })
  }, [allowAgentAction, onConfirmAction])

  const stableAllow = useCallback<AgentAllowGuard>(
    (step, context) => guardRef.current(step, context),
    [],
  )

  // Initialize agent synchronously on client so it observes UI SDK components as they mount
  const [agent] = useState<UiSdkAgent | null>(() => {
    if (!enableUiSdkAgent || typeof document === "undefined") {
      return null
    }
    return createAgent({ allow: stableAllow })
  })

  useEffect(() => {
    ensureModelContext({ maxTraces })

    const cleanups: Array<() => void> = []

    if (enableUiSdkAgent && agent) {
      const unregisterAgentTools = registerTools(agent, { allow: stableAllow })
      cleanups.push(unregisterAgentTools)
    }

    if (enableDomainTools) {
      const unregisterDomainTools = registerSchedulingTools({ store })
      cleanups.push(unregisterDomainTools)
    }

    return () => {
      for (const cleanup of cleanups) {
        cleanup()
      }
    }
  }, [agent, enableUiSdkAgent, enableDomainTools, maxTraces, stableAllow, store])

  const toggleInspector = useCallback(() => {
    setInspectorOpen((prev) => !prev)
  }, [])

  const contextValue = useMemo<WebMcpContextValue>(
    () => ({
      agent,
      store,
      mode: snapshot.mode,
      nativeAvailable: snapshot.nativeAvailable,
      tools: snapshot.tools,
      traces: snapshot.traces,
      isInspectorOpen,
      setInspectorOpen,
      toggleInspector,
      clearTraces: clearToolTraces,
      invokeTool: invokeRegisteredTool,
    }),
    [agent, store, snapshot, isInspectorOpen, toggleInspector],
  )

  return (
    <WebMcpContext.Provider value={contextValue}>
      {children}
    </WebMcpContext.Provider>
  )
}

/**
 * Access the active WebMCP context inside `<WebMcpProvider>`.
 */
export function useWebMcp(): WebMcpContextValue {
  const ctx = useContext(WebMcpContext)
  if (!ctx) {
    throw new Error("useWebMcp must be used within a <WebMcpProvider>.")
  }
  return ctx
}

/**
 * Safe variant of `useWebMcp` that returns `null` when rendered outside `<WebMcpProvider>`.
 */
export function useOptionalWebMcp(): WebMcpContextValue | null {
  return useContext(WebMcpContext)
}
