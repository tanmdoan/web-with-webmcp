import type { ReactNode } from "react"
import {
  HeadContent,
  Link,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router"

import appCss from "../styles/app.css?url"

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      {
        title: "Homebase Shift Studio — Roast & Hearth Bakery",
      },
      {
        name: "description",
        content:
          "Weekly shift scheduling workspace for Roast & Hearth Bakery with tactile drag-and-drop, live conflict detection, and first-class WebMCP tools.",
      },
      {
        name: "theme-color",
        content: "#7e3dd4",
      },
    ],
    links: [
      {
        rel: "icon",
        type: "image/svg+xml",
        href: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%232e1354'/%3E%3Cpath d='M17.2 6.5c.3 3.2-1.8 5-3.4 6.6-1.4 1.4-2.3 3-2.3 5a5.5 5.5 0 0 0 11 0c0-3.2-1.9-5.6-3.1-7.1-.3 1.3-1.2 2.2-2.2 2.6.8-2.3.9-4.9 0-7.1Z' fill='%23e0ff00'/%3E%3C/svg%3E",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  notFoundComponent: () => (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center gap-3 bg-background px-6 py-16 text-foreground">
      <p className="text-label-caps text-on-surface-muted">404 Not Found</p>
      <h1 className="text-display-lg text-foreground">Page not found</h1>
      <p className="text-body-base text-on-surface-muted">
        The requested route does not exist in Homebase Shift Studio.
      </p>
      <Link
        to="/"
        className="mt-2 inline-flex h-10 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
      >
        Back to Schedule
      </Link>
    </main>
  ),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="bg-background font-sans text-foreground">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased selection:bg-primary-container selection:text-on-primary-container">
        {children}
        <Scripts />
      </body>
    </html>
  )
}
