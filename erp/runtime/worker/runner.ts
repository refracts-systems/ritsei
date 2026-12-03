import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Match from "effect/Match"
import * as Layer from "effect/Layer"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Option from "effect/Option"

import { FencingContextService } from "../../../framework/foundation/mod.ts"
import {
  FinancialOperationJobPayload,
  FinancialOperationService,
} from "../../modules/accounting/mod.ts"
import { ProcessFinancialJobTypes, ProcessService } from "../../modules/process/mod.ts"

const Uuid = Schema.String.check(Schema.isUUID())
const NonEmptyString = Schema.String.check(Schema.isPattern(/\S/))

export const FinancialWorkerInput = Schema.Struct({
  tenantId: Uuid,
  workerId: NonEmptyString,
})

export type FinancialWorkerInput = Schema.Schema.Type<typeof FinancialWorkerInput>

export const FinancialWorkerRun = Schema.Struct({
  status: Schema.Literals(["idle", "completed", "retrying", "failed"]),
  jobId: Schema.NullOr(Uuid),
  operationId: Schema.NullOr(NonEmptyString),
})

export type FinancialWorkerRun = Schema.Schema.Type<typeof FinancialWorkerRun>

export const WorkerFailpointName = Schema.Literals([
  "after_lease_before_accounting",
  "after_accounting_before_job_completion",
  "before_job_completion",
  "before_job_failure",
])

export type WorkerFailpointName = Schema.Schema.Type<typeof WorkerFailpointName>

export class WorkerInjectedFailure extends Schema.TaggedError<WorkerInjectedFailure>()(
  "WorkerInjectedFailure",
  { point: WorkerFailpointName },
) {}

export interface WorkerFailpointService {
  readonly hit: (point: WorkerFailpointName) => Effect.Effect<void, WorkerInjectedFailure>
}

export const WorkerFailpointService =
  Context.Service<WorkerFailpointService>("tumaata/WorkerFailpoint")

export const makeWorkerFailpointLayer = (points: Iterable<WorkerFailpointName>) => {
  const remaining = new Set(points)

  return Layer.succeed(WorkerFailpointService, {
    hit: (point: WorkerFailpointName) =>
      remaining.delete(point) ? Effect.fail(new WorkerInjectedFailure({ point })) : Effect.void,
  })
}

type FinancialOperationFailure = Effect.Error<
  ReturnType<FinancialOperationService["submitFinancialOperation"]>
>

const isPermanentFinancialOperationFailure = (error: FinancialOperationFailure): boolean =>
  Match.valueTags(error, {
    FinancialOperationFenceRejected: () => true,
    FinancialOperationNotFound: () => true,
    SchemaError: () => true,
    AuthorizationDenied: () => false,
    EventIdempotencyConflict: () => false,
    FinancialLedgerNotConfigured: () => false,
    FinancialLedgerNotActivated: () => false,
    FinancialOperationReconciliationConflict: () => false,
    DatabaseFailure: () => false,
    FinancialOperationInjectedFailure: () => false,
  })

/** A claimed job is leased, and ProcessJob requires a leased job to carry its lease token. */
const leaseTokenOf = (job: { readonly leaseToken: string | null }) =>
  job.leaseToken === null
    ? Effect.die(new Error("claimed job has no lease token"))
    : Effect.succeed(job.leaseToken)

/**
 * The wait until an instant that Accounting stored for the next reconciliation attempt. That
 * instant is computed by Accounting from its host clock, so this still reads the host clock; only
 * the job itself is rescheduled with the database clock.
 */
const delayUntil = (instant: string) =>
  Math.min(2_147_483_647, Math.max(0, Date.parse(instant) - Date.now()))

