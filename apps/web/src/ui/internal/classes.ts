import { createCn } from "cn/config"
import { createTV } from "tailwind-variants/config"

// RITSEI's own scale names (ui/theme/tailwind.css). Both mergers get the same list, or one would
// read `text-md` as a color and drop the `text-muted` beside it.
const mergeConfig = {
  extend: {
    theme: {
      text: ["xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl"],
      "font-weight": ["regular", "medium", "semibold"],
      leading: ["none", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl"],
      tracking: ["display", "heading", "normal", "label"],
      radius: ["xs", "item", "control", "menu", "surface", "overlay", "panel", "full"],
      ease: ["linear", "standard", "out", "inOut", "drawer"],
      font: ["body", "heading", "mono"],
    },
  },
}

/** Joins class names, a later conflicting utility replacing an earlier one. */
export const cn = createCn(mergeConfig)

/** Component variants, merging by the same rules as `cn`. */
export const tv = createTV({ twMergeConfig: mergeConfig })
