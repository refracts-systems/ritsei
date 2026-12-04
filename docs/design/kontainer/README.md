# Kontainer mockups

The primary visual reference for the web application
([authority order](../../architecture/design-system.md#1-authority)).

- `mockups/*.dc.html.txt`: the six series E screens (Dermaga, Manifest, Yard, Process Studio, Cari,
  Tutup hari) in the canvas format; they need the canvas runtime (`support.js`), so read them for markup and
  values.
- `tokens.json`: the values observed in the mockups. Its `adopted` section equals
  `apps/web/src/ui/theme/tokens.css` (`tests/frontend/design-tokens.test.ts`); change both in one
  commit.
- `app/*.png`: screenshots of the built application for comparison. No test reads them.
- The mockup focus color `#E06A4E` is 2.94:1 on the light canvas. The 3:1 floor wins, so the
  application uses a darker focus color in light mode.
