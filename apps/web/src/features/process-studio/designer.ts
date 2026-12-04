/// <reference lib="dom" />

import { createEffect, createRoot, createSignal } from "solid-js"
import type { ProcessCatalogDescriptor } from "../../shared/contracts/generated/process.ts"
import {
  applyDesignerAction,
  DesignerAction,
  type CatalogReference,
  type DesignerModel,
  type DesignerNode,
  labelForNodeKind,
  makeInitialDesignerModel,
  ProcessDesignerNodeKinds,
  type ProcessNodeKind,
  type TypedMapping,
  validateDesignerModel,
} from "./designer-model.ts"
import {
  getProcessStudioTemplate,
  makeProcessStudioDraft,
  type ProcessDraftSource,
  type ProcessStudioDraft,
  type ProcessStudioLane,
  ProcessStudioLaneDescriptions,
  ProcessStudioLaneLabels,
  ProcessStudioLanes,
  ProcessStudioTemplates,
  serializeProcessStudioDraft,
} from "./product-surface.ts"

const tag = <K extends keyof HTMLElementTagNameMap>(name: K): HTMLElementTagNameMap[K] =>
  document.createElement(name)

const text = (value: string): HTMLSpanElement => {
  const node = tag("span")
  node.textContent = value

  return node
}

const button = (value: string, action: () => void, className = ""): HTMLButtonElement => {
  const node = tag("button")
  node.type = "button"
  node.className = className
  node.textContent = value
  node.addEventListener("click", action)

  return node
}

const styleId = "tumaata-process-designer-style"

