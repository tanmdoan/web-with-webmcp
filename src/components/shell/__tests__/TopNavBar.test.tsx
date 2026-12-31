import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { TopNavBar, type TopNavBarProps } from "@/components/shell"
import { SEED_LOCATIONS } from "@/lib/schedule/seed"

function createProps(overrides: Partial<TopNavBarProps> = {}): TopNavBarProps {
  return {
    locations: SEED_LOCATIONS,
    locationId: "loc-downtown",
    onLocationChange: vi.fn(),
    weekStart: "2026-12-28",
    onNavigateWeek: vi.fn(),
    canUndo: true,
    undoLabel: "Moved Barista shift to Maya Chen (2026-12-29)",
    onUndo: vi.fn(),
    canRedo: false,
    redoLabel: null,
    onRedo: vi.fn(),
    unpublishedCount: 4,
    onPublish: vi.fn(),
    ...overrides,
  }
}

describe("TopNavBar", () => {
  it("renders Roast & Hearth brand mark, active location, formatted week range, and Volt Lime draft pill", () => {
    const props = createProps({
      actionsSlot: <button type="button">Bulk Actions</button>,
    })

    render(<TopNavBar {...props} />)

    expect(screen.getByText("Roast & Hearth")).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Select location" })).toHaveTextContent(
      "Downtown Roastery",
    )
    expect(screen.getByTestId("week-range-label")).toHaveTextContent(
      "Dec 28, 2026 – Jan 3, 2027",
    )
    expect(screen.getByRole("button", { name: "Bulk Actions" })).toBeInTheDocument()

    const draftPill = screen.getByTestId("publish-draft-count")
    expect(draftPill).toHaveTextContent("4")
    expect(draftPill).toHaveAttribute("data-variant", "volt")
  })

  it("hides the Volt Lime draft pill when unpublishedCount is 0", () => {
    render(<TopNavBar {...createProps({ unpublishedCount: 0 })} />)

    expect(screen.queryByTestId("publish-draft-count")).not.toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Publish schedule" }),
    ).toBeInTheDocument()
  })

  it("handles Previous, Next, and Today navigation buttons", () => {
    const onNavigateWeek = vi.fn()
    render(<TopNavBar {...createProps({ onNavigateWeek })} />)

    fireEvent.click(screen.getByRole("button", { name: "Previous week" }))
    fireEvent.click(screen.getByRole("button", { name: "Next week" }))
    fireEvent.click(screen.getByRole("button", { name: "Today" }))

    expect(onNavigateWeek).toHaveBeenNthCalledWith(1, "prev")
    expect(onNavigateWeek).toHaveBeenNthCalledWith(2, "next")
    expect(onNavigateWeek).toHaveBeenNthCalledWith(3, "today")
  })

  it("supports '[', ']', and 't' keyboard shortcuts outside inputs", () => {
    const onNavigateWeek = vi.fn()
    render(<TopNavBar {...createProps({ onNavigateWeek })} />)

    fireEvent.keyDown(window, { key: "[" })
    fireEvent.keyDown(window, { key: "]" })
    fireEvent.keyDown(window, { key: "t" })
    fireEvent.keyDown(window, { key: "T" })

    expect(onNavigateWeek).toHaveBeenNthCalledWith(1, "prev")
    expect(onNavigateWeek).toHaveBeenNthCalledWith(2, "next")
    expect(onNavigateWeek).toHaveBeenNthCalledWith(3, "today")
    expect(onNavigateWeek).toHaveBeenNthCalledWith(4, "today")
  })

  it("ignores keyboard shortcuts when focus is in an input, textarea, select, contenteditable, or with modifier keys", () => {
    const onNavigateWeek = vi.fn()
    render(
      <div>
        <TopNavBar {...createProps({ onNavigateWeek })} />
        <input aria-label="Test input" />
        <textarea aria-label="Test textarea" />
        <select aria-label="Test select">
          <option value="a">A</option>
        </select>
        <div data-testid="editable" contentEditable suppressContentEditableWarning />
      </div>,
    )

    fireEvent.keyDown(screen.getByLabelText("Test input"), { key: "[" })
    fireEvent.keyDown(screen.getByLabelText("Test textarea"), { key: "]" })
    fireEvent.keyDown(screen.getByLabelText("Test select"), { key: "t" })
    fireEvent.keyDown(screen.getByTestId("editable"), { key: "t" })

    fireEvent.keyDown(window, { key: "[", metaKey: true })
    fireEvent.keyDown(window, { key: "]", ctrlKey: true })
    fireEvent.keyDown(window, { key: "t", altKey: true })

    expect(onNavigateWeek).not.toHaveBeenCalled()
  })

  it("disables global keyboard shortcuts when enableKeyboardShortcuts is false", () => {
    const onNavigateWeek = vi.fn()
    render(
      <TopNavBar
        {...createProps({ onNavigateWeek, enableKeyboardShortcuts: false })}
      />,
    )

    fireEvent.keyDown(window, { key: "[" })
    fireEvent.keyDown(window, { key: "]" })
    fireEvent.keyDown(window, { key: "t" })

    expect(onNavigateWeek).not.toHaveBeenCalled()
  })

  it("wires Undo/Redo buttons with action-label tooltips and disabled state", () => {
    const onUndo = vi.fn()
    const onRedo = vi.fn()
    render(
      <TopNavBar
        {...createProps({
          canUndo: true,
          undoLabel: "Deleted Kitchen shift (2026-12-30)",
          onUndo,
          canRedo: true,
          redoLabel: "Created Barista shift for Devon Brooks",
          onRedo,
        })}
      />,
    )

    const undoButton = screen.getByRole("button", {
      name: "Undo: Deleted Kitchen shift (2026-12-30)",
    })
    const redoButton = screen.getByRole("button", {
      name: "Redo: Created Barista shift for Devon Brooks",
    })

    expect(undoButton).toBeEnabled()
    expect(undoButton).toHaveAttribute(
      "title",
      "Undo: Deleted Kitchen shift (2026-12-30)",
    )
    expect(redoButton).toBeEnabled()
    expect(redoButton).toHaveAttribute(
      "title",
      "Redo: Created Barista shift for Devon Brooks",
    )

    fireEvent.click(undoButton)
    fireEvent.click(redoButton)

    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(onRedo).toHaveBeenCalledTimes(1)
  })

  it("disables Undo/Redo buttons when history stacks are empty", () => {
    const onUndo = vi.fn()
    const onRedo = vi.fn()
    render(
      <TopNavBar
        {...createProps({
          canUndo: false,
          undoLabel: null,
          onUndo,
          canRedo: false,
          redoLabel: null,
          onRedo,
        })}
      />,
    )

    const undoButton = screen.getByRole("button", { name: "Nothing to undo" })
    const redoButton = screen.getByRole("button", { name: "Nothing to redo" })

    expect(undoButton).toHaveAttribute("aria-disabled", "true")
    expect(redoButton).toHaveAttribute("aria-disabled", "true")

    fireEvent.click(undoButton)
    fireEvent.click(redoButton)
    expect(onUndo).not.toHaveBeenCalled()
    expect(onRedo).not.toHaveBeenCalled()
  })

  it("triggers onPublish when Publish CTA is clicked", () => {
    const onPublish = vi.fn()
    render(<TopNavBar {...createProps({ onPublish, unpublishedCount: 2 })} />)

    fireEvent.click(
      screen.getByRole("button", { name: "Publish 2 unpublished shifts" }),
    )
    expect(onPublish).toHaveBeenCalledTimes(1)
  })

  it("switches locations via the Location switcher", async () => {
    const onLocationChange = vi.fn()
    render(<TopNavBar {...createProps({ onLocationChange })} />)

    const trigger = screen.getByRole("combobox", { name: "Select location" })
    fireEvent.click(trigger)

    const riversideOption = await screen.findByText("Riverside Cafe")
    fireEvent.click(riversideOption)

    expect(onLocationChange).toHaveBeenCalledWith("loc-riverside")
  })
})
