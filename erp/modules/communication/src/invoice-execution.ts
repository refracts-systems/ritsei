import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"

import {
  Database,
  DeliveryReceipt,
  isSmtpAsciiMailbox,
  LeaseGeneration,
  smtpMessageIdForAttempt,
  Uuid,
  uuidv7,
} from "../../../../framework/foundation/mod.ts"
import { Principal } from "../../../../framework/modules/auth/mod.ts"
import {
  AuthorizationService,
  scopedCommand,
} from "../../../../framework/modules/authorization/mod.ts"
import { BillingCapabilities } from "../../billing/mod.ts"
import { PartyCapabilities } from "../../party/mod.ts"
import {
  ProcessCommunicationJobTypes,
  ProcessCapabilities,
  InvoicePreflightResumeEvidence,
  ProcessJob,
  ProcessJobRenewInput,
  ProcessService,
} from "../../process/mod.ts"
import { CommunicationAttemptLog } from "./attempt-log.ts"
import { CommunicationCapabilities } from "./capabilities.ts"
import { CommunicationStateFailure } from "./errors.ts"
import {
  type InvoiceDelivery,
  InvoiceCommunicationEvaluationService,
  ReadInvoiceCommunicationInput,
} from "./invoice-contract.ts"
import { makeInvoiceDeliveryStore } from "./invoice-delivery-store.ts"
import { makePostgresInvoiceCommunicationStore } from "./invoice-postgres.ts"
import { makeInvoicePreflightStore } from "./invoice-preflight-store.ts"

export const InvoiceDeliveryLeaseInput = Schema.Struct({
  ...ProcessJobRenewInput.fields,
  principal: Principal,
})

export const InvoiceDeliveryFinishInput = Schema.Struct({
  ...InvoiceDeliveryLeaseInput.fields,
  receipt: DeliveryReceipt,
})

const nonblank = (maximum: number) =>
  Schema.String.check(Schema.makeFilter((value) => /\S/.test(value) && value.length <= maximum))

export const ResumeInvoicePreflightInput = Schema.Struct({
  ...ReadInvoiceCommunicationInput.fields,
  jobGeneration: LeaseGeneration,
  idempotencyKey: nonblank(256),
  reason: nonblank(1000),
})

const RecoveryActor = Schema.Struct({ userAccountId: nonblank(256), sessionId: nonblank(256) })

const DeliveryJobPayload = Schema.Struct({
  communicationId: Uuid,
  deliveryId: Uuid,
  documentArtifactId: Uuid,
})

const receiptMatches = (
  delivery: InvoiceDelivery,
  leaseGeneration: string,
  receipt: DeliveryReceipt,
) =>
  delivery.attemptGeneration === leaseGeneration &&
  receipt.attemptId === delivery.attemptId &&
  receipt.communicationId === delivery.communicationId

const recoveryJobMatches = (
  job: Schema.Schema.Type<typeof ProcessJob>,
  payload: Schema.Schema.Type<typeof DeliveryJobPayload>,
  delivery: InvoiceDelivery,
) =>
  delivery.status === "queued" &&
  delivery.attemptId === null &&
  delivery.jobId === job.jobId &&
  payload.deliveryId === delivery.deliveryId &&
  payload.communicationId === delivery.communicationId &&
  payload.documentArtifactId === delivery.documentArtifactId &&
  job.idempotencyKey === `invoice:${delivery.communicationId}` &&
  job.fenceScope === `communication.invoice:${delivery.communicationId}`

/** Communication-owned proof verifier for the evaluation Process recovery contract. */
export const makeInvoicePreflightResumeEvidence = Effect.gen(function* () {
  const authorization = yield* AuthorizationService
  const deliveries = yield* makeInvoiceDeliveryStore
  const preflight = yield* makeInvoicePreflightStore

  return {
    verify: Effect.fn("InvoiceDeliveryExecution.verifyResumeEvidence")(function* ({
      principal,
      resumeId,
      job,
    }) {
      yield* Effect.forEach(
        [
          CommunicationCapabilities.communicationRead,
          CommunicationCapabilities.communicationSend,
          BillingCapabilities.documentRead,
          PartyCapabilities.partyRead,
        ],
        (capability) => authorization.authorize({ principal, tenantId: job.tenantId, capability }),
        { discard: true },
      )
      const actor = yield* Schema.decodeUnknownEffect(RecoveryActor)(principal)
      const record = yield* preflight.findById(job.tenantId, resumeId)

      if (
        record === null ||
        record.actorId !== actor.userAccountId ||
        record.jobGeneration !== job.leaseGeneration
      )
        return false

      const delivery = yield* deliveries.lockDelivery(job.tenantId, record.deliveryId)

      if (delivery === null) return false

      const payload = yield* Schema.decodeUnknownEffect(DeliveryJobPayload)(job.payload)

      return recoveryJobMatches(job, payload, delivery)
    }),
  } satisfies InvoicePreflightResumeEvidence
})

