import { assert, it } from "@effect/vitest"
import { readFileSync } from "node:fs"
import { motionDuration, motionEasing, semanticMotion } from "../../apps/web/src/ui/motion/index.ts"

// Caps, not curve shapes (ADR-0158): the easings are theme values.
it("never runs interface motion past 320ms, and leaves quicker than it arrives", () => {
  for (const duration of Object.values(motionDuration)) assert.isTrue(duration <= 320)

  // Leaving is quicker than arriving.
  assert.isTrue(semanticMotion.exit.duration < semanticMotion.enter.duration)
})

it("keeps the theme CSS motion tokens equal to the runtime tokens", () => {
  const read = (file: string, pattern: RegExp) =>
    Object.fromEntries(
      [...readFileSync(`apps/web/src/ui/theme/${file}`, "utf8").matchAll(pattern)].map((match) => [
        match[1],
        match[2],
      ]),
    )

  assert.deepEqual(
    read("tokens.css", /--rt-duration-(\w+):\s*([^;]+);/g),
    Object.fromEntries(Object.entries(motionDuration).map(([name, value]) => [name, `${value}ms`])),
  )

  const { linear: _linear, ...easings } = read("tailwind.css", /--ease-(\w+):\s*([^;]+);/g)

  assert.deepEqual(
    easings,
    Object.fromEntries(
      Object.entries(motionEasing).map(([name, points]) => [
        name,
        `cubic-bezier(${points.join(", ")})`,
      ]),
    ),
  )
})
