# Invoice Communication Recovery Rehearsal

> **Status:** Evaluation procedure for a disposable, nonproduction environment.
>
> **Related documents:** [Communication architecture](../architecture/communication.md),
> [durable execution](../architecture/durable-execution.md),
> [ADR-0148](../decisions/0148-stage-durable-invoice-communication.md),
> [ADR-0151](../decisions/0151-resume-invoice-preflight-jobs.md).

## Scope and prerequisites

Use only a disposable database, synthetic invoice and contact, and an isolated test SMTP server.
The evaluation HTTP group and worker are not registered in the production runtime. This procedure
does not activate them, approve a deployment, or establish that a real provider accepted a message.
Never use a customer address or credentials to rehearse it.

The operator needs an authenticated principal and the tenant-scoped Communication read, Billing
document-read, and Party read capabilities. Recording an observation additionally requires
Communication send. Resuming a preflight job additionally requires Communication send and Process
runtime retry. The service rechecks owner access and current authorization; possession of an ID is
not authorization. Requests to the evaluation HTTP group use the tenant header and bearer session.

## Identify the state

1. Read `GET /communication/invoice-previews/{communicationId}/delivery` and
   `GET /communication/invoice-previews/{communicationId}/attempts`. Record the delivery status,
   job status and generation, and attempt IDs and statuses in the incident record. The delivery and
   Process job are distinct; a queued delivery can have a job in `manual_recovery`.
2. For unresolved submissions, `GET /communication/invoice-recovery` lists `reconciling`
   deliveries. Follow `nextCursor` until null; each page has a maximum of 100 entries. The queue
   changes while scanning, so start another scan to find older IDs that entered it afterward.
3. `accepted` means the SMTP server accepted the submission, not that a person received or read it.
   `reconciling` or an `unknown` attempt means the outcome remains uncertain. A lease expiry or a
   timeout does not prove non-acceptance or prove that the old sender can no longer submit.

## Exhausted preflight before submission

If a preview was stored before ADR-0153, its former communication header makes it ineligible for
new delivery. If no delivery was queued, prepare and review a new preview with a new request key.
A delivery already queued with the former header fails preflight before opening an SMTP attempt
and keeps its original delivery identity. A new preview does not release the existing delivery's
artifact and recipient reservation. Preserve its history for manual review. If an attempt already
started, follow the uncertain-outcome procedure below.

If the delivery is `queued`, the job is `manual_recovery`, and there is no attempt, investigate the
preflight failure and correct its cause in the evaluation environment. After re-reading the current
job generation, an authorized operator can call
`POST /communication/invoice-previews/{communicationId}/resume-preflight` with `jobGeneration`,
`idempotencyKey`, and a nonblank `reason`. Reuse the same key and payload to reconcile an uncertain
response; a different request must use a different key. The service locks and rechecks the job and
delivery, so a stale generation or an existing submission attempt is rejected. Inspect the delivery
and job again after the request. Do not use this procedure for an unknown SMTP outcome.

## Uncertain SMTP outcome

Leave the delivery in `reconciling`. Do not resend merely because a lease expired, a response was
lost, or a provider search found no message. Preserve the existing attempt and identify the old
worker and any external evidence through the deployment's approved procedures. Sender quiescence
and provider evidence must be established independently; the evaluation service cannot verify
either. If either cannot be established, the outcome remains unresolved.

Search relay evidence using the MIME `Message-ID` stored before SMTP submission. The authorized
delivery and attempt views expose it as `smtpMessageId`. Older attempts may have no stored value.
A relay can rewrite the ID, so verify that the selected provider retains it or records the
mapping. An absent search result leaves the outcome uncertain.

An authorized operator may append a report using
`POST /communication/invoice-previews/{communicationId}/recovery-observations` with an
`idempotencyKey`, `observation`, and `referenceId`. The supported reports are `inconclusive`,
`provider_accepted_reported`, `provider_not_accepted_reported`, and `sender_stopped_reported`.
`referenceId` is null only for `inconclusive`; other reports require an opaque UUID referring to
evidence managed outside this API. Repeating the same request key and payload returns the existing
report; changing the facts with that key conflicts. Read reports with the corresponding `GET` route.
These records are assertions, not verification: recording them does not change status, authorize a
resend, or establish quiescence. The current evaluation service has no command to resolve an unknown
outcome or perform a risk-accepted resend.

## Staging profile and evidence

[ADR-0155](../decisions/0155-stage-invoice-delivery-with-restore-reconciliation.md) selects an isolated
Linux staging deployment with API, worker, and PostgreSQL PITR, synthetic tenants only, and a separate
sending subdomain with SPF and DKIM. Use Mailpit for routine checks and one real SMTP relay with
searchable message logs and event webhooks for final verification. Restrict the final
recipient list to internal test mailboxes. Record the actual hosting provider and relay in the
activation evidence when selected.

Staging evidence retention is 90 days. Keep the activation package permanently with the release
record, excluding PDFs with real invoice data. Production tax-record retention requires confirmation
from the tax adviser. For PITR, measure RPO of at most five minutes and RTO of at most one hour.

## Production decisions still required

