import { assert, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as Redacted from "effect/Redacted"

import { CommunicationTransportFailure, sha256Hex, uuidv7 } from "../../../foundation/mod.ts"
import { makeSmtpTestServer } from "../../../../tests/support/smtp-test-server.ts"
import { makeSmtpInvoiceEvaluationTransport, SmtpInvoiceEvaluationConfiguration } from "../mod.ts"

it.live("submits the reviewed PDF over TLS and treats a lost SMTP response as unknown", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const server = yield* makeSmtpTestServer
      const { port, certificate, commands } = server

      const transport = yield* makeSmtpInvoiceEvaluationTransport.pipe(
        Effect.provideService(SmtpInvoiceEvaluationConfiguration, {
          host: "127.0.0.1",
          port,
          user: "test",
          password: Redacted.make("test-only"),
          timeoutMs: 5000,
          ca: certificate,
        }),
      )

      const communicationId = uuidv7()
      const documentArtifactId = uuidv7()
      const content = new TextEncoder().encode("%PDF-evaluation")

      const submission = {
        attemptId: uuidv7(),
        message: {
          artifactId: uuidv7(),
          communicationId,
          sender: { senderId: "billing", address: "sender@example.test" },
          to: [{ address: "recipient@example.test" }],
          cc: [],
          bcc: [],
          subject: "Invoice",
          html: "<p>Invoice</p>",
          text: "Invoice",
          attachments: [
            {
              documentArtifactId,
              filename: "invoice.pdf",
              mediaType: "application/pdf",
              disposition: "attachment" as const,
            },
          ],
          headers: [{ name: "X-Tumaata-Communication-ID", value: communicationId }],
        },
        attachments: [{ documentArtifactId, content, contentHash: yield* sha256Hex(content) }],
      }

      const receipt = yield* transport.send(submission)
      assert.strictEqual(receipt.status, "accepted")
      assert.strictEqual(receipt.attemptId, submission.attemptId)
      assert.include(commands, "MAIL FROM:<sender@example.test>")
      assert.include(commands, "RCPT TO:<recipient@example.test>")
      assert.include(server.getBody(), Buffer.from(content).toString("base64"))
      assert.include(server.getBody(), `Message-ID: <${submission.attemptId}@example.test>`)
      assert.isNull(receipt.providerMessageId)

      const longestMailbox = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(56)}.test`
      assert.strictEqual(longestMailbox.length, 254)

      const longestReceipt = yield* transport.send({
        ...submission,
        message: { ...submission.message, to: [{ address: longestMailbox }] },
      })

      assert.strictEqual(longestReceipt.status, "accepted")

      const count = commands.length

      const mismatchedMessageId = yield* Effect.flip(
        transport.send({ ...submission, smtpMessageId: `<${uuidv7()}@example.test>` }),
      )

      assert.instanceOf(mismatchedMessageId, CommunicationTransportFailure)
      assert.strictEqual(commands.length, count)

      const tampered = yield* Effect.flip(
        transport.send({
          ...submission,
          attachments: [{ ...submission.attachments[0], content: new Uint8Array([1]) }],
        }),
      )

      assert.instanceOf(tampered, CommunicationTransportFailure)
      assert.strictEqual(commands.length, count)

      const ambiguous = yield* Effect.flip(
        transport.send({
          ...submission,
          message: { ...submission.message, to: [{ address: "name<recipient@example.test>" }] },
        }),
      )

      assert.instanceOf(ambiguous, CommunicationTransportFailure)
      assert.strictEqual(commands.length, count)

      for (const address of [
        `${"a".repeat(65)}@example.test`,
        `user@${"a".repeat(64)}.test`,
        `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(62)}.test`,
      ]) {
        const invalid = yield* Effect.flip(
          transport.send({ ...submission, message: { ...submission.message, to: [{ address }] } }),
        )

        assert.instanceOf(invalid, CommunicationTransportFailure)
        assert.strictEqual(commands.length, count)
      }

      const untrustedTransport = yield* makeSmtpInvoiceEvaluationTransport.pipe(
        Effect.provideService(SmtpInvoiceEvaluationConfiguration, {
          host: "127.0.0.1",
          port,
          user: "test",
          password: Redacted.make("test-only"),
          timeoutMs: 5000,
        }),
      )

      const untrusted = yield* Effect.flip(untrustedTransport.send(submission))

      assert.instanceOf(untrusted, CommunicationTransportFailure)
      assert.strictEqual(untrusted.kind, "unknown")
      assert.strictEqual(commands.length, count)

      server.setMode("lost")
      const lostAttemptId = uuidv7()

      const lost = yield* Effect.flip(transport.send({ ...submission, attemptId: lostAttemptId }))

      assert.instanceOf(lost, CommunicationTransportFailure)
      assert.strictEqual(lost.kind, "unknown")
      assert.isNull(lost.cause)
      assert.include(server.getBody(), `Message-ID: <${lostAttemptId}@example.test>`)

      const stalledServer = yield* makeSmtpTestServer
      stalledServer.setMode("stall")

      const stalledTransport = yield* makeSmtpInvoiceEvaluationTransport.pipe(
        Effect.provideService(SmtpInvoiceEvaluationConfiguration, {
          host: "127.0.0.1",
          port: stalledServer.port,
          user: "test",
          password: Redacted.make("test-only"),
          timeoutMs: 1000,
          ca: stalledServer.certificate,
        }),
      )

      const stalled = yield* Effect.flip(stalledTransport.send(submission))

      assert.instanceOf(stalled, CommunicationTransportFailure)
      assert.strictEqual(stalled.kind, "unknown")
      yield* stalledServer.waitForMessage.pipe(Effect.timeout("5 seconds"))
      yield* stalledServer.waitForDisconnect.pipe(Effect.timeout("5 seconds"))
      assert.include(stalledServer.getBody(), Buffer.from(content).toString("base64"))

      const interruptedServer = yield* makeSmtpTestServer
      interruptedServer.setMode("stall")

      const interruptedTransport = yield* makeSmtpInvoiceEvaluationTransport.pipe(
        Effect.provideService(SmtpInvoiceEvaluationConfiguration, {
          host: "127.0.0.1",
          port: interruptedServer.port,
          user: "test",
          password: Redacted.make("test-only"),
          timeoutMs: 5000,
          ca: interruptedServer.certificate,
        }),
      )

      const sending = yield* interruptedTransport.send(submission).pipe(Effect.forkChild)
      yield* interruptedServer.waitForMessage.pipe(Effect.timeout("5 seconds"))
      yield* Fiber.interrupt(sending)
      yield* interruptedServer.waitForDisconnect.pipe(Effect.timeout("5 seconds"))
    }),
  ),
)
