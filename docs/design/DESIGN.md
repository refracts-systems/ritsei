# tumaata DESIGN.md

Maintainer references. Mockups: [`kontainer/`](./kontainer/README.md). Authority order:
[`design-system.md`](../architecture/design-system.md#1-authority).

## Identity

- The product name is "tumaata", lowercase, also at the start of a sentence.
- A business document shows the manifest frame: an object-type stripe (a 4 to 6px bar on the top or
  left edge), the document number in IBM Plex Mono, a stamp-style status, and its chain of related
  documents.
- Object types SAL, PRC, INV, FIN, and HRD each have one color, used only as a stripe, tag, or dot.

## Rules

- One shu accent per screen: the primary decision, the active tab, or focus.
- Shippori Mincho: the screen title, stamps, and the logo. IBM Plex Mono: document numbers, money,
  quantities, codes, and dates in tables. IBM Plex Sans: all other text.
- An ink frame surrounds a business document or the focused element only. Sections use a hairline or
  space.
- One dark button per decision group. Row actions use an outline button; second actions a text
  button.
- A status color always comes with a word or a glyph.
- Forms: Enter adds a line, Ctrl+S saves a draft, Ctrl+Enter confirms.

## Words

- Indonesian first, English as a full alternative, one language per screen.
- Office verbs, not metaphors: "Perlu tindakan", "Pantau alur", "Atur alur", "Rekap hari ini".
- Money shows its currency (IDR 1.842.500.000). Dates read "24 Nov 2026".
- "syarat pembayaran" is payment terms; "termin" is a milestone or instalment invoice.
- After SMTP acceptance the status is "Diserahkan ke server email".
- A message says what happened and what comes next, without exclamation marks.
- A denied or unavailable number is never shown as zero. A draft shows no document number. An action
  that cannot be undone says so before it runs.
- Sample data is labelled "contoh".

## Never

- Gradients, glass, glow, or blurred shapes.
- Emoji as icons, or illustrated heroes.
- Invented metrics, decorative charts, or figures without a source.
- Rounded "friendly" cards, or soft shadows as structure.
- A control that does nothing: hide it, or disable it with a reason.
- A placeholder for a screen whose data no endpoint serves.
