import {
  HugeiconsIcon,
  type HugeiconsIconProps,
  type IconSvgElement,
} from "@hugeicons/react"

export type IconData = IconSvgElement

export interface IconProps extends Omit<HugeiconsIconProps, "icon"> {
  /** Hugeicons SVG data element imported from `@hugeicons/core-free-icons`. */
  icon: IconData
}

/**
 * Shared project icon wrapper over `HugeiconsIcon`.
 *
 * - Sizing is controlled via Tailwind `className` (e.g. `size-4`) or parent `[&_svg]` rules,
 *   unless an explicit `size` prop is provided.
 * - Defaults `strokeWidth` to `2` for crisp stroke weight on a 24x24 grid.
 * - Defaults `aria-hidden` to `true` unless the caller sets `aria-hidden` or an accessible label.
 */
function Icon({
  icon,
  strokeWidth = 2,
  "aria-hidden": ariaHidden,
  ...props
}: IconProps) {
  const hasAccessibleLabel =
    props["aria-label"] !== undefined || props["aria-labelledby"] !== undefined
  const resolvedAriaHidden =
    ariaHidden !== undefined
      ? ariaHidden
      : hasAccessibleLabel
        ? undefined
        : true

  return (
    <HugeiconsIcon
      icon={icon}
      strokeWidth={strokeWidth}
      aria-hidden={resolvedAriaHidden}
      {...props}
    />
  )
}

export { Icon }
