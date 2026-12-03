import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Redacted from "effect/Redacted"

import { type EmailSubmission } from "../../../framework/foundation/mod.ts"
import {
  makeSmtpInvoiceEvaluationTransport,
  SmtpInvoiceEvaluationConfiguration,
} from "../../../framework/modules/integrations/mod.ts"

process.once(
  "message",
  (input: { port: number; certificate: string; submission: EmailSubmission }) => {
    const program = Effect.gen(function* () {
      const transport = yield* makeSmtpInvoiceEvaluationTransport.pipe(
        Effect.provideService(SmtpInvoiceEvaluationConfiguration, {
          host: "127.0.0.1",
          port: input.port,
          user: "test",
          password: Redacted.make("test-only"),
          timeoutMs: 5000,
          ca: input.certificate,
        }),
      )

      return yield* transport.send(input.submission)
    })

    Effect.runCallback(program, {
      onExit: (exit) => {
        if (process.send === undefined) return

        if (Exit.isFailure(exit)) {
          process.send({ status: "failed" }, () => process.exit(1))

          return
        }

        process.send({ status: exit.value.status }, () => {
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0)
        })
      },
    })
  },
)
