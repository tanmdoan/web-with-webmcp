import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { z } from "zod"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"
import { ShiftStudioWorkspace } from "@/routes/index"

describe("Wave 0 foundation smoke suite", () => {
  it("merges Tailwind classes cleanly via cn utility", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4")
  })

  it("renders Vercel UI SDK Button and handles clicks", () => {
    const onClick = vi.fn()
    render(
      <Button variant="default" onClick={onClick}>
        Publish Schedule
      </Button>
    )

    const button = screen.getByRole("button", { name: "Publish Schedule" })
    expect(button).toBeInTheDocument()
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it("renders Homebase Badge variants, Input, Checkbox, and Separator", () => {
    render(
      <div>
        <Badge variant="volt">3 Drafts</Badge>
        <Badge variant="published">Published</Badge>
        <Input aria-label="Search staff" placeholder="Search team..." />
        <Checkbox aria-label="Include open shifts" />
        <Separator />
      </div>
    )

    expect(screen.getByText("3 Drafts")).toBeInTheDocument()
    expect(screen.getByText("Published")).toBeInTheDocument()
    expect(screen.getByLabelText("Search staff")).toBeInTheDocument()
    expect(screen.getByLabelText("Include open shifts")).toBeInTheDocument()
    expect(screen.getByRole("separator")).toBeInTheDocument()
  })

  it("renders the assembled Homebase Shift Studio workspace with role filter chips", () => {
    render(<ShiftStudioWorkspace />)

    expect(screen.getByText("Roast & Hearth")).toBeInTheDocument()
    expect(screen.getByTestId("kpi-scheduled-hours")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Barista" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Kitchen" })).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Front Desk" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Manager" })).toBeInTheDocument()
  })

  it("validates runtime schemas with zod", () => {
    const themeCheck = z.object({
      brand: z.literal("Homebase Shift Studio"),
      primaryHex: z.string().regex(/^#[0-9a-f]{6}$/i),
    })

    expect(
      themeCheck.parse({
        brand: "Homebase Shift Studio",
        primaryHex: "#7e3dd4",
      })
    ).toEqual({
      brand: "Homebase Shift Studio",
      primaryHex: "#7e3dd4",
    })
  })
})
