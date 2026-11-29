# RITSEI Design System: Operational Clarity

> **Status:** Canonical description of how the UI is built. Items marked **Tested** fail CI when they
> break; everything else is guidance. Use judgment, and depart from it when the task calls for it.
>
> **Source of values:** token values, sizes, and radii live in `apps/web/panda.config.ts`, recipes in
> `apps/web/src/ui/recipes/`, layouts in `apps/web/src/ui/foundations/layout.ts`, and the shell in
> `apps/web/src/app/shell.tsx`. This document states roles and intent, not copies of those values.
>
> **Related:** [`frontend.md`](./frontend.md) · [ADR-0090](../decisions/0090-adopt-operational-clarity-visual-language.md) ·
> [ADR-0112](../decisions/0112-soften-operational-clarity-and-adopt-tactile-motion.md)

## 1. Design thesis

People use RITSEI for hours to post journals, confirm orders, receive goods, and investigate
exceptions.

> **The data is the interface. Chrome stays quiet so state, numbers, and the next action are
> obvious.**

1. **Hierarchy before decoration.** Position, size, weight, and spacing say what matters; color and
   depth are reserved for meaning (selection, focus, status).
2. **Ink for commands, one accent for meaning.** The primary button is ink; the shu accent marks
   links, keyboard focus, and selection only; the rest is paper and ink.
3. **Density with breathing room.** Controls, rows, and padding come from the Panda scale on a 4px
   grid; `strictTokens` rejects values outside the scale at build.
4. **Motion by frequency.** Repeated actions do not animate; the rest eases out and finishes within
   320ms. Section 8 lists what is tested.

The look avoids gradients, glass, glow, texture, nested cards, and decorative maps.

## 2. Product Patterns

Patterns are shared compositions for recurring jobs, in `apps/web/src/ui/patterns/`. Pick the closest
one, or compose something else when none fits.

| User job                                   | Pattern                  | Typical shape                                                           |
| ------------------------------------------ | ------------------------ | ----------------------------------------------------------------------- |
| Scan or compare records beside a selection | `MasterDetail`           | Collection and selection stay in view; not for deep editing             |
| Inspect, create, or deeply edit one object | `EntityWorkspace`        | Identity, lifecycle, evidence, and a focused working area               |
| Understand and advance a situation         | `OperationalWorkspace`   | State, impact, evidence, and history legible; not a dashboard per route |
| Investigate a blocked or anomalous state   | `ExceptionInvestigation` | What happened, why, scope, and safe next actions                        |
| Act on many records                        | `BulkOperation`          | Explicit selected set, preview, confirmation, per-result outcome        |
| Offer actions in context                   | `CommandSurface`         | Named, context-bound commands; not navigation or authorization          |

`Settings` and `Approval` are also patterns. A good screen lets the user tell where they are, what
needs attention, what they can do, and what changed. On narrow viewports, drop columns and keep
identity, selection, and focus.

## 3. Shell and navigation

The shell (`apps/web/src/app/shell.tsx`) is one ink **bar** across the top, as in the Kontainer
mockups, and no sidebar: the wordmark, a Ctrl+K field that opens a palette of workspaces, the
operating context (tenant), utilities (theme, sign out), and the links to every workspace grouped
under Work, Operations, Processes, and Administration, with a single `main` landmark and a skip link.
On a phone the links sit behind one toggle. Page identity
and commands belong to the workspace's pattern, not the shell. Tested facts
(`apps/web/src/ui/accessibility.test.ts`, `tests/frontend/shell.test.ts`): the skip link targets
`#main`, there is exactly one `main`, navigation and the theme control are reachable by keyboard and
named, the shell fits a 390px viewport without horizontal scroll, and tenant switch and sign-out work.

Design intent: global structure keeps a stable order and marks the current destination with
`aria-current="page"`; one semantic level has one visual representation; navigation locates while
commands change things, through the owning authorized boundary; context stays until it becomes a
burden; and the workspace outranks navigation chrome. Object-level commands live with the object
rather than in the topbar, a region usually has one primary button, and the current destination is the lit link
with a shu underline on the bar.

## 4. Color and status

Components consume semantic tokens from `apps/web/panda.config.ts` rather than primitive palettes or
raw colors: surfaces (`canvas`, `content`, `contentSubtle`, `contentHover`, `contentActive`), text (`text`,
`muted`), borders (`boundary`, `boundaryControl`, `boundaryStrong`), commands (`action`, `actionHover`,
`onAction`, `danger`), the surface line (`frame`), the object types (`type.sal`, `type.prc`,
`type.inv`, `type.fin`, `type.hrd`, with `onType` for the letters), and the accent (`accent`, `accentSubtle`, `link`, `focusRing`, `focusHalo`).
Every token has a light and a dark value; dark mode is defined, not inverted.

- The accent is for links, focus, and selection only: not buttons, headings, the current navigation
  destination, or large fills.
- An object type is shown with `TypeTag`: three letters on a solid fill, so the letters, not the
  color, name the type. A tag appears only where the record carries a type that the application knows.
- Status uses `Badge` with five tones (`neutral`, `success`, `warning`, `danger`, `info`); the label
  text is the status and the tint and dot are a second channel. Color alone should not carry status.
- `disabled` means unavailable, not unauthorized; the backend denies unauthorized actions.
- Text meets WCAG 2.2 AA, and input borders, focus indicators, and meaningful marks meet 3:1.
  **Tested:** axe `wcag2a` and `wcag2aa` on the shell and key workflows, in light mode.
- The theme comes from the stored choice, then `prefers-color-scheme`, and is never business state.

## 5. Typography, spacing, and surfaces

