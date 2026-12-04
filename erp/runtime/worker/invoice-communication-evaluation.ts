import * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"

import {
  EmailTransport,
  hasCommunicationCorrelationHeader,
  sha256Hex,
  Uuid,
} from "../../../framework/foundation/mod.ts"
import { Principal } from "../../../framework/modules/auth/mod.ts"
import { AuthorizationService } from "../../../framework/modules/authorization/mod.ts"
import { BillingCapabilities, InvoiceRenderEvaluationService } from "../../modules/billing/mod.ts"
import {
  CommunicationCapabilities,
  InvoiceCommunicationEvaluationService,
  InvoiceDeliveryExecutionService,
} from "../../modules/communication/mod.ts"
import { PartyCapabilities } from "../../modules/party/mod.ts"
import { ProcessCommunicationJobTypes, ProcessService } from "../../modules/process/mod.ts"

export const InvoiceCommunicationWorkerInput = Schema.Struct({
  tenantId: Uuid,
  workerId: Schema.String.check(Schema.isPattern(/\S/)),
  principal: Principal,
})

const InvoiceDeliveryJobPayload = Schema.Struct({
  communicationId: Uuid,
  deliveryId: Uuid,
  documentArtifactId: Uuid,
})

export class InvoiceCommunicationJobInvalid extends Schema.TaggedError<InvoiceCommunicationJobInvalid>()(
  "InvoiceCommunicationJobInvalid",
  { tenantId: Uuid, jobId: Uuid },
) {}

/** Candidate for isolated evaluation only; it is not composed into the production worker. */
export const runInvoiceCommunicationEvaluationOnce = Effect.fn(
  "InvoiceCommunicationEvaluationWorker.runOnce",
)(function* (input: Schema.Codec.Encoded<typeof InvoiceCommunicationWorkerInput>) {
  const decoded = yield* Schema.decodeUnknownEffect(InvoiceCommunicationWorkerInput)(input)
  const authorization = yield* AuthorizationService
  const process = yield* ProcessService
  const communication = yield* InvoiceCommunicationEvaluationService
  const execution = yield* InvoiceDeliveryExecutionService
  const billing = yield* InvoiceRenderEvaluationService
  const transport = yield* EmailTransport

  yield* Effect.forEach(
    [
      CommunicationCapabilities.communicationSend,
      CommunicationCapabilities.communicationRead,
      BillingCapabilities.documentRead,
      PartyCapabilities.partyRead,
    ],
    (capability) =>
      authorization.authorize({
        principal: decoded.principal,
        tenantId: decoded.tenantId,
        capability,
      }),
    { discard: true },
  )

  const job = yield* process.claimJob({
    tenantId: decoded.tenantId,
    workerId: decoded.workerId,
    jobType: ProcessCommunicationJobTypes.invoiceSend,
  })

  if (job === null) return { status: "idle", jobId: null } as const

  const invalid = () =>
    new InvoiceCommunicationJobInvalid({ tenantId: decoded.tenantId, jobId: job.jobId })

  if (job.leaseToken === null) return yield* Effect.fail(invalid())

  const payload = yield* Schema.decodeUnknownEffect(InvoiceDeliveryJobPayload)(job.payload).pipe(
    Effect.catchTag("SchemaError", () => Effect.fail(invalid())),
  )

  const lease = {
    principal: decoded.principal,
    tenantId: decoded.tenantId,
    workerId: decoded.workerId,
    jobId: job.jobId,
    leaseToken: job.leaseToken,
    leaseGeneration: job.leaseGeneration,
  }

  const recovered = yield* execution.recover(lease)

  if (recovered.status === "reconciling")
    return { status: "reconciling", jobId: job.jobId } as const

  const prepared = yield* Effect.result(
    Effect.gen(function* () {
      const preview = yield* communication.preview({
        principal: decoded.principal,
        tenantId: decoded.tenantId,
        communicationId: payload.communicationId,
      })

      if (!hasCommunicationCorrelationHeader(preview.snapshot.preparedEmail)) {
        return yield* Effect.fail(invalid())
      }

      const artifact = yield* billing.getArtifact({
        principal: decoded.principal,
        tenantId: decoded.tenantId,
        invoiceId: preview.invoiceId,
      })

      if (
        artifact === null ||
        artifact.tenantId !== decoded.tenantId ||
        artifact.invoiceId !== preview.invoiceId ||
        artifact.artifactId !== payload.documentArtifactId ||
        artifact.artifactId !== preview.documentArtifactId ||
        artifact.contentHash !== preview.documentHash ||
        (yield* sha256Hex(artifact.content)) !== preview.documentHash
      )
        return yield* Effect.fail(invalid())

      return { preview, artifact }
    }),
  )

  if (Result.isFailure(prepared)) {
    if (!Predicate.isTagged(prepared.failure, "DatabaseFailure")) {
      yield* process.failJob({
        ...lease,
        error: "invoice_communication_preflight_failed",
        retryAfterMs: 60_000,
      })
    }

    return yield* Effect.fail(prepared.failure)
  }

  const { preview, artifact } = prepared.success

  yield* process.renewJob(lease)
  const started = yield* execution.start(lease)

  if (started.status === "reconciling") return { status: "reconciling", jobId: job.jobId } as const

  const { attemptId, smtpMessageId } = started.delivery

  if (attemptId === null || smtpMessageId === null) return yield* Effect.fail(invalid())

  const heartbeat = Effect.forever(
    Effect.sleep("1 minute").pipe(Effect.andThen(process.renewJob(lease)), Effect.asVoid),
  )

  const outcome = yield* Effect.raceAllFirst([
    transport
      .send({
        attemptId,
        smtpMessageId,
        message: preview.snapshot.preparedEmail,
        attachments: [
          {
            documentArtifactId: artifact.artifactId,
            contentHash: artifact.contentHash,
            content: artifact.content,
          },
        ],
      })
      .pipe(Effect.result),
    heartbeat,
  ])

  const receipt =
    Result.isSuccess(outcome) &&
    outcome.success.attemptId === attemptId &&
    outcome.success.communicationId === preview.communicationId
      ? outcome.success
      : {
          communicationId: preview.communicationId,
          attemptId,
          providerId: "smtp",
          status: "unknown" as const,
          providerMessageId: null,
          observedAt: new Date().toISOString(),
        }

  const finished = yield* execution.finish({ ...lease, receipt })

  return { status: finished.status, jobId: job.jobId } as const
})
