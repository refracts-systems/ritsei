import { assert, it } from "@effect/vitest"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as Layer from "effect/Layer"
import * as TestClock from "effect/testing/TestClock"

import {
  CommunicationTransportFailure,
  communicationCorrelationHeader,
  DatabaseFailure,
  type DeliveryReceipt,
  EmailTransport,
  sha256Hex,
  uuidv7,
} from "../../../framework/foundation/mod.ts"
import {
  AuthorizationDenied,
  makeAuthorizationTestLayer,
} from "../../../framework/modules/authorization/mod.ts"
import { partial } from "../../../tests/support/partial.ts"
import { BillingCapabilities, InvoiceRenderEvaluationService } from "../../modules/billing/mod.ts"
import {
  CommunicationCapabilities,
  InvoiceCommunicationEvaluationService,
  InvoiceDeliveryExecutionService,
} from "../../modules/communication/mod.ts"
import { PartyCapabilities } from "../../modules/party/mod.ts"
import {
  ProcessCommunicationJobTypes,
  ProcessJobLeaseLost,
  ProcessService,
} from "../../modules/process/mod.ts"
import {
  InvoiceCommunicationJobInvalid,
  runInvoiceCommunicationEvaluationOnce,
} from "./invoice-communication-evaluation.ts"

it.effect("submits verified stored bytes and leaves uncertain outcomes for reconciliation", () =>
  Effect.gen(function* () {
    const tenantId = uuidv7()
    const invoiceId = uuidv7()
    const communicationId = uuidv7()
    const documentArtifactId = uuidv7()
    const attemptId = uuidv7()
    const jobId = uuidv7()
    const principal = { userAccountId: "worker", sessionId: "session" }
    const noBilling = { userAccountId: "no-billing", sessionId: "session" }
    const content = new TextEncoder().encode("%PDF-test")
    const contentHash = yield* sha256Hex(content)
    let tampered = false
    let legacyHeader = false
    let databaseUnavailable = false
    let reconcile = false
    let failTransport = false
    let forgedReceipt = false
    let blockedTransport = false
    let failRenewal = false
    let calls = 0
    let claims = 0
    let preflightFailures = 0
    let renewals = 0
    let finishes = 0
    let recorded: DeliveryReceipt | undefined
    const transportStarted = yield* Deferred.make<void>()

    const job = {
      jobId,
      tenantId,
      jobType: ProcessCommunicationJobTypes.invoiceSend,
      leaseToken: uuidv7(),
      leaseGeneration: "1",
      payload: { communicationId, deliveryId: uuidv7(), documentArtifactId },
    }

    const process = partial<ProcessService>()({
      claimJob: () =>
        Effect.sync(() => {
          claims += 1

          return job
        }),
      renewJob: () =>
        Effect.suspend(() => {
          renewals += 1

          return failRenewal
            ? Effect.fail(new ProcessJobLeaseLost({ tenantId, jobId }))
            : Effect.succeed(job)
        }),
      failJob: (input: { error: string; retryAfterMs: number }) =>
        Effect.sync(() => {
          assert.strictEqual(input.error, "invoice_communication_preflight_failed")
          assert.strictEqual(input.retryAfterMs, 60_000)
          preflightFailures += 1
        }),
    })

    const communication = partial<InvoiceCommunicationEvaluationService>()({
      preview: () =>
        Effect.succeed({
          communicationId,
          invoiceId,
          tenantId,
          documentArtifactId,
          documentHash: contentHash,
          snapshot: {
            preparedEmail: {
              communicationId,
              headers: [
                {
                  name: legacyHeader ? "X-RITSEI-Communication-ID" : communicationCorrelationHeader,
                  value: communicationId,
                },
              ],
            },
          },
        }),
    })

    const billing = partial<InvoiceRenderEvaluationService>()({
      getArtifact: () =>
        databaseUnavailable
          ? Effect.fail(new DatabaseFailure({ operation: "test", cause: null }))
          : Effect.succeed({
              artifactId: documentArtifactId,
              tenantId,
              invoiceId,
              contentHash,
              content: tampered ? new TextEncoder().encode("wrong") : content,
            }),
    })

    const execution = partial<InvoiceDeliveryExecutionService>()({
      recover: () =>
        Effect.succeed(
          reconcile
            ? { status: "reconciling", delivery: { attemptId } }
            : { status: "queued", delivery: { attemptId } },
        ),
      start: () =>
        Effect.succeed({
          status: "submit",
          delivery: { attemptId, smtpMessageId: `<${attemptId}@example.test>` },
        }),
      finish: ({ receipt }: { receipt: DeliveryReceipt }) =>
        Effect.sync(() => {
          recorded = receipt
          finishes += 1

          return { status: receipt.status === "accepted" ? "accepted" : "reconciling" }
        }),
    })

    const transport = partial<EmailTransport>()({
      send: (input: Parameters<EmailTransport["send"]>[0]) =>
        Effect.suspend(() => {
          calls += 1
          assert.strictEqual(input.attemptId, attemptId)
          assert.strictEqual(input.smtpMessageId, `<${attemptId}@example.test>`)
          assert.deepStrictEqual(input.attachments[0]?.content, content)

          return blockedTransport
            ? Deferred.succeed(transportStarted, undefined).pipe(Effect.andThen(Effect.never))
            : failTransport
              ? Effect.fail(
                  new CommunicationTransportFailure({
                    providerId: "smtp",
                    kind: "unknown",
                    reason: "timeout",
                    cause: null,
                  }),
                )
              : Effect.succeed({
                  communicationId: forgedReceipt ? uuidv7() : communicationId,
                  attemptId,
                  providerId: "smtp",
                  status: "accepted" as const,
                  providerMessageId: "test",
                  observedAt: new Date().toISOString(),
                })
        }),
    })

    const dependencies = Layer.mergeAll(
      makeAuthorizationTestLayer([
        ...[
          CommunicationCapabilities.communicationSend,
          CommunicationCapabilities.communicationRead,
          BillingCapabilities.documentRead,
          PartyCapabilities.partyRead,
        ].map((capability) => ({ userAccountId: principal.userAccountId, tenantId, capability })),
        ...[
          CommunicationCapabilities.communicationSend,
          CommunicationCapabilities.communicationRead,
          PartyCapabilities.partyRead,
        ].map((capability) => ({ userAccountId: noBilling.userAccountId, tenantId, capability })),
      ]),
      Layer.succeed(ProcessService, process),
      Layer.succeed(InvoiceCommunicationEvaluationService, communication),
      Layer.succeed(InvoiceRenderEvaluationService, billing),
      Layer.succeed(InvoiceDeliveryExecutionService, execution),
      Layer.succeed(EmailTransport, transport),
    )

    const run = () =>
      runInvoiceCommunicationEvaluationOnce({ principal, tenantId, workerId: "worker" }).pipe(
        Effect.provide(dependencies),
      )

    assert.instanceOf(
      yield* Effect.flip(
        runInvoiceCommunicationEvaluationOnce({
          principal: noBilling,
          tenantId,
          workerId: "worker",
        }).pipe(Effect.provide(dependencies)),
      ),
      AuthorizationDenied,
    )
    assert.strictEqual(claims, 0)

    assert.strictEqual((yield* run()).status, "accepted")
    assert.strictEqual(recorded?.status, "accepted")
    failTransport = true
    assert.strictEqual((yield* run()).status, "reconciling")
    assert.strictEqual(recorded?.status, "unknown")

    failTransport = false
    forgedReceipt = true
    assert.strictEqual((yield* run()).status, "reconciling")
    assert.strictEqual(recorded?.status, "unknown")

    databaseUnavailable = true
    assert.instanceOf(yield* Effect.flip(run()), DatabaseFailure)
    assert.strictEqual(preflightFailures, 0)
    databaseUnavailable = false
    legacyHeader = true
    const beforeLegacyRenewals = renewals

    assert.instanceOf(yield* Effect.flip(run()), InvoiceCommunicationJobInvalid)
    assert.strictEqual(renewals, beforeLegacyRenewals)
    assert.strictEqual(preflightFailures, 1)
    assert.strictEqual(calls, 3)

    legacyHeader = false
    tampered = true
    assert.instanceOf(yield* Effect.flip(run()), InvoiceCommunicationJobInvalid)
    assert.strictEqual(preflightFailures, 2)
    reconcile = true
    assert.strictEqual((yield* run()).status, "reconciling")
    assert.strictEqual(calls, 3)

    reconcile = false
    tampered = false
    failRenewal = true
    assert.instanceOf(yield* Effect.flip(run()), ProcessJobLeaseLost)
    assert.strictEqual(calls, 3)

    failRenewal = false
    blockedTransport = true
    const beforeFinishes = finishes
    const beforeRenewals = renewals
    const sending = yield* run().pipe(Effect.forkChild)
    yield* Deferred.await(transportStarted)
    yield* TestClock.adjust("1 minute")
    assert.strictEqual(renewals, beforeRenewals + 2)
    failRenewal = true
    yield* TestClock.adjust("1 minute")
    assert.instanceOf(yield* Effect.flip(Fiber.join(sending)), ProcessJobLeaseLost)
    assert.strictEqual(finishes, beforeFinishes)
  }),
)
