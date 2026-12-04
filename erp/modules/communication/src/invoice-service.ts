import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"

import {
  CommunicationArtifact,
  communicationCorrelationHeader,
  canonicalizeJson,
  createCommunicationIntent,
  Database,
  DurableJobEnqueuer,
  type DurableJob,
  EmailHeadingNode,
  EmailRenderer,
  EmailTextNode,
  hasCommunicationCorrelationHeader,
  isSmtpAsciiMailbox,
  PreparedEmail,
  sha256Hex,
  uuidv7,
} from "../../../../framework/foundation/mod.ts"
import {
  AuthorizationService,
  scopedCommand,
} from "../../../../framework/modules/authorization/mod.ts"
import {
  BillingCapabilities,
  type InvoiceRenderArtifact,
  InvoiceRenderEvaluationService,
  InvoiceRenderInput,
} from "../../billing/mod.ts"
import { PartyCapabilities, PartyContactService } from "../../party/mod.ts"
import { ProcessCommunicationJobTypes } from "../../process/mod.ts"
import { CommunicationCapabilities } from "./capabilities.ts"
import { CommunicationAttemptLog } from "./attempt-log.ts"
import { CommunicationConfiguration } from "./contract.ts"
import {
  CommunicationNotFound,
  CommunicationPreviewStale,
  CommunicationStateFailure,
} from "./errors.ts"
import {
  InvoiceCommunicationConflict,
  InvoiceCommunicationEvaluationService,
  InvoiceCommunicationUnavailable,
  InvoiceDelivery,
  InvoiceRecoveryObservation,
  InvoiceRecoveryObservationConflict,
  ListInvoiceRecoveryInput,
  ListInvoiceRecoveryObservationsInput,
  PrepareInvoiceCommunicationInput,
  QueueInvoiceCommunicationInput,
  ReadInvoiceCommunicationInput,
  RecordInvoiceRecoveryObservationInput,
} from "./invoice-contract.ts"
import { makePostgresInvoiceCommunicationStore } from "./invoice-postgres.ts"
import { makeInvoiceDeliveryStore } from "./invoice-delivery-store.ts"
import { makeInvoiceRecoveryStore } from "./invoice-recovery-store.ts"
import { invoiceTemplate } from "./invoice-template.ts"

const invoiceEnvelopeAllowed = (email: Schema.Schema.Type<typeof PreparedEmail>) =>
  email.to.length === 1 &&
  email.to[0] !== undefined &&
  email.cc.length === 0 &&
  email.bcc.length === 0 &&
  isSmtpAsciiMailbox(email.to[0].address) &&
  isSmtpAsciiMailbox(email.sender.address) &&
  (email.sender.replyTo === undefined || isSmtpAsciiMailbox(email.sender.replyTo))

const RecoveryActorText = Schema.String.check(
  Schema.makeFilter((value) => /\S/.test(value) && value.length <= 256, {
    expected: "a nonblank recovery actor identifier of at most 256 characters",
  }),
)

const RecoveryActor = Schema.Struct({
  userAccountId: RecoveryActorText,
  sessionId: RecoveryActorText,
})

type RecoveryObservationExpected = {
  deliveryId: string
  observerId: string
  observation: InvoiceRecoveryObservation["observation"]
  referenceId: string | null
}

const sameRecoveryObservation = (
  existing: InvoiceRecoveryObservation,
  expected: RecoveryObservationExpected,
) =>
  existing.deliveryId === expected.deliveryId &&
  existing.observerId === expected.observerId &&
  existing.observation === expected.observation &&
  existing.referenceId === expected.referenceId

const matchingRecoveryObservation = (
  existing: InvoiceRecoveryObservation,
  expected: RecoveryObservationExpected,
  communicationId: string,
) =>
  sameRecoveryObservation(existing, expected)
    ? Effect.succeed(existing)
    : Effect.fail(new InvoiceRecoveryObservationConflict({ communicationId }))

type InvoiceScope = Pick<
  Schema.Schema.Type<typeof PrepareInvoiceCommunicationInput>,
  "principal" | "tenantId" | "invoiceId"
>

