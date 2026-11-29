import type { ButtonProps } from "../primitives/button.tsx"
import { Dialog, DialogCloseButton } from "../primitives/dialog.tsx"

interface ConfirmDialogProps {
  readonly triggerLabel: string
  readonly triggerVariant?: ButtonProps["variant"]
  readonly title: string
  readonly description: string
  readonly confirmLabel: string
  readonly onConfirm: () => void
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  return (
    <Dialog
      trigger={<span>{props.triggerLabel}</span>}
      triggerVariant={props.triggerVariant}
      title={props.title}
      description={props.description}
      footer={
        <>
          <DialogCloseButton label="Cancel" />
          <DialogCloseButton
            label={props.confirmLabel}
            variant={props.triggerVariant === "danger" ? "danger" : "primary"}
            onClick={props.onConfirm}
          />
        </>
      }
    />
  )
}
