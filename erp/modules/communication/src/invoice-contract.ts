import * as Context from "effect/Context"
import type * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"

import {
  CommunicationArtifact,
  CommunicationIntent,
  DatabaseFailure,
  type DeliveryAttempt,
  DocumentHashFailure,
  InstantString,
  PreparedEmail,
  RecipientSnapshot,
  SmtpMessageId,
  Uuid,
} from "../../../../framework/foundation/mod.ts"
import { Principal } from "../../../../framework/modules/auth/mod.ts"
import type { AuthorizationDenied } from "../../../../framework/modules/authorization/mod.ts"
import { CommunicationNotFound } from "./errors.ts"

const RequestKey = Schema.String.check(
  Schema.makeFilter((value) => /\S/.test(value) && value.length <= 256, {
    expected: "a nonblank request key of at most 256 characters",
  }),
)

export const PrepareInvoiceCommunicationInput = Schema.Struct({
  principal: Principal,
  tenantId: Uuid,
  invoiceId: Uuid,
  contactId: Uuid,
  idempotencyKey: RequestKey,
})

export const ReadInvoiceCommunicationInput = Schema.Struct({
  principal: Principal,
  tenantId: Uuid,
  communicationId: Uuid,
})

export const QueueInvoiceCommunicationInput = Schema.Struct({
  ...ReadInvoiceCommunicationInput.fields,
  previewedArtifactId: Uuid,
})

export const ListInvoiceRecoveryInput = Schema.Struct({
  principal: Principal,
  tenantId: Uuid,
  cursor: Schema.NullOr(Uuid),
  limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
})

export const InvoiceRecoveryObservationKind = Schema.Literals([
  "inconclusive",
  "provider_accepted_reported",
  "provider_not_accepted_reported",
  "sender_stopped_reported",
])

export const RecordInvoiceRecoveryObservationInput = Schema.Struct({
  ...ReadInvoiceCommunicationInput.fields,
  idempotencyKey: RequestKey,
  observation: InvoiceRecoveryObservationKind,
  referenceId: Schema.NullOr(Uuid),
}).check(
  Schema.makeFilter((input) => input.observation === "inconclusive" || input.referenceId !== null, {
    expected: "an opaque reference for a reported provider or sender observation",
  }),
)

export const ListInvoiceRecoveryObservationsInput = Schema.Struct({
  ...ReadInvoiceCommunicationInput.fields,
  cursor: Schema.NullOr(Uuid),
  limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
})

export const InvoiceRecoveryObservation = Schema.Struct({
  observationId: Uuid,
  tenantId: Uuid,
  deliveryId: Uuid,
  attemptId: Uuid,
  observerId: RequestKey,
  observation: InvoiceRecoveryObservationKind,
  referenceId: Schema.NullOr(Uuid),
  createdAt: InstantString,
})

export type InvoiceRecoveryObservation = Schema.Schema.Type<typeof InvoiceRecoveryObservation>

export const InvoiceRecoveryObservationsPage = Schema.Struct({
  observations: Schema.Array(InvoiceRecoveryObservation),
  nextCursor: Schema.NullOr(Uuid),
})

export type InvoiceRecoveryObservationsPage = Schema.Schema.Type<
  typeof InvoiceRecoveryObservationsPage
>

export const InvoiceDelivery = Schema.Struct({
  deliveryId: Uuid,
  tenantId: Uuid,
  communicationId: Uuid,
  documentArtifactId: Uuid,
  jobId: Uuid,
  requestedBy: Schema.String,
  status: Schema.Literals(["queued", "sending", "reconciling", "accepted", "failed"]),
  attemptId: Schema.NullOr(Uuid),
  smtpMessageId: Schema.NullOr(SmtpMessageId),
  attemptGeneration: Schema.String,
  leaseGeneration: Schema.String,
  startedAt: Schema.NullOr(Schema.String),
})

export type InvoiceDelivery = Schema.Schema.Type<typeof InvoiceDelivery>

export const InvoiceRecoveryPage = Schema.Struct({
  deliveries: Schema.Array(InvoiceDelivery),
  nextCursor: Schema.NullOr(Uuid),
})

