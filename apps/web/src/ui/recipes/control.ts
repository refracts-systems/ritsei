import { tv } from "../internal/classes.ts"

// Buttons, selects, and text fields. A kind holds every color of its states, so no state of the
// base can show through it.
const recipe = tv({
  base: [
    "inline-flex items-center justify-center gap-2 min-h-11 px-3 rounded-control border",
    "font-body tracking-normal text-md font-regular leading-md whitespace-nowrap shadow-none",
    // Named properties only, so a select keeps its arrow image.
    "transition-control duration-press ease-out motion-reduce:duration-none",
    // A button answers a press at once. Fields do not move.
    "motion-safe:press-control disabled:opacity-50",
    // A soft halo outside a solid edge.
    "focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-focusHalo focus-visible:outline-offset-0",
  ],
  variants: {
    kind: {
      secondary: [
        "px-4 font-medium cursor-pointer border-boundaryControl text-text bg-content",
        "hover:bg-contentHover disabled:hover:bg-content focus-visible:border-focusRing",
        "forced-colors:text-system-buttontext forced-colors:bg-system-buttonface forced-colors:border-system-buttontext",
      ],
      action: [
        "px-4 font-medium cursor-pointer border-action bg-action text-onAction",
        "hover:bg-actionHover hover:border-actionHover",
        "disabled:hover:bg-action disabled:hover:border-action",
        "forced-colors:text-system-buttontext forced-colors:bg-system-buttonface forced-colors:border-system-buttontext",
      ],
      // A command on the ink bar: no fill until hovered, light text.
      bar: [
        "font-medium cursor-pointer border-transparent bg-transparent text-onBarMuted",
        "hover:bg-barField hover:text-onBar disabled:hover:bg-transparent",
        "focus-visible:outline-barAccent focus-visible:border-barAccent",
        "forced-colors:text-system-buttontext",
      ],
      ghost: [
        "font-medium cursor-pointer border-transparent bg-transparent text-muted",
        "hover:bg-contentHover hover:text-text disabled:hover:bg-transparent",
      ],
      danger: [
        "px-4 font-medium cursor-pointer border-danger bg-danger text-onDanger",
        "hover:bg-dangerHover hover:border-dangerHover",
      ],
      input: [
        "justify-start text-start w-full max-w-144 border-boundaryStrong text-text bg-content",
        "hover:bg-content hover:border-muted placeholder:text-muted",
        "aria-invalid:border-danger aria-invalid:hover:border-muted",
        "disabled:cursor-not-allowed select-arrow",
        "forced-colors:text-system-buttontext forced-colors:bg-system-buttonface",
      ],
    },
    size: { md: "", sm: "" },
  },
  // The small size narrows every kind, so it comes after them. No size is shorter (ADR-0146).
  compoundVariants: [{ size: "sm", class: "px-3" }],
  defaultVariants: { size: "md" },
})

export const control = (variants: {
  readonly kind: "secondary" | "action" | "bar" | "ghost" | "danger" | "input"
  readonly size?: "md" | "sm"
}): string => recipe(variants)
