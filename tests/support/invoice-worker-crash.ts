import { fork } from "node:child_process"
import { fileURLToPath } from "node:url"

import * as Effect from "effect/Effect"

export const runInvoiceWorkerChild = (input: {
  databaseUrl: string
  tenantId: string
  principal: { userAccountId: string; sessionId: string }
  partyId: string
  contactId: string
  port: number
  certificate: string
  mode: "crash" | "recover"
}) =>
  Effect.scoped(
    Effect.gen(function* () {
      const child = yield* Effect.acquireRelease(
        Effect.sync(() =>
          fork(
            fileURLToPath(new URL("./fixtures/invoice-worker-crash-child.ts", import.meta.url)),
            [],
            {
              execArgv: ["--import", "tsx"],
              serialization: "advanced",
              stdio: ["ignore", "ignore", "ignore", "ipc"],
              windowsHide: true,
              env: {
                PATH: process.env["PATH"] ?? "",
                SystemRoot: process.env["SystemRoot"] ?? "",
                TEMP: process.env["TEMP"] ?? "",
                TMP: process.env["TMP"] ?? "",
              },
            },
          ),
        ),
        (process) =>
          Effect.sync(() => {
            process.kill("SIGKILL")
          }),
      )

      const message = Promise.withResolvers<string>()
      const stopped = Promise.withResolvers<number | null>()
      const timeout = setTimeout(() => message.resolve("timeout"), 30_000)
      child.once("message", (value: { status?: string }) => {
        clearTimeout(timeout)
        message.resolve(value.status ?? "invalid")
      })
      child.once("error", () => message.resolve("error"))
      child.once("close", (code) => {
        clearTimeout(timeout)
        message.resolve("closed")
        stopped.resolve(code)
      })
      child.send(input, (error) => {
        if (error !== null) message.resolve("error")
      })

      const status = yield* Effect.promise(() => message.promise)

      if (input.mode === "crash" || status !== "reconciling") child.kill("SIGKILL")

      const exitCode = yield* Effect.promise(() => stopped.promise).pipe(
        Effect.timeout("10 seconds"),
      )

      return { status, exitCode }
    }),
  )