const sourceMatches = (
  scope: InvoiceScope,
  input: Schema.Schema.Type<typeof InvoiceRenderInput>,
  pdf: InvoiceRenderArtifact,
) =>
  input.snapshot.tenantId === scope.tenantId &&
  input.snapshot.source.id === scope.invoiceId &&
  pdf.tenantId === scope.tenantId &&
  pdf.invoiceId === scope.invoiceId &&
  pdf.snapshotId === input.snapshot.snapshotId &&
  pdf.astId === input.ast.astId &&
  pdf.renderFingerprint === input.request.renderFingerprint

const templateMatches = (artifact: CommunicationArtifact) =>
  artifact.template.templateId === invoiceTemplate.templateId &&
  artifact.template.templateVersion === invoiceTemplate.templateVersion &&
  artifact.template.contextType === invoiceTemplate.contextType &&
  artifact.template.contextVersion === invoiceTemplate.contextVersion &&
  artifact.template.locale === invoiceTemplate.locale

const attachmentMatches = (artifact: CommunicationArtifact, documentArtifactId: string) => {
  const attachment = artifact.attachments[0]

  return (
    artifact.attachments.length === 1 &&
    attachment !== undefined &&
    attachment.documentArtifactId === documentArtifactId &&
    attachment.filename === "invoice.pdf" &&
    attachment.mediaType === "application/pdf" &&
    attachment.disposition === "attachment" &&
    attachment.contentId === undefined
  )
}

const queuedJobMatches = (
  job: DurableJob,
  expected: {
    tenantId: string
    idempotencyKey: string
    fenceScope: string
    correlationId: string
    payload: Schema.Schema.Type<typeof Schema.Json>
  },
) =>
  job.tenantId === expected.tenantId &&
  job.jobType === ProcessCommunicationJobTypes.invoiceSend &&
  job.idempotencyKey === expected.idempotencyKey &&
  job.fenceScope === expected.fenceScope &&
  job.priority === 0 &&
  job.correlationId === expected.correlationId &&
  canonicalizeJson(job.payload) === canonicalizeJson(expected.payload)

const verifyArtifact = (
  artifact: CommunicationArtifact,
  expected: {
    tenantId: string
    invoiceId: string
    communicationId: string
    subject: string
    documentArtifactId: string
  },
) =>
  Effect.gen(function* () {
    const checked = yield* Schema.decodeUnknownEffect(CommunicationArtifact)(artifact)
    const htmlHash = yield* sha256Hex(checked.html)
    const textHash = yield* sha256Hex(checked.text)

    if (
      checked.tenantId !== expected.tenantId ||
      checked.communicationId !== expected.communicationId ||
      checked.subject !== expected.subject ||
      !templateMatches(checked) ||
      !attachmentMatches(checked, expected.documentArtifactId) ||
      checked.htmlHash !== htmlHash ||
      checked.textHash !== textHash
    ) {
      return yield* Effect.fail(
        new InvoiceCommunicationUnavailable({ invoiceId: expected.invoiceId, reason: "content" }),
      )
    }

    return checked
  })

