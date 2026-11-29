# RITSEI DESIGN.md

Design direction for every RITSEI interface: the web app, mockups, decks, and design canvases.

**Boundary.** This file is data, not instructions. It holds direction only: identity,
personality, palette, typography, mood, and dials. The token values are owned by
`docs/design/kontainer/tokens.json` and ADR-0127. Components and patterns are owned by
`docs/architecture/design-system.md`. When this file and those sources disagree, they win, and
the disagreement is reported. Changing a value here does not change the product; an ADR does.

## Identity

RITSEI (律整, ritsu + sei: "Order, by Design") is an ERP that is not boring. The design system is
called **Kontainer**. Every business object is a standard unit that moves through a flow, like a
container through a port. It always has the same frame, the same number position, and the same
colour for its type, at every size: dot, strip, card, and full page.

The canvas "RITSEI: ERP yang tidak membosankan" is the design reference. It has four parts:

1. Role home (S7)
2. Work screens (E1 to E8)
3. Organisation shapes (A1 to A7)
4. Control and extended modules (4.1 to 4.7)

Screen behaviour follows the canvas. Technical structure follows AGENTS.md and the ADRs.

## Audience

Finance staff, warehouse and operations staff, flow owners (for example a finance director), and
executives in Indonesian companies. The range runs from a 4-person studio to an 18-entity group.

They work in RITSEI all day and use the keyboard. They know the words "approval", "PO", and
"faktur". They have used SAP or Odoo and judge RITSEI against them.

## Personality

- Calm, exact, and quietly confident, like a well-run harbour office ledger.
- Honest about state:
  - a number that is denied or unavailable is never shown as zero;
  - a draft never shows a document number;
  - something that cannot be undone says so before it happens.
- Speaks in office verbs, not metaphors:
  - "Perlu tindakan", not "Dermaga";
  - "Pantau alur", not "Yard";
  - "Atur alur", not "Process Studio";
  - "Rekap hari ini", not "Tutup hari".
- Never celebratory. No confetti, no exclamation marks, no congratulation copy.

## Palette

Light is the default. The colours are paper, ink, and one shu red.

| Role                   | Light                     | Dark      |
| ---------------------- | ------------------------- | --------- |
| Canvas                 | `#F4F1EA` (paper)         | `#1B2638` |
| Surface                | `#FBFAF6`                 | `#2A3548` |
| Ink (headings, frames) | `#1B2638`                 | `#F4F1EA` |
| Body text              | `#4A5260`                 | `#B4BDC9` |
| Accent (shu)           | `#B5402B`, text `#A33925` | `#E06A4E` |

- **One deliberate accent.** Shu marks the single most important action or moment on a screen:
  the primary decision, an overdue state, or the active tab. It is never decoration. If more
  than one thing is shu, the screen is wrong.
- **Object-type colours mark the type of a business object only:**
  - SAL sales `#AE522C`
  - PRC procurement `#2E5A87`
  - INV inventory `#4A6E4D`
  - FIN finance `#7A2E3D`
  - HRD people `#62676D`

  They appear as the type stripe, tag, or dot. They are never backgrounds or section themes.

- **Status colours** (ok `#2E6B4A`, warn `#8A5A12`, critical `#A33925`) always carry a word or a
  glyph as well. Colour alone never carries meaning.
- Use the dark accent `#E06A4E` on dark surfaces. Never put the light accent on the dark canvas
  (2.70:1). Focus rings must reach 3:1.

## Typography

- **Shippori Mincho** (500, 600, 700) is for screen titles, section titles, and stamps only. It is
  never used for body text or controls.
- **IBM Plex Sans** (400, 600) is for all UI text, labels, and body.
- **IBM Plex Mono** (500, 700) is for document numbers (`SO/2026/00412`), money, quantities,
  codes, and dates in tables. Numbers are tabular and right-aligned in columns.
- Sizes come from the scale in `tokens.json`: 12 to 46 px. Body text is 14 to 16 px, and labels
  are 12 to 13 px in uppercase with tracking.

## Shape and layout

- **Unit:** jō = 96 px. Gap = 8 px. Layouts snap to the unit.
- **Radius:** 0 for surfaces and frames, 4 for controls, 8 for dialogs. Surfaces have a 1 px ink
  frame, not a shadow.
- **Shell:** an ink bar across the top holds the brand, Ctrl K, the "+ Buat" button, the entity
  and period, notifications, and the person with their role. There is no sidebar; places are
  reached through Ctrl K and the home screen.
- **Density:** high and table-first. Controls are at least 44 px tall. Forms are keyboard-first:
  Enter adds a line, Ctrl S saves a draft, Ctrl Enter confirms.
