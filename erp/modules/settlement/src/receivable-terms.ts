import { and, eq } from "drizzle-orm"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"

import { partyPaymentTerms, paymentTerms } from "../../../../db/schema/settlement.ts"
import { Database } from "../../../../framework/foundation/mod.ts"

/** Composed by the runtime. The authorized order confirmation supplies its tenant and Party. */
const makeReceivableTermsReader = Effect.gen(function* () {
  const database = yield* Database

  return {
    read: Effect.fn("Settlement.readReceivableTerms")(function* (
      tenantId: string,
      partyId: string,
    ) {
      const [term] = yield* database.transaction(
        (tx) =>
          tx
            .select({
              termId: paymentTerms.id,
              name: paymentTerms.name,
              netDays: paymentTerms.netDays,
            })
            .from(partyPaymentTerms)
            .innerJoin(
              paymentTerms,
              and(
                eq(paymentTerms.tenantId, partyPaymentTerms.tenantId),
                eq(paymentTerms.id, partyPaymentTerms.paymentTermId),
              ),
            )
            .where(
              and(
                eq(partyPaymentTerms.tenantId, tenantId),
                eq(partyPaymentTerms.partyId, partyId),
                eq(partyPaymentTerms.side, "receivable"),
              ),
            )
            .for("share"),
        "settlement.receivable_terms.read",
      )

      return term ?? { termId: null, name: null, netDays: 0 }
    }),
  }
})

export const ReceivableTermsReader = Context.Service<
  Effect.Success<typeof makeReceivableTermsReader>
>("tumaata/Settlement/ReceivableTermsReader")

export const ReceivableTermsReaderLive = Layer.effect(
  ReceivableTermsReader,
  makeReceivableTermsReader,
)
