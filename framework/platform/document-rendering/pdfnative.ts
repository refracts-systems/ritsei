import * as Effect from "effect/Effect"
import * as Match from "effect/Match"
import * as Schema from "effect/Schema"
import * as Predicate from "effect/Predicate"
import { Buffer } from "node:buffer"
import { crc32, inflateSync } from "node:zlib"
import {
  buildDocumentPDFBytes,
  detectFallbackLangs,
  detectImageFormat,
  FT_H,
  type DocumentBlock as PdfDocumentBlock,
  type DocumentParams as PdfDocumentParams,
  type FontData,
  type FontLoader,
  inspectDocumentLayout,
  loadFontData,
  parseImage,
  type ParsedImage,
  type PdfLayoutOptions,
  registerFonts,
} from "pdfnative"
import { encodeQR } from "qr"

import { uuidv7 } from "../../foundation/ids/mod.ts"
import {
  DocumentArtifact,
  DocumentArtifactStatus,
  DocumentAssetUnavailable,
  DocumentAst,
  DocumentContext,
  DocumentNode,
  DocumentRenderer,
  DocumentRendererFailure,
  DocumentRenderInput,
  DocumentRenderLimitExceeded,
  DocumentRenderPolicy,
  DocumentRenderRequest,
  createDocumentAst,
  createDocumentRenderRequest,
  createDocumentSnapshot,
  sha256Hex,
  validateDocumentRenderPolicy,
} from "../../foundation/mod.ts"

const fontLoader =
  (load: () => Promise<object>): FontLoader =>
  async () => {
    const module = await load()
    const font = Predicate.isObjectOrArray(module) && "default" in module ? module.default : module

    if (!Predicate.isObjectKeyword(font) || !("fontName" in font) || !("ttfBase64" in font)) {
      throw new TypeError("pdfnative font module did not expose FontData")
    }

    // SAFETY: pdfnative's generated font declarations describe module fields loosely; the runtime object is
    // the FontData shape documented by its FontLoader contract.
    return font as FontData
  }

registerFonts({
  ar: fontLoader(() => import("pdfnative/fonts/noto-arabic-data.js")),
  ja: fontLoader(() => import("pdfnative/fonts/noto-jp-data.js")),
  ko: fontLoader(() => import("pdfnative/fonts/noto-kr-data.js")),
  latin: fontLoader(() => import("pdfnative/fonts/noto-sans-data.js")),
  zh: fontLoader(() => import("pdfnative/fonts/noto-sc-data.js")),
})

// pdfnative 1.7.0 formats its supplied Date with local-time getters. Keep its PDF and XMP
// metadata in UTC without changing the process timezone shared by other requests.
class UtcMetadataDate extends Date {
  override getFullYear() {
    return this.getUTCFullYear()
  }

  override getMonth() {
    return this.getUTCMonth()
  }

  override getDate() {
    return this.getUTCDate()
  }

  override getHours() {
    return this.getUTCHours()
  }

  override getMinutes() {
    return this.getUTCMinutes()
  }

  override getSeconds() {
    return this.getUTCSeconds()
  }

  override getTimezoneOffset() {
    return 0
  }
}

const deterministicCreationDate = new UtcMetadataDate("2000-01-01T00:00:00.000Z")
const maxQrBytesPerCode = 1_024
const maxQrBytesPerDocument = 4_096
const maxQrNodesPerDocument = 25

// Increment the adapter version when a change can affect the PDF bytes.
export const pdfNativeRendererVersion = "tumaata-pdfnative@4+pdfnative@1.7.0+qr@0.7.2"

const defaultPolicy: DocumentRenderPolicy = {
  rendererFamily: "native-transactional",
  capabilities: ["svg"],
  allowJavaScript: false,
  allowNetwork: false,
  maxAstNodes: 100_000,
  maxTableRows: 100_000,
  maxPages: 10_000,
  maxAssetBytes: 50_000_000,
  maxImagePixels: 20_000_000,
  maxOutputBytes: 50_000_000,
}

/** Resolve only assets that the specified tenant is authorized to use. */
export type PdfNativeAssetResolver = (input: {
  readonly tenantId: string
  readonly assetId: string
  readonly version: string
}) => Effect.Effect<Uint8Array | undefined, DocumentAssetUnavailable | DocumentRendererFailure>