export type InvoiceRecoveryPage = Schema.Schema.Type<typeof InvoiceRecoveryPage>

export const InvoiceCommunicationSnapshot = Schema.Struct({
  intent: CommunicationIntent,
  recipients: RecipientSnapshot,
  artifact: CommunicationArtifact,
  preparedEmail: PreparedEmail,
})

export type InvoiceCommunicationSnapshot = Schema.Schema.Type<typeof InvoiceCommunicationSnapshot>

export const InvoiceCommunicationPreview = Schema.Struct({
  communicationId: Uuid,
  tenantId: Uuid,
  invoiceId: Uuid,
  contactId: Uuid,
  requestedBy: Schema.String,
  documentArtifactId: Uuid,
  documentHash: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
  snapshot: InvoiceCommunicationSnapshot,
})

export type InvoiceCommunicationPreview = Schema.Schema.Type<typeof InvoiceCommunicationPreview>

export class InvoiceCommunicationUnavailable extends Schema.TaggedError<InvoiceCommunicationUnavailable>()(
  "InvoiceCommunicationUnavailable",
  { invoiceId: Uuid, reason: Schema.Literals(["artifact", "contact", "content"]) },
) {}

export class InvoiceCommunicationConflict extends Schema.TaggedError<InvoiceCommunicationConflict>()(
  "InvoiceCommunicationConflict",
  { invoiceId: Uuid },
) {}

export class InvoiceRecoveryObservationConflict extends Schema.TaggedError<InvoiceRecoveryObservationConflict>()(
  "InvoiceRecoveryObservationConflict",
  { communicationId: Uuid },
) {}

type Failure =
  | AuthorizationDenied
  | CommunicationNotFound
  | import("./errors.ts").CommunicationPreviewStale
  | DatabaseFailure
  | DocumentHashFailure
  | InvoiceCommunicationUnavailable
  | InvoiceCommunicationConflict
  | InvoiceRecoveryObservationConflict
  | import("./errors.ts").CommunicationStateFailure
  | import("../../../../framework/foundation/mod.ts").CommunicationRenderFailure
  | Schema.SchemaError

/** Evaluation-only preview and durable enqueue; no provider is called. */
export interface InvoiceCommunicationEvaluationService {
  readonly prepare: (
    input: Schema.Codec.Encoded<typeof PrepareInvoiceCommunicationInput>,
  ) => Effect.Effect<InvoiceCommunicationPreview, Failure>
  readonly preview: (
    input: Schema.Codec.Encoded<typeof ReadInvoiceCommunicationInput>,
  ) => Effect.Effect<InvoiceCommunicationPreview, Failure>
  readonly queueSend: (
    input: Schema.Codec.Encoded<typeof QueueInvoiceCommunicationInput>,
  ) => Effect.Effect<InvoiceDelivery, Failure>
  readonly getDelivery: (
    input: Schema.Codec.Encoded<typeof ReadInvoiceCommunicationInput>,
  ) => Effect.Effect<InvoiceDelivery | null, Failure>
  readonly listAttempts: (
    input: Schema.Codec.Encoded<typeof ReadInvoiceCommunicationInput>,
  ) => Effect.Effect<ReadonlyArray<DeliveryAttempt>, Failure>
  readonly listRecovery: (
    input: Schema.Codec.Encoded<typeof ListInvoiceRecoveryInput>,
  ) => Effect.Effect<InvoiceRecoveryPage, Failure>
  readonly recordRecoveryObservation: (
    input: Schema.Codec.Encoded<typeof RecordInvoiceRecoveryObservationInput>,
  ) => Effect.Effect<InvoiceRecoveryObservation, Failure>
  readonly listRecoveryObservations: (
    input: Schema.Codec.Encoded<typeof ListInvoiceRecoveryObservationsInput>,
  ) => Effect.Effect<InvoiceRecoveryObservationsPage, Failure>
}

export const InvoiceCommunicationEvaluationService =
  Context.Service<InvoiceCommunicationEvaluationService>(
    "tumaata/InvoiceCommunicationEvaluationService",
  )
