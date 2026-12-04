# tumaata Design System: Operational Clarity

> **Status:** Canonical description of how the UI is built. Items marked **Tested** fail CI when they
> break; everything else is guidance. Use judgment, and depart from it when the task calls for it.
> Tests guard floors (contrast, 44px targets, even rows, motion caps), never exact visual values;
> those change in the theme without an ADR
> ([ADR-0158](../decisions/0158-own-visual-values-in-tokens-not-adrs.md)).
>
> **Source of values:** token values live in `apps/web/src/ui/theme/tokens.css`, scales and radii in
> `theme/tailwind.css` beside it, recipes in `apps/web/src/ui/recipes/`, layouts in
> `apps/web/src/ui/foundations/layout.ts`, and the shell in `apps/web/src/app/shell.tsx`. This document states roles and intent, not copies of those values.
>
> **Related:** [`frontend.md`](./frontend.md) · [ADR-0090](../decisions/0090-adopt-operational-clarity-visual-language.md) ·
> [ADR-0112](../decisions/0112-soften-operational-clarity-and-adopt-tactile-motion.md)

## 1. Design thesis

People use tumaata for hours to post journals, confirm orders, receive goods, and investigate
exceptions.

> **The data is the interface. Chrome stays quiet so state, numbers, and the next action are
> obvious.**

1. **Hierarchy before decoration.** Position, size, weight, and spacing say what matters; color and
   depth are reserved for meaning (selection, focus, status).
2. **Ink for commands, one accent for meaning.** The primary button is ink; the shu accent marks
   links, keyboard focus, and selection only; the rest is paper and ink.
3. **Density with breathing room.** Controls, rows, and padding come from the spacing scale on a 4px
   grid; the class lint (Section 10) rejects values written outside the scale.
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

Components consume semantic tokens from `apps/web/src/ui/theme/` rather than primitive palettes or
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
case. Money carries its currency. The mark is the letter "t" in a container frame, an SVG asset not yet drawn ([ADR-0152](../decisions/0152-rename-the-product-to-tumaata.md)).
The table and the sizes below are where the application stands, not a lock: change a face, weight,
or size in the theme to follow an approved mockup, without an ADR
([ADR-0158](../decisions/0158-own-visual-values-in-tokens-not-adrs.md)).

A field label uses `fieldLabel`; `label` names a tab or a card. A table column of money or
quantities sets `face: "figure"` on its `DataColumn`, and a column of dates or codes `face: "mono"`; a cell
outside `DataTable` uses `layout.numeric` or `layout.datum`. Counts stay in Plex Sans.
**Decided, not yet built:** the mark.

Body text, table cells, money and quantities, buttons, fields, and menu items are 15px, and tabs
16px. Field labels, table headers, status badges, metadata, and small codes stay 12px, and helper
text and captions 13px. On screen a table body row is at least 56px tall; `theme/global.css` sets
it, so a cell takes no vertical padding of its own
([ADR-0157](../decisions/0157-adopt-15px-text-and-56px-table-rows.md)). **Tested floor:**
`control-size.test.ts` checks that a row with buttons is as tall as one without, and that a button
and a tab are at least 44px tall; it does not pin a text size or a row height.

