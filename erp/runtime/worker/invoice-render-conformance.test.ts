import { assert, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { extractText } from "pdfnative"

import {
  createDocumentRenderRequest,
  documentContextFromSnapshot,
  uuidv7,
} from "../../../framework/foundation/mod.ts"
import { pdfNativeRendererVersion } from "../../../framework/platform/mod.ts"
import { makeInvoiceDocumentAst, makeInvoiceDocumentSnapshot } from "../../modules/billing/mod.ts"
import { makeIsolatedInvoiceEvaluationRenderer } from "./invoice-render-isolated.ts"

it.effect("renders every line and the totals of a multi-page Billing invoice", () =>
  Effect.gen(function* () {
    const invoice = {
      id: uuidv7(),
      tenantId: uuidv7(),
      legalEntityId: uuidv7(),
      partyId: uuidv7(),
      kind: "customer_invoice" as const,
      number: "INV-2026-0042",
      invoiceDate: "2026-11-04",
      subtotal: "800.00",
      taxTotal: "80.00",
      total: "880.00",
      openAmount: "880.00",
      sourceType: "sales.order",
      sourceId: uuidv7(),
      creditedInvoiceId: null,
      supplierReference: null,
      journalEntryId: uuidv7(),
      lines: Array.from({ length: 80 }, (_, index) => ({
        id: uuidv7(),
        productId: null,
        description: `ITEM-${String(index + 1).padStart(3, "0")}${index === 39 ? ` ${Array.from({ length: 20 }, (__, word) => `detail${word + 1}`).join(" ")}` : ""}`,
        quantity: "1",
        unitPrice: "10.00",
        netAmount: "10.00",
        taxCodeId: null,
        taxAmount: "1.00",
        sourceLineId: null,
        matchedValue: "0.00",
      })),
    }

    const snapshot = yield* makeInvoiceDocumentSnapshot(invoice, {
      snapshotId: uuidv7(),
      capturedAt: "2026-11-04T00:00:00.000Z",
      issuerName: "Fixture Trading",
      customerName: "Customer Ltd",
    })

    const ast = yield* makeInvoiceDocumentAst(snapshot, { astId: uuidv7() })

    const request = yield* createDocumentRenderRequest({
      fingerprintVersion: 2,
      tenantId: snapshot.tenantId,
      snapshotId: snapshot.snapshotId,
      snapshotChecksum: snapshot.checksum,
      astId: ast.astId,
      astChecksum: ast.checksum,
      templateId: "invoice-default",
      templateVersion: 1,
      documentSchemaVersion: 1,
      rendererFamily: "native-transactional",
      rendererVersion: pdfNativeRendererVersion,
      assetVersions: [],
      capabilities: [],
      astNodeCount: ast.nodes.length,
      pageCount: 20,
      assetBytes: 0,
      correlationId: "invoice-pagination-conformance",
    })

    const pdf = yield* makeIsolatedInvoiceEvaluationRenderer().render({
      context: documentContextFromSnapshot(snapshot),
      ast,
      request,
    })

    const pages = extractText(pdf.bytes).map((page) => page.text)
    const text = pages.join("\n")

    assert.isAbove(pages.length, 1)
    assert.include(text, "INVOICE INV-2026-0042")
    assert.notInclude(text, invoice.id)
    assert.notInclude(text, "customer_invoice")
    assert.include(text, "Fixture Trading")
    assert.include(text, "Customer Ltd")
    assert.include(text, "Subtotal: 800.00")
    assert.include(text, "Tax: 80.00")
    assert.include(text, "Total: 880.00")
    assert.deepStrictEqual(
      text.match(/ITEM-\d{3}/g),
      invoice.lines.map((_, index) => `ITEM-${String(index + 1).padStart(3, "0")}`),
    )
    assert.deepStrictEqual(
      text.match(/detail\d+/g),
      Array.from({ length: 20 }, (_, index) => `detail${index + 1}`),
    )

    for (const page of pages.filter((value) => /ITEM-\d{3}/.test(value))) {
      for (const header of ["Description", "Quantity", "Unit price", "Net", "Tax"]) {
        assert.include(page, header)
      }
    }
  }),
)