export type PdfNativeRendererOptions = {
  readonly policy?: DocumentRenderPolicy
  readonly resolveAsset?: PdfNativeAssetResolver
}

const rendererFailure = (operation: string, reason: string, cause: unknown) =>
  new DocumentRendererFailure({
    rendererFamily: "native-transactional",
    operation,
    reason,
    cause,
  })

const textValues = (nodes: ReadonlyArray<DocumentNode>) =>
  nodes.flatMap((node) => {
    if (Predicate.isTagged(node, "text")) return [node.value]

    if ("headers" in node) return [...node.headers, ...node.rows.flat()]

    if ("label" in node) return [node.label]

    return []
  })

const unsupportedGlyph = (character: string, fonts: ReadonlyArray<FontData>) => {
  if (/[\r\n\t\p{Default_Ignorable_Code_Point}]/u.test(character)) return false
  const codepoint = character.codePointAt(0)

  if (codepoint === undefined) return true
  const normalized = codepoint === 0xa0 || codepoint === 0x202f ? 0x20 : codepoint

  return !fonts.some((font) => Boolean(font.cmap[normalized]))
}

const missingGlyph = (texts: ReadonlyArray<string>, fonts: ReadonlyArray<FontData>) => {
  for (const text of texts) {
    for (const character of text) {
      if (unsupportedGlyph(character, fonts)) return true
    }
  }

  return false
}

const loadFontEntries = (texts: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const languages = new Set(["latin", ...detectFallbackLangs([...texts], "latin")])

    const loaded = yield* Effect.tryPromise({
      try: () => Promise.all([...languages].map((language) => loadFontData(language))),
      catch: (cause) => rendererFailure("font-loading", "unable to load registered fonts", cause),
    })

    if (loaded.some((font) => font === null))
      return yield* Effect.fail(
        rendererFailure("font-loading", "required font is unavailable", null),
      )

    const entries = [...languages].flatMap((lang, index) => {
      const fontData = loaded[index]

      return fontData === null || fontData === undefined
        ? []
        : [{ fontData, fontRef: `/TumaataFont${index + 1}`, lang }]
    })

    if (
      missingGlyph(
        texts,
        entries.map((entry) => entry.fontData),
      )
    )
      return yield* Effect.fail(
        rendererFailure("font-coverage", "text contains unsupported glyphs", null),
      )

    return entries
  })

type AssetBudget = { readonly usedBytes: number; readonly policy: DocumentRenderPolicy }

type PngChunkState = { sawData: boolean; dataEnded: boolean; sawPalette: boolean; ended: boolean }

const invalidPngPalette = (png: Buffer, length: number, state: PngChunkState) =>
  state.sawData ||
  state.sawPalette ||
  png[25] === 0 ||
  length === 0 ||
  length > 768 ||
  length % 3 !== 0

const pngHeaderChunkIssue = (
  png: Buffer,
  type: string,
  offset: number,
  length: number,
  state: PngChunkState,
) => {
  if (type === "IHDR")
    return offset !== 8 || length !== 13 || png[26] !== 0 || png[27] !== 0
      ? "PNG image header is invalid"
      : undefined

  if (invalidPngPalette(png, length, state)) return "PNG palette is invalid or misplaced"

  state.sawPalette = true

  return undefined
}

const pngDataChunkIssue = (
  type: string,
  length: number,
  end: number,
  total: number,
  state: PngChunkState,
) => {
  if (type === "IDAT") {
    if (state.dataEnded) return "PNG data chunks are not consecutive"

    state.sawData = true

    return undefined
  }

  if (type === "IEND") {
    state.ended = state.sawData && length === 0 && end === total

    return undefined
  }

  if (type[0]! >= "A" && type[0]! <= "Z") return "PNG uses an unsupported critical chunk"

  if (state.sawData) state.dataEnded = true

  return undefined
}

const pngChunkIssue = (
  png: Buffer,
  type: string,
  offset: number,
  length: number,
  end: number,
  state: PngChunkState,
) => {
  if (!/^[A-Za-z]{4}$/.test(type) || type === "tRNS")
    return "PNG uses an invalid or unsupported chunk"

  return type === "IHDR" || type === "PLTE"
    ? pngHeaderChunkIssue(png, type, offset, length, state)
    : pngDataChunkIssue(type, length, end, png.length, state)
}

