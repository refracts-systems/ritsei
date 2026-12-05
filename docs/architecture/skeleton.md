# tumaata Skeleton Architecture

> **Status:** Canonical design target; the adapter is not activated and `skullet` is not installed
>
> **Owns:** skeleton loading presentation, Skullet runtime measurement, the adapter boundary,
> loading-state semantics, and skeleton accessibility.
>
> **Related documents**
>
> - Frontend architecture: [`./frontend.md`](./frontend.md)
> - Design system: [`./design-system.md`](./design-system.md)
> - Skeleton decision: [`../decisions/0160-adopt-skullet-for-skeleton-loading.md`](../decisions/0160-adopt-skullet-for-skeleton-loading.md)
> - Native Solid 2 and Effect integration: [`../decisions/0072-prefer-native-solid-reactivity-for-effect-integration.md`](../decisions/0072-prefer-native-solid-reactivity-for-effect-integration.md)
> - Mockups and the canvas adapter: [`../design/tumaata/README.md`](../design/tumaata/README.md)
> - Skullet: <https://skullet.lochie.me>
> - Documentation boundaries: [`../documentation-boundaries.md`](../documentation-boundaries.md)

## 1. Core decision

Every loading state in tumaata follows the Skullet approach
([ADR-0160](../decisions/0160-adopt-skullet-for-skeleton-loading.md)). The real component is laid
out with the closest data available, Skullet measures what the browser drew, and it paints one bar
per text line and one block per image, control, or painted box. There is no hand-drawn skeleton,
capture run, geometry artifact, or registry.

The dependency flow is:

```text
application feature
        |
        v
tumaata-owned Skeleton boundary (apps/web/src/ui/)
        |
        v
skullet (vanilla Reveal or <skullet-reveal>)
```

Only the `Skeleton` boundary imports `skullet`. `skullet` is added to `apps/web/package.json` with an
exact pin in the same change as the adapter.

## 2. What loads and what stays

The shell never becomes a skeleton: the top bar, the open-document tabs, and the spine stay real
and usable ([ADR-0159](../decisions/0159-adopt-a-spine-and-open-document-tabs-in-the-shell.md)).

| Situation | Skeleton region |
|---|---|
| A screen opens and has no data yet | The whole of `main` |
| A screen has data and one list or panel waits | That list or panel only |
| Background refetch of data already shown | None; the content stays |
| Empty result | None; the empty state shows |
| Failure | None; the error state shows |

The skeleton takes its shape, in order, from: the data already on screen, the shape last shown
under the same id, a remembered shape, then sample data the feature passes.

## 3. Ownership

This architecture follows [ADR-0072](../decisions/0072-prefer-native-solid-reactivity-for-effect-integration.md):

| Owner | Skeleton responsibility |
|---|---|
| TanStack Solid Query | remote pending state, refetch, and server snapshots |
| Solid | the `loading` projection, component lifecycle, observer cleanup, and disposal |
| Skullet | measuring the laid-out content and drawing the skeleton layer |
| tumaata UI | the public contract, semantics, accessibility, and theme values |

Passing `loading={query.isPending}` is a projection of Query state, not a second loading store.
`Skeleton` never receives a `ManagedRuntime`, runs Effect programs, or reads a Query cache.

## 4. Public Solid contract

```ts
type SkeletonProps = {
  id?: string
  loading: boolean
  sample?: () => JSX.Element
  children: JSX.Element
  class?: string
}
```

`id` lets Skullet reuse the last shape for the same view. `sample` renders the content with sample
data when nothing better exists. The contract exposes no Skullet type, theme object, or measurement
API.

## 5. Measurement and drawing

While `loading` is true the adapter:

1. renders the children (or the sample) and lets the browser lay them out;
2. marks the region loading, sets `aria-busy="true"` and `inert`, and appends one layer marked
   `aria-hidden="true"` and `pointer-events: none`;
3. measures the region and draws text lines and blocks into the layer;
4. redraws on resize and when web fonts finish loading; and
5. removes the layer, the attributes, and the observers when `loading` turns false or the
   component unmounts.

The canvas adapter `skullet-tumaata.js` in `docs/design/tumaata/mockups/` does exactly this for a
`data-skullet="loading"` attribute and is the reference for the application adapter.

## 6. Look and motion

Values follow the mockups and the maintainer, not this document. Today: base `#ECECEF`, a white
highlight at 70% opacity, a slow shimmer, and 6px line radius; blocks keep the radius of the box
they stand for.

The shimmer is a loading indicator, not interface motion. It may loop, it holds still under
`prefers-reduced-motion`, and the 320ms duration floor does not apply to it. The reveal of real
content stays within the motion tokens.

## 7. Accessibility

- One polite status message announces loading for the region; individual bars are never announced.
- The loading region carries `aria-busy="true"` and is `inert` so focus cannot enter stale controls.
- The layer is `aria-hidden="true"`.
- Bars keep at least 3:1 contrast against their surface where they convey layout.
- Layout must not shift when the skeleton is replaced by content.

## 8. Privacy

Skullet remembers shapes in `localStorage`. Shapes are geometry, not text, but they reveal how many
rows a view had. The application calls `forgetShapes()` on sign-out and on an entity switch.

## 9. Dependency rules

Skullet's React, Vue, and Svelte peers are optional; none may be installed. Forbidden imports:

```text
feature  -> skullet
domain   -> skullet
runtime  -> skullet
feature  -> skullet/react | skullet/vue | skullet/svelte
Skeleton -> ManagedRuntime / domain service / Query client internals
```

`skullet` is pre-1.0; every upgrade is reviewed and its API change stays inside the adapter.

## 10. Validation gates

The adapter is activated only when these pass:

- Solid typecheck and production build, with no React, Vue, or Svelte in the bundle or lockfile;
- `Skeleton` tests for pending, ready, empty, error, and background refetch;
- `aria-busy`, `inert`, `aria-hidden`, status announcement, zoom, and reduced-motion checks;
- `forgetShapes()` on sign-out and entity switch; and
- unmount and interruption cleanup of observers and the layer.

Until then, screens may use native or CSS-only loading states without claiming Skullet activation.
