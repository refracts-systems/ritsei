import { assert, describe, it } from "@effect/vitest"
import { Buffer } from "node:buffer"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { crc32 } from "node:zlib"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import { extractText, validatePdfUA } from "pdfnative"

import {
  DocumentAssetUnavailable,
  DocumentBarcodeNode,
  documentContextFromSnapshot,
  DocumentDividerNode,
  DocumentImageNode,
  DocumentPageBreakNode,
  DocumentQrCodeNode,
  DocumentRenderInput,
  DocumentRendererFailure,
  DocumentRenderLimitExceeded,
  type DocumentRenderPolicy,
  DocumentSignatureNode,
  DocumentTableNode,
  DocumentTextNode,
  createDocumentAst,
  createDocumentRenderRequest,
  createDocumentSnapshot,
  sha256Hex,
  UnsupportedDocumentCapability,
} from "../../../foundation/mod.ts"
import { makePdfNativeDocumentRenderer, pdfNativeRendererVersion } from "../mod.ts"

const tenantId = "018f0000-0000-7000-8000-000000000001"
const snapshotId = "018f0000-0000-7000-8000-000000000002"
const astId = "018f0000-0000-7000-8000-000000000003"
const sourceId = "018f0000-0000-7000-8000-000000000004"
const timestamp = "2026-09-06T00:00:00.000Z"
const multilingualText = "فاتورة شراء / 仕入注文 / 구매 주문"

const pngBytes = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
  ),
  (character) => character.charCodeAt(0),
)

const pngChunk = (type: string, data: Uint8Array) => {
  const chunk = Buffer.alloc(12 + data.byteLength)
  chunk.writeUInt32BE(data.byteLength, 0)
  chunk.write(type, 4, "ascii")
  chunk.set(data, 8)
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.byteLength)), 8 + data.byteLength)

  return chunk
}

const policy: DocumentRenderPolicy = {
  rendererFamily: "native-transactional",
  capabilities: ["svg"],
  allowJavaScript: false,
  allowNetwork: false,
  maxAstNodes: 100,
  maxTableRows: 1_000,
  maxPages: 20,
  maxAssetBytes: 100_000,
  maxImagePixels: 1_000_000,
  maxOutputBytes: 2_000_000,
}

const renderInput = () =>
  Effect.gen(function* () {
    const snapshot = yield* createDocumentSnapshot({
      snapshotId,
      tenantId,
      source: { owner: "procurement", type: "purchase_order", id: sourceId },
      capturedAt: timestamp,
      schemaVersion: 1,
      payload: { status: "confirmed", total: "25.00" },
    })

    const context = documentContextFromSnapshot(snapshot)

    const ast = yield* createDocumentAst({
      astId,
      snapshotId,
      documentType: "purchase_order",
      astVersion: 1,
      nodes: [
        DocumentTextNode.make({ value: "PURCHASE ORDER" }),
        DocumentTextNode.make({ value: multilingualText }),
        DocumentTableNode.make({
          headers: ["Item", "Quantity", "Unit Price"],
          rows: Array.from({ length: 80 }, (_, index) => [`ITEM-${index + 1}`, "2", "12.50"]),
        }),
        DocumentDividerNode.make({}),
        DocumentImageNode.make({ assetId: "logo-v1", alt: "Company logo" }),
        DocumentBarcodeNode.make({ value: "PO-2026-0001" }),
        DocumentQrCodeNode.make({ value: "https://example.invalid/po/0001" }),
        DocumentSignatureNode.make({ assetId: "signature-v1", label: "Approved by" }),
      ],
    })

    const assetHash = yield* sha256Hex(pngBytes)

    const request = yield* createDocumentRenderRequest({
      fingerprintVersion: 2,
      tenantId,
      snapshotId,
      snapshotChecksum: snapshot.checksum,
      astId: ast.astId,
      astChecksum: ast.checksum,
      templateId: "purchase-order-default",
      templateVersion: 1,
      documentSchemaVersion: 1,
      rendererFamily: "native-transactional",
      rendererVersion: pdfNativeRendererVersion,
      assetVersions: [
        { assetId: "logo-v1", version: "1", contentHash: assetHash },
        { assetId: "signature-v1", version: "2", contentHash: assetHash },
      ],
      capabilities: ["svg"],
      astNodeCount: ast.nodes.length,
      pageCount: 20,
      assetBytes: pngBytes.byteLength * 2,
      correlationId: "pdfnative-conformance",
    })

    return { context, ast, request } satisfies DocumentRenderInput
  })

