import { fork } from "node:child_process"
import { fileURLToPath } from "node:url"

import { assert, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as Schema from "effect/Schema"

import { DocumentRendererFailure } from "../../../framework/foundation/mod.ts"
import { partial } from "../../../tests/support/partial.ts"
import { IsolatedInvoiceRenderInput } from "./invoice-render-child-protocol.ts"
import { superviseInvoiceRenderChild } from "./invoice-render-isolated.ts"

const blockedChild = () =>
  fork(
    fileURLToPath(
      new URL("../../../tests/support/fixtures/blocked-invoice-renderer.mjs", import.meta.url),
    ),
    [],
    {
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      serialization: "advanced",
      windowsHide: true,
    },
  )

const input = partial<Schema.Schema.Type<typeof IsolatedInvoiceRenderInput>>()({})

it.effect("kills a synchronously blocked renderer before returning its timeout", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const child = yield* Effect.acquireRelease(Effect.sync(blockedChild), (process) =>
        Effect.sync(() => {
          process.kill("SIGKILL")
        }),
      )

      const started = Promise.withResolvers<boolean>()

      child.once("message", () => started.resolve(true))
      child.once("close", () => started.resolve(false))

      const running = yield* superviseInvoiceRenderChild(input, 5000, () => child).pipe(
        Effect.flip,
        Effect.forkChild,
      )

      assert.isTrue(yield* Effect.promise(() => started.promise))
      const result = yield* Fiber.join(running)

      assert.instanceOf(result, DocumentRendererFailure)
      assert.strictEqual(result.operation, "isolated-timeout")
      assert.isTrue(child.exitCode !== null || child.signalCode !== null)
    }),
  ),
)

it.effect("terminates a synchronously blocked renderer when interrupted", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const child = yield* Effect.acquireRelease(Effect.sync(blockedChild), (process) =>
        Effect.sync(() => {
          process.kill("SIGKILL")
        }),
      )

      const started = Promise.withResolvers<boolean>()

      child.once("message", () => started.resolve(true))
      child.once("close", () => started.resolve(false))

      const running = yield* superviseInvoiceRenderChild(input, 30_000, () => child).pipe(
        Effect.forkChild,
      )

      assert.isTrue(yield* Effect.promise(() => started.promise))
      yield* Fiber.interrupt(running)
      assert.isTrue(child.exitCode !== null || child.signalCode !== null)
    }),
  ),
)
