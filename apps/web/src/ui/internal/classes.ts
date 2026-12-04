import { createCn } from "cn/config"
import { createTV } from "tailwind-variants/lite"

// tumaata's own scale names (ui/theme/tailwind.css). Without them `text-md` would read as a color
// and drop the `text-muted` beside it.
const mergeConfig = {
  extend: {
    theme: {
      text: ["xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "wordmark"],
      "font-weight": ["regular", "medium", "semibold", "bold"],
      leading: ["none", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl"],
      tracking: ["display", "heading", "normal", "label", "wordmark"],
      radius: ["xs", "item", "control", "menu", "surface", "overlay", "panel", "full"],
      ease: ["linear", "standard", "out", "inOut", "drawer"],
      font: ["body", "heading", "mono"],
    },
  },
}

/** Joins class names, a later conflicting utility replacing an earlier one. */
export const cn = createCn(mergeConfig)

/**
 * Component variants, merged by `cn`. The lite build of tailwind-variants has no merge engine of
 * its own, which would be a second copy of the same rules in the bundle.
 */
export const tv = createTV({ twMerge: cn })
