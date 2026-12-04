# tumaata Design System

> **Related:** [`frontend.md`](./frontend.md) · [`DESIGN.md`](../design/DESIGN.md) ·
> [ADR-0158](../decisions/0158-make-mockups-and-the-maintainer-the-design-authority.md)

## 1. Authority

When sources disagree, the first that applies wins:

1. An explicit instruction from the maintainer (chat, issue, or pull request).
2. The mockups in `docs/design/kontainer/mockups/` and the maintainer references in `DESIGN.md`.
3. The current code.

A difference between the application and a mockup is a value to change, not a defect. Visual values
(size, spacing, color, typeface, weight, radius, duration, easing) change in the files of Section 4
without an ADR. An ADR is required only for the shell structure, Product Patterns, the UI
dependencies, and the floors in Section 5.

## 2. Product Patterns

Patterns live in `apps/web/src/ui/patterns/`: `MasterDetail`, `EntityWorkspace`,
`OperationalWorkspace`, `ExceptionInvestigation`, `BulkOperation`, `CommandSurface`, `Settings`,
`Approval`, and `DocumentFlow`. A screen uses the closest pattern. When none fits, the change says why.

## 3. Shell and navigation

`apps/web/src/app/shell.tsx` renders one top bar and no sidebar, a skip link to `#main`, exactly one
`main`, and the workspace links grouped as Work, Operations, Processes, and Administration, behind
one toggle on a phone. The current link carries `aria-current="page"`. Each module declares its
navigation in its `*.workspace.ts` sidecar.

## 4. Where values live

All visual values live in `apps/web/src/ui/`: `theme/` (colors, scales, element styles including
the table row height, named utilities), `foundations/` (text styles, layouts, `formatDecimal`),
`recipes/` (component variants), and `motion/tokens.ts`.

`tooling/tailwind-classes.ts` (run by `boundary:lint`) fails on a class the theme does not define, on
an arbitrary value inside `ui/`, and on any utility class outside `ui/`. Files outside `ui/` do not
import ui-sdk, Tailwind, `tailwind-variants`, `cn`, or Motion
([ADR-0142](../decisions/0142-adopt-ui-sdk-tailwind-and-cn-for-the-web-ui-foundation.md)). Icons come
from Phosphor through the `Icon` registry
([ADR-0077](../decisions/0077-adopt-tumaata-iconography-system.md)).

## 5. Floors

These are the only UI rules a test enforces. No test asserts an exact size, a typeface for a role,
a letter case, or an easing shape.

| Floor                                                                                      | Test                                                    |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Text at WCAG 2.2 AA; focus ring, input border, and status marks at 3:1, in both themes    | `tests/frontend/design-tokens.test.ts`, axe scans       |
| `tokens.css` colors equal the `adopted` section of `tokens.json`                           | `tests/frontend/design-tokens.test.ts`                  |
| Buttons and tabs at least 44px tall; a table row as tall with its buttons as without      | `tests/frontend/control-size.test.ts`                   |
| No motion longer than 320ms; exit shorter than enter; CSS and runtime motion tokens equal | `tests/frontend/motion.test.ts`                         |
| Icon sprite equals the registry                                                            | `tests/frontend/iconography.test.ts`                    |
| Skip link, one `main`, keyboard reach, no horizontal scroll at 390px, forced colors, 200% zoom | `apps/web/src/ui/accessibility.test.ts`, `tests/frontend/shell.test.ts` |
| Stylesheet at most 50,000 bytes, JavaScript chunk at most 200,000 bytes                    | `apps/web/src/ui/accessibility.test.ts`                 |

Check a visual change in the browser in light, dark, and at 390px width.
