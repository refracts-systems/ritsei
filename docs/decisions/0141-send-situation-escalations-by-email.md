# ADR-0141: Send Situation Escalations by E-mail

- Status: Proposed
- Date: 2026-11-29
- Amends: ADR-0129 (escalation notifies in the application only)
- Compatible with: ADR-0083, ADR-0138
- Supersedes: None
- Superseded by: None
- Changes: None

> **Related documents**
>
> - ADR index: [`./README.md`](./README.md)
> - Situations: [`./0129-adopt-situations-escalation-and-follow.md`](./0129-adopt-situations-escalation-and-follow.md)
> - Communication: [`../architecture/communication.md`](../architecture/communication.md)

## Context

An escalation reaches the flow owner and the supervisor only through the in-app inbox. Communication
renders and sends e-mail only with test transports, and no provider, outbox consumer, retry job, or
address source for a user exists.

## Decision (proposed)

1. **Situations publishes an escalation event** through the outbox, in the same transaction as the
   escalation. It never calls a provider.
2. **Communication consumes it once** and sends one message per recipient and escalation level, with an
   idempotency key of situation, level, and recipient. Attempts are recorded in the log of ADR-0138.
3. **Retry is bounded.** A failed or unknown attempt retries with backoff up to a fixed count, then
   stays for an operator; an unknown attempt is reconciled before a resend.
4. **The provider is a port.** A provider adapter and its credentials are a deployment concern and are
   chosen with the owner; no tenant-provided templates or scripts run.
5. **A user's address comes from identity**, and a user without one is skipped and shown as skipped.

## Alternatives Considered

- **Situations sends directly.** Rejected: provider calls would join a business transaction.
- **A daily digest instead of per escalation.** Smaller volume but later; the owner may prefer it.

## Questions for the owner

1. Which provider (SMTP relay, SES, other)?
2. Per escalation (proposed) or a daily digest?
3. How many retries, over what period, before an operator is asked?

## Validation

- An escalation sends one message per recipient once, even if the sweep and the consumer run twice.
- A provider failure never fails the escalation, and the attempt is visible.
