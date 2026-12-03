import { and, asc, eq } from "drizzle-orm"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"

import { deliveryAttempts } from "../../../../db/schema/communication.ts"
import {
  Database,
  type DatabaseFailure,
  DeliveryAttempt,
} from "../../../../framework/foundation/mod.ts"

/**
 * The delivery attempts of communications, appended and never changed (ADR-0138). The number of an
 * attempt is unique per communication, so two sends cannot record the same one.
 */
export interface CommunicationAttemptLog {
  readonly append: (attempt: DeliveryAttempt) => Effect.Effect<void, DatabaseFailure>
  readonly list: (
    tenantId: string,
    communicationId: string,
  ) => Effect.Effect<ReadonlyArray<DeliveryAttempt>, DatabaseFailure | Schema.SchemaError>
}

export const CommunicationAttemptLog = Context.Service<CommunicationAttemptLog>(
  "tumaata/CommunicationAttemptLog",
)

export const makePostgresAttemptLog = Effect.gen(function* () {
  const database = yield* Database

  const append = (attempt: DeliveryAttempt) =>
    database.query(
      (db) =>
        db.insert(deliveryAttempts).values({
          ...attempt,
          startedAt: new Date(attempt.startedAt),
          completedAt: attempt.completedAt === null ? null : new Date(attempt.completedAt),
        }),
      "communication.attempt.append",
    )

  const list = (tenantId: string, communicationId: string) =>
    Effect.gen(function* () {
      const rows = yield* database.query(
        (db) =>
          db
            .select()
            .from(deliveryAttempts)
            .where(
              and(
                eq(deliveryAttempts.tenantId, tenantId),
                eq(deliveryAttempts.communicationId, communicationId),
              ),
            )
            .orderBy(asc(deliveryAttempts.attemptNumber)),
        "communication.attempt.list",
      )

      return yield* Effect.forEach(rows, ({ createdAt: _createdAt, ...row }) =>
        Schema.decodeUnknownEffect(DeliveryAttempt)({
          ...row,
          startedAt: row.startedAt.toISOString(),
          completedAt: row.completedAt?.toISOString() ?? null,
        }),
      )
    })

  return { append: (attempt: DeliveryAttempt) => Effect.asVoid(append(attempt)), list }
})

export const CommunicationAttemptLogLive = Layer.effect(
  CommunicationAttemptLog,
  makePostgresAttemptLog,
)
