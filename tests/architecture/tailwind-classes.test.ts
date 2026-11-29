import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"

import { analyzeClasses, loadUtilities } from "../../tooling/tailwind-classes.ts"

const inUi = "apps/web/src/ui/primitives/example.tsx"
const inFeature = "apps/web/src/features/identity/example.tsx"

describe("tailwind class lint", () => {
  it.live("rejects unknown and arbitrary classes in the UI library", () =>
    Effect.gen(function* () {
      const isUtility = yield* Effect.promise(loadUtilities)
      const check = (source: string) => analyzeClasses({ path: inUi, source }, isUtility)

      for (const name of ["bg-canvass", "bg-red-500", "p-[13px]", "bg-[#000]", "duration-(--x)"]) {
        assert.lengthOf(check(`const a = <div class="flex ${name}" />`), 1, name)
        assert.lengthOf(check(`const a = cn("flex", flag && "${name}")`), 1, name)
        assert.lengthOf(check(`const a = tv({ variants: { on: { true: "${name}" } } })`), 1, name)
        assert.lengthOf(
          check(`const a = tv({ compoundVariants: [{ on: true, class: "${name}" }] })`),
          1,
          name,
        )
      }

      assert.deepStrictEqual(
        check(`const a = tv({
          base: "group flex bg-canvas text-muted",
          variants: { kind: { primary: "rounded-control duration-press z-modal" } },
          defaultVariants: { kind: "primary" },
        })
        const b = cn(props.kind === "primary" && "md:flex", styles["not-a-class"])
        const c = <input class={[control({ kind: "input" }), styles.wide]} />`),
        [],
      )
    }),
  )

  it.live("rejects utility classes outside the UI library", () =>
    Effect.gen(function* () {
      const isUtility = yield* Effect.promise(loadUtilities)
      const check = (source: string) => analyzeClasses({ path: inFeature, source }, isUtility)

      for (const source of [
        'const a = <div class="flex" />',
        'const a = <div class={wide ? "p-4" : undefined} />',
        'const a = <div class="p-[13px]" />',
        'node.className = "bg-canvas"',
        'const a = cn("flex")',
      ]) {
        assert.lengthOf(check(source), 1, source)
      }

      assert.deepStrictEqual(check("const a = <div class={layout.stack} />"), [])
      assert.deepStrictEqual(check('const a = <div class="table-scroll" />'), [])
    }),
  )
})