// The designer is an imperative DOM island, so it cannot use the UI recipes. Its stylesheet
// reads the same semantic token variables instead, and so follows the theme and the design system.
const ensureStyle = (): void => {
  if (document.getElementById(styleId) !== null) return
  const style = tag("style")
  style.id = styleId
  style.textContent = `
.tumaata-process-designer{background:var(--rt-content);color:var(--rt-text);min-height:520px}
.tumaata-process-designer *{box-sizing:border-box}.tumaata-process-designer button,.tumaata-process-designer input,.tumaata-process-designer select{font:inherit}
.tumaata-process-designer button{background:var(--rt-content);border:1px solid var(--rt-boundaryControl);border-radius:var(--radius-control);box-shadow:none;color:var(--rt-text);cursor:pointer;font-weight:600;min-height:44px;padding:5px 12px;text-align:left;transition:background-color var(--rt-duration-press) var(--ease-out),border-color var(--rt-duration-press) var(--ease-out),transform var(--rt-duration-press) var(--ease-out)}
.tumaata-process-designer input,.tumaata-process-designer select{background:var(--rt-content);border:1px solid var(--rt-boundaryStrong);border-radius:var(--radius-control);box-shadow:none;color:var(--rt-text);min-height:44px;padding:6px 12px;width:100%}
.tumaata-process-designer button:focus-visible,.tumaata-process-designer input:focus-visible,.tumaata-process-designer select:focus-visible{border-color:var(--rt-focusRing);outline:3px solid var(--rt-focusHalo);outline-offset:0}
.tumaata-process-designer header{align-items:end;background:var(--rt-contentSubtle);border-bottom:1px solid var(--rt-boundary);display:flex;gap:16px;justify-content:space-between;padding:20px 24px}.tumaata-process-designer h1,.tumaata-process-designer h2,.tumaata-process-designer p{margin:0}
.tumaata-process-designer h1,.tumaata-process-designer h2{font-family:var(--font-body)}
.tumaata-process-designer label{font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}.tumaata-process-designer label input,.tumaata-process-designer label select{font-size:14px;font-weight:400}
.tumaata-process-designer h1{font-size:18px;font-weight:600;letter-spacing:-.006em;line-height:28px}.tumaata-process-designer h2{color:var(--rt-muted);font-size:13px;font-weight:600;line-height:20px}
.tumaata-process-designer .eyebrow{color:var(--rt-muted);font-size:12px;font-weight:600;line-height:16px}.tumaata-process-designer .subtitle{color:var(--rt-muted)}
.tumaata-process-designer .badge{background:var(--rt-status-neutral-bg);border:1px solid var(--rt-status-neutral-border);border-radius:999px;color:var(--rt-status-neutral-fg);flex-shrink:0;font-size:12px;font-weight:600;line-height:16px;padding:2px 8px}.tumaata-process-designer .board{display:grid;grid-template-columns:200px minmax(280px,1fr) 300px;min-height:450px}
.tumaata-process-designer aside,.tumaata-process-designer main{padding:20px}.tumaata-process-designer aside{border-right:1px solid var(--rt-boundary)}.tumaata-process-designer aside:last-child{border-left:1px solid var(--rt-boundary);border-right:0}.tumaata-process-designer .palette,.tumaata-process-designer .nodes,.tumaata-process-designer .inspector,.tumaata-process-designer .inspector-fields{display:grid;gap:8px}.tumaata-process-designer .palette{margin-top:12px}
.tumaata-process-designer nav{border-bottom:1px solid var(--rt-boundary);display:flex;flex-wrap:wrap;gap:8px;padding:12px 20px}.tumaata-process-designer nav button[aria-pressed="true"]{background:var(--rt-action);border-color:var(--rt-action);color:var(--rt-onAction)}.tumaata-process-designer .lane-status{color:var(--rt-muted);font-size:13px;padding:12px 20px}.tumaata-process-designer .template-list{display:grid;gap:8px;margin:0 20px 16px}.tumaata-process-designer .template-option{border:1px solid var(--rt-boundary);border-radius:var(--radius-surface);padding:12px}.tumaata-process-designer .template-option button{width:100%}.tumaata-process-designer .template-option p{color:var(--rt-muted);font-size:13px;margin:8px 4px 0}.tumaata-process-designer .toolbar{align-items:center;display:flex;gap:12px;justify-content:space-between;margin-bottom:16px}.tumaata-process-designer .toolbar p{color:var(--rt-muted);font-size:13px}.tumaata-process-designer .validate{background:var(--rt-action);border-color:var(--rt-action);color:var(--rt-onAction)}.tumaata-process-designer .nodes{list-style:none;margin:0;padding:0}.tumaata-process-designer .node{background:var(--rt-content);border:1px solid var(--rt-boundaryControl);border-radius:var(--radius-menu);box-shadow:none;padding:4px 12px 12px}.tumaata-process-designer .node.selected{border-color:var(--rt-accent);outline:3px solid var(--rt-focusHalo)}.tumaata-process-designer .node button{background:transparent;border:0;box-shadow:none;padding:0;width:100%}.tumaata-process-designer .arrow{color:var(--rt-muted);padding-left:12px}.tumaata-process-designer .meta,.tumaata-process-designer .capability,.tumaata-process-designer .catalog-description{display:block;font-size:12px;font-weight:400;margin-top:4px}.tumaata-process-designer .meta{color:var(--rt-muted)}.tumaata-process-designer .capability{color:var(--rt-link);overflow-wrap:anywhere}.tumaata-process-designer .catalog-description{color:var(--rt-muted)}.tumaata-process-designer label{display:grid;font-size:13px;font-weight:600;gap:6px}.tumaata-process-designer .move{display:flex;gap:8px}.tumaata-process-designer .move button{flex:1;text-align:center}.tumaata-process-designer .mapping{border-top:1px solid var(--rt-boundary);font:12px var(--font-mono);padding-top:12px;overflow-wrap:anywhere}.tumaata-process-designer .validation{background:var(--rt-status-warning-bg);border:1px solid var(--rt-status-warning-border);border-radius:var(--radius-control);color:var(--rt-status-warning-fg);margin-top:16px;padding:10px 12px}.tumaata-process-designer .valid{background:var(--rt-status-success-bg);border-color:var(--rt-status-success-border);color:var(--rt-status-success-fg)}.tumaata-process-designer .validation ul{margin:4px 0 0;padding-left:20px}
@media(hover:hover) and (pointer:fine){.tumaata-process-designer button:hover{background:var(--rt-contentHover)}.tumaata-process-designer nav button[aria-pressed="true"]:hover,.tumaata-process-designer .validate:hover{background:var(--rt-actionHover);border-color:var(--rt-actionHover)}.tumaata-process-designer .node button:hover{background:transparent}}
@media(prefers-reduced-motion:no-preference){.tumaata-process-designer button:active{transform:scale(.97)}.tumaata-process-designer .node button:active{transform:none}}
@media(max-width:900px){.tumaata-process-designer .board{grid-template-columns:150px minmax(220px,1fr)}.tumaata-process-designer aside:last-child{border-top:1px solid var(--rt-boundary);grid-column:1/-1}}@media(max-width:620px){.tumaata-process-designer header{align-items:start;flex-direction:column;gap:12px}.tumaata-process-designer .board{display:block}.tumaata-process-designer aside{border-bottom:1px solid var(--rt-boundary);border-right:0}}
@media(prefers-reduced-motion:reduce){.tumaata-process-designer *{scroll-behavior:auto!important;transition:none!important}}
`
  document.head.append(style)
}

