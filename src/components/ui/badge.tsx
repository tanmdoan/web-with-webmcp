import type { ComponentProps } from "react"
import {
  mergeProps,
  renderElement,
  type RenderProp,
} from "@ui-sdk/react/primitive"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2.5 py-0.5 text-[11px] font-bold tracking-[0.06em] whitespace-nowrap transition-[color,background-color,border-color] duration-120 ease-standard focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground [a]:hover:bg-primary-hover",
        soft: "bg-primary-container text-on-primary-container [a]:hover:bg-secondary-container",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/90",
        volt: "bg-accent-volt text-on-accent-volt uppercase",
        magenta: "bg-accent-magenta text-on-accent-magenta uppercase",
        published: "bg-success-container text-on-success-container uppercase",
        warning: "bg-warning-container text-on-warning-container uppercase",
        destructive:
          "bg-error-container text-on-error-container uppercase focus-visible:ring-destructive/20",
        outline:
          "border-border bg-background text-foreground [a]:hover:bg-surface-subtle",
        ghost: "hover:bg-surface-subtle hover:text-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: ComponentProps<"span"> & { render?: RenderProp } & VariantProps<
    typeof badgeVariants
  >) {
  return renderElement(
    "span",
    mergeProps(
      { "data-slot": "badge", "data-variant": variant },
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render
  )
}

export { Badge, badgeVariants }
