# tumaata mockups

The primary visual reference for the web application
([authority order](../../architecture/design-system.md#1-authority)).

- `mockups/DS-sistem-desain.dc.html.txt`: page 0 of the design canvas, the design system board:
  colors and their one job each, type, shapes, controls, patterns, and loading. Every screen uses
  only these values.
- `mockups/S7-*.dc.html.txt`: page 1 of the design canvas, the role homes that set the look
  (S7-W8 normal day, S7-W11 busy day, S7-W12 flow apps).
- `mockups/E*.dc.html.txt`: page 2, the work screens in the same frame: E2 document, E3 flow board
  (Pantau alur), E4 flow editor (Atur alur), E5 search, E6 day recap (Rekap hari ini), E7 dense entry,
  and E8 data grid.
- `mockups/Arketipe*.dc.html.txt`: page 3, the same frame for seven organisation shapes: A1 one
  person with many hats, A2 single-entity SME, A3 multi-entity group, A4 global matrix, A5 tickets
  and SLA, A6 partner portal, and A7 governance.
- `mockups/R*.dc.html.txt`: page 4, work that is not a flow and where it lives
  ([ADR-0161](../../decisions/0161-place-work-outside-flows-by-its-access-pattern.md)): RBeranda
  insight and RPersetujuan and RSituasi, all approvals and all situations, opened from "Perlu
  tindakan"; RGrup, the group close with the scope picker; RLot, one serial's history from search;
  and RHelpdesk, service cases in the service role's spine.
- The screens are in the canvas format and need the canvas runtime (`support.js`), so read them for
  markup and values. Each has a "Keadaan" control for reviewers that switches a loading state.
- `mockups/skullet-tumaata.js.txt`: the canvas build of Skullet 0.0.3 (MIT, Lochie Axon) with a small
  adapter that draws a skeleton over any `data-skullet="loading"` region;
  `skullet-tumaata.entry.js.txt` is its source. It is the reference for the application adapter
  ([`skeleton.md`](../../architecture/skeleton.md)), not a dependency.
- `tokens.json`: the values observed in the mockups. Its `adopted` section equals
  `apps/web/src/ui/theme/tokens.css` (`tests/frontend/design-tokens.test.ts`); change both in one
  commit. The adopted values are still the earlier warm palette; moving them to the observed values
  is a change to make, and the observed contrast failures must be fixed on the way.
- `app/*.png`: screenshots of the built application before the S7 frame, for comparison. No test
  reads them.
