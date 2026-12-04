import * as Predicate from "effect/Predicate"
import type { JSX } from "@solidjs/web"
import { createUniqueId, untrack } from "solid-js"
import { cn } from "../internal/classes.ts"

export interface FormFieldProps {
  readonly id?: string
  readonly label: string
  readonly helperText?: string
  readonly error?: string
  readonly required?: boolean
  readonly children:
    | JSX.Element
    | ((props: { id: string; "aria-describedby"?: string; "aria-invalid"?: "true" }) => JSX.Element)
}

const styles = {
  root: cn("flex flex-col gap-2"),
  label: cn("type-field-label"),
  help: cn("type-helper text-muted"),
  error: cn("type-helper text-danger"),
}

export function FormField(props: FormFieldProps) {
  const id = untrack(() => props.id) ?? createUniqueId()
  const children = untrack(() => props.children)
  const descriptionId = `${id}-help`
  const errorId = `${id}-error`

  const describedBy = () =>
    [props.helperText && descriptionId, props.error && errorId].filter(Boolean).join(" ") ||
    undefined

  // The control renders once; its ARIA attributes are getters so a spread onto it still updates.
  const controlProps = {
    id,
    get "aria-describedby"() {
      return describedBy()
    },
    get "aria-invalid"() {
      return props.error ? ("true" as const) : undefined
    },
  }

  return (
    <div class={styles.root}>
      <label class={styles.label} for={id}>
        {props.label}
        {props.required && <span aria-hidden="true">*</span>}
      </label>
      {Predicate.isFunction(children) ? untrack(() => children(controlProps)) : children}
      {props.helperText && (
        <div class={styles.help} id={descriptionId}>
          {props.helperText}
        </div>
      )}
      {props.error && (
        <div class={styles.error} id={errorId} role="alert">
          {props.error}
        </div>
      )}
    </div>
  )
}
