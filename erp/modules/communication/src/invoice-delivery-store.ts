import { and, asc, eq, gt, lte, sql } from "drizzle-orm"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"

import { invoiceDeliveries, invoiceMessages } from "../../../../db/schema/communication.ts"
import { Database, DatabaseFailure } from "../../../../framework/foundation/mod.ts"
import { InvoiceDelivery } from "./invoice-contract.ts"

export const makeInvoiceDeliveryStore = Effect.gen(function* () {
  const database = yield* Database

  const decode = (row: typeof invoiceDeliveries.$inferSelect) =>
    Schema.decodeUnknownEffect(InvoiceDelivery)({
      deliveryId: row.id,
      tenantId: row.tenantId,
      communicationId: row.communicationId,
      documentArtifactId: row.documentArtifactId,
      jobId: row.jobId,
      requestedBy: row.requestedBy,
      status: row.status,
      attemptId: row.attemptId,
      smtpMessageId: row.smtpMessageId,
      attemptGeneration: row.attemptGeneration,
      leaseGeneration: row.leaseGeneration,
      startedAt: row.startedAt?.toISOString() ?? null,
    }).pipe(
      Effect.mapError(
        (cause) =>
          new DatabaseFailure({ operation: "communication.invoice_delivery.decode", cause }),
      ),
    )

  const lockMessage = (tenantId: string, communicationId: string) =>
    database
      .query(
        (db) =>
          db
            .select({ id: invoiceMessages.id })
            .from(invoiceMessages)
            .where(
              and(eq(invoiceMessages.tenantId, tenantId), eq(invoiceMessages.id, communicationId)),
            )
            .for("update"),
        "communication.invoice_delivery.lock_message",
      )
      .pipe(Effect.map((rows) => rows.length === 1))

  const find = (tenantId: string, communicationId: string) =>
    Effect.gen(function* () {
      const [row] = yield* database.query(
        (db) =>
          db
            .select()
            .from(invoiceDeliveries)
            .where(
              and(
                eq(invoiceDeliveries.tenantId, tenantId),
                eq(invoiceDeliveries.communicationId, communicationId),
              ),
            ),
        "communication.invoice_delivery.find",
      )

      if (row === undefined) return null

      return yield* decode(row)
    })

  const listRecovery = (tenantId: string, cursor: string | null, limit: number) =>
    database.query(
      (db) =>
        db
          .select({ id: invoiceDeliveries.id, communicationId: invoiceDeliveries.communicationId })
          .from(invoiceDeliveries)
          .where(
            and(
              eq(invoiceDeliveries.tenantId, tenantId),
              eq(invoiceDeliveries.status, "reconciling"),
              cursor === null ? undefined : gt(invoiceDeliveries.id, cursor),
            ),
          )
          .orderBy(asc(invoiceDeliveries.id))
          .limit(limit),
      "communication.invoice_delivery.list_recovery",
    )

  const lockDelivery = (tenantId: string, deliveryId: string) =>
    Effect.gen(function* () {
      const [row] = yield* database.query(
        (db) =>
          db
            .select()
            .from(invoiceDeliveries)
            .where(
              and(eq(invoiceDeliveries.tenantId, tenantId), eq(invoiceDeliveries.id, deliveryId)),
            )
            .for("update"),
        "communication.invoice_delivery.lock",
      )

      return row === undefined ? null : yield* decode(row)
    })

  const start = (
    tenantId: string,
    deliveryId: string,
    attemptId: string,
    generation: string,
    smtpMessageId: string,
  ) =>
    Effect.gen(function* () {
      const [row] = yield* database.query(
        (db) =>
          db
            .update(invoiceDeliveries)
            .set({
              status: "sending",
              attemptId,
              smtpMessageId,
              attemptGeneration: generation,
              leaseGeneration: generation,
              startedAt: sql`now()`,
            })
            .where(
              and(
                eq(invoiceDeliveries.tenantId, tenantId),
                eq(invoiceDeliveries.id, deliveryId),
                eq(invoiceDeliveries.status, "queued"),
              ),
            )
            .returning(),
        "communication.invoice_delivery.start",
      )

      return row === undefined ? null : yield* decode(row)
    })

  const finish = (
    tenantId: string,
    deliveryId: string,
    attemptId: string,
    generation: string,
    status: "accepted" | "failed" | "reconciling",
  ) =>
    Effect.gen(function* () {
      const [row] = yield* database.query(
        (db) =>
          db
            .update(invoiceDeliveries)
            .set({ status, leaseGeneration: generation })
            .where(
              and(
                eq(invoiceDeliveries.tenantId, tenantId),
                eq(invoiceDeliveries.id, deliveryId),
                eq(invoiceDeliveries.status, "sending"),
                eq(invoiceDeliveries.attemptId, attemptId),
                lte(invoiceDeliveries.leaseGeneration, generation),
              ),
            )
            .returning(),
        "communication.invoice_delivery.finish",
      )

      return row === undefined ? null : yield* decode(row)
    })

  const insert = (delivery: InvoiceDelivery, recipientHash: string) =>
    Effect.gen(function* () {
      yield* database.query(
        (db) =>
          db
            .insert(invoiceDeliveries)
            .values({
              id: delivery.deliveryId,
              tenantId: delivery.tenantId,
              communicationId: delivery.communicationId,
              documentArtifactId: delivery.documentArtifactId,
              recipientHash,
              jobId: delivery.jobId,
              requestedBy: delivery.requestedBy,
              status: delivery.status,
              attemptId: delivery.attemptId,
              attemptGeneration: delivery.attemptGeneration,
              leaseGeneration: delivery.leaseGeneration,
              startedAt: delivery.startedAt === null ? null : new Date(delivery.startedAt),
            })
            .onConflictDoNothing(),
        "communication.invoice_delivery.insert",
      )

      return yield* find(delivery.tenantId, delivery.communicationId)
    })

  return { lockMessage, find, listRecovery, insert, lockDelivery, start, finish }
})