Use the named text styles in `apps/web/src/ui/foundations/typography.ts` (`pageTitle`,
`sectionTitle`, `body`, `label`, `fieldLabel`, `button`, `tableHeader`, `tableCell`, `helper`, `metadata`, `status`,
`numeric`, `display`, `code`), rather than raw sizes; one `h1` per workspace. Numeric columns are right-aligned with tabular numerals. Spacing, radii, and sizes come from the theme's scales. Surfaces and
panels are square and controls have a 4px radius, as in the Kontainer mockups
([ADR-0127](../decisions/0127-adopt-the-kontainer-visual-language.md)). Dialogs have an 8px radius,
and every control (buttons of every size, fields, selects, menu items, tabs, navigation links, and
the pressable area of a checkbox or radio) is at least 44px tall
([ADR-0146](../decisions/0146-adopt-44px-controls-and-8px-dialog-radius.md)). The `control`
recipe and the primitives give that height; a screen that draws its own control must give it too. A
link that stands among commands uses `layout.commandLink`, while a link in a sentence stays text.
The 44px floor is an accessibility rule; the radius is a token value.
**Tested floor:** only the row test above measures a control's height, so check a new control in the
browser. Depth comes from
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
A focused control takes a solid edge in `focusRing` with the `focusHalo` outside it. The halo alone
is under 3:1, so a control drawn without the `control` recipe needs the solid edge too, and a filled
button takes a solid ring that stands off its fill. A disabled control shows the `not-allowed`
cursor, and a loading button the `wait` cursor. **Tested:** `accessibility.test.ts` reads the edge of
a focused field in the dark theme.
**Tested:** axe scans (Section 4), the sign-in and shell under `forced-colors` and reduced motion at
390px, and the heading and theme control staying visible at 200% zoom. Headless accessibility comes
from `@ui-sdk/solid` (dialog, menu, and tabs), used only through tumaata wrappers
(`tests/frontend/kobalte.test.ts`, named for the earlier library, covers the dialog). The
dialog renders in `document.body` and the browser's top layer, and `apps/web/src/ui/layers.css`
declares the `ui-sdk` cascade layer first. A scrollable inspector is a tab stop with a visible focus
ring, so the keyboard can scroll it. Native HTML is the fallback.

## 8. Motion

Tokens live in `apps/web/src/ui/motion/tokens.ts` and are mirrored in the theme CSS. Prefer
ease-out curves; the curve shapes are token values. **Tested**
(`tests/frontend/motion.test.ts`): no duration over 320ms, exit faster than enter, and the CSS
tokens equal the runtime tokens. Reduced
motion is read through `apps/web/src/ui/motion/preference.ts`; feature code uses the tumaata wrapper rather
than Motion directly.

## 9. Icons

Phosphor, through the `Icon` API and registry names, is the only icon source. **Tested:** the committed
sprite matches the registry (`tests/frontend/iconography.test.ts`).

## 10. Styling contract and boundaries

The foundation is ui-sdk, Tailwind CSS v4, `tailwind-variants`, and `cn`
([ADR-0142](../decisions/0142-adopt-ui-sdk-tailwind-and-cn-for-the-web-ui-foundation.md)).

Tokens flow `primitive → semantic → recipe/component → state`:

| File in `apps/web/src/ui/`            | Holds                                                               |
| ------------------------------------- | ------------------------------------------------------------------- |
| `theme/tokens.css`                    | Colors, shadows, and durations as custom properties, light and dark |
| `theme/tailwind.css`                  | The Tailwind theme: no default palette and no preflight             |
| `theme/reset.css`, `theme/global.css` | The element reset and element styles                                |
| `theme/utilities.css`                 | Named classes and variants for what the scales do not express       |
| `internal/classes.ts`                 | `cn`, and `tv` merging through it                                   |

Tailwind scans `apps/web/src/ui` only. An unknown class emits nothing, so
`tooling/tailwind-classes.ts`, run by `boundary:lint`, fails on a class the theme does not define and
on an arbitrary value or variant inside `ui/`, and on any utility class outside it. A value the scales
cannot express gets a name in `theme/utilities.css`. Utilities share one cascade layer, so classes
that set the same property on one element are joined with `cn`, which keeps the later one; the text
styles (`type-*`) have no specificity, so a plain utility overrides them.

No file outside `ui/` imports ui-sdk, Tailwind, `tailwind-variants`, `cn`, or Motion directly. The
process designer, an imperative DOM island, reads the token custom properties instead. The design
system is the internal library `apps/web/src/ui/`; a separate package makes sense when there is
measured reuse or an independent release need. There is no visual-regression baseline; token and
recipe changes are reviewed as their diff
([ADR-0113](../decisions/0113-retire-frontend-compatibility-probes-and-visual-contract-test.md)).
**Tested budgets** (`accessibility.test.ts`): every stylesheet at most 50,000 bytes, every JavaScript
chunk at most 200,000 bytes, the theme control answers within 200ms, timed in the page from the click to
the following frame.
**Tested:** the token and motion tests read the theme CSS, and the budgets measure the production
build.