| Family          | Role      | Used for                                                                                                                                             | Weights       |
| --------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Shippori Mincho | Heritage  | The one screen title per workspace, editorial titles in decks and documents, stamps, the logo. Never body, controls, card or section titles, or data | 500, 600, 700 |
| IBM Plex Sans   | Authority | All other interface text, including navigation, labels, table headers, buttons, card and section titles (600, 18px), body, and counts                | 400, 600      |
| IBM Plex Mono   | Precision | Document numbers, money, quantities, codes, and dates and times in tables                                                                            | 500, 700      |

Field labels and table headers are 12 to 13px, uppercase with tracking; everything else is sentence
case. Money carries its currency. The 律整 mark is an SVG asset. A typography change needs a measured
gain from a controlled one-font experiment
([ADR-0143](../decisions/0143-finalize-kontainer-typography.md)).

**Decided, not yet built:** `styles.ts`, the text styles, and the mark still follow the earlier
rules; the follow-ups are listed in ADR-0143.

Use the named text styles in `apps/web/src/ui/foundations/typography.ts` (`pageTitle`,
`sectionTitle`, `body`, `label`, `button`, `tableHeader`, `tableCell`, `helper`, `metadata`, `status`,
`numeric`, `display`, `code`), rather than raw sizes; one `h1` per workspace. Numeric columns are right-aligned with tabular numerals. Spacing, radii, and sizes come from the Panda scale. Surfaces and panels are square and controls are 4px, as in the Kontainer
mockups ([ADR-0127](../decisions/0127-adopt-the-kontainer-visual-language.md)). Depth comes from
tone and a 1px line (`frame`, the ink line, on the default and flush tones; `boundary`, the hairline, on the subtle tone); only menus and dialogs carry a shadow; the `surface` recipe has tones `default`,
`subtle`, and `flush`.

The Kontainer screens that guide new work, and which of them exist, are mapped in
[`docs/design/kontainer/screens.md`](../design/kontainer/screens.md).

## 6. Content and formatting

Format API decimals with `formatDecimal` in `apps/web/src/ui/foundations/format.ts`, never through
floating point. **Tested:** `format.test.ts`. Also: show the currency code where several can
appear; right-align quantities with units; identifiers, money, and quantities are monospaced; empty states say what is empty
and the next action; loading states keep a `role="status"` label; buttons name the outcome ("Confirm
order").

## 7. Accessibility

Interactive controls should have visible keyboard focus, a logical tab order, an accessible name and
role, and status announcements where state changes; icon-only controls need an accessible name.
**Tested:** axe scans (Section 4), the sign-in and shell under `forced-colors` and reduced motion at
390px, and the heading and theme control staying visible at 200% zoom. Headless accessibility comes
from `@ui-sdk/solid` (dialog, menu, and tabs), used only through RITSEI wrappers
(`tests/frontend/kobalte.test.ts`, named for the earlier library, covers the dialog). The
dialog renders in `document.body` and the browser's top layer, and `apps/web/src/ui/layers.css`
declares the `ui-sdk` cascade layer first. A scrollable inspector is a tab stop with a visible focus
ring, so the keyboard can scroll it. Native HTML is the fallback.

## 8. Motion

Tokens live in `apps/web/src/ui/motion/tokens.ts` and are mirrored in Panda. **Tested**
(`tests/frontend/motion.test.ts`): no ease-in curve (only `inOut`, for things that stay on screen),
no duration over 320ms, exit faster than enter, and the Panda tokens equal the runtime tokens. Reduced
motion is read through `apps/web/src/ui/motion/preference.ts`; feature code uses the RITSEI wrapper rather
than Motion directly.

## 9. Icons

Phosphor, through the `Icon` API and registry names, is the only icon source. **Tested:** the committed
sprite matches the registry (`tests/frontend/iconography.test.ts`).

## 10. Styling contract and boundaries

**Decided, not yet built** ([ADR-0142](../decisions/0142-adopt-ui-sdk-tailwind-and-cn-for-the-web-ui-foundation.md)):
the foundation moves to ui-sdk, Tailwind CSS v4, `tailwind-variants`, and `cn` in gated steps. The
rules below stay in force until the step that replaces each of them, which updates this document.
The move from Kobalte to ui-sdk (steps 2 and 3) is done, and Tailwind is installed (step 1), but
Panda still renders every style.

Step 1 added `apps/web/src/ui/theme/` (token values as plain custom properties, and a Tailwind theme
with no default palette or preflight) and `ui/internal/classes.ts`, where `cn` and
`tailwind-variants` merge by the same class groups. Tailwind scans no sources until components use
its classes. **Tested:** `tooling/tailwind-classes.ts`, run by `boundary:lint`, fails on a class the
theme does not define and on an arbitrary value or variant inside `ui/`, and on any utility class
outside it; the token and motion tests read both Panda and the theme CSS.

Tokens flow `primitive → semantic → recipe/component → state`, with Panda `strictTokens` on, which
rejects raw colors, primitive tokens, and arbitrary spacing at build. Panda extracts styles only from
`apps/web/src/ui/**`, and today no file outside it imports ui-sdk, Panda-generated
artifacts, or Motion directly. The design system is the internal library `apps/web/src/ui/`; a
separate package makes sense when there is measured reuse or an independent release need. There is
no visual-regression baseline;
token and recipe changes are reviewed as their diff
([ADR-0113](../decisions/0113-retire-frontend-compatibility-probes-and-visual-contract-test.md)).
**Tested budgets** (`accessibility.test.ts`): every stylesheet at most 50,000 bytes, every JavaScript
chunk at most 200,000 bytes, the theme control answers within 200ms.
