import { assert, it } from "@effect/vitest"
import * as Effect from "effect/Effect"

import {
  CommunicationRenderFailure,
  EmailHeadingNode,
  EmailTextNode,
  createCommunicationIntent,
  sha256Hex,
  uuidv7,
} from "../../../../framework/foundation/mod.ts"
import { makeInvoiceEmailEvaluationRenderer } from "../mod.ts"

it.effect("renders only the reviewed invoice template and escapes customer-visible HTML", () =>
  Effect.gen(function* () {
    const tenantId = uuidv7()
    const subject = { owner: "billing", type: "customer_invoice", id: uuidv7() }

    const intent = yield* createCommunicationIntent({
      tenantId,
      intentType: "invoice-issued",
      subject,
      sourceEvent: null,
      audience: { type: "billing-contact", subject },
      channels: ["email"],
      priority: "normal",
      locale: "en-US",
      timezone: "UTC",
      idempotencyKey: "invoice-test",
      correlationId: "invoice-test",
    })

    const invoiceNumber = `INV-<&"'>`
    const issuerName = `<script>alert('x')</script> & Co`
    const title = `Invoice ${invoiceNumber}`
    const body = `Please find your invoice from ${issuerName} attached.`

    const template = {
      templateId: "invoice-issued-default",
      templateVersion: 1,
      contextType: "invoice-issued-context",
      contextVersion: 1,
      locale: "en-US",
    }

    const input = {
      intent,
      context: {
        contextType: template.contextType,
        contextVersion: template.contextVersion,
        tenantId,
        communicationId: intent.communicationId,
        locale: "en-US",
        timezone: "UTC",
        data: { invoiceNumber, issuerName },
      },
      template,
      message: {
        subject: title,
        nodes: [
          EmailHeadingNode.make({ level: 1, text: title }),
          EmailTextNode.make({ text: body }),
        ],
        attachments: [
          {
            documentArtifactId: uuidv7(),
            filename: "invoice.pdf",
            mediaType: "application/pdf",
            disposition: "attachment" as const,
          },
        ],
      },
    }

    const renderer = makeInvoiceEmailEvaluationRenderer()
    const artifact = yield* renderer.render(input)
    assert.notInclude(artifact.html, "<script>")
    assert.include(artifact.html, "&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt; &amp; Co")
    assert.include(artifact.html, "INV-&lt;&amp;&quot;&#39;&gt;")
    assert.strictEqual(artifact.text, `${title}\n\n${body}`)
    assert.strictEqual(artifact.htmlHash, yield* sha256Hex(artifact.html))
    assert.strictEqual(artifact.textHash, yield* sha256Hex(artifact.text))
    assert.deepStrictEqual(artifact.attachments, input.message.attachments)

    assert.instanceOf(
      yield* Effect.flip(
        renderer.render({ ...input, context: { ...input.context, tenantId: uuidv7() } }),
      ),
      CommunicationRenderFailure,
    )
    assert.instanceOf(
      yield* Effect.flip(
        renderer.render({
          ...input,
          message: { ...input.message, nodes: [EmailTextNode.make({ text: body })] },
        }),
      ),
      CommunicationRenderFailure,
    )
    assert.instanceOf(
      yield* Effect.flip(
        renderer.render({ ...input, template: { ...template, templateVersion: 2 } }),
      ),
      CommunicationRenderFailure,
    )
  }),
)
