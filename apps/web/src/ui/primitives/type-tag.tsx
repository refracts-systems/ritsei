import type { JSX } from "@solidjs/web"
import { omit } from "solid-js"
import { cn } from "../internal/classes.ts"

/** The object types the Kontainer language colors. A type is a kind of record, not a module. */
export type ObjectType = "SAL" | "PRC" | "INV" | "FIN" | "HRD"

export interface TypeTagProps extends JSX.HTMLAttributes<HTMLSpanElement> {
  readonly type: ObjectType
}

// The three letters are the label, and the color is a second channel, so the tag never depends on
// color alone.
const styles = {
  base: cn(
    "inline-flex items-center justify-center min-w-10 px-1.5 rounded-item text-onType font-mono font-semibold text-xs leading-xs align-middle whitespace-nowrap forced-colors:border forced-colors:border-system-canvastext",
  ),
  SAL: cn("bg-type-sal"),
  PRC: cn("bg-type-prc"),
  INV: cn("bg-type-inv"),
  FIN: cn("bg-type-fin"),
  HRD: cn("bg-type-hrd"),
}

export function TypeTag(props: TypeTagProps) {
  return (
    <span
      {...omit(props, "type", "class", "children")}
      class={[styles.base, styles[props.type], props.class]}
    >
      {props.type}
    </span>
  )
}