Before this can become an operational runbook, the deployment owner must specify and review the
provider's evidence and retention capabilities, how an old sender is stopped and verified quiescent,
operator access and incident escalation, evidence storage and retention, backup and restore,
monitoring and alerts, and a supported resolution or separately identified risk-accepted resend.
The renderer and Communication activation gates remain independently required.

For the first staging rehearsal, prefer an isolated Linux worker and a restricted SMTP relay that
can return evidence for a single attempt. Verify that the relay records the correlation header or
another attributable identifier, report retention, and evidence of acceptance. A managed relay
reduces mail operations if it provides those records. An operator-owned relay offers direct queue
and log access when someone can maintain and monitor it. If an attempt cannot be resolved from that
evidence, keep the delivery in reconciliation. Choose the relay and retention with the deployment
owner before connecting customer delivery.

For a managed relay evaluation, Mailgun documents lookup by `message-id` in its event logs. Verify
with test submissions that the SMTP path retains the supplied ID or records a searchable mapping
after the client loses its response. For an operator-owned relay, Postfix provides an incoming queue
and transaction logs. Verify that the deployment can match a submitted ID to its queue records and
preserve evidence after queue cleanup. Amazon SES documents that it replaces `Message-ID`, so its
default header behavior requires a separate correlation mechanism for this procedure.
[Mailgun message tracking](https://documentation.mailgun.com/docs/mailgun/user-manual/tracking-messages/tracking-messages),
[Postfix cleanup manual](https://www.postfix.org/cleanup.8.html),
[Amazon SES header behavior](https://docs.aws.amazon.com/ses/latest/dg/header-fields.html).

Mailpit remains the staging capture service. Run it without relay or forwarding configured. A
self-hosted Stalwart relay is a candidate for the final internal-recipient verification. Its
outbound events correlate by `queueId`, so verify a durable mapping from the submitted `Message-ID`
to `queueId`, including evidence retained after queue removal. If Stalwart is selected, rehearse
outage and restart with queued mail. Prefer a managed transactional relay for the first production
release if it meets the evidence requirements. Production adoption of Stalwart would need a separate
ADR covering IP warmup, blocklist monitoring, licensing and edition requirements, and queue durability.
[Mailpit API](https://mailpit.axllent.org/docs/api-v1/),
[Stalwart queue management](https://stalw.art/docs/mta/outbound/queue/management/),
[Stalwart operational logs](https://stalw.art/docs/faq/operations/).

A local Windows smoke test used the Tumaata evaluation adapter and Mailpit v1.34.1 on loopback
with implicit TLS, synthetic addresses, and no forwarding or relaying. One accepted submission
was returned by `message-id:` search. Its raw MIME contained the supplied `Message-ID` and the
same attachment bytes. With `Sender:451:100`, the adapter reported `unknown` and the search
returned no message for the other attempt. This rejects the SMTP command before acceptance. The
lost response after DATA is exercised separately by the TLS test server.

Use the selected staging deployment to exercise these procedures with synthetic invoices and a test
mailbox controlled by the operator:

1. Record which provider evidence identifies an individual SMTP attempt and how long it remains
   available. Exercise accepted, rejected, and ambiguous submissions. Record which outcomes the
   provider can prove and which remain unresolved.
2. Stop a worker during submission, observe how its execution is stopped or fenced off from SMTP,
   and let a replacement recover the expired lease. Inspect the attempt and prove the replacement
   did not submit the message again.
3. Restore a backup into a separate database while its sender is disabled. Compare the stored PDF
   checksum, preview, delivery, attempt and Process job before and after restore. Verify that an
   attempt with uncertain acceptance stays in recovery and exercise the operator access, alert,
   and escalation procedures before connecting a sender.

The recovery point can precede an SMTP attempt that the relay already accepted. In that case the
restored database can show a queued delivery with no attempt despite the external side effect.
Keep senders disabled while identifying the gap between the database recovery point and the last
possible submission. Compare that interval against retained relay or independently preserved attempt
evidence. A restored queue with no matching receipt does not establish non-acceptance. Leave any
affected delivery with unresolved evidence for operator reconciliation before reopening submission.

On 2026-12-03, a local adaptation of the PostgreSQL invoice Communication test ran the synthetic SMTP
scenarios and then took a custom-format `pg_dump` from the disposable database. `pg_restore`
loaded a separate disposable database on the same PostgreSQL 19rc1 cluster. The fixture contained
both accepted and reconciling deliveries. Row hashes matched for Billing artifacts, frozen previews,
deliveries, attempt history, recovery observations and Process jobs.

A second local restore selected a point after the relay accepted a synthetic email and the sender
stopped, before the receipt was saved. A fresh worker opened the restored database. The worker was
denied while its restored membership was suspended. After reactivation in the restored database,
it reclaimed the expired lease and recorded `reconciling` with an `unknown` attempt. The attempt ID
matched the relay's recorded `Message-ID` and the relay observed no additional SMTP commands.
This exercised restore and restart on the same PostgreSQL cluster. Cross-host recovery,
recovery time, restore points before the attempt, and production operator controls still need
verification on the selected deployment.