const validatePngChunks = (bytes: Uint8Array) =>
  Effect.gen(function* () {
    const png = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let offset = 8

    const state: PngChunkState = {
      sawData: false,
      dataEnded: false,
      sawPalette: false,
      ended: false,
    }

    while (offset + 12 <= png.length) {
      const length = png.readUInt32BE(offset)
      const end = offset + 12 + length

      if (
        end > png.length ||
        crc32(png.subarray(offset + 4, end - 4)) !== png.readUInt32BE(end - 4)
      ) {
        return yield* Effect.fail(
          rendererFailure(
            "asset-loading",
            "PNG chunk is truncated or has an invalid checksum",
            undefined,
          ),
        )
      }

      const type = png.toString("latin1", offset + 4, offset + 8)
      const issue = pngChunkIssue(png, type, offset, length, end, state)

      if (issue !== undefined)
        return yield* Effect.fail(rendererFailure("asset-loading", issue, undefined))

      if (type === "IEND") break

      offset = end
    }

    if (!state.ended) {
      return yield* Effect.fail(
        rendererFailure("asset-loading", "PNG image has no valid end chunk", undefined),
      )
    }
  })

const validatePngPixels = (image: ParsedImage) =>
  Effect.gen(function* () {
    const channels = image.colorSpace === "/DeviceGray" ? 1 : 3
    const rowBytes = image.width * channels + 1
    const expectedBytes = rowBytes * image.height

    const decoded = yield* Effect.try({
      try: () => inflateSync(Buffer.from(image.data, "latin1"), { maxOutputLength: expectedBytes }),
      catch: (cause) => rendererFailure("asset-loading", "invalid PNG image data", cause),
    })

    if (decoded.byteLength !== expectedBytes) {
      return yield* Effect.fail(
        rendererFailure("asset-loading", "PNG image data has an invalid length", undefined),
      )
    }

    for (let row = 0; row < image.height; row += 1) {
      if (decoded[row * rowBytes]! > 4) {
        return yield* Effect.fail(
          rendererFailure("asset-loading", "PNG image uses an invalid row filter", undefined),
        )
      }
    }
  })

const invalidJpegHeaderMarker = (marker: number) =>
  marker === 0x00 || marker === 0xd8 || marker === 0xd9

const standaloneJpegMarker = (marker: number) =>
  marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)

const jpegSegmentAt = (bytes: Uint8Array, start: number) => {
  let offset = start

  if (bytes[offset] !== 0xff) return null

  while (bytes[offset] === 0xff) offset += 1

  const marker = bytes[offset++]

  if (marker === undefined || invalidJpegHeaderMarker(marker)) return null

  if (standaloneJpegMarker(marker)) return { marker, length: 0, end: offset }

  if (offset + 1 >= bytes.length) return null

  const length = (bytes[offset]! << 8) | bytes[offset + 1]!
  const end = offset + length

  return length < 2 || end > bytes.length ? null : { marker, length, end }
}

const jpegHasEnd = (bytes: Uint8Array, start: number) => {
  for (let index = start; index + 1 < bytes.length; index += 1) {
    if (bytes[index] === 0xff && bytes[index + 1] === 0xd9) return true
  }

  return false
}

// This checks marker framing only; it does not decode or normalize JPEG pixels.
const jpegHasScanAndEnd = (bytes: Uint8Array) => {
  let offset = 2

  while (offset + 3 < bytes.length) {
    const segment = jpegSegmentAt(bytes, offset)

    if (segment === null) return false

    if (segment.marker === 0xda)
      return segment.length >= 8 && segment.end < bytes.length - 2 && jpegHasEnd(bytes, segment.end)

    offset = segment.end
  }

  return false
}

