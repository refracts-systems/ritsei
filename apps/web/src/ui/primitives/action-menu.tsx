import type { JSX } from "@solidjs/web"
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/solid/menu"
import { createSignal, For } from "solid-js"
import {
  type ActionEntry,
  ActionMenuContext,
  type ActionMenuRegistry,
} from "./action-menu-context.ts"
import { css } from "../generated/css/index.js"
import { Icon } from "../icons/index.ts"
import { control } from "../recipes/control.ts"

const styles = {
  root: css({ position: "relative", display: "inline-flex" }),
  // The panel grows from the control that opened it, not from its own center.
  content: css({
    minWidth: "[13rem]",
    p: "1",
    bg: "content",
    color: "text",
    borderWidth: "1px",
    borderColor: "boundary",
    borderRadius: "menu",
    boxShadow: "floating",
    transformOrigin: "var(--transform-origin)",
    animationStyle: "pop-in",
    _focusVisible: { outline: "none" },
  }),
  item: css({
    display: "flex",
    alignItems: "center",
    minHeight: "8",
    px: "2",
    borderRadius: "item",
    textStyle: "body",
    color: "text",
    cursor: "pointer",
    outline: "none",
    userSelect: "none",
    "&[data-highlighted]": { bg: "contentHover" },
    "&[data-disabled]": { opacity: "0.5", cursor: "not-allowed" },
  }),
}

export interface ActionMenuProps {
  readonly label?: string
  readonly children: JSX.Element
}

/**
 * Collects secondary commands behind one "More actions" control. Dialogs rendered as children stay
 * mounted outside the menu and register their trigger as a menu item instead of a button.
 */
export function ActionMenu(props: ActionMenuProps) {
  const [entries, setEntries] = createSignal<readonly ActionEntry[]>([])
  let root: HTMLSpanElement | undefined
  let nextId = 0

  const registry: ActionMenuRegistry = {
    register: (entry) => {
      const id = nextId++
      setEntries((current) => [...current, { ...entry, id }])

      return () => setEntries((current) => current.filter((candidate) => candidate.id !== id))
    },
    focusTarget: () => root?.querySelector<HTMLElement>("[aria-haspopup]") ?? undefined,
  }

  return (
    <ActionMenuContext value={registry}>
      <span ref={(element) => (root = element)} class={styles.root}>
        <Menu modal>
          <MenuTrigger class={control({ kind: "secondary", size: "md" })}>
            {props.label ?? "More actions"}
            <Icon name="disclosure.collapse" size="sm" tone="muted" />
          </MenuTrigger>
          <MenuContent class={styles.content} side="bottom" align="end" sideOffset={4}>
            <For each={entries()}>
              {(entry) => (
                <MenuItem class={styles.item} onSelect={() => entry.select()}>
                  {entry.label}
                </MenuItem>
              )}
            </For>
          </MenuContent>
        </Menu>
      </span>
      {props.children}
    </ActionMenuContext>
  )
}
