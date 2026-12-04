---
name: ui-delivery-gate
description: "Use before delivering any tumaata web screen, route, or UI component change in apps/web: a new or changed workspace, form, table, dialog, or navigation entry, including terse requests like add the invoice screen or tambahkan layar penerimaan barang."
---

# ui-delivery-gate

1. Read the screen's mockup in `docs/design/kontainer/mockups/` and the nearest workspace in
   `apps/web/src/features/` with its test. Conflicts follow
   [design-system.md §1](../../../docs/architecture/design-system.md#1-authority).
2. Reuse the shell, the `*.workspace.ts` sidecar, and existing patterns. Decode input with Effect
   Schema. No backend imports.
3. Render empty, loading, and one message per typed failure.
4. Carry source fields into a document created from another.
5. Use every control by mouse, by keyboard alone, and at 200% zoom, in light and dark. Remove or
   build any dead control or link.
6. Extend `tests/frontend/<module>-workflow.test.ts`: happy path, one typed failure, axe scan. Assert
   no exact visual value.
7. Run `pnpm --filter @tumaata/web run check`, the test, and `pnpm run check:affected`.

Report PASS or FAIL with evidence for steps 3, 5, 6, and 7. Never fabricate data or use a hidden or
disabled control as authorization.
