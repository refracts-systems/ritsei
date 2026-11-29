import { cn } from "../internal/classes.ts"
import { phosphorSymbolHref } from "./providers/phosphor.ts"
import type { IconName } from "./registry.ts"
import { defaultIconVariant, type IconSize, type IconTone, type IconVariant } from "./semantics.ts"

// A text size resets the line height, so `leading-none` comes after it.
const sizeStyles: Record<IconSize, string> = {
  xs: cn("inline-block shrink-0 align-middle size-3.5 text-md leading-none"),
  sm: cn("inline-block shrink-0 align-middle size-4 text-lg leading-none"),
  md: cn("inline-block shrink-0 align-middle size-4.5 text-xl leading-none"),
  lg: cn("inline-block shrink-0 align-middle size-5 text-2xl leading-none"),
  xl: cn("inline-block shrink-0 align-middle size-6 text-3xl leading-none"),
  display: cn("inline-block shrink-0 align-middle size-8 text-4xl leading-none"),
}

const toneStyles: Record<IconTone, string> = {
  default: "",
  muted: cn("text-icon-muted"),
  subtle: cn("text-icon-subtle"),
  success: cn("text-icon-success"),
  warning: cn("text-icon-warning"),
  danger: cn("text-icon-danger"),
  info: cn("text-icon-info"),
  disabled: cn("text-icon-disabled"),
  inverse: cn("text-icon-inverse"),
}

export type IconProps = {
  name: IconName
  size?: IconSize
  tone?: IconTone
  variant?: IconVariant
  label?: string
  class?: string
  id?: string
  title?: string
}

export function Icon(props: IconProps) {
  const variant = () => props.variant ?? defaultIconVariant(props.name)
  const size = () => props.size ?? "md"
  const tone = () => props.tone ?? "default"

  const className = () =>
    [sizeStyles[size()], toneStyles[tone()], props.class].filter(Boolean).join(" ")

  return (
    <svg
      id={props.id}
      class={className()}
      fill="currentColor"
      viewBox="0 0 1024 1024"
      role={props.label ? "img" : undefined}
      aria-hidden={props.label ? undefined : "true"}
      aria-label={props.label}
    >
      {props.title && <title>{props.title}</title>}
      <use href={phosphorSymbolHref(props.name, variant())} />
    </svg>
  )
}
