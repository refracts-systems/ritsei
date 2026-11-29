-- owners: process
-- reviewed: 2026-11-29
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: ADR-0129 runs situation detection and escalation as jobs, so the job table accepts those two types

ALTER TABLE "process"."jobs" DROP CONSTRAINT "process_jobs_type_check", ADD CONSTRAINT "process_jobs_type_check" CHECK ("job_type" in ('process.order_confirmation.post_commit', 'process.order_cancellation.post_commit', 'process.order_fulfillment.post_commit', 'accounting.financial_operation.submit', 'accounting.financial_operation.reconcile', 'billing.invoice.render', 'situations.situation.detect', 'situations.escalation.advance'));
