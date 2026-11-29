import { tv } from "../internal/classes.ts"

const recipe = tv({
  base: "surface min-w-0 bg-content border border-frame rounded-surface shadow-none",
  variants: {
    tone: {
      default: "",
      subtle: "surface-subtle bg-contentSubtle border-boundary",
      flush: "surface-flush overflow-hidden",
    },
  },
  defaultVariants: { tone: "default" },
})

export const surface = (variants?: { readonly tone?: "default" | "subtle" | "flush" }): string =>
  recipe(variants)