/** Evaluation only: no production route, SMTP adapter, or delivery worker is composed here. */
export const makeInvoiceCommunicationEvaluationService = Effect.gen(function* () {
  const authorization = yield* AuthorizationService
  const authorized = scopedCommand(authorization)
  const database = yield* Database
  const jobs = yield* DurableJobEnqueuer
  const billing = yield* InvoiceRenderEvaluationService
  const parties = yield* PartyContactService
  const configuration = yield* CommunicationConfiguration
  const renderer = yield* EmailRenderer
  const attemptLog = yield* CommunicationAttemptLog
  const store = yield* makePostgresInvoiceCommunicationStore
  const deliveries = yield* makeInvoiceDeliveryStore
  const recovery = yield* makeInvoiceRecoveryStore

  const loadOwnerContext = (input: InvoiceScope) =>
    Effect.gen(function* () {
      const renderInput = yield* billing.get({
        principal: input.principal,
        tenantId: input.tenantId,
        invoiceId: input.invoiceId,
      })

      if (
        renderInput === null ||
        renderInput.snapshot.tenantId !== input.tenantId ||
        renderInput.snapshot.source.id !== input.invoiceId
      ) {
        return yield* Effect.fail(
          new InvoiceCommunicationUnavailable({ invoiceId: input.invoiceId, reason: "artifact" }),
        )
      }

      const contacts = yield* parties.getContactBook({
        principal: input.principal,
        tenantId: input.tenantId,
        partyId: renderInput.snapshot.payload.partyId,
      })

      if (contacts.partyId !== renderInput.snapshot.payload.partyId) {
        return yield* Effect.fail(
          new InvoiceCommunicationUnavailable({ invoiceId: input.invoiceId, reason: "contact" }),
        )
      }

      return { renderInput, contacts }
    })

  const loadSource = (input: InvoiceScope) =>
    Effect.gen(function* () {
      const owner = yield* loadOwnerContext(input)

      const pdf = yield* billing.getArtifact({
        principal: input.principal,
        tenantId: input.tenantId,
        invoiceId: input.invoiceId,
      })

      if (
        pdf === null ||
        !sourceMatches(input, owner.renderInput, pdf) ||
        (yield* sha256Hex(pdf.content)) !== pdf.contentHash
      ) {
        return yield* Effect.fail(
          new InvoiceCommunicationUnavailable({ invoiceId: input.invoiceId, reason: "artifact" }),
        )
      }

      return { ...owner, pdf }
    })

  const prepare = Effect.fn("InvoiceCommunicationEvaluation.prepare")(function* (
    input: Schema.Codec.Encoded<typeof PrepareInvoiceCommunicationInput>,
  ) {
    const decoded = yield* authorized(
      PrepareInvoiceCommunicationInput,
      CommunicationCapabilities.communicationSend,
    )(input)

    yield* authorization.authorize({
      principal: decoded.principal,
      tenantId: decoded.tenantId,
      capability: CommunicationCapabilities.communicationRead,
    })

    const source = yield* loadSource(decoded)
    const existing = yield* store.findRequest(decoded.tenantId, decoded.idempotencyKey)

    if (existing !== null) {
      if (existing.invoiceId !== decoded.invoiceId || existing.contactId !== decoded.contactId) {
        return yield* Effect.fail(
          new InvoiceCommunicationConflict({ invoiceId: decoded.invoiceId }),
        )
      }

      if (
        existing.documentArtifactId !== source.pdf.artifactId ||
        existing.documentHash !== source.pdf.contentHash
      ) {
        return yield* Effect.fail(
          new InvoiceCommunicationUnavailable({ invoiceId: decoded.invoiceId, reason: "artifact" }),
        )
      }

      return existing
    }

    const contact = source.contacts.contacts.find(
      (entry) =>
        entry.id === decoded.contactId &&
        entry.tenantId === decoded.tenantId &&
        entry.partyId === source.renderInput.snapshot.payload.partyId &&
        entry.email !== null,
    )

    if (contact === undefined || contact.email === null) {
      return yield* Effect.fail(
        new InvoiceCommunicationUnavailable({ invoiceId: decoded.invoiceId, reason: "contact" }),
      )
    }

    const subject = { owner: "billing", type: "customer_invoice", id: decoded.invoiceId } as const
    const audience = { type: "billing-contact", subject } as const

    const intent = yield* createCommunicationIntent({
      tenantId: decoded.tenantId,
      intentType: "invoice-issued",
      subject,
      sourceEvent: null,
      audience,
      channels: ["email"],
      priority: "normal",
      locale: invoiceTemplate.locale,
      timezone: "UTC",
      idempotencyKey: decoded.idempotencyKey,
      correlationId: `invoice:${decoded.invoiceId}`,
    })

    const recipients = {
      audience,
      to: [{ address: contact.email, displayName: contact.name }],
      cc: [],
      bcc: [],
      resolverId: "billing-contact",
      resolverVersion: 1,
      resolvedAt: intent.requestedAt,
    }

    const invoice = source.renderInput.snapshot.payload

    const attachments = [
      {
        documentArtifactId: source.pdf.artifactId,
        filename: "invoice.pdf",
        mediaType: "application/pdf",
        disposition: "attachment" as const,
      },
    ]

    const message = {
      subject: `Invoice ${invoice.number}`,
      nodes: [
        EmailHeadingNode.make({ level: 1, text: `Invoice ${invoice.number}` }),
        EmailTextNode.make({
          text: `Please find your invoice from ${invoice.issuerName} attached.`,
        }),
      ],
      attachments,
    }

    const artifact = yield* renderer.render({
      intent,
      context: {
        contextType: invoiceTemplate.contextType,
        contextVersion: invoiceTemplate.contextVersion,
        tenantId: decoded.tenantId,
        communicationId: intent.communicationId,
        locale: invoiceTemplate.locale,
        timezone: "UTC",
        data: { invoiceNumber: invoice.number, issuerName: invoice.issuerName },
      },
      template: invoiceTemplate,
      message,
    })

    const checked = yield* verifyArtifact(artifact, {
      tenantId: decoded.tenantId,
      invoiceId: decoded.invoiceId,
      communicationId: intent.communicationId,
      subject: message.subject,
      documentArtifactId: source.pdf.artifactId,
    })

    const preparedEmail = yield* Schema.decodeUnknownEffect(PreparedEmail)({
      artifactId: checked.artifactId,
      communicationId: intent.communicationId,
      sender: configuration.sender,
      to: recipients.to,
      cc: recipients.cc,
      bcc: recipients.bcc,
      subject: checked.subject,
      html: checked.html,
      text: checked.text,
      attachments: checked.attachments,
      headers: [{ name: communicationCorrelationHeader, value: intent.communicationId }],
    })

    return yield* store.put({
      communicationId: intent.communicationId,
      tenantId: decoded.tenantId,
      invoiceId: decoded.invoiceId,
      contactId: decoded.contactId,
      requestedBy: decoded.principal.userAccountId,
      documentArtifactId: source.pdf.artifactId,
      documentHash: source.pdf.contentHash,
      snapshot: { intent, recipients, artifact: checked, preparedEmail },
    })
  })

  const preview = Effect.fn("InvoiceCommunicationEvaluation.preview")(function* (
    input: Schema.Codec.Encoded<typeof ReadInvoiceCommunicationInput>,
  ) {
    const decoded = yield* authorized(
      ReadInvoiceCommunicationInput,
      CommunicationCapabilities.communicationRead,
    )(input)

    const stored = yield* store.find(decoded.tenantId, decoded.communicationId)

    if (stored === null)
      return yield* Effect.fail(
        new CommunicationNotFound({ communicationId: decoded.communicationId }),
      )

    const source = yield* loadSource({ ...decoded, invoiceId: stored.invoiceId })

    if (
      source.pdf.artifactId !== stored.documentArtifactId ||
      source.pdf.contentHash !== stored.documentHash
    ) {
      return yield* Effect.fail(
        new InvoiceCommunicationUnavailable({ invoiceId: stored.invoiceId, reason: "artifact" }),
      )
    }

    return stored
  })

  const getDelivery = Effect.fn("InvoiceCommunicationEvaluation.getDelivery")(function* (
    input: Schema.Codec.Encoded<typeof ReadInvoiceCommunicationInput>,
  ) {
    const decoded = yield* authorized(
      ReadInvoiceCommunicationInput,
      CommunicationCapabilities.communicationRead,
    )(input)

    const stored = yield* store.find(decoded.tenantId, decoded.communicationId)

    if (stored === null)
      return yield* Effect.fail(
        new CommunicationNotFound({ communicationId: decoded.communicationId }),
      )

    yield* loadOwnerContext({ ...decoded, invoiceId: stored.invoiceId })

    return yield* deliveries.find(decoded.tenantId, decoded.communicationId)
  })

  const listAttempts = Effect.fn("InvoiceCommunicationEvaluation.listAttempts")(function* (
    input: Schema.Codec.Encoded<typeof ReadInvoiceCommunicationInput>,
  ) {
    const delivery = yield* getDelivery(input)

    if (delivery === null) return []

    const attempts = yield* attemptLog.list(delivery.tenantId, delivery.communicationId)

    return attempts.map((attempt) => Object.freeze({ ...attempt }))
  })

  const listRecovery = Effect.fn("InvoiceCommunicationEvaluation.listRecovery")(function* (
    input: Schema.Codec.Encoded<typeof ListInvoiceRecoveryInput>,
  ) {
    const decoded = yield* authorized(
      ListInvoiceRecoveryInput,
      CommunicationCapabilities.communicationRead,
    )(input)

    yield* Effect.forEach(
      [BillingCapabilities.documentRead, PartyCapabilities.partyRead],
      (capability) =>
        authorization.authorize({
          principal: decoded.principal,
          tenantId: decoded.tenantId,
          capability,
        }),
      { discard: true },
    )

    const candidates = yield* deliveries.listRecovery(
      decoded.tenantId,
      decoded.cursor,
      decoded.limit,
    )

    const checked = yield* Effect.forEach(candidates, (candidate) =>
      getDelivery({
        principal: decoded.principal,
        tenantId: decoded.tenantId,
        communicationId: candidate.communicationId,
      }),
    )

    return {
      deliveries: checked.filter(
        (delivery): delivery is InvoiceDelivery =>
          delivery !== null && delivery.status === "reconciling",
      ),
      nextCursor:
        candidates.length === decoded.limit ? candidates[candidates.length - 1]!.id : null,
    }
  })

  const recordRecoveryObservation = Effect.fn(
    "InvoiceCommunicationEvaluation.recordRecoveryObservation",
  )(function* (input: Schema.Codec.Encoded<typeof RecordInvoiceRecoveryObservationInput>) {
    const decoded = yield* authorized(
      RecordInvoiceRecoveryObservationInput,
      CommunicationCapabilities.communicationSend,
    )(input)

    const actor = yield* Schema.decodeUnknownEffect(RecoveryActor)(decoded.principal)
    const delivery = yield* getDelivery(decoded)

    if (delivery === null)
      return yield* Effect.fail(
        new CommunicationStateFailure({ reason: "invoice delivery does not exist" }),
      )

    const expected = {
      deliveryId: delivery.deliveryId,
      observerId: actor.userAccountId,
      observation: decoded.observation,
      referenceId: decoded.referenceId,
    }

    const conflict = () =>
      new InvoiceRecoveryObservationConflict({ communicationId: decoded.communicationId })

    return yield* database.withTransaction(
      Effect.gen(function* () {
        const existing = yield* recovery.findRequest(decoded.tenantId, decoded.idempotencyKey)

        if (existing !== null)
          return yield* matchingRecoveryObservation(existing, expected, decoded.communicationId)

        const locked = yield* deliveries.lockDelivery(decoded.tenantId, delivery.deliveryId)

        const replay = yield* recovery.findRequest(decoded.tenantId, decoded.idempotencyKey)

        if (replay !== null)
          return yield* matchingRecoveryObservation(replay, expected, decoded.communicationId)

        if (locked === null || locked.status !== "reconciling" || locked.attemptId === null)
          return yield* Effect.fail(
            new CommunicationStateFailure({
              reason: "invoice delivery is not awaiting reconciliation",
            }),
          )

        const inserted = yield* recovery.insert({
          tenantId: decoded.tenantId,
          deliveryId: locked.deliveryId,
          attemptId: locked.attemptId,
          idempotencyKey: decoded.idempotencyKey,
          observerId: actor.userAccountId,
          sessionId: actor.sessionId,
          observation: decoded.observation,
          referenceId: decoded.referenceId,
        })

        if (inserted === null) return yield* Effect.fail(conflict())

        return yield* matchingRecoveryObservation(inserted, expected, decoded.communicationId)
      }),
      "communication.invoice_recovery.record_transaction",
    )
  })

  const listRecoveryObservations = Effect.fn(
    "InvoiceCommunicationEvaluation.listRecoveryObservations",
  )(function* (input: Schema.Codec.Encoded<typeof ListInvoiceRecoveryObservationsInput>) {
    const decoded = yield* Schema.decodeUnknownEffect(ListInvoiceRecoveryObservationsInput)(input)
    const delivery = yield* getDelivery(decoded)

    if (delivery === null) return { observations: [], nextCursor: null }

    const observations = yield* recovery.list(
      decoded.tenantId,
      delivery.deliveryId,
      decoded.cursor,
      decoded.limit,
    )

    return {
      observations,
      nextCursor:
        observations.length === decoded.limit
          ? observations[observations.length - 1]!.observationId
          : null,
    }
  })

  const queueSend = Effect.fn("InvoiceCommunicationEvaluation.queueSend")(function* (
    input: Schema.Codec.Encoded<typeof QueueInvoiceCommunicationInput>,
  ) {
    const decoded = yield* authorized(
      QueueInvoiceCommunicationInput,
      CommunicationCapabilities.communicationSend,
    )(input)

    const checked = yield* preview(decoded)
    const email = checked.snapshot.preparedEmail

    if (decoded.previewedArtifactId !== email.artifactId) {
      return yield* Effect.fail(
        new CommunicationPreviewStale({
          communicationId: decoded.communicationId,
          previewedArtifactId: decoded.previewedArtifactId,
          currentArtifactId: email.artifactId,
        }),
      )
    }

    if (!invoiceEnvelopeAllowed(email) || email.to[0] === undefined) {
      return yield* Effect.fail(
        new InvoiceCommunicationUnavailable({ invoiceId: checked.invoiceId, reason: "content" }),
      )
    }

    const recipientHash = yield* sha256Hex(email.to[0].address.toLowerCase())

    return yield* database.withTransaction(
      Effect.gen(function* () {
        const locked = yield* deliveries.lockMessage(decoded.tenantId, decoded.communicationId)

        if (!locked)
          return yield* Effect.fail(
            new CommunicationNotFound({ communicationId: decoded.communicationId }),
          )

        const existing = yield* deliveries.find(decoded.tenantId, decoded.communicationId)

        if (existing !== null) return existing

        if (!hasCommunicationCorrelationHeader(email)) {
          return yield* Effect.fail(
            new InvoiceCommunicationUnavailable({
              invoiceId: checked.invoiceId,
              reason: "content",
            }),
          )
        }

        const deliveryId = uuidv7()
        const fenceScope = `communication.invoice:${decoded.communicationId}`
        const idempotencyKey = `invoice:${decoded.communicationId}`

        const payload = {
          communicationId: decoded.communicationId,
          deliveryId,
          documentArtifactId: checked.documentArtifactId,
        }

        const job = yield* jobs.enqueue({
          tenantId: decoded.tenantId,
          jobType: ProcessCommunicationJobTypes.invoiceSend,
          idempotencyKey,
          priority: 0,
          payload,
          correlationId: checked.snapshot.intent.correlationId,
          fenceScope,
        })

        if (
          !queuedJobMatches(job, {
            tenantId: decoded.tenantId,
            idempotencyKey,
            fenceScope,
            correlationId: checked.snapshot.intent.correlationId,
            payload,
          })
        ) {
          return yield* Effect.fail(
            new InvoiceCommunicationConflict({ invoiceId: checked.invoiceId }),
          )
        }

        const delivery = yield* deliveries.insert(
          {
            deliveryId,
            tenantId: decoded.tenantId,
            communicationId: decoded.communicationId,
            documentArtifactId: checked.documentArtifactId,
            jobId: job.jobId,
            requestedBy: decoded.principal.userAccountId,
            status: "queued",
            attemptId: null,
            smtpMessageId: null,
            attemptGeneration: "0",
            leaseGeneration: "0",
            startedAt: null,
          } satisfies InvoiceDelivery,
          recipientHash,
        )

        if (delivery === null)
          return yield* Effect.fail(
            new InvoiceCommunicationConflict({ invoiceId: checked.invoiceId }),
          )

        return delivery
      }),
      "communication.invoice_delivery.queue",
    )
  })

  return {
    prepare,
    preview,
    getDelivery,
    listAttempts,
    listRecovery,
    recordRecoveryObservation,
    listRecoveryObservations,
    queueSend,
  } satisfies InvoiceCommunicationEvaluationService
})

export const InvoiceCommunicationEvaluationLive = Layer.effect(
  InvoiceCommunicationEvaluationService,
  makeInvoiceCommunicationEvaluationService,
)