type Handlers = {
  readonly add: (kind: ProcessNodeKind) => void
  readonly select: (id: string) => void
  readonly move: (id: string, direction: "up" | "down") => void
  readonly drop: (sourceId: string, targetId: string) => void
  readonly label: (id: string, value: string) => void
  readonly capability: (id: string, value?: CatalogReference) => void
  readonly mapping: (id: string, value: TypedMapping) => void
  readonly validate: () => void
  readonly lane: (lane: ProcessStudioLane) => void
  readonly template: (id: string) => void
}

type ProcessDesignerOptions = {
  readonly catalog?: readonly ProcessCatalogDescriptor[]
  readonly initialModel?: DesignerModel
  readonly onValidate?: (
    model: DesignerModel,
    issues: ReturnType<typeof validateDesignerModel>,
  ) => void
}

const enableDrag = (item: HTMLLIElement, node: DesignerNode, handlers: Handlers): void => {
  if (node.kind === "Start" || node.kind === "End") return
  item.draggable = true
  item.addEventListener("dragstart", (event) => event.dataTransfer?.setData("text/plain", node.id))
  item.addEventListener("dragover", (event) => event.preventDefault())
  item.addEventListener("drop", (event) => {
    event.preventDefault()
    const source = event.dataTransfer?.getData("text/plain")

    if (source) handlers.drop(source, node.id)
  })
}

const appendCapability = (
  card: HTMLDivElement,
  node: DesignerNode,
  catalog: readonly ProcessCatalogDescriptor[],
): void => {
  if (node.capability === undefined) return

  const ref = text(
    `${node.capability.kind}: ${node.capability.id || "unassigned"} v${node.capability.version}`,
  )

  ref.className = "capability"
  card.append(ref)

  const found = catalog.find(
    (entry) =>
      entry.kind === node.capability?.kind &&
      entry.id === node.capability.id &&
      entry.version === node.capability.version,
  )

  if (found !== undefined) {
    const description = text(found.title)
    description.className = "catalog-description"
    card.append(description)
  }
}

const nodeView = (
  node: DesignerNode,
  selected: boolean,
  handlers: Handlers,
  catalog: readonly ProcessCatalogDescriptor[],
): HTMLLIElement => {
  const item = tag("li")
  enableDrag(item, node, handlers)
  const card = tag("div")
  card.className = `node${selected ? " selected" : ""}`
  const select = button(node.label, () => handlers.select(node.id))
  select.setAttribute("aria-pressed", String(selected))
  select.setAttribute("aria-label", `Select ${node.label}`)
  card.append(select)
  const meta = text(`${node.kind} · ${node.id}`)
  meta.className = "meta"
  card.append(meta)
  appendCapability(card, node, catalog)
  item.append(card)

  return item
}

const catalogKind = (node: DesignerNode): CatalogReference["kind"] =>
  node.kind === "WaitForEvent" ? "DomainEvent" : "DomainAction"

const catalogKindLabel = (kind: CatalogReference["kind"]): string =>
  kind === "DomainEvent" ? "event" : "action"

const appendMappings = (fields: HTMLElement, node: DesignerNode): void => {
  for (const mapping of node.mappings) {
    const row = text(
      `${mapping.sourcePath} (${mapping.sourceType}) → ${mapping.targetPath} (${mapping.targetType})`,
    )

    row.className = "mapping"
    fields.append(row)
  }
}

