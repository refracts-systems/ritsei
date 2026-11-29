import type { JSX } from "@solidjs/web"

/** Text for assistive technology that is not drawn. */
export function VisuallyHidden(props: { readonly children: JSX.Element }) {
  return <span class="sr-only">{props.children}</span>
}
