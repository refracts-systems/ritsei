import type { JSX } from "@solidjs/web"
import { For, Show } from "solid-js"
import { layout } from "../foundations/layout.ts"
import { cn } from "../internal/classes.ts"
import { surface } from "../recipes/surface.ts"

export interface DataColumn<Row> {
  readonly id: string
  readonly header: JSX.Element
  readonly cell: (row: Row, index: number) => JSX.Element
  readonly rowHeader?: boolean
  readonly align?: "start" | "end"
  /**
   * The figure face, Plex Mono: `figure` for money or a quantity, which is also right-aligned, and
   * `mono` for a date, a time, or a code.
   */
  readonly face?: "figure" | "mono"
}

export interface DataTableProps<Row> {
  readonly caption: string
  readonly columns: readonly DataColumn<Row>[]
  readonly rows: readonly Row[]
  readonly getRowId?: (row: Row, index: number) => string
  readonly getRowClass?: (row: Row, index: number) => JSX.ClassValue
  readonly loading?: boolean
  readonly error?: JSX.Element
  readonly empty?: JSX.Element
  readonly surface?: boolean
  readonly tableClass?: JSX.ClassValue
  readonly captionClass?: JSX.ClassValue
  readonly cellClass?: JSX.ClassValue
  readonly class?: JSX.ClassValue
}

const styles = {
  end: cn("text-end whitespace-nowrap"),
  figure: cn("text-end whitespace-nowrap", layout.datum),
  mono: layout.datum,
}

// Merged, so the alignment of a column replaces the one a caller's cell class sets.
const cellClasses = (column: DataColumn<never>, base: JSX.ClassValue) =>
  cn(base, column.align === "end" && styles.end, column.face && styles[column.face]) || undefined

/**
 * Semantic table markup. Sorting, pagination, and selection stay outside this renderer until the
 * approved TanStack Table adapter is activated.
 */
export function DataTable<Row>(props: DataTableProps<Row>) {
  return (
    <div
      class={[
        props.surface === false ? layout.tableBleed : surface({ tone: "flush" }),
        layout.scroll,
        props.class,
      ]}
    >
      <table class={props.tableClass} aria-busy={props.loading ? "true" : undefined}>
        <caption class={props.captionClass}>{props.caption}</caption>
        <thead>
          <tr>
            <For each={props.columns}>
              {(column) => (
                <th scope="col" class={cellClasses(column, props.cellClass)}>
                  {column.header}
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody>
          <Show
            when={!props.loading && props.error === undefined && props.rows.length > 0}
            fallback={
              <tr>
                <td colspan={props.columns.length}>
                  <Show when={props.loading} fallback={props.error ?? props.empty ?? "No records."}>
                    <span role="status">Loading…</span>
                  </Show>
                </td>
              </tr>
            }
          >
            <For each={props.rows}>
              {(row, index) => (
                <tr
                  class={props.getRowClass?.(row, index())}
                  data-row-id={props.getRowId?.(row, index())}
                >
                  <For each={props.columns}>
                    {(column) => (
                      <Show
                        when={column.rowHeader}
                        fallback={
                          <td class={cellClasses(column, props.cellClass)}>
                            {column.cell(row, index())}
                          </td>
                        }
                      >
                        <th scope="row" class={cellClasses(column, props.cellClass)}>
                          {column.cell(row, index())}
                        </th>
                      </Show>
                    )}
                  </For>
                </tr>
              )}
            </For>
          </Show>
        </tbody>
      </table>
    </div>
  )
}