const validateImage = (bytes: Uint8Array, assetId: string, policy: DocumentRenderPolicy) =>
  Effect.gen(function* () {
    if (detectImageFormat(bytes) === null) {
      return yield* Effect.fail(
        rendererFailure("asset-loading", "asset is not a supported PNG or JPEG image", { assetId }),
      )
    }

    const dimensions = yield* Effect.try({
      try: () => parseImage(bytes),
      catch: (cause) => rendererFailure("asset-loading", "unable to parse image", cause),
    })

    const pixels = dimensions.width * dimensions.height

    if (dimensions.width < 1 || dimensions.height < 1 || pixels > 2_147_483_647) {
      return yield* Effect.fail(
        rendererFailure("asset-loading", "image dimensions are invalid or unsupported", undefined),
      )
    }

    if (pixels > policy.maxImagePixels) {
      return yield* Effect.fail(
        new DocumentRenderLimitExceeded({
          limit: "image_pixels",
          actual: pixels,
          maximum: policy.maxImagePixels,
        }),
      )
    }

    if (dimensions.filter === "/FlateDecode") {
      yield* validatePngChunks(bytes)
      yield* validatePngPixels(dimensions)
    }

    if (dimensions.filter === "/DCTDecode" && !jpegHasScanAndEnd(bytes)) {
      return yield* Effect.fail(
        rendererFailure("asset-loading", "JPEG image has no complete scan framing", undefined),
      )
    }
  })

const loadAsset = (
  request: DocumentRenderRequest,
  assetId: string,
  resolveAsset: PdfNativeAssetResolver | undefined,
  budget: AssetBudget,
) =>
  Effect.gen(function* () {
    const asset = request.assetVersions.find((entry) => entry.assetId === assetId)

    if (asset === undefined) {
      return yield* Effect.fail(
        new DocumentAssetUnavailable({
          assetId,
          reason: "asset is absent from the render manifest",
        }),
      )
    }

    const resolved =
      resolveAsset === undefined
        ? undefined
        : yield* resolveAsset({ tenantId: request.tenantId, assetId, version: asset.version })

    if (resolved === undefined) {
      return yield* Effect.fail(
        new DocumentAssetUnavailable({
          assetId,
          reason: "the renderer has no asset bytes for this asset",
        }),
      )
    }

    yield* validateAssetBytes(budget.usedBytes + resolved.byteLength, budget.policy)

    // Keep the verified image stable even if the resolver later mutates its buffer.
    const bytes = Uint8Array.from(resolved)
    const contentHash = yield* sha256Hex(bytes)

    if (contentHash !== asset.contentHash) {
      return yield* Effect.fail(
        new DocumentAssetUnavailable({
          assetId,
          reason: "asset content does not match its version",
        }),
      )
    }

    yield* validateImage(bytes, assetId, budget.policy)

    return bytes
  })

type StaticDocumentNode = Exclude<DocumentNode, { _tag: "image" | "signature" | "qr_code" }>

const toStaticPdfBlock = (node: StaticDocumentNode): PdfDocumentBlock =>
  Match.valueTags(node, {
    text: (node): PdfDocumentBlock => ({ type: "paragraph", text: node.value }),
    table: (node): PdfDocumentBlock => ({
      type: "table",
      headers: node.headers,
      rows: node.rows.map((cells) => ({ cells, type: "default", pointed: false })),
      columns: node.headers.map(() => ({
        f: 1 / node.headers.length,
        a: "l" as const,
        mx: Number.MAX_SAFE_INTEGER,
        mxH: Number.MAX_SAFE_INTEGER,
      })),
      repeatHeader: true,
      cellVAlign: "top",
      wrap: "auto",
    }),
    divider: (): PdfDocumentBlock => ({
      type: "svg",
      data: "M 0 0 L 460 0",
      width: 460,
      height: 1,
      fill: "none",
      stroke: "#CBD5E1",
      strokeWidth: 0.5,
      alt: "divider",
    }),
    spacer: (node): PdfDocumentBlock => ({ type: "spacer", height: node.heightPx }),
    page_break: (): PdfDocumentBlock => ({ type: "pageBreak" }),
    barcode: (node): PdfDocumentBlock => ({
      type: "barcode",
      format: "code128",
      data: node.value,
      align: "center",
    }),
  })

const qrDataSize = (value: string) =>
  Effect.gen(function* () {
    // The encoder does not emit UTF-8 ECI; ASCII avoids scanner-dependent decoding.
    if (value.length > maxQrBytesPerCode || !/^[\x20-\x7E]+$/.test(value)) {
      return yield* Effect.fail(
        rendererFailure(
          "input-validation",
          "QR data must be printable ASCII and at most 1024 bytes",
          undefined,
        ),
      )
    }

    return value.length
  })

