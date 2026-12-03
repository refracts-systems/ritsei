import { assert, it } from "@effect/vitest"
import { cn, tv } from "./classes.ts"

const cases = [
  // A later background token replaces an earlier one.
  ["bg-canvas bg-content", "bg-content"],
  // A text size and a text color are different things, and both stay.
  ["text-muted text-md", "text-muted text-md"],
  ["text-md text-lg", "text-lg"],
  ["rounded-control rounded-surface", "rounded-surface"],
  ["font-body font-mono", "font-mono"],
  ["font-medium font-semibold", "font-semibold"],
] as const

it("merges tumaata tokens the same way through cn and through tailwind-variants", () => {
  for (const [input, expected] of cases) {
    const [first = "", ...rest] = input.split(" ")
    const variant = tv({ base: first, variants: { next: { true: rest.join(" ") } } })

    assert.strictEqual(cn(input), expected, `cn: ${input}`)
    assert.strictEqual(variant({ next: true }), expected, `tv: ${input}`)
  }
})