const renderer = makePdfNativeDocumentRenderer({
  policy,
  resolveAsset: ({ assetId }) =>
    Effect.succeed(assetId === "logo-v1" || assetId === "signature-v1" ? pngBytes : undefined),
})

describe("pdfnative document renderer", () => {
  it("identifies the installed pdfnative version", () => {
    const metadata = Schema.decodeUnknownSync(Schema.Struct({ version: Schema.String }))(
      createRequire(import.meta.url)("pdfnative/package.json"),
    )

    assert.include(pdfNativeRendererVersion, `+pdfnative@${metadata.version}+`)
  })

  it("identifies the installed QR encoder version", () => {
    const entry = createRequire(import.meta.url).resolve("qr")

    const metadata = Schema.decodeUnknownSync(Schema.Struct({ version: Schema.String }))(
      JSON.parse(readFileSync(join(dirname(entry), "package.json"), "utf8")),
    )

    assert.strictEqual(metadata.version, "0.7.2")
    assert.include(pdfNativeRendererVersion, `qr@${metadata.version}`)
  })

  it.effect("renders the benchmark corpus with identical bytes across process timezones", () =>
    Effect.gen(function* () {
      const benchmark = (timezone: string) =>
        Effect.sync(() =>
          execFileSync(
            process.execPath,
            ["--import", "tsx", "tooling/document-rendering/benchmark.ts", "1"],
            {
              encoding: "utf8",
              env: { ...process.env, TZ: timezone },
              timeout: 25_000,
            },
          ),
        )

      const benchmarkResult = Schema.Struct({
        fixtures: Schema.Array(
          Schema.Struct({
            name: Schema.String,
            contentHash: Schema.optionalKey(Schema.String),
            skipped: Schema.optionalKey(Schema.Boolean),
            reason: Schema.optionalKey(Schema.String),
          }),
        ),
      })

      const utc = yield* Schema.decodeUnknownEffect(benchmarkResult)(
        JSON.parse(yield* benchmark("UTC")),
      )

      const bangkok = yield* Schema.decodeUnknownEffect(benchmarkResult)(
        JSON.parse(yield* benchmark("Asia/Bangkok")),
      )

      const evidence = (result: typeof utc) =>
        result.fixtures
          .filter((fixture) => fixture.skipped !== true)
          .map(({ name, contentHash }) => ({ name, contentHash }))

      assert.isAbove(evidence(utc).length, 1)
      assert.isTrue(evidence(utc).every((fixture) => fixture.contentHash !== undefined))
      assert.deepStrictEqual(evidence(utc), evidence(bangkok))

      const qrFixture = utc.fixtures.find((fixture) => fixture.name === "asset-and-code-heavy")

      assert.notStrictEqual(qrFixture?.skipped, true)
      assert.isTrue(
        utc.fixtures.some(
          (fixture) => fixture.name === "asset-and-barcode" && fixture.skipped !== true,
        ),
      )
    }),
  )

  it.effect("renders the AST corpus with deterministic PDF bytes", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const first = yield* renderer.render(input)
      const second = yield* renderer.render(input)

      assert.strictEqual(first.metadata.status, "ready")
      assert.strictEqual(input.context.capturedAt, timestamp)
      assert.deepStrictEqual([...first.bytes], [...second.bytes])
      assert.strictEqual(first.metadata.contentHash, second.metadata.contentHash)
      assert.strictEqual(first.metadata.renderFingerprint, second.metadata.renderFingerprint)
      assert.strictEqual(first.metadata.fingerprintVersion, 2)
      assert.deepStrictEqual(first.metadata.assetVersions, input.request.assetVersions)
      assert.strictEqual(first.metadata.mediaType, "application/pdf")
      assert.isAbove(first.metadata.pageCount, 1)
      assert.strictEqual(String.fromCharCode(...first.bytes.slice(0, 5)), "%PDF-")

      const pages = extractText(first.bytes).map((page) => page.text)
      const text = pages.join("\n")

      assert.include(text, "PURCHASE ORDER")
      assert.include(text.normalize("NFKC"), "仕入注文")
      assert.include(text, "구매 주문")

      // pdfnative's extractor reads ToUnicode in visual order, not tagged /ActualText.
      const actualText = Buffer.from(multilingualText, "utf16le")
        .swap16()
        .toString("hex")
        .toUpperCase()

      assert.include(
        new TextDecoder("latin1").decode(first.bytes),
        `/ActualText <FEFF${actualText}>`,
      )

      const pdf = new TextDecoder("latin1").decode(first.bytes)
      const fontResources = [...pdf.matchAll(/\/Font <<\s*([^>]*)>>/g)]
      assert.isAbove(fontResources.length, 0)

      for (const [, resource] of fontResources) {
        const fontNames = [...resource.matchAll(/\/(\S+)\s+\d+\s+\d+\s+R/g)].map(
          (match) => match[1],
        )

        assert.isAbove(fontNames.length, 0)
        assert.strictEqual(new Set(fontNames).size, fontNames.length)
      }

      const tablePages = pages.filter((page) => /ITEM-\d+/.test(page))
      assert.isAbove(tablePages.length, 1)

      for (const page of tablePages) {
        assert.include(page, "Item")
        assert.include(page, "Quantity")
        assert.include(page, "Unit Price")
      }

      const rows = text.match(/ITEM-\d+/g) ?? []
      assert.deepStrictEqual(
        rows,
        Array.from({ length: 80 }, (_, index) => `ITEM-${index + 1}`),
      )
      assert.isTrue(validatePdfUA(first.bytes).valid)
    }),
  )

  it.effect("renders all columns of a table wider than the backend default", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const headers = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"]
      const cells = ["one", "two", "three", "four", "five", "six"]

      const ast = yield* createDocumentAst({
        ...input.ast,
        nodes: [DocumentTableNode.make({ headers, rows: [cells] })],
      })

      const request = yield* createDocumentRenderRequest({
        ...input.request,
        astChecksum: ast.checksum,
        astNodeCount: ast.nodes.length,
      })

      const result = yield* renderer.render({ ...input, ast, request })

      const text = extractText(result.bytes)
        .map((page) => page.text)
        .join("\n")

      for (const value of [...headers, ...cells]) assert.include(text, value)
    }),
  )

  it.effect("rejects text when a required fallback font is unavailable", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const nodes = [
        DocumentTextNode.make({ value: "ภาษาไทย" }),
        DocumentTableNode.make({ headers: ["Description"], rows: [["नमस्ते"]] }),
        DocumentTextNode.make({ value: "Invoice 😀" }),
      ]

      for (const node of nodes) {
        const ast = yield* createDocumentAst({ ...input.ast, nodes: [node] })

        const request = yield* createDocumentRenderRequest({
          ...input.request,
          astChecksum: ast.checksum,
          astNodeCount: ast.nodes.length,
        })

        const failure = yield* Effect.flip(renderer.render({ ...input, ast, request }))

        assert.instanceOf(failure, DocumentRendererFailure)
        assert.strictEqual(failure.operation, "font-loading")
        assert.strictEqual(failure.reason, "required font is unavailable")
      }
    }),
  )

  it.effect("rejects uncovered glyphs even when language detection finds no fallback", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const nodes = [
        DocumentTextNode.make({ value: "Invoice\n\u200b𐍈" }),
        DocumentTableNode.make({ headers: ["Description"], rows: [["Item 𝄞"]] }),
      ]

      for (const node of nodes) {
        const ast = yield* createDocumentAst({ ...input.ast, nodes: [node] })

        const request = yield* createDocumentRenderRequest({
          ...input.request,
          astChecksum: ast.checksum,
          astNodeCount: ast.nodes.length,
        })

        const failure = yield* Effect.flip(renderer.render({ ...input, ast, request }))

        assert.instanceOf(failure, DocumentRendererFailure)
        assert.strictEqual(failure.operation, "font-coverage")
      }
    }),
  )

  it.effect("rejects table rows that cannot fit on a page instead of clipping them", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const tooLong = Array.from({ length: 350 }, (_, index) => `detail${index + 1}`).join(" ")
      const headers = ["Description", "Quantity", "Unit price", "Net", "Tax"]
      const short = ["Normal row", "1", "10.00", "10.00", "1.00"]
      const long = [tooLong, "1", "10.00", "10.00", "1.00"]

      for (const rows of [[long], [short, long], [long, short]]) {
        const ast = yield* createDocumentAst({
          ...input.ast,
          nodes: [DocumentTableNode.make({ headers, rows })],
        })

        const request = yield* createDocumentRenderRequest({
          ...input.request,
          astChecksum: ast.checksum,
          astNodeCount: ast.nodes.length,
        })

        const failure = yield* Effect.flip(renderer.render({ ...input, ast, request }))

        assert.instanceOf(failure, DocumentRendererFailure)
        assert.strictEqual(failure.operation, "layout-overflow")
      }
    }),
  )

  it.effect("places content after an explicit page break on a new page", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const ast = yield* createDocumentAst({
        astId,
        snapshotId,
        documentType: "purchase_order",
        astVersion: 1,
        nodes: [
          DocumentTextNode.make({ value: "BEFORE BREAK" }),
          DocumentPageBreakNode.make({}),
          DocumentTextNode.make({ value: "AFTER BREAK" }),
        ],
      })

      const request = yield* createDocumentRenderRequest({
        ...input.request,
        astChecksum: ast.checksum,
        astNodeCount: ast.nodes.length,
      })

      const result = yield* renderer.render({ ...input, ast, request })
      const pages = extractText(result.bytes).map((page) => page.text)

      assert.strictEqual(pages.length, 2)
      assert.include(pages[0], "BEFORE BREAK")
      assert.notInclude(pages[0], "AFTER BREAK")
      assert.include(pages[1], "AFTER BREAK")
    }),
  )

  it.effect("rejects a request for a different renderer version", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const request = yield* createDocumentRenderRequest({
        ...input.request,
        rendererVersion: "tumaata-pdfnative@3+pdfnative@1.7.0+qr@0.7.2",
      })

      const failure = yield* Effect.flip(renderer.render({ ...input, request }))
      assert.instanceOf(failure, DocumentRendererFailure)
      assert.strictEqual(failure.operation, "input-validation")
    }),
  )

  it.effect("renders bounded QR payloads and rejects malformed or oversized data", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const renderQrs = (values: ReadonlyArray<string>) =>
        Effect.gen(function* () {
          const ast = yield* createDocumentAst({
            ...input.ast,
            nodes: values.map((value) => DocumentQrCodeNode.make({ value })),
          })

          const request = yield* createDocumentRenderRequest({
            ...input.request,
            astChecksum: ast.checksum,
            astNodeCount: ast.nodes.length,
          })

          return yield* renderer.render({ ...input, ast, request })
        })

      for (const value of ["HELLO", "https://example.invalid/po/0001", "a".repeat(1_024)]) {
        const output = yield* renderQrs([value])

        assert.strictEqual(String.fromCharCode(...output.bytes.slice(0, 5)), "%PDF-")
        assert.strictEqual(output.metadata.status, "ready")
      }

      for (const value of ["a".repeat(1_025), "タグihan-香港", "\uD800", "\u0001ABC"]) {
        const failure = yield* Effect.flip(renderQrs([value]))

        assert.instanceOf(failure, DocumentRendererFailure)
        assert.strictEqual(failure.operation, "input-validation")
      }

      const tooManyCodes = yield* Effect.flip(renderQrs(Array.from({ length: 26 }, () => "x")))

      assert.instanceOf(tooManyCodes, DocumentRenderLimitExceeded)
      assert.strictEqual(tooManyCodes.limit, "qr_nodes")

      const tooManyBytes = yield* Effect.flip(
        renderQrs(Array.from({ length: 5 }, () => "a".repeat(1_024))),
      )

      assert.instanceOf(tooManyBytes, DocumentRenderLimitExceeded)
      assert.strictEqual(tooManyBytes.limit, "qr_bytes")
    }),
  )

  it.effect("rejects provider layout options that are not bound to the fingerprint", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const options = { policy }
      Reflect.set(options, "layout", { headerTemplate: "{date}" })

      const failure = yield* Effect.flip(makePdfNativeDocumentRenderer(options).render(input))
      assert.instanceOf(failure, DocumentRendererFailure)
      assert.strictEqual(failure.operation, "input-validation")
    }),
  )

  it.effect("fails closed when the native policy does not support a capability", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const unsupported = yield* Effect.flip(
        renderer.render({
          ...input,
          request: { ...input.request, capabilities: ["paged-media"] },
        }),
      )

      assert.instanceOf(unsupported, UnsupportedDocumentCapability)
    }),
  )

  it.effect("rejects render input whose content or identity does not match its checksums", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const changedId = "018f0000-0000-7000-8000-000000000099"

      const understatedRequest = yield* createDocumentRenderRequest({
        ...input.request,
        astNodeCount: 1,
      })

      const tamperedInputs: ReadonlyArray<DocumentRenderInput> = [
        { ...input, ast: { ...input.ast, astId: changedId } },
        {
          ...input,
          ast: {
            ...input.ast,
            nodes: [DocumentTextNode.make({ value: "CHANGED" }), ...input.ast.nodes.slice(1)],
          },
        },
        { ...input, context: { ...input.context, data: { total: "99.00" } } },
        {
          ...input,
          context: { ...input.context, source: { ...input.context.source, id: changedId } },
        },
        { ...input, context: { ...input.context, schemaVersion: 2 } },
        { ...input, request: { ...input.request, renderFingerprint: "a".repeat(64) } },
        { ...input, request: { ...input.request, fenceScope: "changed-scope" } },
        { ...input, request: understatedRequest },
      ]

      for (const tampered of tamperedInputs) {
        const failure = yield* Effect.flip(renderer.render(tampered))
        assert.instanceOf(failure, DocumentRendererFailure)
        assert.strictEqual(failure.operation, "input-validation")
      }
    }),
  )

  it.effect("rejects an understated node count before rendering", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const ast = yield* createDocumentAst({
        ...input.ast,
        nodes: Array.from({ length: policy.maxAstNodes + 1 }, () =>
          DocumentTextNode.make({ value: "ROW" }),
        ),
      })

      const request = yield* createDocumentRenderRequest({
        ...input.request,
        astChecksum: ast.checksum,
        astNodeCount: 1,
      })

      const failure = yield* Effect.flip(renderer.render({ ...input, ast, request }))
      assert.instanceOf(failure, DocumentRenderLimitExceeded)
      assert.strictEqual(failure.limit, "ast_nodes")
      assert.strictEqual(failure.actual, policy.maxAstNodes + 1)
    }),
  )

  it.effect("passes the verified tenant and asset version to the resolver", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const resolvedAssets: { tenantId: string; assetId: string; version: string }[] = []

      const scopedRenderer = makePdfNativeDocumentRenderer({
        policy,
        resolveAsset: (asset) => {
          resolvedAssets.push(asset)

          return Effect.succeed(asset.tenantId === tenantId ? pngBytes : undefined)
        },
      })

      yield* scopedRenderer.render(input)
      assert.deepStrictEqual(resolvedAssets, [
        { tenantId, assetId: "logo-v1", version: "1" },
        { tenantId, assetId: "signature-v1", version: "2" },
      ])

      const otherTenantId = "018f0000-0000-7000-8000-000000000099"

      const otherSnapshot = yield* createDocumentSnapshot({
        snapshotId,
        tenantId: otherTenantId,
        source: input.context.source,
        capturedAt: input.context.capturedAt,
        schemaVersion: input.context.schemaVersion,
        payload: input.context.data,
      })

      const otherRequest = yield* createDocumentRenderRequest({
        ...input.request,
        tenantId: otherTenantId,
        snapshotChecksum: otherSnapshot.checksum,
      })

      const missing = yield* Effect.flip(
        scopedRenderer.render({
          ...input,
          context: documentContextFromSnapshot(otherSnapshot),
          request: otherRequest,
        }),
      )

      assert.instanceOf(missing, DocumentAssetUnavailable)
      assert.strictEqual(resolvedAssets.at(-1)?.tenantId, otherTenantId)
    }),
  )

  it.effect("stops resolving assets once the total byte limit is exceeded", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const resolvedIds: string[] = []

      const limitedRenderer = makePdfNativeDocumentRenderer({
        policy: { ...policy, maxAssetBytes: pngBytes.byteLength },
        resolveAsset: ({ assetId }) => {
          resolvedIds.push(assetId)

          return Effect.succeed(pngBytes)
        },
      })

      const ast = yield* createDocumentAst({
        ...input.ast,
        nodes: [
          ...input.ast.nodes,
          DocumentImageNode.make({ assetId: "extra-v1", alt: "Additional image" }),
        ],
      })

      const request = yield* createDocumentRenderRequest({
        ...input.request,
        astChecksum: ast.checksum,
        astNodeCount: ast.nodes.length,
        assetBytes: 0,
      })

      const failure = yield* Effect.flip(limitedRenderer.render({ ...input, ast, request }))
      assert.instanceOf(failure, DocumentRenderLimitExceeded)
      assert.strictEqual(failure.limit, "asset_bytes")
      assert.strictEqual(failure.actual, pngBytes.byteLength * 2)
      assert.deepStrictEqual(resolvedIds, ["logo-v1", "signature-v1"])
    }),
  )

  it.effect("rejects tables exceeding the total row budget", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const ast = yield* createDocumentAst({
        ...input.ast,
        nodes: [
          DocumentTableNode.make({ headers: ["Item"], rows: [["First"]] }),
          DocumentTableNode.make({ headers: ["Item"], rows: [["Second"]] }),
        ],
      })

      const request = yield* createDocumentRenderRequest({
        ...input.request,
        astChecksum: ast.checksum,
        astNodeCount: ast.nodes.length,
      })

      const limitedRenderer = makePdfNativeDocumentRenderer({
        policy: { ...policy, maxTableRows: 1 },
      })

      const failure = yield* Effect.flip(limitedRenderer.render({ ...input, ast, request }))
      assert.instanceOf(failure, DocumentRenderLimitExceeded)
      assert.strictEqual(failure.limit, "table_rows")
      assert.strictEqual(failure.actual, 2)
      assert.strictEqual(failure.maximum, 1)
    }),
  )

  it.effect("rejects generated PDFs exceeding the output byte limit", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const limitedRenderer = makePdfNativeDocumentRenderer({
        policy: { ...policy, maxOutputBytes: 1 },
        resolveAsset: () => Effect.succeed(pngBytes),
      })

      const failure = yield* Effect.flip(limitedRenderer.render(input))
      assert.instanceOf(failure, DocumentRenderLimitExceeded)
      assert.strictEqual(failure.limit, "output_bytes")
      assert.isAbove(failure.actual, 1)
      assert.strictEqual(failure.maximum, 1)
    }),
  )

  it.effect("rejects images exceeding the pixel budget before rendering", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const oversized = Uint8Array.from(pngBytes)
      const header = new DataView(oversized.buffer)
      header.setUint32(16, 2)
      header.setUint32(20, 2)
      const contentHash = yield* sha256Hex(oversized)

      const request = yield* createDocumentRenderRequest({
        ...input.request,
        assetVersions: input.request.assetVersions.map((asset) =>
          asset.assetId === "logo-v1" ? { ...asset, contentHash } : asset,
        ),
      })

      const limitedRenderer = makePdfNativeDocumentRenderer({
        policy: { ...policy, maxImagePixels: 1 },
        resolveAsset: () => Effect.succeed(oversized),
      })

      const failure = yield* Effect.flip(limitedRenderer.render({ ...input, request }))
      assert.instanceOf(failure, DocumentRenderLimitExceeded)
      assert.strictEqual(failure.limit, "image_pixels")
      assert.strictEqual(failure.actual, 4)
      assert.strictEqual(failure.maximum, 1)
    }),
  )

  it.effect("rejects PNG streams with invalid compressed data, size, or row filters", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const malformed = [
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR42mNk+M/wHwAF/gL+U5gAAAAASUVORK5CYII=",
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8CQDAAEZAFjibbaOwAAAABJRU5ErkJggg==",
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP9z8AAAAMVAQXoLCiDAAAAAElFTkSuQmCC",
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAC0lEQVR4nGP4zwAAAgEBADK6K5IAAAAASUVORK5CYII=",
      ]

      for (const encoded of malformed) {
        const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
        const contentHash = yield* sha256Hex(bytes)

        const request = yield* createDocumentRenderRequest({
          ...input.request,
          assetVersions: input.request.assetVersions.map((asset) =>
            asset.assetId === "logo-v1" ? { ...asset, contentHash } : asset,
          ),
        })

        const scopedRenderer = makePdfNativeDocumentRenderer({
          policy,
          resolveAsset: () => Effect.succeed(bytes),
        })

        assert.instanceOf(
          yield* Effect.flip(scopedRenderer.render({ ...input, request })),
          DocumentRendererFailure,
        )
      }
    }),
  )

  it.effect("rejects PNG assets with corrupt chunk checksums or a missing end", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const corrupt = Uint8Array.from(pngBytes)
      corrupt[29] = corrupt[29]! ^ 1

      for (const bytes of [corrupt, pngBytes.slice(0, -12)]) {
        const contentHash = yield* sha256Hex(bytes)

        const request = yield* createDocumentRenderRequest({
          ...input.request,
          assetVersions: input.request.assetVersions.map((asset) =>
            asset.assetId === "logo-v1" ? { ...asset, contentHash } : asset,
          ),
        })

        const scopedRenderer = makePdfNativeDocumentRenderer({
          policy,
          resolveAsset: () => Effect.succeed(bytes),
        })

        assert.instanceOf(
          yield* Effect.flip(scopedRenderer.render({ ...input, request })),
          DocumentRendererFailure,
        )
      }
    }),
  )

  it.effect("rejects JPEGs without a framed image scan and accepts a real JPEG", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const jpeg = readFileSync(new URL("./fixtures/pixel.jpg", import.meta.url))

      const headerOnly = Uint8Array.from([
        0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xd9,
      ])

      const fakeMarker = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 6, 0xff, 0xda, 0, 8]),
        headerOnly.subarray(2),
      ])

      for (const bytes of [headerOnly, jpeg.subarray(0, -2), fakeMarker]) {
        const contentHash = yield* sha256Hex(bytes)

        const request = yield* createDocumentRenderRequest({
          ...input.request,
          assetVersions: input.request.assetVersions.map((asset) =>
            asset.assetId === "logo-v1" ? { ...asset, contentHash } : asset,
          ),
        })

        const scopedRenderer = makePdfNativeDocumentRenderer({
          policy,
          resolveAsset: () => Effect.succeed(bytes),
        })

        assert.instanceOf(
          yield* Effect.flip(scopedRenderer.render({ ...input, request })),
          DocumentRendererFailure,
        )
      }

      const contentHash = yield* sha256Hex(jpeg)

      const request = yield* createDocumentRenderRequest({
        ...input.request,
        assetBytes: jpeg.byteLength * 2,
        assetVersions: input.request.assetVersions.map((asset) => ({ ...asset, contentHash })),
      })

      const scopedRenderer = makePdfNativeDocumentRenderer({
        policy,
        resolveAsset: () => Effect.succeed(jpeg),
      })

      assert.strictEqual(
        (yield* scopedRenderer.render({ ...input, request })).metadata.status,
        "ready",
      )
    }),
  )

  it.effect("rejects PNG transparency and unsupported or misplaced critical data", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const png = Buffer.from(pngBytes)
      const header = png.subarray(0, 33)
      const compressed = png.subarray(41, 53)
      const end = png.subarray(57)
      const firstData = pngChunk("IDAT", compressed.subarray(0, 6))
      const lastData = pngChunk("IDAT", compressed.subarray(6))
      const badCompression = Buffer.from(png.subarray(16, 29))
      const badFilter = Buffer.from(badCompression)

      badCompression[10] = 1
      badFilter[11] = 1

      const unsupported = [
        Buffer.concat([
          header,
          pngChunk("tRNS", Buffer.from([0, 255, 0, 0, 0, 0])),
          png.subarray(33),
        ]),
        Buffer.concat([header, pngChunk("ABCD", Buffer.alloc(0)), png.subarray(33)]),
        Buffer.concat([header, png.subarray(8, 33), png.subarray(33)]),
        Buffer.concat([png.subarray(0, 8), pngChunk("IHDR", badCompression), png.subarray(33)]),
        Buffer.concat([png.subarray(0, 8), pngChunk("IHDR", badFilter), png.subarray(33)]),
        Buffer.concat([header, firstData, lastData, pngChunk("PLTE", Buffer.from([0, 0, 0])), end]),
        Buffer.concat([
          header,
          firstData,
          pngChunk("tEXt", Buffer.from("Comment\0ok")),
          lastData,
          end,
        ]),
      ]

      for (const bytes of unsupported) {
        const contentHash = yield* sha256Hex(bytes)

        const request = yield* createDocumentRenderRequest({
          ...input.request,
          assetVersions: input.request.assetVersions.map((asset) =>
            asset.assetId === "logo-v1" ? { ...asset, contentHash } : asset,
          ),
        })

        const scopedRenderer = makePdfNativeDocumentRenderer({
          policy,
          resolveAsset: () => Effect.succeed(bytes),
        })

        assert.instanceOf(
          yield* Effect.flip(scopedRenderer.render({ ...input, request })),
          DocumentRendererFailure,
        )
      }

      const split = Buffer.concat([
        header,
        pngChunk("PLTE", Buffer.from([0, 0, 0])),
        firstData,
        lastData,
        end,
      ])

      const contentHash = yield* sha256Hex(split)

      const request = yield* createDocumentRenderRequest({
        ...input.request,
        assetBytes: split.byteLength * 2,
        assetVersions: input.request.assetVersions.map((asset) => ({ ...asset, contentHash })),
      })

      const scopedRenderer = makePdfNativeDocumentRenderer({
        policy,
        resolveAsset: () => Effect.succeed(split),
      })

      assert.strictEqual(
        (yield* scopedRenderer.render({ ...input, request })).metadata.status,
        "ready",
      )
    }),
  )

  it.effect("rejects assets that are absent from the manifest before calling the resolver", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      let calls = 0

      const unmanifestedRequest = yield* createDocumentRenderRequest({
        ...input.request,
        assetVersions: input.request.assetVersions.filter((asset) => asset.assetId !== "logo-v1"),
      })

      const scopedRenderer = makePdfNativeDocumentRenderer({
        policy,
        resolveAsset: () => {
          calls += 1

          return Effect.succeed(pngBytes)
        },
      })

      const failure = yield* Effect.flip(
        scopedRenderer.render({ ...input, request: unmanifestedRequest }),
      )

      assert.instanceOf(failure, DocumentAssetUnavailable)
      assert.strictEqual(failure.assetId, "logo-v1")
      assert.strictEqual(calls, 0)
    }),
  )

  it.effect("rejects asset bytes that do not match the versioned content hash", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const changedRenderer = makePdfNativeDocumentRenderer({
        policy,
        resolveAsset: () => Effect.succeed(Uint8Array.from([1, 2, 3])),
      })

      const failure = yield* Effect.flip(changedRenderer.render(input))
      assert.instanceOf(failure, DocumentAssetUnavailable)
      assert.strictEqual(failure.assetId, "logo-v1")
      assert.strictEqual(failure.reason, "asset content does not match its version")
    }),
  )

  it.effect("renders the verified copy if the resolver mutates its original bytes", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()
      const baseline = yield* renderer.render(input)
      const mutableBytes = Uint8Array.from(pngBytes)

      const mutableRenderer = makePdfNativeDocumentRenderer({
        policy,
        resolveAsset: ({ assetId }) => {
          if (assetId === "logo-v1") return Effect.succeed(mutableBytes)

          mutableBytes.fill(0)

          return Effect.succeed(pngBytes)
        },
      })

      const result = yield* mutableRenderer.render(input)
      assert.deepStrictEqual([...result.bytes], [...baseline.bytes])
    }),
  )

  it.effect("reports a missing asset as a typed failure", () =>
    Effect.gen(function* () {
      const input = yield* renderInput()

      const missingAssetRenderer = makePdfNativeDocumentRenderer({
        policy,
        resolveAsset: () => Effect.succeed(undefined),
      })

      const missing = yield* Effect.flip(missingAssetRenderer.render(input))
      assert.instanceOf(missing, DocumentAssetUnavailable)
    }),
  )
})
