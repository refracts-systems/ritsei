import type { JSX } from "@solidjs/web"
import { Tabs as TabsRoot, TabsList, TabsPanel, TabsTab, TabsIndicator } from "@ui-sdk/solid/tabs"
import { cn } from "../internal/classes.ts"

export interface TabItem {
  readonly value: string
  readonly label: string
  readonly content: JSX.Element
  readonly disabled?: boolean
}

export interface TabsProps {
  readonly items: readonly TabItem[]
  readonly value?: string
  readonly defaultValue?: string
  readonly onChange?: (value: string) => void
}

// A segmented control: the list is a quiet track and the selected tab is a raised chip that
// slides between positions.
const styles = {
  root: cn("flex flex-col gap-4 items-start"),
  list: cn(
    "relative inline-flex max-w-full gap-0.5 p-0.75 bg-contentHover rounded-menu overflow-x-auto",
  ),
  trigger: cn(
    "relative z-1 border-0 bg-transparent text-muted min-h-11 px-3 rounded-item type-label text-lg whitespace-nowrap cursor-pointer",
    "transition-text-color duration-fast ease-standard motion-reduce:duration-none",
    "hover:text-text selected:text-text disabled:cursor-not-allowed disabled:opacity-50",
    "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focusRing focus-visible:-outline-offset-2",
  ),
  // ui-sdk measures the selected tab into variables. The chip is one small layer of its own, and it
  // moves while staying on screen, so it uses the in-out curve.
  indicator: cn(
    "absolute top-0.75 bottom-0.75 inset-x-active-tab bg-content rounded-item shadow-none",
    "transition-inset-x duration-normal ease-inOut motion-reduce:duration-none",
  ),
  content: cn("w-full text-text focus-visible:outline-none"),
}

export function Tabs(props: TabsProps) {
  return (
    <TabsRoot
      class={styles.root}
      value={props.value}
      defaultValue={props.defaultValue ?? props.items[0]?.value}
      onValueChange={(next) => {
        if (next !== null) props.onChange?.(next)
      }}
    >
      <TabsList class={styles.list}>
        {props.items.map((item) => (
          <TabsTab class={styles.trigger} value={item.value} disabled={item.disabled}>
            {item.label}
          </TabsTab>
        ))}
        <TabsIndicator class={styles.indicator} />
      </TabsList>
      {props.items.map((item) => (
        <TabsPanel class={styles.content} value={item.value}>
          {item.content}
        </TabsPanel>
      ))}
    </TabsRoot>
  )
}
