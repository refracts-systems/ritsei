import { and, asc, eq, gt } from "drizzle-orm"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"

import { invoiceRecoveryObservations } from "../../../../db/schema/communication.ts"
import { Database, DatabaseFailure, uuidv7 } from "../../../../framework/foundation/mod.ts"
import { InvoiceRecoveryObservation, InvoiceRecoveryObservationKind } from "./invoice-contract.ts"

type ObservationInput = {
  tenantId: string
  deliveryId: string
  attemptId: string
  idempotencyKey: string
  observerId: string
  sessionId: string
  observation: Schema.Schema.Type<typeof InvoiceRecoveryObservationKind>
  referenceId: string | null
}

export const makeInvoiceRecoveryStore = Effect.gen(function* () {
  const database = yield* Database

  const decode = (row: typeof invoiceRecoveryObservations.$inferSelect) =>
    Schema.decodeUnknownEffect(InvoiceRecoveryObservation)({
      observationId: row.id,
      tenantId: row.tenantId,
      deliveryId: row.deliveryId,
      attemptId: row.attemptId,
      observerId: row.observerId,
      observation: row.observation,
      referenceId: row.referenceId,
      createdAt: row.createdAt.toISOString(),
    }).pipe(
      Effect.mapError(
        (cause) => new DatabaseFailure({ operation: "communication.recovery.decode", cause }),
      ),
    )

  const findRequest = (tenantId: string, idempotencyKey: string) =>
    Effect.gen(function* () {
      const [row] = yield* database.query(
        (db) =>
          db
            .select()
            .from(invoiceRecoveryObservations)
            .where(
              and(
                eq(invoiceRecoveryObservations.tenantId, tenantId),
                eq(invoiceRecoveryObservations.idempotencyKey, idempotencyKey),
              ),
            ),
        "communication.recovery.find_request",
      )

      return row === undefined ? null : yield* decode(row)
    })

  const insert = (input: ObservationInput) =>
    Effect.gen(function* () {
      yield* database.query(
        (db) =>
          db
            .insert(invoiceRecoveryObservations)
            .values({ id: uuidv7(), ...input })
            .onConflictDoNothing(),
        "communication.recovery.insert",
      )

      return yield* findRequest(input.tenantId, input.idempotencyKey)
    })

  const list = (tenantId: string, deliveryId: string, cursor: string | null, limit: number) =>
    Effect.gen(function* () {
      const rows = yield* database.query(
        (db) =>
          db
            .select()
            .from(invoiceRecoveryObservations)
            .where(
              and(
                eq(invoiceRecoveryObservations.tenantId, tenantId),
                eq(invoiceRecoveryObservations.deliveryId, deliveryId),
                cursor === null ? undefined : gt(invoiceRecoveryObservations.id, cursor),
              ),
            )
            .orderBy(asc(invoiceRecoveryObservations.id))
            .limit(limit),
        "communication.recovery.list",
      )

      return yield* Effect.forEach(rows, decode)
    })

  return { findRequest, insert, list }
})
