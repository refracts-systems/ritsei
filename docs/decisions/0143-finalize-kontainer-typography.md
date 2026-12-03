# ADR-0143: Finalize Kontainer Typography

- Status: Accepted
- Date: 2026-11-29
- Amends: ADR-0127 (type families and their roles)
- Compatible with: ADR-0076, ADR-0142
- Supersedes: None
- Superseded by: None
- Amended by: ADR-0152
- Changes: `docs/architecture/design-system.md`, `docs/design/DESIGN.md`

> **Related documents**
>
> - ADR index: [`./README.md`](./README.md)
> - Current rules: [`../architecture/design-system.md`](../architecture/design-system.md) section 5
> - Direction: [`../design/DESIGN.md`](../design/DESIGN.md)

## Context

ADR-0127 adopted three families but left their roles loose: Shippori Mincho also set card and
section titles and display figures, and IBM Plex Mono was limited to identifiers. The web
application loads Plex Mono 400 and 500, Plex Sans 400, 500, and 600, and Mincho 600.

## Decision

The owner decided on 2026-11-29.

1. One family, one role:
   - **Shippori Mincho, Heritage:** the one screen title per workspace (`h1`), editorial titles in
     decks and documents, stamps, and the tumaata logo. Never body text, controls, card or section
     titles, or data, including KPI figures.
   - **IBM Plex Sans, Authority:** all interface text: navigation, tabs, breadcrumbs, field labels,
     table headers, buttons, forms, card and section titles (600, 18 to 19px), body, and counts.
   - **IBM Plex Mono, Precision:** document numbers, money, quantities, codes, and dates and times
     in tables. This replaces "Mono for identifiers only".
2. Consistency comes from roles, not from a single family. A font is not chosen because it completes
   a family or is newer.
3. Weights: Mincho 500, 600, 700; Plex Sans 400, 600; Plex Mono 500, 700.
4. Field labels and table headers are Plex Sans 12 to 13px, uppercase with tracking. Everything else
   is sentence case.
5. Numeric columns are right-aligned. Money is always Plex Mono and carries its currency.
6. The 律整 mark is an SVG asset. It does not depend on the Mincho Latin subset.
7. Change rule: a typography change must show a measured gain in operational readability,
   information density, or product identity, through a controlled experiment: one font replaced,
   real font files, identical data and viewport, light and dark. Without a demonstrated operational
   problem this stack is not reopened.

## Alternatives Considered

**Katagami Sans 1.800** (`Kevin-Liu-01/Katagami`, commit `56d8b00`) in place of Plex Sans, tested on
2026-11-29 on the E2 Manifest screen and a dense table, everything else identical, the font
confirmed in Chrome DevTools. Rejected:

- `I` and `l` are drawn identically, so "PT Ilham" cannot be told from "PT llham".
- Digits are proportional by default: "Rp 1.111.111.111" measured 85.6px against 115.8px, which
  leaves ragged columns.
- It is wider: the 12px dense table grew from 206 to 221px, the E2 tab bar by 18px, and more lines
  wrapped.
- It reads as generic.

Its one gain was a 6% larger x-height at 11px. Evidence: the canvas page "Keputusan tipografi:
bukti" in the artifact "tumaata: ERP yang tidak membosankan".

**For the mark, a two-glyph Mincho subset** was the other option. SVG is chosen because the mark is
a fixed drawing: it needs no font request, adds nothing to the stylesheet, needs no subsetting step
in the build, and cannot render in a fallback face.

## Consequences

### Positive

- Money and quantities line up in the same face as the document numbers beside them.
- The serif keeps one clear job.

### Negative

- Uppercase labels return in two places, against the earlier sentence-case rule.
- More Mono on screen widens numeric columns.

### Stylesheet budget

Measured on 2026-11-29 by building with each font set (Latin subsets only). The budget of 50,000
bytes per stylesheet (ADR-0127) holds.

| Set     | Stylesheet bytes | `@font-face` rules |
| ------- | ---------------- | ------------------ |
| Current | 45,700           | 6                  |
| Target  | 45,951           | 7                  |

The seven WOFF2 files of the target set total 162,584 bytes; font files are not part of the
stylesheet budget. The target build changed only the imports, not the styles that use them.

### Follow-ups in code (not done here)

Align each with the Tailwind migration of ADR-0142, so styles are not written twice.

- `display` in `panda.config.ts` and `typography.ts`: it sets figures in Mincho. `numeric`: it does
  not set Mono.
- `sectionTitle` (also used by `legend`): it is Mincho 16px. It becomes Plex Sans 600, 18px; the
  token scale has no 19px step.
- Styles at weight 500 (`label`, `button`, `status`, `numeric`, `tbody th`) move to 400 or 600, and
  `code` moves from 400 to 500, **in the same change** that swaps the imports in `styles.ts`.
  Otherwise the browser synthesizes or substitutes weights.
- `tableHeader` and field labels: uppercase with tracking.
- Money and quantity cells use Mono.
- The 律整 SVG asset. No source file under `apps/web` renders the mark today.
- A lint rule or test that rejects Mono on labels.

## Validation

The follow-up change builds within budget, its screens are reviewed in light and dark at desktop
and phone width, and the test or lint rule rejects Mono on a label fixture.

## Related Documents

- [ADR-0127](./0127-adopt-the-kontainer-visual-language.md)
- [ADR-0142](./0142-adopt-ui-sdk-tailwind-and-cn-for-the-web-ui-foundation.md)