const catalogEditor = (
  node: DesignerNode,
  catalog: readonly ProcessCatalogDescriptor[],
  handlers: Handlers,
): HTMLElement => {
  const fields = tag("div")
  fields.className = "inspector-fields"
  const capabilityKind = catalogKind(node)

  const selected =
    node.capability === undefined
      ? ""
      : `${node.capability.kind}:${node.capability.id}:${node.capability.version}`

  const catalogLabel = tag("label")
  catalogLabel.append(text(`Backend catalog ${catalogKindLabel(capabilityKind)}`))
  const catalogSelect = tag("select")
  catalogSelect.setAttribute("aria-label", `Backend catalog ${catalogKindLabel(capabilityKind)}`)
  const placeholder = tag("option")
  placeholder.value = ""
  placeholder.textContent = "Select an active catalog entry"
  catalogSelect.append(placeholder)
  catalog
    .filter((entry) => entry.kind === capabilityKind)
    .forEach((entry) => {
      const option = tag("option")
      option.value = `${entry.kind}:${entry.id}:${entry.version}`
      option.textContent = `${entry.title} · ${entry.id} v${entry.version}`
      option.selected = option.value === selected
      catalogSelect.append(option)
    })
  catalogSelect.value = selected
  catalogSelect.addEventListener("change", () => {
    const [kind, id, version] = catalogSelect.value.split(":")

    if (
      (kind !== "DomainAction" && kind !== "DomainEvent") ||
      id === undefined ||
      version === undefined
    ) {
      handlers.capability(node.id, undefined)

      return
    }

    handlers.capability(node.id, { kind, id, version: Number(version) })
  })
  catalogLabel.append(catalogSelect)
  fields.append(catalogLabel)
  appendMappings(fields, node)
  fields.append(
    button("Add typed mapping", () =>
      handlers.mapping(node.id, {
        sourcePath: "input.value",
        targetPath: "command.value",
        sourceType: "string",
        targetType: "string",
      }),
    ),
  )

  return fields
}

const inspector = (
  node: DesignerNode | undefined,
  catalog: readonly ProcessCatalogDescriptor[],
  handlers: Handlers,
): HTMLElement => {
  const panel = tag("aside")
  panel.setAttribute("aria-label", "Inspector")
  const heading = tag("h2")
  heading.textContent = "Inspector"
  panel.append(heading)

  if (node === undefined) {
    panel.append(text("Select a node to edit the structured definition."))

    return panel
  }

  const form = tag("form")
  form.className = "inspector"
  const name = tag("label")
  name.append(text("Node label"))
  const nameInput = tag("input")
  nameInput.value = node.label
  nameInput.addEventListener("change", () => handlers.label(node.id, nameInput.value))
  name.append(nameInput)
  form.append(name)
  form.append(text(`Kind: ${node.kind}`))

  if (node.kind === "DomainCommand" || node.kind === "WaitForEvent") {
    form.append(catalogEditor(node, catalog, handlers))
  }

  const move = tag("div")
  move.className = "move"
  move.append(
    button("Move up", () => handlers.move(node.id, "up")),
    button("Move down", () => handlers.move(node.id, "down")),
  )
  form.append(move)
  panel.append(form)

  return panel
}

const laneStatus = (lane: ProcessStudioLane): string =>
  lane === "bounded_execution"
    ? `${ProcessStudioLaneDescriptions[lane]} Commands are never executed in the designer.`
    : ProcessStudioLaneDescriptions[lane]

const laneNavigation = (draft: ProcessStudioDraft, handlers: Handlers): HTMLElement => {
  const lanes = tag("nav")
  lanes.setAttribute("aria-label", "Process Studio lanes")

  for (const lane of ProcessStudioLanes) {
    const laneButton = button(ProcessStudioLaneLabels[lane], () => handlers.lane(lane))
    laneButton.setAttribute("aria-pressed", String(draft.lane === lane))
    lanes.append(laneButton)
  }

  return lanes
}

