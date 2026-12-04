import * as Context from "effect/Context"
import type * as Effect from "effect/Effect"
import type { DatabaseFailure } from "../../../../framework/foundation/mod.ts"

export interface ReceivableTerms {
  readonly termId: string | null
  readonly name: string | null
  readonly netDays: number
}

export const OrderReceivableTerms = Context.Service<{
  readonly read: (
    tenantId: string,
    partyId: string,
  ) => Effect.Effect<ReceivableTerms, DatabaseFailure>
}>("tumaata/Sales/OrderReceivableTerms")
