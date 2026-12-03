import { fork } from "node:child_process"
import { fileURLToPath } from "node:url"

import * as Effect from "effect/Effect"

import { type EmailSubmission } from "../../framework/foundation/mod.ts"

/** Runs the real SMTP adapter in a child and kills it after it reports acceptance. */
export const crashInvoiceSmtpSender = (input: {
  port: number
  certificate: string
  submission: EmailSubmission
}) =>
  Effect.scoped(
    Effect.gen(function* () {
      const child = yield* Effect.acquireRelease(
        Effect.sync(() =>
          fork(
            fileURLToPath(new URL("./fixtures/invoice-smtp-crash-child.ts", import.meta.url)),
            [],
            {
              execArgv: ["--import", "tsx"],
              serialization: "advanced",
              stdio: ["ignore", "ignore", "ignore", "ipc"],
              windowsHide: true,
            },
          ),
        ),
        (process) =>
          Effect.sync(() => {
            process.kill("SIGKILL")
          }),
      )

      const accepted = Promise.withResolvers<boolean>()
      const stopped = Promise.withResolvers<void>()
      const timeout = setTimeout(() => accepted.resolve(false), 15_000)

      child.once("message", (message: { status?: string }) => {
        clearTimeout(timeout)
        accepted.resolve(message.status === "accepted")
      })
      child.once("error", () => accepted.resolve(false))
      child.once("close", () => {
        clearTimeout(timeout)
        accepted.resolve(false)
        stopped.resolve()
      })
      child.send(input, (error) => {
        if (error !== null) accepted.resolve(false)
      })

      const result = yield* Effect.promise(() => accepted.promise)
      child.kill("SIGKILL")
      yield* Effect.promise(() => stopped.promise).pipe(Effect.timeout("10 seconds"))

      return result
    }),
  )
