# ADR-0146: Adopt 44px Controls and an 8px Dialog Radius

- Status: Superseded
- Date: 2026-11-29
- Amends: ADR-0127 (dialog radius and control height)
- Compatible with: ADR-0113, ADR-0142, ADR-0143
- Supersedes: None
- Superseded by: ADR-0158
- Amended by: ADR-0157
- Changes: `docs/architecture/design-system.md`, `docs/design/DESIGN.md`

> **Related documents**
>
> - ADR index: [`./README.md`](../README.md)
> - Current rules: [`../architecture/design-system.md`](../../architecture/design-system.md) section 5
> - Direction: [`../design/DESIGN.md`](../../design/DESIGN.md)
> - Kontainer language: [`./0127-adopt-the-kontainer-visual-language.md`](./0127-adopt-the-kontainer-visual-language.md)

## Context

`DESIGN.md` and `docs/design/kontainer/tokens.json` give dialogs an 8px radius and controls a minimum
height of 44px. The application draws dialogs with the 4px overlay radius, buttons and fields at 36px,
the small button size and menu items at 32px, and tabs at 30px. ADR-0127 kept control heights and
density unchanged and its amendment scheduled 44px controls without building them. `DESIGN.md`
recorded both differences as open.

## Decision

The owner decided on 2026-11-29 to follow `DESIGN.md` in full on these two points.

1. Dialogs have an 8px radius. Surfaces and frames stay square; controls, items, and menus stay 4px.
2. Every control is at least 44px tall: buttons of every size, text fields and selects, menu items,
   tabs, navigation links, and the pressable area of a checkbox or radio. A small button may be
   narrower or use less padding, but not shorter.

This record reads "control" as something pressed or typed into. A link inside a sentence is text, not
a control.

Not decided here: the text size scale, table row padding, and the rest of the 15 to 17px mockup
density that ADR-0127 scheduled.

## Alternatives Considered

- **Keep 36px and 4px.** More rows on screen. The owner chose the direction document instead.
- **44px only on touch devices.** Keeps desktop density, but `DESIGN.md` sets one height and two
  heights double the states to check.

## Consequences

### Positive

- Larger pointer targets, and one height rule instead of per-component values.
- The direction document and the product agree on these points.

### Negative

- Fewer rows are visible where rows hold controls, and forms and toolbars grow.
- Compact places, such as the shell bar and inline table actions, need layout review.

### Risks

- Taller content can change what scrolls at a given viewport, including at phone width and 200% zoom.
  The existing browser tests and bundle budgets apply unchanged.

## Validation

The built application is checked in light, dark, and phone width, and no control measures under 44px
or any dialog under an 8px radius. No automated test enforces either rule yet.

## Related Documents

- [ADR-0127](./0127-adopt-the-kontainer-visual-language.md)
