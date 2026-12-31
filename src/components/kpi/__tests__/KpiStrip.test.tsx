import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  KpiStrip,
  formatKpiCurrency,
  formatKpiHours,
  getBudgetHealthStatus,
} from "@/components/kpi"
import { computeWeekMetrics } from "@/lib/schedule/engine"
import { createSeedData } from "@/lib/schedule/seed"
import type { WeekMetrics } from "@/lib/schedule/types"

function createMetrics(overrides: Partial<WeekMetrics> = {}): WeekMetrics {
  return {
    weekStart: "2026-12-28",
    locationId: "loc-downtown",
    totalScheduledHours: 248.5,
    totalOpenHours: 16,
    totalOvertimeHours: 0,
    estimatedLaborCost: 4280,
    weeklyBudget: 5200,
    budgetVariance: 920,
    budgetUtilizationPct: 82.3,
    assignedShiftCount: 31,
    openShiftCount: 2,
    draftShiftCount: 6,
    publishedShiftCount: 27,
    conflictCount: 0,
    hardConflictCount: 0,
    warningCount: 0,
    byEmployee: {},
    byDay: {},
    ...overrides,
  }
}

describe("KpiStrip formatting helpers", () => {
  it("formats hours deterministically", () => {
    expect(formatKpiHours(0)).toBe("0h")
    expect(formatKpiHours(40)).toBe("40h")
    expect(formatKpiHours(38.5)).toBe("38.5h")
    expect(formatKpiHours(38.75)).toBe("38.75h")
  })

  it("formats currency without redundant .00 on whole dollars", () => {
    expect(formatKpiCurrency(4280)).toBe("$4,280")
    expect(formatKpiCurrency(4280.5)).toBe("$4,280.50")
    expect(formatKpiCurrency(0)).toBe("$0")
  })

  it("classifies budget health thresholds cleanly", () => {
    expect(getBudgetHealthStatus(4200, 5200, 80.8)).toBe("ok")
    expect(getBudgetHealthStatus(4750, 5200, 91.3)).toBe("warning")
    expect(getBudgetHealthStatus(5450, 5200, 104.8)).toBe("over")
  })
})

describe("KpiStrip", () => {
  it("renders all 4 KPI cards with JetBrains Mono tabular figures", () => {
    const metrics = createMetrics()
    render(<KpiStrip metrics={metrics} />)

    expect(screen.getByTestId("kpi-scheduled-hours")).toHaveTextContent("248.5h")
    expect(screen.getByTestId("kpi-scheduled-hours")).toHaveTextContent(
      "31 assigned shifts",
    )

    const laborCard = screen.getByTestId("kpi-labor-cost")
    expect(laborCard).toHaveTextContent("$4,280")
    expect(laborCard).toHaveTextContent("/ $5,200")
    expect(laborCard).toHaveTextContent("82.3%")
    expect(laborCard).toHaveTextContent("$920 remaining")
    expect(laborCard).toHaveAttribute("data-budget-status", "ok")

    const progressBar = screen.getByRole("progressbar", {
      name: "Weekly labor budget utilization",
    })
    expect(progressBar).toHaveAttribute("aria-valuenow", "82")

    expect(screen.getByTestId("kpi-open-shifts")).toHaveTextContent("2")
    expect(screen.getByTestId("kpi-open-shifts")).toHaveTextContent("16h")
    expect(screen.getByTestId("kpi-open-shifts")).toHaveTextContent("Needs cover")

    expect(screen.getByTestId("kpi-conflicts")).toHaveTextContent("0")
    expect(screen.getByTestId("kpi-conflicts")).toHaveTextContent("All clear")
  })

  it("turns budget progress bar amber near budget (>=90%) and red over budget (>100%)", () => {
    const { rerender } = render(
      <KpiStrip
        metrics={createMetrics({
          estimatedLaborCost: 4850,
          weeklyBudget: 5200,
          budgetVariance: 350,
          budgetUtilizationPct: 93.3,
        })}
      />,
    )

    const warningFill = screen.getByTestId("kpi-budget-bar-fill")
    expect(warningFill).toHaveAttribute("data-budget-status", "warning")
    expect(warningFill.className).toContain("bg-warning")

    rerender(
      <KpiStrip
        metrics={createMetrics({
          estimatedLaborCost: 5620,
          weeklyBudget: 5200,
          budgetVariance: -420,
          budgetUtilizationPct: 108.1,
        })}
      />,
    )

    const overFill = screen.getByTestId("kpi-budget-bar-fill")
    expect(overFill).toHaveAttribute("data-budget-status", "over")
    expect(overFill.className).toContain("bg-error")
    expect(overFill).toHaveStyle({ width: "100%" })
    expect(screen.getByTestId("kpi-labor-cost")).toHaveTextContent(
      "Over budget by $420",
    )
  })

  it("invokes clickable callbacks and reflects active filter pressed state", () => {
    const onOpenShiftsClick = vi.fn()
    const onConflictsClick = vi.fn()

    const { rerender } = render(
      <KpiStrip
        metrics={createMetrics({
          openShiftCount: 3,
          conflictCount: 4,
          hardConflictCount: 2,
          warningCount: 2,
          totalOvertimeHours: 3.5,
        })}
        activeStatusFilter="open"
        onOpenShiftsClick={onOpenShiftsClick}
        onConflictsClick={onConflictsClick}
      />,
    )

    const openButton = screen.getByTestId("kpi-open-shifts")
    const conflictsButton = screen.getByTestId("kpi-conflicts")

    expect(openButton).toHaveAttribute("aria-pressed", "true")
    expect(conflictsButton).toHaveAttribute("aria-pressed", "false")
    expect(conflictsButton).toHaveTextContent("2 errors")
    expect(conflictsButton).toHaveTextContent("3.5h OT")

    fireEvent.click(openButton)
    fireEvent.click(conflictsButton)
    expect(onOpenShiftsClick).toHaveBeenCalledTimes(1)
    expect(onConflictsClick).toHaveBeenCalledTimes(1)

    rerender(
      <KpiStrip
        metrics={createMetrics({
          openShiftCount: 0,
          conflictCount: 1,
          hardConflictCount: 0,
          warningCount: 1,
        })}
        activeStatusFilter="conflicts"
        onOpenShiftsClick={onOpenShiftsClick}
        onConflictsClick={onConflictsClick}
      />,
    )

    expect(screen.getByTestId("kpi-open-shifts")).toHaveTextContent("Covered")
    expect(screen.getByTestId("kpi-conflicts")).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(screen.getByTestId("kpi-conflicts")).toHaveTextContent("1 warning")
  })

  it("renders cleanly with live seeded WeekMetrics from the scheduling engine", () => {
    const seed = createSeedData("2026-12-30")
    const metrics = computeWeekMetrics(
      seed.shifts,
      seed.employees,
      seed.locations,
      seed.timeOff,
      seed.currentWeekStart,
      "loc-downtown",
    )

    render(<KpiStrip metrics={metrics} />)

    expect(screen.getByTestId("kpi-scheduled-hours")).toHaveTextContent(
      formatKpiHours(metrics.totalScheduledHours),
    )
    expect(screen.getByTestId("kpi-labor-cost")).toHaveTextContent(
      formatKpiCurrency(metrics.estimatedLaborCost),
    )
  })
})