const validateQrBudget = (nodes: ReadonlyArray<DocumentNode>) =>
  Effect.gen(function* () {
    let count = 0
    let totalBytes = 0

    for (const node of nodes) {
      if (!Predicate.isTagged(node, "qr_code")) continue

      count += 1

      if (count > maxQrNodesPerDocument) {
        return yield* Effect.fail(
          new DocumentRenderLimitExceeded({
            limit: "qr_nodes",
            actual: count,
            maximum: maxQrNodesPerDocument,
          }),
        )
      }

      totalBytes += yield* qrDataSize(node.value)

      if (totalBytes > maxQrBytesPerDocument) {
        return yield* Effect.fail(
          new DocumentRenderLimitExceeded({
            limit: "qr_bytes",
            actual: totalBytes,
            maximum: maxQrBytesPerDocument,
          }),
        )
      }
    }
  })

const toQrBlock = (value: string) =>
  Effect.gen(function* () {
    yield* qrDataSize(value)

    return yield* Effect.try({
      try: () => {
        const matrix = encodeQR(value, "raw", { ecc: "medium", encoding: "byte", border: 4 })

        const data = matrix
          .flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])))
          .join("")

        const size = Math.max(100, matrix.length * 1.2)

        const block: PdfDocumentBlock = {
          type: "svg",
          data,
          width: size,
          height: size,
          viewBox: [0, 0, matrix.length, matrix.length],
          fill: "#000000",
          align: "center",
          alt: "QR code",
        }

        return { blocks: [block], assetBytes: 0 }
      },
      catch: (cause) => rendererFailure("qr-encoding", "QR encoding failed", cause),
    })
  })

const toImageBlocks = (
  node: Extract<DocumentNode, { _tag: "image" }>,
  request: DocumentRenderRequest,
  resolveAsset: PdfNativeAssetResolver | undefined,
  budget: AssetBudget,
) =>
  Effect.gen(function* () {
    const bytes = yield* loadAsset(request, node.assetId, resolveAsset, budget)

    const blocks: PdfDocumentBlock[] = [
      {
        type: "image",
        data: bytes,
        alt: node.alt,
        align: "center",
      },
    ]

    return { blocks, assetBytes: bytes.byteLength }
  })

const toSignatureBlocks = (
  node: Extract<DocumentNode, { _tag: "signature" }>,
  request: DocumentRenderRequest,
  resolveAsset: PdfNativeAssetResolver | undefined,
  budget: AssetBudget,
) =>
  Effect.gen(function* () {
    const bytes = yield* loadAsset(request, node.assetId, resolveAsset, budget)

    const blocks: PdfDocumentBlock[] = [
      { type: "paragraph", text: node.label },
      { type: "image", data: bytes, alt: node.label, align: "center" },
    ]

    return { blocks, assetBytes: bytes.byteLength }
  })

const toPdfBlocks = (
  nodes: ReadonlyArray<DocumentNode>,
  request: DocumentRenderRequest,
  resolveAsset: PdfNativeAssetResolver | undefined,
  policy: DocumentRenderPolicy,
) =>
  Effect.gen(function* () {
    const result = { blocks: new Array<PdfDocumentBlock>(), assetBytes: 0 }

    for (const node of nodes) {
      const budget = { usedBytes: result.assetBytes, policy }

      const blockResult = yield* Match.value(node).pipe(
        Match.tag("image", (image) => toImageBlocks(image, request, resolveAsset, budget)),
        Match.tag("signature", (signature) =>
          toSignatureBlocks(signature, request, resolveAsset, budget),
        ),
        Match.tag("qr_code", (qr) => toQrBlock(qr.value)),
        Match.orElse((rest) => Effect.succeed({ blocks: [toStaticPdfBlock(rest)], assetBytes: 0 })),
      )

      result.assetBytes += blockResult.assetBytes
      yield* validateAssetBytes(result.assetBytes, policy)
      result.blocks.push(...blockResult.blocks)
    }

    return result
  })

const decodeInput = (input: DocumentRenderInput) =>
  Effect.gen(function* () {
    const context = yield* Schema.decodeUnknownEffect(DocumentContext)(input.context)
    const ast = yield* Schema.decodeUnknownEffect(DocumentAst)(input.ast)
    const request = yield* Schema.decodeUnknownEffect(DocumentRenderRequest)(input.request)

    return { context, ast, request }
  })

