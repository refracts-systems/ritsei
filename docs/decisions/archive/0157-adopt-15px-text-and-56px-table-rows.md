# ADR-0157: Adopt 15px Text and 56px Table Rows

- Status: Superseded
- Date: 2026-12-04
- Amends: ADR-0127 (text size scale), ADR-0146 (the text scale and row padding it left open)
- Compatible with: ADR-0142, ADR-0143
- Supersedes: None
- Superseded by: ADR-0158
- Changes: `docs/architecture/design-system.md`, `docs/design/DESIGN.md`

> **Related documents**
>
> - ADR index: [`./README.md`](../README.md)
> - Current rules: [`../architecture/design-system.md`](../../architecture/design-system.md) section 5
> - Direction: [`../design/DESIGN.md`](../../design/DESIGN.md)
> - Mockups: [`../design/kontainer/README.md`](../../design/kontainer/README.md)

## Context

ADR-0127 scheduled the 15 to 17px text of the Kontainer mockups and the density that comes with it.
ADR-0146 built the 44px controls and left the text scale and table row padding open. The application
sets body, table cells, buttons, fields, and tabs at 14px, and pads a table cell 10px by 12px. Since
controls grew, a table row is uneven: measured in the built application, a plain row of the Sales
table is 41px and the same row holding a button is 64px.

The mockups draw lists, not tables: none of the six files contains a table element. Their rows differ
from each other, read from the CSS rather than measured in a browser:

| Mockup row                       | CSS                                           | Height                               |
| -------------------------------- | --------------------------------------------- | ------------------------------------ |
| Dermaga queue row, with a button | padding 16px 24px around a 44px button        | about 77px                           |
| Cari result row                  | min-height 56px, padding 10px 20px            | 56px; about 64px if it held a button |
| Yard document row                | min-height 44px, padding 12px 24px, 16px text | about 48px                           |

## Decision

On 2026-12-04 the owner chose to follow the mockups for text size and row height, and accepted
this reading of that choice.

### Text sizes

| Text                                            | Before | Decided | Mockup source                            |
| ----------------------------------------------- | ------ | ------- | ---------------------------------------- |
| Body, paragraphs, and `h3`                      | 14px   | 15px    | Cari command detail and error text, 15px |
| Table cells and row headers                     | 14px   | 15px    | Dermaga and Cari row codes, 15px         |
| Money and quantities (`numeric`, `figure-face`) | 14px   | 15px    | Dermaga row code, Mono 500 15px          |
| Buttons of every size                           | 14px   | 15px    | `.b`, 600 15px                           |
| Text fields, selects, menu and palette items    | 14px   | 15px    | `.cmd`, 15px                             |
| Tabs                                            | 14px   | 16px    | Dermaga `.tab`, 600 16px                 |

The mockups set the size; the typeface and weight stay those of ADR-0143. Where a mockup uses Mono
for navigation, segments, the command field, or field labels, the application keeps Plex Sans.

Unchanged: field labels, table headers, status badges, metadata, and small codes (12px), helper text
and captions (13px), section titles (18px), and the screen title (24px).

### Table rows

A table body row is at least 56px tall, taken from the Cari result row, the one mockup row that
sets a minimum height. Vertical cell padding shrinks so that a row holding a 44px control is the
same 56px as a row without one. A row grows only when its content needs more. Horizontal cell
padding stays 12px. The rule is for screens: a printed page has nothing to press.

### Not decided here

The mockups also show these, and choosing to follow them for text and rows does not adopt them:

- the screen title at 38 to 46px, the 18px lead paragraph, and the 16px eyebrow above the title;
- list descriptions and field values at 16 and 17px;
- navigation links at 14px and type tags at 15px;
- 20 to 24px horizontal row padding and 16 by 26px section padding;
- the taller Dermaga queue row, and its underlined tabs in place of the segmented control.

## Alternatives Considered

- **Keep 14px and 52px rows.** Even rows without changing the text size. The owner chose the mockup
  sizes instead.
- **Keep 14px and today's padding.** The densest plain rows, but rows stay uneven.
- **Follow the Dermaga row (about 77px).** It suits a short queue. A table would show about
  a quarter fewer rows again than at 56px.
- **Take every mockup size, up to 17px and the large titles.** The mockups are sparse screens with
  sample data. Dense tables with six or seven columns were not drawn.

## Consequences

### Positive

- Rows in one table have one height, and text is closer to the screens the owner approved.

### Negative

- A plain row grows from 41px to 56px, so about a quarter fewer plain rows are visible. A row with a
  button shrinks from 64px.
- Wider text wraps more in narrow columns.

### Risks

- The theme has no 15px step (13, 14, and 16px exist), so the build changes the type scale and the
  places that use its 14px step. The root size stays 16px, because the spacing scale depends on it.
- Taller and wider content can break the 390px no-horizontal-scroll and 200% zoom checks.

## Validation

The built application passes the existing browser tests and bundle budgets. Its screens are reviewed
in light and dark at desktop and phone width. In a table with and without row buttons, single-line
rows measure 56px. The owner documents (`design-system.md` section 5 and `DESIGN.md`) change in the
same change that builds this, and are then named in `Changes:`.

## Related Documents

- [ADR-0127](./0127-adopt-the-kontainer-visual-language.md)
- [ADR-0143](./0143-finalize-kontainer-typography.md)
- [ADR-0146](./0146-adopt-44px-controls-and-8px-dialog-radius.md)
