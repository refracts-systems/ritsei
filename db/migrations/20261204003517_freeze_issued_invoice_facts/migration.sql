-- owners: sales, billing
-- reviewed: 2026-12-04
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: preserve priced currency, confirmed terms and immutable invoice facts

ALTER TABLE "billing"."invoices" ADD COLUMN "due_date" date;--> statement-breakpoint
ALTER TABLE "billing"."invoices" ADD COLUMN "issued_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "sales"."orders" ADD COLUMN "currency" text;--> statement-breakpoint
ALTER TABLE "sales"."orders" ADD COLUMN "receivable_term_id" uuid;--> statement-breakpoint
ALTER TABLE "sales"."orders" ADD COLUMN "receivable_term_name" text;--> statement-breakpoint
ALTER TABLE "sales"."orders" ADD COLUMN "receivable_net_days" integer;--> statement-breakpoint
ALTER TABLE "sales"."quotations" ADD COLUMN "currency" text;--> statement-breakpoint
ALTER TABLE "billing"."invoices" ADD CONSTRAINT "invoices_issued_snapshot_check" CHECK (("issued_snapshot" is null and "due_date" is null) or
        ("issued_snapshot" is not null and "due_date" is not null
          and "kind" = 'customer_invoice' and "due_date" >= "invoice_date"
          and ("issued_snapshot"->>'schemaVersion' = '2'
            and "issued_snapshot"->>'tenantId' = "tenant_id"::text
            and "issued_snapshot" #>> '{source,id}' = "id"::text
            and "issued_snapshot" #>> '{payload,originalTerms,dueDate}' = "due_date"::text) is true));--> statement-breakpoint
ALTER TABLE "sales"."orders" ADD CONSTRAINT "orders_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');--> statement-breakpoint
ALTER TABLE "sales"."orders" ADD CONSTRAINT "orders_receivable_terms_check" CHECK (("receivable_net_days" is null and "receivable_term_id" is null and "receivable_term_name" is null) or
        ("receivable_net_days" is not null and "receivable_net_days" between 0 and 3650
          and "status" <> 'draft'
          and (("receivable_term_id" is null and "receivable_term_name" is null and "receivable_net_days" = 0)
            or ("receivable_term_id" is not null and "receivable_term_name" is not null))));--> statement-breakpoint
ALTER TABLE "sales"."quotations" ADD CONSTRAINT "quotations_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');
