import { For, Show } from "solid-js"
import { cn } from "../internal/classes.ts"
import { Badge } from "../primitives/badge.tsx"
import { type ObjectType, TypeTag } from "../primitives/type-tag.tsx"

export interface DocumentFlowItem {
  /** The kind of document, for example "Sales order". */
  readonly kind: string
  /** The document number, or the kind when it has none. */
  readonly label: string
  readonly state: string
  readonly amount?: string | undefined
  readonly date?: string | undefined
  /** The workspace page of the document; absent when it has none. */
  readonly href?: string | undefined
  readonly current: boolean
  /** The object type the document belongs to, shown as a tag and as the color of its edge. */
  readonly tag?: ObjectType | undefined
}

// The chain reads top to bottom, one node per document, joined by a line. A node keeps its type
// color on its left edge, and the current one has a heavier accent frame.
const styles = {
  chain: cn("flex flex-col items-stretch m-0 p-0 list-none"),
  item: cn("flex flex-col items-stretch min-w-0"),
  node: cn("flex flex-col gap-1 min-w-36 p-3 bg-content border border-l-6 border-frame type-body"),
  current: cn("border-2 border-l-6 border-accent"),
  line: cn("flex items-center gap-2"),
  name: cn("font-mono font-semibold"),
  detail: cn("text-muted type-body"),
  amount: cn("font-mono tabular-nums"),
  join: cn("flex-none w-px h-4 ml-4 bg-frame"),
  none: cn("border-l-boundaryStrong"),
  SAL: cn("border-l-type-sal"),
  PRC: cn("border-l-type-prc"),
  INV: cn("border-l-type-inv"),
  FIN: cn("border-l-type-fin"),
  HRD: cn("border-l-type-hrd"),
}

/**
 * The chain a document belongs to, in document order. A real list with one current item; the
 * current item says so in words as well as through `aria-current`.
 */
export function DocumentFlow(props: {
  readonly label: string
  readonly items: readonly DocumentFlowItem[]
}) {
  return (
    <ol class={styles.chain} aria-label={props.label}>
      <For each={props.items}>
        {(item, index) => (
          <li class={styles.item} aria-current={item.current ? "true" : undefined}>
            <Show when={index() > 0}>
              <span class={styles.join} aria-hidden="true" />
            </Show>
            <div
              // The edge color comes last: the current frame must not repaint it.
              class={cn(
                styles.node,
                item.current && styles.current,
                item.tag === undefined ? styles.none : styles[item.tag],
              )}
            >
              <span class={styles.line}>
                <Show when={item.tag}>{(tag) => <TypeTag type={tag()} />}</Show>
                <Show when={item.label !== item.kind}>
                  <span class={styles.detail}>{item.kind}</span>
                </Show>
              </span>
              <Show when={item.href !== undefined} fallback={<strong>{item.label}</strong>}>
                <a class={styles.name} href={item.href}>
                  {item.label}
                </a>
              </Show>
              <span class={styles.line}>
                <Badge>{item.state}</Badge>
                <Show when={item.amount}>
                  {(amount) => <span class={styles.amount}>{amount()}</span>}
                </Show>
              </span>
              <Show when={item.date}>{(date) => <span class={styles.detail}>{date()}</span>}</Show>
              <Show when={item.current}>
                <Badge tone="info">This document</Badge>
              </Show>
            </div>
          </li>
        )}
      </For>
    </ol>
  )
}