const validateInputReferences = (
  context: DocumentContext,
  ast: DocumentAst,
  request: DocumentRenderRequest,
) => {
  if (
    context.tenantId !== request.tenantId ||
    context.snapshotId !== request.snapshotId ||
    context.snapshotChecksum !== request.snapshotChecksum
  ) {
    return Effect.fail(
      rendererFailure(
        "input-validation",
        "document context does not match the render request snapshot",
        undefined,
      ),
    )
  }

  if (
    ast.astId !== request.astId ||
    ast.snapshotId !== request.snapshotId ||
    ast.checksum !== request.astChecksum
  ) {
    return Effect.fail(
      rendererFailure(
        "input-validation",
        "document AST does not match the render request",
        undefined,
      ),
    )
  }

  return Effect.succeed(undefined)
}

const validateInputIntegrity = (
  context: DocumentContext,
  ast: DocumentAst,
  request: DocumentRenderRequest,
) =>
  Effect.gen(function* () {
    const snapshot = yield* createDocumentSnapshot({
      snapshotId: context.snapshotId,
      tenantId: context.tenantId,
      source: context.source,
      capturedAt: context.capturedAt,
      schemaVersion: context.schemaVersion,
      payload: context.data,
    })

    const verifiedAst = yield* createDocumentAst(ast)
    const verifiedRequest = yield* createDocumentRenderRequest(request)

    if (
      snapshot.checksum !== context.snapshotChecksum ||
      verifiedAst.checksum !== ast.checksum ||
      verifiedRequest.renderFingerprint !== request.renderFingerprint ||
      verifiedRequest.fenceScope !== request.fenceScope ||
      ast.nodes.length !== request.astNodeCount
    ) {
      return yield* Effect.fail(
        rendererFailure(
          "input-validation",
          "document render input failed integrity validation",
          undefined,
        ),
      )
    }
  })

const validateAssetBytes = (assetBytes: number, policy: DocumentRenderPolicy) =>
  assetBytes > policy.maxAssetBytes
    ? Effect.fail(
        new DocumentRenderLimitExceeded({
          limit: "asset_bytes",
          actual: assetBytes,
          maximum: policy.maxAssetBytes,
        }),
      )
    : Effect.succeed(undefined)

const validatePageCount = (pageCount: number, policy: DocumentRenderPolicy) =>
  pageCount > policy.maxPages
    ? Effect.fail(
        new DocumentRenderLimitExceeded({
          limit: "pages",
          actual: pageCount,
          maximum: policy.maxPages,
        }),
      )
    : Effect.succeed(undefined)

const makePdfLayout = (policy: DocumentRenderPolicy): Partial<PdfLayoutOptions> => ({
  creationDate: deterministicCreationDate,
  maxBlocks: policy.maxAstNodes,
  tagged: "pdfa2u",
  strict: true,
  compress: false,
  onDiagnostic: () => undefined,
})

const inspectPdfLayout = (params: PdfDocumentParams, layout: Partial<PdfLayoutOptions>) =>
  Effect.tryPromise({
    try: async () => await inspectDocumentLayout(params, layout),
    catch: (cause) =>
      rendererFailure("layout-inspection", "pdfnative layout inspection failed", cause),
  })

const validateLayout = (params: PdfDocumentParams, layout: Partial<PdfLayoutOptions>) =>
  Effect.gen(function* () {
    const fail = () => rendererFailure("layout-overflow", "document content exceeds a page", null)
    const inspection = yield* inspectPdfLayout(params, layout)

    const fits = inspection.pages.every((page) =>
      page.blocks.every((block) => block.top - block.height >= inspection.margins.b + FT_H),
    )

    if (!fits) return yield* Effect.fail(fail())

    for (const block of params.blocks) {
      if (block.type !== "table" || block.rows.length === 0) continue

      // pdfnative 1.7.0 reports zero row height when a row cannot fit on an empty page.
      const empty = yield* inspectPdfLayout({ ...params, blocks: [{ ...block, rows: [] }] }, layout)
      const table = yield* inspectPdfLayout({ ...params, blocks: [block] }, layout)
      const headerHeight = empty.pages[0]?.blocks[0]?.height

      if (
        headerHeight === undefined ||
        table.pages.some((page) =>
          page.blocks.some((slice) => slice.type === "table" && slice.height <= headerHeight),
        )
      )
        return yield* Effect.fail(fail())
    }

    return inspection
  })

