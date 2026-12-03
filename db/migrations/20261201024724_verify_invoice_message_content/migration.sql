-- owners: communication
-- reviewed: 2026-12-01
-- generated-by: drizzle-kit 1.0.0-rc.4
-- rationale: bind reviewed recipients, content hashes, and attachment to the stored message

ALTER TABLE "communication"."invoice_messages" ADD CONSTRAINT "invoice_messages_content_check" CHECK ((jsonb_typeof("snapshot"->'preparedEmail'->'attachments') = 'array' and
      case when jsonb_typeof("snapshot"->'preparedEmail'->'attachments') = 'array'
        then jsonb_array_length("snapshot"->'preparedEmail'->'attachments') = 1
        else false end and
      "snapshot"->'preparedEmail'->'attachments' = "snapshot"->'artifact'->'attachments' and
      "snapshot"->'preparedEmail'->'to' = "snapshot"->'recipients'->'to' and
      "snapshot"->'preparedEmail'->'cc' = "snapshot"->'recipients'->'cc' and
      "snapshot"->'preparedEmail'->'bcc' = "snapshot"->'recipients'->'bcc' and
      "snapshot"->'recipients'->'audience' = "snapshot"->'intent'->'audience' and
      "snapshot"->'preparedEmail'->>'subject' = "snapshot"->'artifact'->>'subject' and
      "snapshot"->'preparedEmail'->>'html' = "snapshot"->'artifact'->>'html' and
      "snapshot"->'preparedEmail'->>'text' = "snapshot"->'artifact'->>'text' and
      "snapshot"->'artifact'->>'htmlHash' = encode(sha256(convert_to("snapshot"->'artifact'->>'html', 'UTF8')), 'hex') and
      "snapshot"->'artifact'->>'textHash' = encode(sha256(convert_to("snapshot"->'artifact'->>'text', 'UTF8')), 'hex')) is true);