const templateList = (handlers: Handlers): HTMLElement => {
  const templates = tag("div")
  templates.className = "template-list"

  for (const template of ProcessStudioTemplates) {
    const option = tag("div")
    option.className = "template-option"

    const load = button(`Load ${template.name} · v${template.version}`, () =>
      handlers.template(template.id),
    )

    load.setAttribute(
      "aria-label",
      `Load ${template.name} version ${template.version}: ${template.description}`,
    )
    option.append(load)
    const description = text(template.description)
    option.append(description)
    templates.append(option)
  }

  return templates
}

const nodePalette = (handlers: Handlers): HTMLElement => {
  const palette = tag("aside")
  const heading = tag("h2")
  heading.textContent = "Node palette"
  palette.append(heading)
  const buttons = tag("div")
  buttons.className = "palette"

  for (const kind of ProcessDesignerNodeKinds) {
    buttons.append(button(`＋ ${labelForNodeKind(kind)}`, () => handlers.add(kind)))
  }

  palette.append(buttons)

  return palette
}

const nodeList = (
  model: DesignerModel,
  selected: string,
  handlers: Handlers,
  catalog: readonly ProcessCatalogDescriptor[],
): HTMLOListElement => {
  const nodes = tag("ol")
  nodes.className = "nodes"
  model.nodes.forEach((node, index) => {
    nodes.append(nodeView(node, node.id === selected, handlers, catalog))

    if (index < model.nodes.length - 1) {
      const arrow = tag("li")
      arrow.className = "arrow"
      arrow.setAttribute("aria-hidden", "true")
      arrow.textContent = "↓"
      nodes.append(arrow)
    }
  })

  return nodes
}

const validationPanel = (
  issues: readonly ReturnType<typeof validateDesignerModel>[number][],
): HTMLElement => {
  const validation = tag("div")
  validation.className = "validation"
  validation.setAttribute("aria-live", "polite")

  if (issues.length === 0) {
    validation.classList.add("valid")
    validation.textContent =
      "Draft is structurally valid. Backend catalog validation is still required."
  } else {
    validation.append(text(`${issues.length} validation issue${issues.length === 1 ? "" : "s"}`))
    const list = tag("ul")

    for (const issue of issues) {
      const item = tag("li")
      item.textContent = issue.message
      list.append(item)
    }

    validation.append(list)
  }

  return validation
}

const view = (
  draft: ProcessStudioDraft,
  selected: string,
  issues: readonly ReturnType<typeof validateDesignerModel>[number][],
  catalog: readonly ProcessCatalogDescriptor[],
  handlers: Handlers,
): HTMLElement => {
  const { model } = draft
  const shell = tag("div")
  shell.className = "tumaata-process-designer"
  const header = tag("header")
  const title = tag("div")
  const eyebrow = text("Process Studio / Design time")
  eyebrow.className = "eyebrow"
  title.append(eyebrow)
  const heading = tag("h1")
  heading.textContent = "Governed draft"
  title.append(heading)
  const subtitle = text("Compose typed process structure without executing business semantics.")
  subtitle.className = "subtitle"
  title.append(subtitle)
  const badge = text(`${model.environment} · v${model.version}`)
  badge.className = "badge"
  header.append(title, badge)
  shell.append(header)
  shell.append(laneNavigation(draft, handlers))
  const status = text(laneStatus(draft.lane))
  status.className = "lane-status"
  status.setAttribute("role", "status")
  status.setAttribute("aria-live", "polite")
  shell.append(status)

  if (draft.lane === "templates") shell.append(templateList(handlers))
  const grid = tag("div")
  grid.className = "board"
  grid.append(nodePalette(handlers))
  const canvas = tag("section")
  canvas.setAttribute("aria-label", "Definition canvas")
  const toolbar = tag("div")
  toolbar.className = "toolbar"
  toolbar.append(
    text("Drag to reorder. Catalog choices come from the authenticated backend."),
    button("Validate draft", handlers.validate, "validate"),
  )
  canvas.append(toolbar)
  canvas.append(nodeList(model, selected, handlers, catalog), validationPanel(issues))
  grid.append(
    canvas,
    inspector(
      model.nodes.find((node) => node.id === selected),
      catalog,
      handlers,
    ),
  )
  shell.append(grid)

  return shell
}