const generatePdfBytes = (params: PdfDocumentParams, layout: Partial<PdfLayoutOptions>) =>
  Effect.tryPromise({
    try: async () => await buildDocumentPDFBytes(params, layout),
    catch: (cause) => rendererFailure("pdf-generation", "pdfnative PDF generation failed", cause),
  })

const makeDocumentArtifact = (
  request: DocumentRenderRequest,
  bytes: Uint8Array,
  pageCount: number,
) =>
  Effect.gen(function* () {
    const contentHash = yield* sha256Hex(bytes)

    const metadata = yield* Schema.decodeUnknownEffect(DocumentArtifact)({
      artifactId: uuidv7(),
      fingerprintVersion: request.fingerprintVersion,
      tenantId: request.tenantId,
      snapshotId: request.snapshotId,
      astId: request.astId,
      templateId: request.templateId,
      templateVersion: request.templateVersion,
      documentSchemaVersion: request.documentSchemaVersion,
      rendererFamily: request.rendererFamily,
      rendererVersion: request.rendererVersion,
      assetVersions: request.assetVersions,
      renderFingerprint: request.renderFingerprint,
      contentHash,
      mediaType: "application/pdf",
      byteLength: bytes.byteLength,
      pageCount,
      status: "ready" satisfies DocumentArtifactStatus,
      createdAt: new Date().toISOString(),
    })

    return { metadata, bytes }
  })

const renderPdfNativeDocument = (
  input: DocumentRenderInput,
  options: PdfNativeRendererOptions,
  policy: DocumentRenderPolicy,
) =>
  Effect.gen(function* () {
    if ("layout" in options) {
      return yield* Effect.fail(
        rendererFailure("input-validation", "renderer layout options are not supported", undefined),
      )
    }

    const { context, ast, request } = yield* decodeInput(input)

    if (request.rendererVersion !== pdfNativeRendererVersion) {
      return yield* Effect.fail(
        rendererFailure(
          "input-validation",
          "renderer version does not match the adapter",
          undefined,
        ),
      )
    }

    yield* validateDocumentRenderPolicy(request, policy)

    if (ast.nodes.length > policy.maxAstNodes) {
      return yield* Effect.fail(
        new DocumentRenderLimitExceeded({
          limit: "ast_nodes",
          actual: ast.nodes.length,
          maximum: policy.maxAstNodes,
        }),
      )
    }

    const tableRows = ast.nodes.reduce(
      (total, node) => total + ("rows" in node ? node.rows.length : 0),
      0,
    )

    if (tableRows > policy.maxTableRows) {
      return yield* Effect.fail(
        new DocumentRenderLimitExceeded({
          limit: "table_rows",
          actual: tableRows,
          maximum: policy.maxTableRows,
        }),
      )
    }

    yield* validateInputReferences(context, ast, request)
    yield* validateInputIntegrity(context, ast, request)
    yield* validateQrBudget(ast.nodes)

    const { blocks } = yield* toPdfBlocks(ast.nodes, request, options.resolveAsset, policy)
    const fontEntries = yield* loadFontEntries(textValues(ast.nodes))

    const params: PdfDocumentParams = {
      blocks,
      fontEntries,
      metadata: { author: "tumaata" },
    }

    const layout = makePdfLayout(policy)
    const inspection = yield* validateLayout(params, layout)
    yield* validatePageCount(inspection.totalPages, policy)
    const bytes = yield* generatePdfBytes(params, layout)

    if (bytes.byteLength > policy.maxOutputBytes) {
      return yield* Effect.fail(
        new DocumentRenderLimitExceeded({
          limit: "output_bytes",
          actual: bytes.byteLength,
          maximum: policy.maxOutputBytes,
        }),
      )
    }

    return yield* makeDocumentArtifact(request, bytes, inspection.totalPages)
  })

export const makePdfNativeDocumentRenderer = (
  options: PdfNativeRendererOptions = {},
): DocumentRenderer => {
  const policy = options.policy ?? defaultPolicy

  const render = Effect.fn("DocumentRenderer.pdfnative.render")((input: DocumentRenderInput) =>
    renderPdfNativeDocument(input, options, policy),
  )

  return {
    family: "native-transactional",
    render,
  }
}