export const runFinancialOperationOnce = (
  input: Schema.Codec.Encoded<typeof FinancialWorkerInput>,
) =>
  Effect.gen(function* () {
    const decoded = yield* Schema.decodeUnknownEffect(FinancialWorkerInput)(input)
    const process = yield* ProcessService
    const accounting = yield* FinancialOperationService
    const failpointOption = yield* Effect.serviceOption(WorkerFailpointService)

    const hit = (point: WorkerFailpointName) =>
      Option.isSome(failpointOption) ? failpointOption.value.hit(point) : Effect.void

    let job = yield* process.claimJob({
      tenantId: decoded.tenantId,
      workerId: decoded.workerId,
      jobType: ProcessFinancialJobTypes.submit,
    })

    if (job === null) {
      job = yield* process.claimJob({
        tenantId: decoded.tenantId,
        workerId: decoded.workerId,
        jobType: ProcessFinancialJobTypes.reconcile,
      })
    }

    if (job === null) return { status: "idle", jobId: null, operationId: null } as const
    const leaseToken = yield* leaseTokenOf(job)
    yield* hit("after_lease_before_accounting")

    const payload = yield* Schema.decodeUnknownEffect(FinancialOperationJobPayload)(job.payload)

    const operation =
      job.jobType === ProcessFinancialJobTypes.reconcile
        ? accounting.reconcileFinancialOperation(payload)
        : accounting.submitFinancialOperation(payload)

    const fencedOperation = operation.pipe(
      Effect.provideService(FencingContextService, {
        scope: job.fenceScope,
        generation: job.leaseGeneration,
      }),
    )

    const heartbeat = Effect.forever(
      Effect.sleep("1 minute").pipe(
        Effect.andThen(
          process.renewJob({
            tenantId: decoded.tenantId,
            workerId: decoded.workerId,
            jobId: job.jobId,
            leaseToken,
            leaseGeneration: job.leaseGeneration,
          }),
        ),
        Effect.asVoid,
      ),
    )

    const result = yield* Effect.raceAllFirst([Effect.result(fencedOperation), heartbeat])

    if (Result.isSuccess(result)) {
      const value = result.success
      yield* hit("after_accounting_before_job_completion")

      if (value.status === "unknown" && job.jobType === ProcessFinancialJobTypes.reconcile) {
        yield* hit("before_job_failure")
        yield* process.failJob({
          tenantId: decoded.tenantId,
          workerId: decoded.workerId,
          jobId: job.jobId,
          leaseToken,
          leaseGeneration: job.leaseGeneration,
          error: "financial_operation_unknown",
          retryAfterMs: delayUntil(value.scheduledAt),
        })

        return {
          status: "retrying" as const,
          jobId: job.jobId,
          operationId: value.operationId,
        }
      }

      if (
        value.status === "reconciled" ||
        value.status === "rejected" ||
        value.status === "manual_recovery" ||
        value.status === "unknown"
      ) {
        yield* hit("before_job_completion")
        yield* process.completeJob({
          tenantId: decoded.tenantId,
          workerId: decoded.workerId,
          jobId: job.jobId,
          leaseToken,
          leaseGeneration: job.leaseGeneration,
        })

        return {
          status: value.status === "unknown" ? ("retrying" as const) : ("completed" as const),
          jobId: job.jobId,
          operationId: value.operationId,
        }
      }

      yield* hit("before_job_failure")
      yield* process.failJob({
        tenantId: decoded.tenantId,
        workerId: decoded.workerId,
        jobId: job.jobId,
        leaseToken,
        leaseGeneration: job.leaseGeneration,
        error: `financial_operation_${value.status}`,
        retryAfterMs: delayUntil(value.scheduledAt),
      })

      return {
        status: "retrying" as const,
        jobId: job.jobId,
        operationId: value.operationId,
      }
    }

    const error = result.failure
    const permanent = isPermanentFinancialOperationFailure(error)
    yield* hit("before_job_failure")
    yield* process.failJob({
      tenantId: decoded.tenantId,
      workerId: decoded.workerId,
      jobId: job.jobId,
      leaseToken,
      leaseGeneration: job.leaseGeneration,
      error: `financial_operation_${error._tag}`,
      retryAfterMs: permanent ? null : 5_000,
    })

    return {
      status: permanent ? ("failed" as const) : ("retrying" as const),
      jobId: job.jobId,
      operationId: payload.operationId,
    }
  })
