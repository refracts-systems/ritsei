# ADR-0158: Own Visual Values in Tokens, Not ADRs

- Status: Accepted
- Date: 2026-12-04
- Amends: ADR-0143 (the one-font experiment it requires), ADR-0146 (44px stays as a floor; the
  radius becomes a token value), ADR-0157 (its sizes become starting values), ADR-0078 (the ease-in
  ban)
- Compatible with: ADR-0113, ADR-0127, ADR-0142
- Supersedes: None
- Superseded by: None
- Changes: `AGENTS.md`, `apps/web/AGENTS.md`, `docs/architecture/design-system.md`,
  `docs/design/DESIGN.md`, `docs/design/kontainer/README.md`

> **Related documents**
>
> - ADR index: [`./README.md`](./README.md)
> - Current rules: [`../architecture/design-system.md`](../architecture/design-system.md)
> - Direction: [`../design/DESIGN.md`](../design/DESIGN.md)

## Context

Moving the interface toward the approved Kontainer mockups took four ADRs in a row (0127, 0143,
0146, 0157), each for a few pixels: a text size, a row height, a radius. Each one was then pinned by
a browser test that compares a computed style with an exact value (`15px`, `56px`, `16px`), or that
forbids a typeface in a role. The documents told agents the same thing three ways: mockups are "not
a rule until an ADR adopts it", "changing a value here does not change the product; an ADR does",
and "a typography change needs a measured gain from a controlled one-font experiment".

The result is an interface that cannot follow its own mockups without a governance cycle, and
agents that treat any visual difference as a defect to report instead of a value to change. The
testing guide already says tests verify behavior and invariants, not constants; the typography test
contradicted it.

## Decision

1. **Visual values belong to the theme.** Text sizes, line heights, spacing, row heights, radii,
   colors, typefaces and weights per role, letter case, durations, and easings live in
   `apps/web/src/ui/theme/`, `apps/web/src/ui/foundations/`, and `apps/web/src/ui/recipes/`. They
   change by a diff to those files, reviewed as that diff and checked in the browser (as ADR-0113
   already does for tokens and recipes). No ADR is needed.
2. **Approved mockups are the visual direction.** A mockup the owner approved (in
   `docs/design/kontainer/` or a design artifact) may be followed without an ADR. Where the
   application differs from it, the difference is a value to change, not a defect.
3. **ADRs stay for structure.** The shell and navigation contract, Product Patterns, the UI
   foundation and its dependencies, and accessibility floors still need an ADR.
4. **Tests guard floors, not values.** Browser and token tests check what a user would lose:
   contrast at WCAG AA, controls at least 44px tall, rows with and without a control the same height,
   no interface motion past 320ms, exit quicker than enter, CSS tokens equal to the runtime tokens,
   and the icon sprite in sync. No test asserts an exact size, a typeface for a role, a letter case,
   or the shape of an easing curve.

## Alternatives Considered

- **Keep an ADR per value change.** Keeps a written reason for every pixel, at the cost the context
  describes.
- **Snapshot or visual-regression tests.** ADR-0113 retired them: they pin every pixel and are
  regenerated to pass.
- **Drop the floors as well.** Contrast and target size protect users, not taste, and are cheap.

## Consequences

### Positive

- A few-pixel change toward a mockup is one token or recipe diff.
- Agents read differences from a mockup as work to do, not as violations.

### Negative

- Visual values lose a written decision record; the commit message and the diff are the record.

### Risks

- Values may drift between screens. The theme scales and the class lint (`tooling/tailwind-classes.ts`)
  still keep every value on a named token, so drift stays visible in one place.

## Validation

`tests/frontend/control-size.test.ts` checks the 44px floor and even rows, `motion.test.ts` the
duration cap and exit speed, and `design-tokens.test.ts` contrast. No remaining frontend test
asserts an exact text size, typeface role, or easing shape.

## Related Documents

- [ADR-0113](./0113-retire-frontend-compatibility-probes-and-visual-contract-test.md)
- [ADR-0143](./0143-finalize-kontainer-typography.md)
- [ADR-0146](./0146-adopt-44px-controls-and-8px-dialog-radius.md)
- [ADR-0157](./0157-adopt-15px-text-and-56px-table-rows.md)