export type ProcessDesignerMount = {
  readonly dispose: () => void
  readonly setCatalog: (catalog: readonly ProcessCatalogDescriptor[]) => void
  readonly readIr: () => string
  readonly readDraft: () => ProcessStudioDraft
}

export const mountProcessDesigner = (
  root: HTMLElement,
  options: DesignerModel | ProcessDesignerOptions = {},
): ProcessDesignerMount => {
  ensureStyle()

  const normalized: ProcessDesignerOptions =
    "nodes" in options ? { initialModel: options } : options

  const initialModel = normalized.initialModel ?? makeInitialDesignerModel()
  const catalog = normalized.catalog ?? []
  let currentDraft = makeProcessStudioDraft(initialModel)
  let currentIr = serializeProcessStudioDraft(currentDraft)
  let updateCatalog: (nextCatalog: readonly ProcessCatalogDescriptor[]) => void = () => {}

  const dispose = createRoot((rootDispose) => {
    const [model, setModel] = createSignal(initialModel)
    const [lane, setLane] = createSignal<ProcessStudioLane>(currentDraft.lane)
    const [source, setSource] = createSignal(currentDraft.metadata.source)
    const [selected, setSelected] = createSignal(initialModel.nodes[0]?.id ?? "")
    const [issues, setIssues] = createSignal(validateDesignerModel(initialModel))
    const [catalogState, setCatalogState] = createSignal(catalog)
    updateCatalog = setCatalogState

    const update = (
      next: DesignerModel,
      nextLane: ProcessStudioLane = lane(),
      nextSource: ProcessDraftSource = source(),
    ) => {
      const nextIssues = validateDesignerModel(next)
      setModel(next)
      setIssues(nextIssues)
      currentDraft = {
        ...currentDraft,
        model: next,
        lane: nextLane,
        metadata: { status: "DRAFT", source: nextSource },
      }
      currentIr = serializeProcessStudioDraft(currentDraft)
    }

    const handlers: Handlers = {
      add: (kind) => {
        const next = applyDesignerAction(model(), DesignerAction.AddNode({ kind }))
        update(next)
        setSelected(next.nodes.at(-2)?.id ?? "")
      },
      select: setSelected,
      move: (id, direction) =>
        update(applyDesignerAction(model(), DesignerAction.ReorderNode({ nodeId: id, direction }))),
      drop: (sourceId, targetId) =>
        update(applyDesignerAction(model(), DesignerAction.MoveNode({ sourceId, targetId }))),
      label: (id, value) =>
        update(applyDesignerAction(model(), DesignerAction.SetLabel({ nodeId: id, label: value }))),
      capability: (id, value) =>
        update(
          applyDesignerAction(
            model(),
            DesignerAction.SetCapability({ nodeId: id, capability: value }),
          ),
        ),
      mapping: (id, value) =>
        update(
          applyDesignerAction(model(), DesignerAction.AddMapping({ nodeId: id, mapping: value })),
        ),
      validate: () => {
        const nextIssues = validateDesignerModel(model())
        setIssues(nextIssues)
        normalized.onValidate?.(model(), nextIssues)
      },
      lane: (next) => {
        setLane(next)
        currentDraft = { ...currentDraft, lane: next }
      },
      template: (id) => {
        const next = getProcessStudioTemplate(id)

        if (next === undefined) return
        setLane("templates")
        setSource("template")
        update(next, "templates", "template")
        setSelected(next.nodes[0]?.id ?? "")
      },
    }

    createEffect(
      () => ({
        draft: {
          model: model(),
          lane: lane(),
          metadata: { status: "DRAFT" as const, source: source() },
        },
        selected: selected(),
        issues: issues(),
        catalog: catalogState(),
      }),
      (current) =>
        root.replaceChildren(
          view(current.draft, current.selected, current.issues, current.catalog, handlers),
        ),
    )

    return rootDispose
  })

  return {
    dispose: () => {
      dispose()
      root.replaceChildren()
    },
    setCatalog: (nextCatalog) => updateCatalog(nextCatalog),
    readIr: () => currentIr,
    readDraft: () => currentDraft,
  }
}
