import type { JSX } from "@solidjs/web"
import { omit } from "solid-js"
import { cn } from "../internal/classes.ts"

export interface BadgeProps extends JSX.HTMLAttributes<HTMLSpanElement> {
  readonly tone?: "neutral" | "success" | "warning" | "danger" | "info"
}

// Status is carried by the label text; tone adds a second channel (tint + dot), never the only one.
const styles = {
  base: cn(
    "inline-flex items-center gap-1.5 min-h-5 px-2 rounded-full border type-status whitespace-nowrap align-middle badge-dot forced-colors:border-system-canvastext",
  ),
  neutral: cn("text-status-neutral-fg bg-status-neutral-bg border-status-neutral-border"),
  success: cn("text-status-success-fg bg-status-success-bg border-status-success-border"),
  warning: cn("text-status-warning-fg bg-status-warning-bg border-status-warning-border"),
  danger: cn("text-status-danger-fg bg-status-danger-bg border-status-danger-border"),
  info: cn("text-status-info-fg bg-status-info-bg border-status-info-border"),
}

export function Badge(props: BadgeProps) {
  return (
    <span
      {...omit(props, "tone", "class", "children")}
      class={[styles.base, styles[props.tone ?? "neutral"], props.class]}
    >
      {props.children}
    </span>
  )
}