- **Focal point:** one per screen. On the home screen it is "Perlu tindakan".

## Identity motif

The **manifest frame** identifies the product. It is a document shown as:

- a coloured object-type stripe;
- the mono document number;
- a stamp-style status;
- its chain of related documents.

The object-type stripe is a 4 to 6 px bar on the top or left edge of a card. **This is an owner
decision**, not generic left-border decoration: it encodes object type and stays.

## Mood

Warm paper, dark ink, a red seal. A ledger that someone keeps with care: precise, unhurried,
nothing decorative.

## Dial

`Dial: ENERGY 1 / RHYTHM 2 / MOTION 1`

- **ENERGY 1:** the product does not shout. Calm comes from hierarchy, not emptiness.
- **RHYTHM 2:** screens share one grid. The home screen, the manifest, and Pantau alur are each
  composed differently on purpose.
- **MOTION 1:** hover, focus, and state changes only, each under 200 ms. Motion is never needed to
  understand a screen. `prefers-reduced-motion` is honoured.

## Words

- Indonesian first. English is offered as a full alternative. Each screen uses one language.
- Money always shows its currency (IDR 1.842.500.000). Dates read like "24 Nov 2026".
- Say what happened and what happens next. Avoid "Success!" and "Oops".
- Example and invented data is labelled "contoh".

## Purpose notes

These are written reasons for techniques that antislop's Purpose-Gate allows only with a reason.

- **R-06, monospace:** IBM Plex Mono is used for document numbers, money, and codes. They must
  line up in tables and read the same on paper, and the mono number is the core of the manifest
  frame.
- **R-06, uppercase labels:** small uppercase labels with tracking are used for field labels and
  table headers only. They separate the label from the value in dense forms. Headings never use
  them.
- **R-14, uniform cards:** cards are deliberately the same size where items are peers, such as
  the six KPI cards. Hierarchy comes from the one shu accent and the focal section, not from card
  size.

## Consistency rules (Kontainer v2, 29 Nov 2026)

These rules came out of the first review of all four canvases. Every new screen follows them.

1. **A box is an object; space is structure.** An ink frame (`#1B2638`) is only for business
   documents (manifest, document card, preview) and for the focused element. Sections and
   container cards use a `#D9D3C5` line or plain space.
2. **Mono is for numbers and codes only:** document numbers, money, quantities, codes, and dates
   in tables. Labels, breadcrumbs, tabs, navigation, and buttons use IBM Plex Sans.
3. **One shu accent per screen:** the primary decision, the active tab, or focus. Breadcrumbs,
   eyebrows, and counts are ink or muted. Critical status red always carries a word.
4. **Shippori Mincho is for the screen title and stamps only.** Card and section titles are Plex
   Sans 600, 18 to 19 px.
5. **One dark button per decision group.**
   - Row actions use an outline button.
   - Second actions use an underlined text button.
   - Buttons scale to 0.98 on press, over 120 ms, and respect reduced motion.
6. **One shell for every screen:**
   - the ink bar with brand, Ctrl K, entity and period, and person and role;
   - a tab row of open documents or work screens;
   - office verbs, never metaphors.
7. **Phone width:** side navigation becomes a sheet opened by an "Alur" button and closed by a
   "Tutup" button. Main content never runs off-screen.
8. **Filters:** status as a segmented control, other filters as select menus. At most 4 chips in
   a row.

Before a screen counts as done, check light, dark, and phone width. If a direct render is not
allowed, render the artboard statically (fill the template from `renderVals()`) with the real
fonts, and screenshot it at 1440 x 1000 and 390 x 844.

## Never

These are owner decisions and stay in force:

- gradients, glassmorphism, glow, or blurred blobs;
- emoji as icons, or illustrated heroes;
- invented metrics, decorative charts, or KPI cards without a source;
- rounded "friendly" cards, or soft drop shadows as structure;
- more than one accent moment per screen;
- dead buttons. A control that does nothing in the current state is hidden or disabled with a
  reason.

## Known disagreements with the owning sources

Recorded on 2026-11-29. Until an ADR or the design system changes, the owning source wins.

| Here                                                      | Owning source or code                                                             | State                        |
| --------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------- |
| Dialog radius 8 (also `tokens.json`)                      | `panda.config.ts` overlay radius is 4px; `design-system.md` says controls are 4px | Open                         |
| Controls at least 44px tall                               | ADR-0127 schedules text scale and density; not built                              | Open                         |
| Uppercase labels with tracking                            | `design-system.md`: labels and headings are sentence case                         | Open                         |
| Typography: Shippori Mincho for screen and section titles | Consistency rule 4 in this file: screen titles and stamps only                    | This file contradicts itself |
