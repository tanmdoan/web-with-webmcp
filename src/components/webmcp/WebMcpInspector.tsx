import { useCallback, useEffect, useMemo, useState } from "react"
import {
  ArrowDown01Icon,
  ArrowRight01Icon,
  CommandLineIcon,
  Copy01Icon,
  CpuIcon,
  Delete02Icon,
  PlayIcon,
  Pulse01Icon,
  Search01Icon,
  SparklesIcon,
  Tick02Icon,
  Wrench01Icon,
} from "@hugeicons/core-free-icons"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Icon } from "@/components/ui/icon"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  clearToolTraces,
  createSchedulingTools,
  invokeRegisteredTool,
  useWebMcpState,
  type RegisteredWebMcpTool,
  type ToolInvocationTrace,
  type WebMcpToolSource,
} from "@/lib/webmcp"
import { cn } from "@/lib/utils"
import { scheduleStore, type ScheduleStore } from "@/store/scheduleStore"

import { useOptionalWebMcp } from "./WebMcpProvider"

export type InspectorTab = "tools" | "runner" | "traces"

export interface WebMcpInspectorProps {
  /** Controlled open state (optional — uses WebMcpProvider or internal state by default). */
  open?: boolean
  /** Controlled open-change handler. */
  onOpenChange?: (open: boolean) => void
  /** Initial active tab inside the slide-over drawer. */
  defaultTab?: InspectorTab
  /** Schedule store used to generate live example payloads in the Runner tab. */
  store?: ScheduleStore
  /** Enable the global Cmd/Ctrl+Shift+M shortcut (defaults to true). */
  enableShortcut?: boolean
  /** Show the floating bottom-right toggle pill (defaults to true). */
  showFloatingTrigger?: boolean
  className?: string
}

interface RunOutcome {
  toolName: string
  status: "success" | "error"
  durationMs: number
  output: unknown
  errorMessage?: string
  ranAt: number
}

function formatTraceTime(timestamp: number): string {
  const date = new Date(timestamp)
  const hh = String(date.getHours()).padStart(2, "0")
  const mm = String(date.getMinutes()).padStart(2, "0")
  const ss = String(date.getSeconds()).padStart(2, "0")
  const ms = String(date.getMilliseconds()).padStart(3, "0")
  return `${hh}:${mm}:${ss}.${ms}`
}

