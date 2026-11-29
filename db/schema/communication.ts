import { sql } from "drizzle-orm"
import { check, integer, pgSchema, text, timestamp, unique, uuid } from "drizzle-orm/pg-core"

import { tenants } from "./auth.ts"
import { createdAt } from "./common.ts"

export const communicationSchema = pgSchema("communication")

/** Every delivery attempt of a communication, appended and never changed (ADR-0138). */
export const deliveryAttempts = communicationSchema.table(
  "delivery_attempts",
  {
    attemptId: uuid("attempt_id").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    communicationId: uuid("communication_id").notNull(),
    attemptNumber: integer("attempt_number").notNull(),
    providerId: text("provider_id").notNull(),
    status: text("status").notNull(),
    providerMessageId: text("provider_message_id"),
    providerEvidenceId: uuid("provider_evidence_id"),
    failureCode: text("failure_code"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    unique("delivery_attempts_number_key").on(
      table.tenantId,
      table.communicationId,
      table.attemptNumber,
    ),
    check("delivery_attempts_number_check", sql`${table.attemptNumber} > 0`),
    check(
      "delivery_attempts_status_check",
      sql`${table.status} in ('planned', 'sending', 'accepted', 'delivered', 'bounced', 'rejected', 'complained', 'failed', 'unknown')`,
    ),
  ],
)
