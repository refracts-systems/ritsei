import type { JSX } from "@solidjs/web"
import { Tabs as TabsRoot, TabsList, TabsPanel, TabsTab, TabsIndicator } from "@ui-sdk/solid/tabs"
import { css } from "../generated/css/index.js"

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
  root: css({ display: "flex", flexDirection: "column", gap: "4", alignItems: "flex-start" }),
  list: css({
    position: "relative",
    display: "inline-flex",
    maxWidth: "full",
    gap: "0.5",
    p: "[3px]",
    bg: "contentHover",
    borderRadius: "menu",
    overflowX: "auto",
  }),
  trigger: css({
    position: "relative",
    zIndex: "[1]",
    border: "[0]",
    bg: "transparent",
    color: "muted",
    minHeight: "[30px]",
    px: "3",
    borderRadius: "item",
    textStyle: "label",
    whiteSpace: "nowrap",
    cursor: "pointer",
    transitionProperty: "[color]",
    transitionDuration: "fast",
    transitionTimingFunction: "standard",
    _motionReduce: { transitionDuration: "none" },
    _hover: { color: "text" },
    _focusVisible: { outline: "[2px solid]", outlineColor: "focusRing", outlineOffset: "[-2px]" },
    _selected: { color: "text" },
    _disabled: { cursor: "not-allowed", opacity: "0.5" },
  }),
  // ui-sdk measures the selected tab into variables. The chip is one small layer of its own, and it
  // moves while staying on screen, so it uses the in-out curve.
  indicator: css({
    position: "absolute",
    top: "[3px]",
    bottom: "[3px]",
    left: "[var(--active-tab-left)]",
    right: "[var(--active-tab-right)]",
    bg: "content",
    borderRadius: "item",
    boxShadow: "control",
    transitionProperty: "[left, right]",
    transitionDuration: "normal",
    transitionTimingFunction: "inOut",
    _motionReduce: { transitionDuration: "none" },
  }),
  content: css({ width: "full", color: "text", _focusVisible: { outline: "none" } }),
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
