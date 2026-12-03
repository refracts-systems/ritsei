# Durable Execution Architecture

> **Status:** Canonical
>
> **Related documents**
>
> - Messaging: [`./pgque-messaging.md`](./pgque-messaging.md)
> - State and consistency: [`./state-and-consistency.md`](./state-and-consistency.md)
> - Financial ledger: [`./financial-ledger.md`](./financial-ledger.md)
> - Process Studio semantics: [`./process-studio.md`](./process-studio.md)
> - Capability release and runtime governance:
>   [`../decisions/0020-adopt-capability-release-and-runtime-governance.md`](../decisions/archive/0020-adopt-capability-release-and-runtime-governance.md)
> - Active runtime: [`./architecture-spec-v4.md`](./architecture-spec-v4.md)
> - Async ADR:
>   [`../decisions/0004-separate-events-jobs-and-workflows.md`](../decisions/0004-separate-events-jobs-and-workflows.md)
> - Lease capability and fencing generation:
>   [`../decisions/0052-separate-lease-capability-and-fencing-generation.md`](../decisions/0052-separate-lease-capability-and-fencing-generation.md)
> - Per-job lease-generation invariants:
>   [`../decisions/0053-clarify-per-job-lease-generation-invariants.md`](../decisions/0053-clarify-per-job-lease-generation-invariants.md)
> - Fencing and idempotency identities:
>   [`../decisions/0054-keep-fencing-and-idempotency-identities-orthogonal.md`](../decisions/0054-keep-fencing-and-idempotency-identities-orthogonal.md)
> - Explicit fence scopes for shared job streams:
>   [`../decisions/0055-use-explicit-fence-scopes-for-shared-job-streams.md`](../decisions/0055-use-explicit-fence-scopes-for-shared-job-streams.md)

## Decision

tumaata uses different primitives for different semantics:

```text
Direct PostgreSQL transaction
-> synchronous business invariants

PgQue
-> durable event stream and fan-out

Job table
-> leased, scheduled, prioritized work

Lease semantics
-> random capability token for possession checks; monotonic generation for stale-writer fencing

pg_durable
-> checkpointed multi-step workflow
```

Effect fibers are not durable. A Stateful Entity Runtime owns selected active entity state and
serialization; it does not replace checkpointed multi-step workflow execution or durable
accepted-work semantics. TigerBeetle-backed financial operations use the financial-ledger protocol:
PostgreSQL intent, deterministic submission, engine outcome, projection, and reconciliation. They
must not be disguised as one direct PostgreSQL transaction.

## Compatibility Gate

`pg_durable` may become the workflow engine only after it:

- supports PostgreSQL 19;
- passes load and crash-recovery tests;
- provides observable workflow state;
- demonstrates safe migration and upgrade behavior.

Until then, a compatibility job layer remains available. The first bounded implementation uses the
`erp/modules/process` coordination owner and its PostgreSQL workflow-run and job tables, plus the
Messaging-owned transactional event outbox and consumer receipts. It does not claim that a worker or
`pg_durable` is authoritative. PgQue activation additionally requires the installer, ticker, grants,
upgrade, and adapter gate defined by
[ADR-0033](../decisions/0033-extend-order-lifecycle-and-gate-pgque.md).

A job's random lease token is an opaque capability checked by equality. It is not a formal fencing
proof. A side effect that can outlive a lease must use a monotonic lease generation at the actual
mutation boundary; the fenced resource stores its own highest accepted generation and rejects lower
values. The generation is monotonic for one fence scope, never resets while that scope exists, and is not
globally ordered across different scopes. A job row records the generation allocated for its current
acquisition. Checking the token only when completing the job is insufficient. Generation proves freshness, not logical operation identity; idempotency keys
must independently control replay and duplicate suppression. The capability-versus-fencing decision
is owned by [ADR-0052](../decisions/0052-separate-lease-capability-and-fencing-generation.md), its
invariants by [ADR-0053](../decisions/0053-clarify-per-job-lease-generation-invariants.md), and the
identity separation by [ADR-0054](../decisions/0054-keep-fencing-and-idempotency-identities-orthogonal.md).

Job timing uses one clock, the database's. Whether a job is due (`scheduled_at`) and whether a lease has
run out (`lease_until`) are decided in SQL with `now()`, and a lease is extended from `now()`, never from a
host's clock. Hosts do not share a clock: with a host clock, one running ahead could take a lease another
host still holds, and one running behind could miss a job that is due. Fencing keeps such a duplicate
run from corrupting data, but not from happening. A failed job is rescheduled with a delay
(`retryAfterMs`), and the database computes `scheduled_at` as `now()` plus that delay, so no caller
sends an instant. The financial reconcile job takes its delay from the instant Accounting stored for the next
attempt, which Accounting computes from its host clock; that one source of host-clock skew remains, and it
affects only when the retry runs. Audit timestamps (`updated_at`, workflow `completed_at`, event `occurred_at`) are not scheduling inputs.
Rule tests: `erp/modules/process/tests/jobs.postgres.test.ts` (a host ten minutes ahead cannot take a held
lease; a host an hour behind still sees a due job).
Decision: [ADR-0126](../decisions/0126-decide-job-timing-with-the-database-clock.md).

`ProcessService.completeFencedJob` additionally locks the scope counter and rejects a generation
superseded by another job in that scope. To protect a PostgreSQL mutation, the resource owner must
call it inside the same database transaction, validate the returned job's identity and scope, and
enforce its own durable fencing and idempotency rules before commit. A standalone completion call
does not fence a later transaction or an external side effect.

## Direct Transaction Examples

- post an invoice on the PostgreSQL profile;
- reserve stock;
- allocate a payment on its decided owner/profile;
- close a fiscal period;
- assign a critical role.

TigerBeetle-backed financial posting is a durable accepted-work protocol rather than a direct
PostgreSQL transaction; its exact scope is owned by [`financial-ledger.md`](./financial-ledger.md).

These operations must complete atomically before success is returned.

## Durable Workflow Examples

- tenant provisioning;
- month-end closing;
- bulk import;
- payment settlement;
- approval with timers;
- multi-step external integration.

## Workflow Requirements

Each workflow must define:

- idempotency key;
- step boundaries;
- retry policy;
- timeout policy;
- compensating action when applicable;
- observable progress;
- cancellation semantics;
- audit correlation.

A workflow must not replace a local transaction invariant.

The runtime must persist step state, execution context, idempotency keys, retry state, unknown
external outcomes, compensation progress, and manual-recovery state. Detailed Process Studio
release, promotion, authority, and observability semantics are governed by
[`../decisions/0020-adopt-capability-release-and-runtime-governance.md`](../decisions/archive/0020-adopt-capability-release-and-runtime-governance.md).

Typed action/event catalogs, Process IR, definition versioning, static validation, and compensation
semantics are owned by [`process-studio.md`](./process-studio.md). The durable engine must preserve
those semantics without becoming their source of truth.
