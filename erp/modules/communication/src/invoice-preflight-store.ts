import { and, eq } from "drizzle-orm"
import * as Effect from "effect/Effect"

import { invoicePreflightResumes } from "../../../../db/schema/communication.ts"
import { Database, uuidv7 } from "../../../../framework/foundation/mod.ts"

export const makeInvoicePreflightStore = Effect.gen(function* () {
  const database = yield* Database

  const find = (tenantId: string, idempotencyKey: string) =>
    database
      .query(
        (db) =>
          db
            .select()
            .from(invoicePreflightResumes)
            .where(
              and(
                eq(invoicePreflightResumes.tenantId, tenantId),
                eq(invoicePreflightResumes.idempotencyKey, idempotencyKey),
              ),
            ),
        "communication.invoice_preflight.find",
      )
      .pipe(Effect.map((rows) => rows[0] ?? null))

  const insert = (input: Omit<typeof invoicePreflightResumes.$inferInsert, "id" | "createdAt">) =>
    database.query(
      (db) =>
        db
          .insert(invoicePreflightResumes)
          .values({ ...input, id: uuidv7() })
          .onConflictDoNothing(),
      "communication.invoice_preflight.insert",
    )

  const findById = (tenantId: string, resumeId: string) =>
    database
      .query(
        (db) =>
          db
            .select()
            .from(invoicePreflightResumes)
            .where(
              and(
                eq(invoicePreflightResumes.tenantId, tenantId),
                eq(invoicePreflightResumes.id, resumeId),
              ),
            ),
        "communication.invoice_preflight.find_id",
      )
      .pipe(Effect.map((rows) => rows[0] ?? null))

  return { find, findById, insert }
})
