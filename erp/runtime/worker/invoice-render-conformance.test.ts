import { assert, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { extractText } from "pdfnative"

import {
  createDocumentRenderRequest,
  documentContextFromSnapshot,
  type DocumentRenderer,
  sha256Hex,
} from "../../../framework/foundation/mod.ts"
import { pdfNativeRendererVersion } from "../../../framework/platform/mod.ts"
import { makeInvoiceBubblewrapEvaluationRenderer } from "../../../tests/support/invoice-bubblewrap-evaluation.ts"
import { makeInvoiceDocumentAst, makeInvoiceDocumentSnapshot } from "../../modules/billing/mod.ts"
import { makeIsolatedInvoiceEvaluationRenderer } from "./invoice-render-isolated.ts"

const checkInvoiceRender = (
  renderer: DocumentRenderer,
  number: string,
  names = { issuerName: "Café Trading", customerName: "São Bento Ltd" },
) =>
  Effect.gen(function* () {
    const prefix = (yield* sha256Hex(new TextEncoder().encode(number))).slice(0, 8)
    let sequence = 0

    const fixtureId = () =>
      `${prefix}-0000-7000-8000-${(++sequence).toString(16).padStart(12, "0")}`

    const invoice = {
      id: fixtureId(),
      tenantId: fixtureId(),
      legalEntityId: fixtureId(),
      partyId: fixtureId(),
      kind: "customer_invoice" as const,
      number,
      invoiceDate: "2026-11-04",
      subtotal: "800.00",
      taxTotal: "80.00",
      total: "880.00",
      openAmount: "880.00",
      sourceType: "sales.order",
      sourceId: fixtureId(),
      creditedInvoiceId: null,
      supplierReference: null,
      journalEntryId: fixtureId(),
      lines: Array.from({ length: 80 }, (_, index) => ({
        id: fixtureId(),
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
      snapshotId: fixtureId(),
      capturedAt: "2026-11-04T00:00:00.000Z",
      ...names,
    })

    const ast = yield* makeInvoiceDocumentAst(snapshot, { astId: fixtureId() })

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

    const pdf = yield* renderer.render({
      context: documentContextFromSnapshot(snapshot),
      ast,
      request,
    })

    const pages = extractText(pdf.bytes).map((page) => page.text)
    const text = pages.join("\n")

    assert.isAbove(pages.length, 1)
    assert.include(text, `INVOICE ${number}`)
    assert.notInclude(text, invoice.id)
    assert.notInclude(text, "customer_invoice")
    // The native PDF font can map a Japanese glyph back to a compatibility code point.
    assert.include(text.normalize("NFKC"), names.issuerName)
    assert.include(text, names.customerName)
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

    return { fingerprint: request.renderFingerprint, contentHash: yield* sha256Hex(pdf.bytes) }
  })

const resourceRehearsal = process.env["TUMAATA_TEST_INVOICE_CGROUP"] === "1"

const rehearsalRenderer = () =>
  resourceRehearsal
    ? makeInvoiceBubblewrapEvaluationRenderer(true)
    : makeIsolatedInvoiceEvaluationRenderer()

it.effect(
  "renders every line and the totals of a multi-page Billing invoice",
  () =>
    Effect.gen(function* () {
      const evidence = yield* checkInvoiceRender(rehearsalRenderer(), "INV-2026-0042")

      assert.deepStrictEqual(evidence, {
        fingerprint: "7074d011584dce9faa8302d8b27154857426751e6cc100fd036382cd803a27e5",
        contentHash: "aa2c50268a2421cd3adc2deae920f8e08bb38090eb9e378427ffdf12c4e07b1b",
      })
    }),
  { timeout: resourceRehearsal ? 100_000 : 30_000 },
)

it.effect(
  "renders Japanese and Korean party names in a Billing invoice",
  () =>
    Effect.gen(function* () {
      const evidence = yield* checkInvoiceRender(rehearsalRenderer(), "INV-2026-0043", {
        issuerName: "仕入商事",
        customerName: "구매 상사",
      })

      assert.deepStrictEqual(evidence, {
        fingerprint: "fd1a06c1a771e06d87c1533c931503db5a4227b003ced253e1a2b4b3f62caef1",
        contentHash: "8431ac2542facbcaa5dd5c38a256b1a23a89ddfe07cc986dfc8aad59d555a5d8",
      })
    }),
  { timeout: resourceRehearsal ? 100_000 : 30_000 },
)

it.effect.skipIf(!resourceRehearsal)(
  "renders distinct multi-page invoices with two cgroup-limited children",
  () =>
    Effect.gen(function* () {
      const renderer = makeInvoiceBubblewrapEvaluationRenderer(true)
      const invoices = ["INV-LOAD-1", "INV-LOAD-2", "INV-LOAD-3", "INV-LOAD-4"]

      yield* Effect.forEach(invoices, (number) => checkInvoiceRender(renderer, number), {
        concurrency: 2,
        discard: true,
      })
    }),
  { timeout: 180_000 },
)