/** Evaluation only. Both transitions hold the Process lease and Communication mutation in one transaction. */
export const makeInvoiceDeliveryExecutionService = Effect.gen(function* () {
  const database = yield* Database
  const authorization = yield* AuthorizationService
  const authorized = scopedCommand(authorization)
  const process = yield* ProcessService
  const deliveries = yield* makeInvoiceDeliveryStore
  const attempts = yield* CommunicationAttemptLog
  const messages = yield* makePostgresInvoiceCommunicationStore
  const communication = yield* InvoiceCommunicationEvaluationService
  const preflight = yield* makeInvoicePreflightStore
  const resumeEvidence = yield* InvoicePreflightResumeEvidence

  const getProgress = Effect.fn("InvoiceDeliveryExecution.getProgress")(function* (
    input: Schema.Codec.Encoded<typeof ReadInvoiceCommunicationInput>,
  ) {
    const delivery = yield* communication.getDelivery(input)

    if (delivery === null) return null

    const job = yield* process
      .getJobSummary({
        tenantId: delivery.tenantId,
        jobId: delivery.jobId,
      })
      .pipe(
        Effect.catchTag("ProcessJobCorrupt", () =>
          Effect.fail(new CommunicationStateFailure({ reason: "delivery job is invalid" })),
        ),
      )

    if (
      job === null ||
      job.jobType !== ProcessCommunicationJobTypes.invoiceSend ||
      job.fenceScope !== `communication.invoice:${delivery.communicationId}` ||
      job.idempotencyKey !== `invoice:${delivery.communicationId}`
    )
      return yield* Effect.fail(new CommunicationStateFailure({ reason: "delivery job mismatch" }))

    return { delivery, jobStatus: job.status, jobGeneration: job.leaseGeneration }
  })

  const resumePreflight = Effect.fn("InvoiceDeliveryExecution.resumePreflight")(function* (
    input: Schema.Codec.Encoded<typeof ResumeInvoicePreflightInput>,
  ) {
    const decoded = yield* authorized(
      ResumeInvoicePreflightInput,
      CommunicationCapabilities.communicationSend,
    )(input)

    const actor = yield* Schema.decodeUnknownEffect(RecoveryActor)(decoded.principal)
    const delivery = yield* communication.getDelivery(decoded)

    if (delivery === null)
      return yield* Effect.fail(
        new CommunicationStateFailure({ reason: "delivery does not exist" }),
      )
    yield* authorization.authorize({
      principal: decoded.principal,
      tenantId: decoded.tenantId,
      capability: ProcessCapabilities.runtimeRetry,
    })

    const matching = (row: NonNullable<Effect.Success<ReturnType<typeof preflight.find>>>) =>
      row.deliveryId === delivery.deliveryId &&
      row.jobGeneration === decoded.jobGeneration &&
      row.actorId === actor.userAccountId &&
      row.reason === decoded.reason
        ? Effect.succeed({
            resumeId: row.id,
            deliveryId: row.deliveryId,
            jobGeneration: row.jobGeneration,
          })
        : Effect.fail(new CommunicationStateFailure({ reason: "resume request conflicts" }))

    const recoveryInput = {
      principal: decoded.principal,
      tenantId: decoded.tenantId,
      jobId: delivery.jobId,
      leaseGeneration: decoded.jobGeneration,
    }

    return yield* database
      .withTransaction(
        Effect.gen(function* () {
          const prior = yield* preflight.find(decoded.tenantId, decoded.idempotencyKey)

          if (prior !== null) return yield* matching(prior)

          const lockedJob = yield* Effect.result(
            process.lockInvoicePreflightRecovery(recoveryInput),
          )

          if (Result.isFailure(lockedJob)) {
            if (!Predicate.isTagged(lockedJob.failure, "ProcessJobNotRecoverable"))
              return yield* Effect.fail(lockedJob.failure)
            const replay = yield* preflight.find(decoded.tenantId, decoded.idempotencyKey)

            if (replay !== null) return yield* matching(replay)

            return yield* Effect.fail(
              new CommunicationStateFailure({ reason: "preflight job is not recoverable" }),
            )
          }

          const job = lockedJob.success
          const payload = yield* Schema.decodeUnknownEffect(DeliveryJobPayload)(job.payload)
          const locked = yield* deliveries.lockDelivery(decoded.tenantId, delivery.deliveryId)
          const replay = yield* preflight.find(decoded.tenantId, decoded.idempotencyKey)

          if (replay !== null) return yield* matching(replay)

          if (locked === null || !recoveryJobMatches(job, payload, locked))
            return yield* Effect.fail(
              new CommunicationStateFailure({ reason: "delivery is not recoverable" }),
            )

          yield* preflight.insert({
            tenantId: decoded.tenantId,
            deliveryId: locked.deliveryId,
            jobGeneration: decoded.jobGeneration,
            idempotencyKey: decoded.idempotencyKey,
            actorId: actor.userAccountId,
            sessionId: actor.sessionId,
            reason: decoded.reason,
          })
          const inserted = yield* preflight.find(decoded.tenantId, decoded.idempotencyKey)

          if (inserted === null)
            return yield* Effect.fail(
              new CommunicationStateFailure({ reason: "resume request conflicts" }),
            )
          const result = yield* matching(inserted)
          yield* process
            .resumeInvoicePreflight({ ...recoveryInput, resumeId: result.resumeId })
            .pipe(
              Effect.provideService(InvoicePreflightResumeEvidence, resumeEvidence),
              Effect.catchTag("ProcessJobNotRecoverable", () =>
                Effect.fail(
                  new CommunicationStateFailure({ reason: "preflight job is not recoverable" }),
                ),
              ),
            )

          return result
        }),
        "communication.invoice_preflight.resume_transaction",
      )
      .pipe(
        Effect.catchTag("ProcessJobCorrupt", () =>
          Effect.fail(new CommunicationStateFailure({ reason: "delivery job is invalid" })),
        ),
        Effect.catchTag("ProcessJobTransactionRequired", () =>
          Effect.fail(
            new CommunicationStateFailure({ reason: "delivery transaction is required" }),
          ),
        ),
      )
  })

  const authorizeOwnerRead = (input: Schema.Schema.Type<typeof InvoiceDeliveryLeaseInput>) =>
    Effect.forEach(
      [
        CommunicationCapabilities.communicationRead,
        BillingCapabilities.documentRead,
        PartyCapabilities.partyRead,
      ],
      (capability) =>
        authorization.authorize({
          principal: input.principal,
          tenantId: input.tenantId,
          capability,
        }),
      { discard: true },
    )

  const lockedDelivery = (input: Schema.Schema.Type<typeof InvoiceDeliveryLeaseInput>) =>
    Effect.gen(function* () {
      const job = yield* process.lockFencedJob(input)
      const payload = yield* Schema.decodeUnknownEffect(DeliveryJobPayload)(job.payload)

      if (
        job.jobType !== ProcessCommunicationJobTypes.invoiceSend ||
        job.idempotencyKey !== `invoice:${payload.communicationId}` ||
        job.fenceScope !== `communication.invoice:${payload.communicationId}`
      ) {
        return yield* Effect.fail(
          new CommunicationStateFailure({ reason: "delivery job identity mismatch" }),
        )
      }

      const delivery = yield* deliveries.lockDelivery(input.tenantId, payload.deliveryId)

      if (
        delivery === null ||
        delivery.jobId !== job.jobId ||
        delivery.communicationId !== payload.communicationId ||
        delivery.documentArtifactId !== payload.documentArtifactId
      ) {
        return yield* Effect.fail(
          new CommunicationStateFailure({ reason: "delivery job identity mismatch" }),
        )
      }

      return { job, delivery }
    })

  const reconcileAbandoned = (
    input: Schema.Schema.Type<typeof InvoiceDeliveryLeaseInput>,
    delivery: InvoiceDelivery,
    generation: string,
  ) =>
    Effect.gen(function* () {
      if (
        delivery.status !== "sending" ||
        delivery.attemptId === null ||
        delivery.startedAt === null ||
        BigInt(generation) <= BigInt(delivery.leaseGeneration)
      ) {
        return yield* Effect.fail(
          new CommunicationStateFailure({ reason: "delivery already started or resolved" }),
        )
      }

      const unknown = yield* deliveries.finish(
        input.tenantId,
        delivery.deliveryId,
        delivery.attemptId,
        generation,
        "reconciling",
      )

      if (unknown === null)
        return yield* Effect.fail(
          new CommunicationStateFailure({ reason: "delivery could not be reconciled" }),
        )

      yield* attempts.appendInvoice(
        {
          attemptId: delivery.attemptId,
          communicationId: delivery.communicationId,
          tenantId: delivery.tenantId,
          attemptNumber: 1,
          providerId: "smtp",
          status: "unknown",
          providerMessageId: null,
          providerEvidenceId: null,
          failureCode: "lease-expired",
          startedAt: delivery.startedAt,
          completedAt: null,
        },
        delivery.smtpMessageId,
      )
      yield* process.completeFencedJob(input)

      return { status: "reconciling", delivery: unknown } as const
    })

  const recover = Effect.fn("InvoiceDeliveryExecution.recover")(function* (
    input: Schema.Codec.Encoded<typeof InvoiceDeliveryLeaseInput>,
  ) {
    const decoded = yield* authorized(
      InvoiceDeliveryLeaseInput,
      CommunicationCapabilities.communicationSend,
    )(input)

    yield* authorizeOwnerRead(decoded)

    return yield* database.withTransaction(
      Effect.gen(function* () {
        const { job, delivery } = yield* lockedDelivery(decoded)

        if (delivery.status === "queued") return { status: "queued", delivery } as const

        return yield* reconcileAbandoned(decoded, delivery, job.leaseGeneration)
      }),
      "communication.invoice_delivery.recover_transaction",
    )
  })

  const start = Effect.fn("InvoiceDeliveryExecution.start")(function* (
    input: Schema.Codec.Encoded<typeof InvoiceDeliveryLeaseInput>,
  ) {
    const decoded = yield* authorized(
      InvoiceDeliveryLeaseInput,
      CommunicationCapabilities.communicationSend,
    )(input)

    yield* authorizeOwnerRead(decoded)

    return yield* database.withTransaction(
      Effect.gen(function* () {
        const { job, delivery } = yield* lockedDelivery(decoded)

        if (delivery.status === "queued") {
          const preview = yield* messages.find(decoded.tenantId, delivery.communicationId)
          const sender = preview?.snapshot.preparedEmail.sender.address

          if (sender === undefined || !isSmtpAsciiMailbox(sender)) {
            return yield* Effect.fail(
              new CommunicationStateFailure({ reason: "invoice sender is invalid" }),
            )
          }

          const attemptId = uuidv7()

          const started = yield* deliveries.start(
            decoded.tenantId,
            delivery.deliveryId,
            attemptId,
            job.leaseGeneration,
            smtpMessageIdForAttempt(attemptId, sender),
          )

          if (started === null)
            return yield* Effect.fail(
              new CommunicationStateFailure({ reason: "delivery could not be started" }),
            )

          return { status: "submit", delivery: started } as const
        }

        return yield* reconcileAbandoned(decoded, delivery, job.leaseGeneration)
      }),
      "communication.invoice_delivery.start_transaction",
    )
  })

  const finish = Effect.fn("InvoiceDeliveryExecution.finish")(function* (
    input: Schema.Codec.Encoded<typeof InvoiceDeliveryFinishInput>,
  ) {
    const decoded = yield* authorized(
      InvoiceDeliveryFinishInput,
      CommunicationCapabilities.communicationSend,
    )(input)

    yield* authorizeOwnerRead(decoded)

    return yield* database.withTransaction(
      Effect.gen(function* () {
        const { job, delivery } = yield* lockedDelivery(decoded)
        const receipt = decoded.receipt

        if (
          delivery.status !== "sending" ||
          delivery.attemptId === null ||
          delivery.startedAt === null ||
          !receiptMatches(delivery, job.leaseGeneration, receipt)
        ) {
          return yield* Effect.fail(
            new CommunicationStateFailure({
              reason: "delivery receipt does not match the active attempt",
            }),
          )
        }

        const status = receipt.status === "accepted" ? "accepted" : "reconciling"

        const finished = yield* deliveries.finish(
          decoded.tenantId,
          delivery.deliveryId,
          delivery.attemptId,
          job.leaseGeneration,
          status,
        )

        if (finished === null)
          return yield* Effect.fail(
            new CommunicationStateFailure({ reason: "delivery could not be finished" }),
          )

        yield* attempts.appendInvoice(
          {
            attemptId: delivery.attemptId,
            communicationId: delivery.communicationId,
            tenantId: delivery.tenantId,
            attemptNumber: 1,
            providerId: receipt.providerId,
            status: receipt.status,
            providerMessageId: receipt.providerMessageId,
            providerEvidenceId: null,
            failureCode: receipt.status === "unknown" ? "provider-unknown" : null,
            startedAt: delivery.startedAt,
            completedAt: receipt.observedAt,
          },
          delivery.smtpMessageId,
        )
        yield* process.completeFencedJob(decoded)

        return finished
      }),
      "communication.invoice_delivery.finish_transaction",
    )
  })

  return { recover, start, finish, getProgress, resumePreflight }
})

export type InvoiceDeliveryExecutionService = Effect.Success<
  typeof makeInvoiceDeliveryExecutionService
>

export const InvoiceDeliveryExecutionService = Context.Service<InvoiceDeliveryExecutionService>(
  "tumaata/InvoiceDeliveryExecutionService",
)

export const InvoiceDeliveryExecutionLive = Layer.effect(
  InvoiceDeliveryExecutionService,
  makeInvoiceDeliveryExecutionService,
)
