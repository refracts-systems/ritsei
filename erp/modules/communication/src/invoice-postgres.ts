import { and, eq } from "drizzle-orm"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"

import { invoiceMessages } from "../../../../db/schema/communication.ts"
import { Database, DatabaseFailure } from "../../../../framework/foundation/mod.ts"
import { InvoiceCommunicationConflict, InvoiceCommunicationPreview } from "./invoice-contract.ts"
import type { InvoiceCommunicationStore } from "./invoice-store.ts"

export const makePostgresInvoiceCommunicationStore = Effect.gen(function* () {
  const database = yield* Database

  const findWhere = (tenantId: string, condition: ReturnType<typeof eq>) =>
    Effect.gen(function* () {
      const [row] = yield* database.query(
        (db) =>
          db
            .select()
            .from(invoiceMessages)
            .where(and(eq(invoiceMessages.tenantId, tenantId), condition)),
        "communication.invoice_message.find",
      )

      if (row === undefined) return null

      return yield* Schema.decodeUnknownEffect(InvoiceCommunicationPreview)({
        communicationId: row.id,
        tenantId: row.tenantId,
        invoiceId: row.invoiceId,
        contactId: row.contactId,
        requestedBy: row.requestedBy,
        documentArtifactId: row.documentArtifactId,
        documentHash: row.documentHash,
        snapshot: row.snapshot,
      }).pipe(
        Effect.mapError(
          (cause) =>
            new DatabaseFailure({ operation: "communication.invoice_message.decode", cause }),
        ),
      )
    })

  const find: InvoiceCommunicationStore["find"] = (tenantId, communicationId) =>
    findWhere(tenantId, eq(invoiceMessages.id, communicationId))

  const findRequest: InvoiceCommunicationStore["findRequest"] = (tenantId, key) =>
    findWhere(tenantId, eq(invoiceMessages.idempotencyKey, key))

  const put: InvoiceCommunicationStore["put"] = (preview) =>
    database.withTransaction(
      Effect.gen(function* () {
        const snapshot = yield* Schema.decodeUnknownEffect(Schema.Json)(preview.snapshot).pipe(
          Effect.mapError(
            (cause) =>
              new DatabaseFailure({ operation: "communication.invoice_message.encode", cause }),
          ),
        )

        yield* database.query(
          (db) =>
            db
              .insert(invoiceMessages)
              .values({
                id: preview.communicationId,
                tenantId: preview.tenantId,
                invoiceId: preview.invoiceId,
                contactId: preview.contactId,
                idempotencyKey: preview.snapshot.intent.idempotencyKey,
                requestedBy: preview.requestedBy,
                documentArtifactId: preview.documentArtifactId,
                documentHash: preview.documentHash,
                snapshot,
              })
              .onConflictDoNothing(),
          "communication.invoice_message.insert",
        )

        const stored = yield* findRequest(preview.tenantId, preview.snapshot.intent.idempotencyKey)

        if (
          stored === null ||
          stored.invoiceId !== preview.invoiceId ||
          stored.contactId !== preview.contactId
        ) {
          return yield* Effect.fail(
            new InvoiceCommunicationConflict({ invoiceId: preview.invoiceId }),
          )
        }

        return stored
      }),
      "communication.invoice_message.prepare",
    )

  return { find, findRequest, put } satisfies InvoiceCommunicationStore
})
