import type * as Effect from "effect/Effect"

import type { DatabaseFailure } from "../../../../framework/foundation/mod.ts"
import type {
  InvoiceCommunicationConflict,
  InvoiceCommunicationPreview,
} from "./invoice-contract.ts"

export interface InvoiceCommunicationStore {
  readonly find: (
    tenantId: string,
    communicationId: string,
  ) => Effect.Effect<InvoiceCommunicationPreview | null, DatabaseFailure>
  readonly findRequest: (
    tenantId: string,
    idempotencyKey: string,
  ) => Effect.Effect<InvoiceCommunicationPreview | null, DatabaseFailure>
  readonly put: (
    preview: InvoiceCommunicationPreview,
  ) => Effect.Effect<InvoiceCommunicationPreview, DatabaseFailure | InvoiceCommunicationConflict>
}
