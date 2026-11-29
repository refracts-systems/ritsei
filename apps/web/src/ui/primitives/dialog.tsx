import type { JSX } from "@solidjs/web"
import {
  Dialog as DialogRoot,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/solid/dialog"
import { children, createSignal, onSettled, Show, untrack } from "solid-js"
import { css } from "../generated/css/index.js"
import { Icon } from "../icons/index.ts"
import { type ActionMenuRegistry, useActionMenu } from "./action-menu-context.ts"
import { Button, type ButtonProps } from "./button.tsx"

export const createDialogOpenChange =
  (
    mutation: { readonly isPending: boolean; readonly reset: () => void },
    setOpen: (open: boolean) => void,
    resetField?: (invalid: boolean) => void,
    afterReset?: () => void,
  ) =>
  // Fallow: this helper intentionally centralizes pending guards and dialog reset branches.
  // fallow-ignore-next-line complexity
  (next: boolean) => {
    if (mutation.isPending) return

    if (next) {
      mutation.reset()
      resetField?.(false)
      afterReset?.()
    }

    setOpen(next)
  }

export interface DialogProps {
  readonly trigger?: JSX.Element
  readonly triggerVariant?: ButtonProps["variant"]
  readonly title: string
  readonly description?: string
  readonly children?: JSX.Element
  readonly footer?: JSX.Element
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  /** The element to focus when the dialog opens, instead of its first tabbable one. */
  readonly initialFocus?: () => HTMLElement | undefined
}

const styles = {
  overlay: css({
    position: "fixed",
    inset: "0",
    zIndex: "modal",
    bg: "backdrop",
    animationStyle: "fade-in",
  }),
  // Centered by auto margins, not a transform, so the transform is free for the entrance. A dialog
  // is anchored to nothing, so it grows from its own center.
  content: css({
    position: "fixed",
    inset: "0",
    zIndex: "modal",
    m: "auto",
    width: "dialog",
    maxWidth: "[32rem]",
    height: "fit",
    maxHeight: "[calc(100dvh - 2rem)]",
    overflow: "auto",
    bg: "content",
    color: "text",
    borderWidth: "1px",
    borderColor: "boundary",
    borderRadius: "overlay",
    p: "6",
    boxShadow: "overlay",
    animationStyle: "pop-in",
  }),
  close: css({ position: "absolute", top: "4", right: "4" }),
  body: css({ display: "flex", flexDirection: "column", gap: "4" }),
  title: css({ textStyle: "sectionTitle", fontSize: "xl", lineHeight: "2xl", pr: "10" }),
  description: css({ color: "muted", textStyle: "body", mt: "-2" }),
  footer: css({
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: "2",
    mt: "6",
  }),
}

// Uncontrolled dialogs inside an ActionMenu still need state the menu item can open.
const createDialogState = (props: DialogProps, menu: ActionMenuRegistry | null) => {
  const [localOpen, setLocalOpen] = createSignal(false)
  // Whether the caller or an enclosing menu drives the dialog is decided once, when it is created.
  const controlled = menu !== null || untrack(() => props.open) !== undefined

  const open = () => props.open ?? localOpen()

  const setOpen = (next: boolean) =>
    props.open === undefined ? setLocalOpen(next) : props.onOpenChange?.(next)

  return {
    setOpen,
    // An uncontrolled dialog with its own trigger leaves both props to ui-sdk.
    rootOpen: () => (controlled ? open() : undefined),
    rootOnOpenChange: controlled ? (next: boolean) => void setOpen(next) : undefined,
  }
}

// The trigger is read lazily: outside a menu it must not be evaluated inside onSettled.
const registerMenuTrigger = (
  menu: ActionMenuRegistry | null,
  trigger: () => JSX.Element | undefined,
  open: () => void,
) => {
  if (menu === null) return undefined
  const label = trigger()

  return label === undefined ? undefined : menu.register({ label, select: open })
}

/** A footer command that runs its handler and then closes the enclosing Dialog. */
export function DialogCloseButton(props: {
  readonly label: string
  readonly variant?: ButtonProps["variant"]
  readonly onClick?: () => void
}) {
  return (
    <DialogClose
      aria-label={props.label}
      onClick={() => props.onClick?.()}
      render={(part) => <Button {...part} variant={props.variant} />}
    >
      {props.label}
    </DialogClose>
  )
}

// Resolved once, so a footer's commands are not built a second time just to test for presence.
function DialogFooter(props: { readonly content: JSX.Element }) {
  const content = children(() => props.content)

  return (
    <Show when={content()}>
      <div class={styles.footer}>{content()}</div>
    </Show>
  )
}

export function Dialog(props: DialogProps) {
  const menu = useActionMenu()
  const state = createDialogState(props, menu)
  onSettled(() =>
    registerMenuTrigger(
      menu,
      () => props.trigger,
      () => state.setOpen(true),
    ),
  )

  // The popup renders in the body, so a table, form, or flex row around the trigger cannot style or
  // contain it.
  return (
    <DialogRoot
      container={document.body}
      open={state.rootOpen()}
      onOpenChange={state.rootOnOpenChange}
    >
      <Show when={menu === null && props.trigger}>
        <DialogTrigger render={(part) => <Button {...part} variant={props.triggerVariant} />}>
          {props.trigger}
        </DialogTrigger>
      </Show>
      <DialogBackdrop class={styles.overlay} />
      <DialogContent
        class={styles.content}
        initialFocus={props.initialFocus}
        // A menu-launched dialog has no trigger button; focus returns to the menu control.
        finalFocus={menu?.focusTarget}
      >
        <DialogClose
          aria-label="Close"
          render={(part) => (
            <Button
              {...part}
              class={styles.close}
              iconOnly
              variant="ghost"
              size="sm"
              aria-label="Close"
            />
          )}
        >
          <Icon name="action.close" size="sm" />
        </DialogClose>
        <div class={styles.body}>
          <DialogTitle class={styles.title}>{props.title}</DialogTitle>
          {props.description && (
            <DialogDescription class={styles.description}>{props.description}</DialogDescription>
          )}
          {props.children}
        </div>
        <DialogFooter content={props.footer} />
      </DialogContent>
    </DialogRoot>
  )
}