function formatDuration(durationMs: number): string {
  if (durationMs < 1) {
    return `${durationMs.toFixed(2)}ms`
  }
  return `${Math.round(durationMs * 10) / 10}ms`
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function buildDefaultArgsForTool(
  toolName: string,
  store: ScheduleStore,
): Record<string, unknown> {
  if (toolName === "snapshot") return {}
  if (toolName === "query") return { text: "Publish" }
  if (toolName === "act") {
    return {
      steps: [{ ref: "Today", action: "press" }],
    }
  }

  const domainTools = createSchedulingTools(store)
  const match = domainTools.find((t) => t.name === toolName)
  if (match) {
    return match.sampleInput()
  }
  return {}
}

function SourceBadge({ source }: { source: WebMcpToolSource }) {
  if (source === "domain") {
    return <Badge variant="soft">Domain</Badge>
  }
  if (source === "ui-sdk") {
    return <Badge variant="secondary">UI SDK</Badge>
  }
  return <Badge variant="outline">External</Badge>
}

export function WebMcpInspector({
  open: controlledOpen,
  onOpenChange,
  defaultTab = "tools",
  store: propStore,
  enableShortcut = true,
  showFloatingTrigger = true,
  className,
}: WebMcpInspectorProps) {
  const providerCtx = useOptionalWebMcp()
  const snapshot = useWebMcpState()
  const activeStore = propStore ?? providerCtx?.store ?? scheduleStore

  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const isOpen =
    controlledOpen !== undefined
      ? controlledOpen
      : providerCtx !== null
        ? providerCtx.isInspectorOpen
        : uncontrolledOpen

  const setOpen = useCallback(
    (next: boolean) => {
      if (onOpenChange) {
        onOpenChange(next)
      }
      if (controlledOpen === undefined) {
        if (providerCtx) {
          providerCtx.setInspectorOpen(next)
        } else {
          setUncontrolledOpen(next)
        }
      }
    },
    [controlledOpen, onOpenChange, providerCtx],
  )

  const toggleOpen = useCallback(() => {
    setOpen(!isOpen)
  }, [isOpen, setOpen])

  // Global Cmd/Ctrl+Shift+M keyboard shortcut
  useEffect(() => {
    if (!enableShortcut) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "m"
      ) {
        event.preventDefault()
        toggleOpen()
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [enableShortcut, toggleOpen])

  const [activeTab, setActiveTab] = useState<InspectorTab>(defaultTab)
  const [searchQuery, setSearchQuery] = useState("")
  const [sourceFilter, setSourceFilter] = useState<
    "all" | "domain" | "ui-sdk"
  >("all")
  const [expandedSchemas, setExpandedSchemas] = useState<
    Record<string, boolean>
  >({})
  const [expandedTraces, setExpandedTraces] = useState<
    Record<string, boolean>
  >({})

  // Runner tab state
  const [selectedToolName, setSelectedToolName] = useState<string>("")
  const [argsJson, setArgsJson] = useState<string>("{}")
  const [jsonParseError, setJsonParseError] = useState<string | null>(
    null,
  )
  const [isRunning, setIsRunning] = useState(false)
  const [runOutcome, setRunOutcome] = useState<RunOutcome | null>(null)
  const [copiedOutput, setCopiedOutput] = useState(false)

  // Keep selectedToolName synchronized with available tools
  useEffect(() => {
    if (snapshot.tools.length === 0) return
    const exists = snapshot.tools.some((t) => t.name === selectedToolName)
    if (!exists) {
      const initial = snapshot.tools[0]
      setSelectedToolName(initial.name)
      setArgsJson(
        safeStringify(buildDefaultArgsForTool(initial.name, activeStore)),
      )
      setJsonParseError(null)
    }
  }, [snapshot.tools, selectedToolName, activeStore])

  const domainCount = snapshot.tools.filter((t) => t.source === "domain").length
  const uiSdkCount = snapshot.tools.filter((t) => t.source === "ui-sdk").length

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return snapshot.tools.filter((tool) => {
      if (sourceFilter !== "all" && tool.source !== sourceFilter) {
        return false
      }
      if (!q) return true
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q)
      )
    })
  }, [snapshot.tools, searchQuery, sourceFilter])

  const selectedTool: RegisteredWebMcpTool | undefined = useMemo(
    () => snapshot.tools.find((t) => t.name === selectedToolName),
    [snapshot.tools, selectedToolName],
  )

  const handleSelectTool = (toolName: string) => {
    setSelectedToolName(toolName)
    setArgsJson(safeStringify(buildDefaultArgsForTool(toolName, activeStore)))
    setJsonParseError(null)
    setRunOutcome(null)
  }

  const handleOpenInRunner = (toolName: string) => {
    handleSelectTool(toolName)
    setActiveTab("runner")
  }

  const handleArgsChange = (value: string) => {
    setArgsJson(value)
    const trimmed = value.trim()
    if (!trimmed) {
      setJsonParseError(null)
      return
    }
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        setJsonParseError("Tool arguments must be a JSON object.")
      } else {
        setJsonParseError(null)
      }
    } catch (err) {
      setJsonParseError(
        err instanceof Error ? err.message : "Invalid JSON syntax.",
      )
    }
  }

  const handleFormatJson = () => {
    try {
      const parsed: unknown = JSON.parse(argsJson.trim() || "{}")
      setArgsJson(JSON.stringify(parsed, null, 2))
      setJsonParseError(null)
    } catch (err) {
      setJsonParseError(
        err instanceof Error ? err.message : "Invalid JSON syntax.",
      )
    }
  }

  const handleLoadExample = () => {
    if (!selectedToolName) return
    setArgsJson(
      safeStringify(buildDefaultArgsForTool(selectedToolName, activeStore)),
    )
    setJsonParseError(null)
  }

  const handleRunTool = async () => {
    if (!selectedToolName) return

    let parsedArgs: Record<string, unknown> = {}
    const trimmed = argsJson.trim()
    if (trimmed) {
      try {
        const parsed: unknown = JSON.parse(trimmed)
        if (
          typeof parsed !== "object" ||
          parsed === null ||
          Array.isArray(parsed)
        ) {
          setJsonParseError("Tool arguments must be a JSON object.")
          return
        }
        parsedArgs = parsed as Record<string, unknown>
        setJsonParseError(null)
      } catch (err) {
        setJsonParseError(
          err instanceof Error ? err.message : "Invalid JSON syntax.",
        )
        return
      }
    }

    setIsRunning(true)
    const started = performance.now()
    try {
      const invoke = providerCtx?.invokeTool ?? invokeRegisteredTool
      const result = await invoke(selectedToolName, parsedArgs)
      const durationMs = Math.round((performance.now() - started) * 100) / 100
      const isSoftError =
        typeof result === "object" &&
        result !== null &&
        !Array.isArray(result) &&
        (result as Record<string, unknown>).ok === false

      setRunOutcome({
        toolName: selectedToolName,
        status: isSoftError ? "error" : "success",
        durationMs,
        output: result,
        ranAt: Date.now(),
      })
    } catch (err) {
      const durationMs = Math.round((performance.now() - started) * 100) / 100
      const message = err instanceof Error ? err.message : String(err)
      setRunOutcome({
        toolName: selectedToolName,
        status: "error",
        durationMs,
        output: { ok: false, error: message },
        errorMessage: message,
        ranAt: Date.now(),
      })
    } finally {
      setIsRunning(false)
    }
  }

  const handleCopyOutput = async () => {
    if (!runOutcome) return
    try {
      await navigator.clipboard?.writeText(safeStringify(runOutcome.output))
      setCopiedOutput(true)
      window.setTimeout(() => setCopiedOutput(false), 1500)
    } catch {
      // Clipboard API may be unavailable in non-secure test contexts
    }
  }

  const toggleSchema = (name: string) => {
    setExpandedSchemas((prev) => ({ ...prev, [name]: !prev[name] }))
  }

  const toggleTrace = (id: string) => {
    setExpandedTraces((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const statusBadge =
    snapshot.mode === "native" ? (
      <Badge variant="published" data-testid="webmcp-status-badge">
        Native WebMCP
      </Badge>
    ) : snapshot.mode === "polyfill" ? (
      <Badge variant="volt" data-testid="webmcp-status-badge">
        Polyfill Active
      </Badge>
    ) : (
      <Badge variant="warning" data-testid="webmcp-status-badge">
        Unavailable
      </Badge>
    )

  return (
    <>
      {showFloatingTrigger && (
        <button
          type="button"
          onClick={toggleOpen}
          aria-label={`Toggle WebMCP Dev Inspector (${snapshot.tools.length} tools)`}
          aria-expanded={isOpen}
          data-testid="webmcp-inspector-trigger"
          className={cn(
            "fixed right-5 bottom-5 z-40 inline-flex cursor-pointer items-center gap-2 rounded-full border border-foreground/15 bg-secondary px-3.5 py-2 text-xs font-semibold text-secondary-foreground shadow-drag transition-[transform,background-color,box-shadow] duration-150 ease-standard hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
            className,
          )}
        >
          <Icon icon={CpuIcon} className="size-3.5 shrink-0 text-accent-volt" />
          <span>WebMCP</span>
          <span
            data-testid="webmcp-tool-count"
            className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-volt px-1.5 font-mono text-[11px] font-bold text-on-accent-volt tabular-nums"
          >
            {snapshot.tools.length}
          </span>
          <kbd className="hidden rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white/80 sm:inline">
            ⌘⇧M
          </kbd>
        </button>
      )}

      <Sheet open={isOpen} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="flex h-full w-full flex-col gap-0 border-l border-border bg-background p-0 sm:max-w-[540px]"
          data-testid="webmcp-inspector-drawer"
        >
          {/* Header */}
          <SheetHeader className="border-b border-border bg-surface-subtle px-5 py-4 pr-12">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex size-7 items-center justify-center rounded-lg bg-primary-container text-on-primary-container">
                <Icon icon={CpuIcon} className="size-4" />
              </div>
              <SheetTitle className="text-title-sm font-bold text-foreground">
                WebMCP Dev Inspector
              </SheetTitle>
              {statusBadge}
            </div>
            <SheetDescription className="mt-1 flex flex-wrap items-center gap-2 text-caption text-on-surface-muted">
              <span className="font-mono text-[11px]">
                document.modelContext
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px] tabular-nums">
                {snapshot.tools.length} tools ({domainCount} domain ·{" "}
                {uiSdkCount} UI SDK)
              </span>
            </SheetDescription>
          </SheetHeader>

          {/* Segmented Tab Bar */}
          <div className="border-b border-border bg-background px-5 py-3">
            <div
              role="tablist"
              aria-label="WebMCP Inspector views"
              className="grid grid-cols-3 gap-1 rounded-lg bg-surface-warm-strong p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "tools"}
                onClick={() => setActiveTab("tools")}
                className={cn(
                  "inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-semibold transition-colors",
                  activeTab === "tools"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-on-surface-muted hover:text-foreground",
                )}
              >
                <Icon icon={Wrench01Icon} className="size-3.5 shrink-0" />
                <span>Tools</span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">
                  ({snapshot.tools.length})
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "runner"}
                onClick={() => setActiveTab("runner")}
                className={cn(
                  "inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-semibold transition-colors",
                  activeTab === "runner"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-on-surface-muted hover:text-foreground",
                )}
              >
                <Icon icon={CommandLineIcon} className="size-3.5 shrink-0" />
                <span>Run Tool</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "traces"}
                onClick={() => setActiveTab("traces")}
                className={cn(
                  "inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-semibold transition-colors",
                  activeTab === "traces"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-on-surface-muted hover:text-foreground",
                )}
              >
                <Icon icon={Pulse01Icon} className="size-3.5 shrink-0" />
                <span>Trace Log</span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">
                  ({snapshot.traces.length})
                </span>
              </button>
            </div>
          </div>

          {/* Body Content */}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {activeTab === "tools" && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <Icon
                      icon={Search01Icon}
                      className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-on-surface-muted"
                    />
                    <Input
                      aria-label="Filter registered tools"
                      placeholder="Filter tools by name or description..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: "all", label: "All" },
                        { id: "domain", label: "Domain" },
                        { id: "ui-sdk", label: "UI SDK" },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setSourceFilter(option.id)}
                        className={cn(
                          "cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                          sourceFilter === option.id
                            ? "border-primary bg-primary-container text-on-primary-container"
                            : "border-border bg-background text-on-surface-muted hover:bg-surface-subtle hover:text-foreground",
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredTools.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border bg-surface-subtle p-6 text-center text-caption text-on-surface-muted">
                    No registered WebMCP tools match your filter.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {filteredTools.map((tool) => {
                      const isExpanded = Boolean(expandedSchemas[tool.name])
                      return (
                        <div
                          key={tool.name}
                          data-testid={`webmcp-tool-card-${tool.name}`}
                          className="rounded-lg border border-border bg-background p-3 transition-colors hover:border-primary/40"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <code className="font-mono text-xs font-semibold text-foreground">
                                  {tool.name}
                                </code>
                                <SourceBadge source={tool.source} />
                                {tool.annotations?.readOnlyHint && (
                                  <Badge variant="outline">Read-only</Badge>
                                )}
                                {tool.annotations?.destructiveHint && (
                                  <Badge variant="warning">Consequential</Badge>
                                )}
                              </div>
                              <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-on-surface-muted">
                                {tool.description}
                              </p>
                            </div>
                            <Button
                              variant="soft"
                              size="xs"
                              onClick={() => handleOpenInRunner(tool.name)}
                              aria-label={`Test ${tool.name}`}
                            >
                              <Icon icon={PlayIcon} className="size-3" />
                              Test
                            </Button>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between border-t border-rule-soft pt-2">
                            <button
                              type="button"
                              onClick={() => toggleSchema(tool.name)}
                              aria-expanded={isExpanded}
                              className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-on-primary-container hover:text-primary"
                            >
                              {isExpanded ? (
                                <Icon
                                  icon={ArrowDown01Icon}
                                  className="size-3.5"
                                />
                              ) : (
                                <Icon
                                  icon={ArrowRight01Icon}
                                  className="size-3.5"
                                />
                              )}
                              <span>JSON Schema</span>
                            </button>
                            <span className="font-mono text-[10px] text-on-surface-muted">
                              {Object.keys(
                                (tool.inputSchema.properties as
                                  | Record<string, unknown>
                                  | undefined) ?? {},
                              ).length}{" "}
                              params
                            </span>
                          </div>

                          {isExpanded && (
                            <pre
                              data-testid={`webmcp-schema-${tool.name}`}
                              className="mt-2 max-h-56 overflow-auto rounded-md border border-border bg-surface-warm p-2.5 font-mono text-[11px] leading-relaxed text-foreground"
                            >
                              {safeStringify(tool.inputSchema)}
                            </pre>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === "runner" && (
              <div className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="webmcp-runner-tool-select"
                    className="text-label-caps text-on-surface-muted"
                  >
                    Tool
                  </label>
                  <select
                    id="webmcp-runner-tool-select"
                    aria-label="Select tool to execute"
                    value={selectedToolName}
                    onChange={(e) => handleSelectTool(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 font-mono text-xs font-medium text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    {snapshot.tools.map((tool) => (
                      <option key={tool.name} value={tool.name}>
                        {tool.name} [{tool.source}]
                      </option>
                    ))}
                  </select>
                  {selectedTool && (
                    <p className="text-xs leading-relaxed text-on-surface-muted">
                      {selectedTool.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="webmcp-runner-args"
                      className="text-label-caps text-on-surface-muted"
                    >
                      Arguments (JSON)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="xs"
                        type="button"
                        onClick={handleLoadExample}
                      >
                        <Icon icon={SparklesIcon} className="size-3" />
                        Example
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        type="button"
                        onClick={handleFormatJson}
                      >
                        Format
                      </Button>
                    </div>
                  </div>
                  <textarea
                    id="webmcp-runner-args"
                    aria-label="Tool arguments JSON"
                    rows={7}
                    spellCheck={false}
                    value={argsJson}
                    onChange={(e) => handleArgsChange(e.target.value)}
                    className={cn(
                      "w-full rounded-md border bg-surface-subtle p-3 font-mono text-xs leading-relaxed text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40",
                      jsonParseError ? "border-destructive" : "border-input",
                    )}
                  />
                  {jsonParseError && (
                    <p
                      role="alert"
                      className="rounded-md bg-error-container px-2.5 py-1.5 text-xs font-medium text-on-error-container"
                    >
                      {jsonParseError}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="default"
                    className="flex-1"
                    disabled={
                      !selectedToolName || Boolean(jsonParseError) || isRunning
                    }
                    onClick={() => void handleRunTool()}
                    data-testid="webmcp-run-tool-button"
                  >
                    <Icon icon={PlayIcon} className="size-3.5" />
                    {isRunning ? "Executing..." : "Run Tool"}
                  </Button>
                </div>

                {runOutcome && (
                  <div
                    data-testid="webmcp-runner-result"
                    className="flex flex-col gap-2 rounded-lg border border-border bg-surface-subtle p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            runOutcome.status === "success"
                              ? "published"
                              : "destructive"
                          }
                        >
                          {runOutcome.status === "success"
                            ? "Success"
                            : "Error"}
                        </Badge>
                        <span className="font-mono text-xs text-on-surface-muted tabular-nums">
                          {formatDuration(runOutcome.durationMs)}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => void handleCopyOutput()}
                      >
                        {copiedOutput ? (
                          <>
                            <Icon icon={Tick02Icon} className="size-3" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Icon icon={Copy01Icon} className="size-3" />
                            Copy
                          </>
                        )}
                      </Button>
                    </div>
                    <pre className="max-h-72 overflow-auto rounded-md border border-border bg-background p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
                      {safeStringify(runOutcome.output)}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {activeTab === "traces" && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-caption text-on-surface-muted">
                    Live ring buffer ({snapshot.traces.length} recorded)
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={snapshot.traces.length === 0}
                    onClick={() => {
                      const clear = providerCtx?.clearTraces ?? clearToolTraces
                      clear()
                    }}
                  >
                    <Icon icon={Delete02Icon} className="size-3" />
                    Clear Log
                  </Button>
                </div>

                {snapshot.traces.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border bg-surface-subtle p-6 text-center text-caption text-on-surface-muted">
                    No tool invocations recorded yet. Execute a tool in the Run
                    Tool tab or via an AI browser agent to inspect live traces.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {snapshot.traces.map((trace: ToolInvocationTrace) => {
                      const isExpanded = Boolean(expandedTraces[trace.id])
                      return (
                        <div
                          key={trace.id}
                          data-testid={`webmcp-trace-${trace.toolName}`}
                          className="rounded-lg border border-border bg-background p-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => toggleTrace(trace.id)}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {isExpanded ? (
                                <Icon
                                  icon={ArrowDown01Icon}
                                  className="size-3.5 shrink-0 text-on-surface-muted"
                                />
                              ) : (
                                <Icon
                                  icon={ArrowRight01Icon}
                                  className="size-3.5 shrink-0 text-on-surface-muted"
                                />
                              )}
                              <Badge
                                variant={
                                  trace.status === "success"
                                    ? "published"
                                    : "destructive"
                                }
                              >
                                {trace.status === "success" ? "OK" : "ERR"}
                              </Badge>
                              <code className="truncate font-mono text-xs font-semibold text-foreground">
                                {trace.toolName}
                              </code>
                            </div>
                            <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-on-surface-muted tabular-nums">
                              <span>{formatDuration(trace.durationMs)}</span>
                              <span>{formatTraceTime(trace.timestamp)}</span>
                            </div>
                          </button>

                          {trace.error && !isExpanded && (
                            <p className="mt-1.5 truncate pl-5 text-xs text-on-error-container">
                              {trace.error}
                            </p>
                          )}

                          {isExpanded && (
                            <div className="mt-2.5 flex flex-col gap-2 border-t border-rule-soft pt-2.5">
                              <div>
                                <div className="mb-1 text-label-caps text-on-surface-muted">
                                  Args
                                </div>
                                <pre className="max-h-36 overflow-auto rounded-md border border-border bg-surface-warm p-2 font-mono text-[11px] text-foreground">
                                  {safeStringify(trace.args)}
                                </pre>
                              </div>
                              <Separator />
                              <div>
                                <div className="mb-1 text-label-caps text-on-surface-muted">
                                  {trace.status === "success"
                                    ? "Result"
                                    : "Error / Response"}
                                </div>
                                <pre className="max-h-48 overflow-auto rounded-md border border-border bg-surface-subtle p-2 font-mono text-[11px] text-foreground">
                                  {safeStringify(
                                    trace.result ?? { error: trace.error },
                                  )}
                                </pre>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
