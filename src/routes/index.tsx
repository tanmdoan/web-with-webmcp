import { createFileRoute } from "@tanstack/react-router"
import { CalendarDays, CheckCircle2, Clock, Sparkles } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"

export const Route = createFileRoute("/")({
  component: HomebaseShellPlaceholder,
})

const ROLE_SWATCHES = [
  {
    name: "Barista",
    sampleTime: "06:30–14:30",
    cardClass:
      "bg-role-barista-bg text-role-barista-ink border-role-barista-border border-l-[3px] border-l-role-barista-ink",
  },
  {
    name: "Kitchen",
    sampleTime: "07:00–15:00",
    cardClass:
      "bg-role-kitchen-bg text-role-kitchen-ink border-role-kitchen-border border-l-[3px] border-l-role-kitchen-ink",
  },
  {
    name: "Front Desk",
    sampleTime: "09:00–17:00",
    cardClass:
      "bg-role-frontdesk-bg text-role-frontdesk-ink border-role-frontdesk-border border-l-[3px] border-l-role-frontdesk-ink",
  },
  {
    name: "Manager",
    sampleTime: "08:00–16:30",
    cardClass:
      "bg-role-manager-bg text-role-manager-ink border-role-manager-border border-l-[3px] border-l-role-manager-ink",
  },
] as const

export function HomebaseShellPlaceholder() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Compact top utility bar (56px, Porcelain + Lilac hairline) */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-background px-6">
        <div className="flex items-center gap-3">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <CalendarDays className="size-4" aria-hidden="true" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-title-sm text-foreground">
              Homebase Shift Studio
            </span>
            <Badge variant="soft">Wave 0 Foundation</Badge>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Badge variant="volt">3 Drafts</Badge>
          <Button variant="outline" size="sm">
            Preview Week
          </Button>
          <Button size="sm">Publish Schedule</Button>
        </div>
      </header>

      {/* Secondary lavender band bar (44px) */}
      <div className="flex h-11 items-center justify-between border-b border-border bg-surface-subtle px-6">
        <div className="flex items-center gap-2">
          <span className="text-label-caps text-on-surface-muted">
            Design Token &amp; UI SDK Verification Shell
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="published">
            <CheckCircle2 className="size-3" aria-hidden="true" />
            Published
          </Badge>
          <Badge variant="warning">Overtime &gt;35h</Badge>
          <Badge variant="destructive">Conflict</Badge>
        </div>
      </div>

      {/* Main operational preview container */}
      <main className="mx-auto max-w-[1600px] space-y-6 p-6">
        {/* KPI token preview strip */}
        <section
          aria-label="Design system typography and metric preview"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-lg border border-border bg-background p-4">
            <p className="text-label-caps text-on-surface-muted">
              Scheduled Hours
            </p>
            <p className="text-metric-md mt-1 text-foreground">312.5h</p>
            <p className="text-caption mt-1 text-on-surface-muted">
              JetBrains Mono tabular numerals
            </p>
          </div>

          <div className="rounded-lg border border-border bg-background p-4">
            <p className="text-label-caps text-on-surface-muted">
              Est. Labor Cost
            </p>
            <p className="text-metric-md mt-1 text-foreground">$4,280.00</p>
            <p className="text-caption mt-1 text-on-surface-muted">
              Porcelain canvas + Lilac hairline
            </p>
          </div>

          <div className="rounded-lg border border-border bg-surface-warm p-4">
            <p className="text-label-caps text-on-surface-muted">
              Weekend Shading
            </p>
            <p className="text-metric-md mt-1 text-foreground">4 Open</p>
            <p className="text-caption mt-1 text-on-surface-muted">
              Warm Light Blondie (#f6f6f3)
            </p>
          </div>

          <div className="rounded-lg border border-border bg-surface-warm-strong p-4">
            <p className="text-label-caps text-on-surface-muted">
              Toolbar Well
            </p>
            <p className="text-metric-md mt-1 text-foreground">0 Errors</p>
            <p className="text-caption mt-1 text-on-surface-muted">
              Blondie well (#f2f2ec)
            </p>
          </div>
        </section>

        {/* UI SDK primitives + Homebase role washes */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-xl border border-border bg-background p-5">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-headline-md text-foreground">
                  Vercel UI SDK Primitives
                </h1>
                <p className="text-caption text-on-surface-muted">
                  Plus Jakarta Sans UI typography with Homebase brand actions
                </p>
              </div>
              <Badge variant="magenta">
                <Sparkles className="size-3" aria-hidden="true" />
                UI SDK
              </Badge>
            </div>

            <Separator />

            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="default">Primary Action</Button>
              <Button variant="outline">Secondary Outline</Button>
              <Button variant="soft">Soft Lilac</Button>
              <Button variant="secondary">Obsidian</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="destructive">Delete Shift</Button>
            </div>

            <div className="max-w-sm space-y-1.5">
              <label
                htmlFor="placeholder-search"
                className="text-label-caps block text-on-surface-muted"
              >
                Quick Input Preview
              </label>
              <Input
                id="placeholder-search"
                placeholder="Search team members..."
                readOnly
              />
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-border bg-background p-5">
            <div>
              <h2 className="text-headline-md text-foreground">
                Role Shift Card Tokens
              </h2>
              <p className="text-caption text-on-surface-muted">
                Pastel washes, deep ink contrast, and tabular time ranges
              </p>
            </div>

            <Separator />

            <div className="grid gap-3 sm:grid-cols-2">
              {ROLE_SWATCHES.map((role) => (
                <div
                  key={role.name}
                  className={`rounded-md border p-2.5 ${role.cardClass}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-metric-sm font-semibold">
                      {role.sampleTime}
                    </span>
                    <Clock className="size-3.5 opacity-80" aria-hidden="true" />
                  </div>
                  <p className="text-caption mt-1 font-semibold">{role.name}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
