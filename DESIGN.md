---
name: OmniFi
description: A keyboard-driven terminal for planning and practising Solana perp trades
colors:
  ink-black: "#0c0c0e"
  raised-ink: "#131316"
  hover-ink: "#151518"
  selected-row: "#1c1c21"
  rule-grey: "#34343b"
  hairline: "rgba(236, 236, 240, .16)"
  paper-white: "#ececef"
  secondary-ink: "#d6d6db"
  dim-ink: "#8b8b93"
  muted-ink: "#7d7d86"
  cursor-violet: "#ab9dff"
  gain-green: "#4cc38a"
  loss-red: "#ff6369"
  caution-amber: "#e5b45a"
typography:
  result:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, Menlo, monospace"
    fontSize: "56px"
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: "-0.02em"
  live-price:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, Menlo, monospace"
    fontSize: "28px"
    fontWeight: 500
    lineHeight: "36px"
  readout:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, Menlo, monospace"
    fontSize: "24px"
    fontWeight: 400
    fontFeature: "tnum"
  stat:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, Menlo, monospace"
    fontSize: "20px"
    fontWeight: 400
    fontFeature: "tnum"
  body:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, Menlo, monospace"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.55
  input:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, Menlo, monospace"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  meta:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, Menlo, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "20px"
  note:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, Menlo, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "20px"
  axis:
    fontFamily: "JetBrains Mono, IBM Plex Mono, ui-monospace, Menlo, monospace"
    fontSize: "11px"
    fontWeight: 400
rounded:
  none: "0px"
  swatch: "2px"
spacing:
  grid: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "24px"
components:
  panel:
    backgroundColor: "{colors.ink-black}"
    rounded: "{rounded.none}"
    padding: "24px 20px 20px"
  button-primary:
    backgroundColor: "{colors.cursor-violet}"
    textColor: "{colors.ink-black}"
    rounded: "{rounded.none}"
    padding: "8px 16px"
  button-outline:
    backgroundColor: "{colors.ink-black}"
    textColor: "{colors.cursor-violet}"
    rounded: "{rounded.none}"
    padding: "6px 16px"
  button-outline-hover:
    backgroundColor: "{colors.selected-row}"
  chip:
    textColor: "{colors.dim-ink}"
    padding: "2px 4px"
  chip-selected:
    backgroundColor: "{colors.selected-row}"
    textColor: "{colors.cursor-violet}"
  table-row-selected:
    backgroundColor: "{colors.selected-row}"
  wallet-button:
    textColor: "{colors.paper-white}"
    rounded: "{rounded.none}"
    size: "40px"
---

# Design System: OmniFi

## Overview

**Creative North Star: "The Night Desk Terminal"**

OmniFi looks like a trader's terminal at a desk late at night: near-black ink, thin ruled boxes, monospaced figures and one violet light that marks where your keys go. It's an instrument, not a trading floor. The chrome stays dark and quiet so the figures carry the screen, and the loudest thing on any view is the number that tells you what you make or lose.

Colour is rationed. Cursor Violet marks the keys you press, what's selected and the single primary action. Green and red appear only on data: gains, losses, trade direction and the liquidation price. Amber means a feed is connecting or stale. Everything else is neutral ink, so when red shows up it means something can hurt you.

The terminal has two themes. **Violet** is the default, and `[T]` switches to **mono**, which is pure black and white. Both share the same structure. This system replaced a violet→blue→teal gradient look, with gradient borders, a gradient wordmark and gradient buttons. That look is rejected: no hue gradients, no glow and no second accent hue.

**Key Characteristics:**
- Box-drawn panels: hairline borders with the title sitting in the top rule, like `── [2] Trade setup ──`
- Every action has a `[k]` keycap shortcut, and the brackets are the signature
- One monospaced family for everything, with tabular figures
- Square corners everywhere
- Flat: depth comes from ink steps and hairlines, never shadows
- Dense and keyboard-first, on a 4px grid

## Colors

Neutral ink with one violet key light. Green, red and amber are reserved for meaning.

### Primary
- **Cursor Violet** (#ab9dff): `[k]` keycaps, selected chips and tabs (as text plus a 1px underline), the primary action's fill, focus outlines, the slider thumb, the current-price line in charts and the wordmark's slash mark. Nothing else.

### Semantic
- **Gain Green** (#4cc38a): profit, long, a rising price and the live network status square.
- **Loss Red** (#ff6369): loss, short, liquidation, errors and an unreachable RPC.
- **Caution Amber** (#e5b45a): stale or connecting feeds, latency over 800ms, indicative data and rebalance events in the range simulator.

### Neutral
- **Ink Black** (#0c0c0e): page and panel background. Panel titles sit on it to cut through the border.
- **Raised Ink** (#131316): base-layer raised surfaces (`--raised`).
- **Hover Ink** (#151518): table-row hover.
- **Selected Row** (#1c1c21): selected rows and chips, outline-button hover and chart gridlines.
- **Rule Grey** (#34343b): dashed rules, input underlines, faint text and the slider track.
- **Hairline** (rgba(236, 236, 240, .16)): panel and control borders.
- **Paper White** (#ececef): primary text and figures.
- **Secondary Ink** (#d6d6db): links and secondary values (`.c`, `--t-cyan`).
- **Dim Ink** (#8b8b93): labels, table headers, nav labels, meta and notes.
- **Muted Ink** (#7d7d86, 4.8:1 on Ink Black): the quietest meta (`--fg-3`).

**Mono theme:** pure black (#000) background, #d9d9d9 text, white keys, links and caution, hairlines at rgba(242, 242, 242, .3), and keycaps at weight 500. Green and red stay so P&L still reads.

### Named Rules

**The One Light Rule.** Cursor Violet is the only accent. If something new needs emphasis, use Paper White and size before reaching for a new hue.

**The Meaning-Only Rule.** Green and red mark P&L, trade direction and liquidation. They are never decoration, and they never fill a block. Selected long and short use a 14% tint, coloured text and a 1px underline.

**The No-Gradient Rule.** No colour transitions from one hue to another anywhere: no borders, text, buttons or logo.

## Typography

**Mono Font:** JetBrains Mono, falling back to IBM Plex Mono, ui-monospace and Menlo. It's the only family in the terminal; `--sans` and `--mono` both point at it. Monospace makes every figure line up and keeps the keycap brackets even.

### Hierarchy
- **Result** (500, 56px, 1.05, -0.02em; 40px under 760px): the P&L at scenario price. The largest figure on the screen, always beside the liquidation estimate at Live price size so loss is as visible as profit.
- **Live price** (500, 28px, 36px): the current quote in Trade setup.
- **Readout** (400, 24px, tabular): the editable leverage `10×` and the paper arena quote.
- **Stat** (400, 20px, tabular): metric values in stat rows.
- **Input** (400, 15px, 1.5): typed values in underline fields and the pair select.
- **Body** (400, 14px, 1.55): panel content, nav, table cells and panel titles.
- **Meta** (400, 13px, 20px): header tagline, network info, info pops and the price map.
- **Note** (400, 12px, 20px): notes, stat labels, table footers and the paper record.
- **Axis** (400, 11px): chart axes and watchlist bars. Nothing goes smaller.

Weights are 400 and 500 only. Hierarchy comes from size and ink: Paper White, then Dim, then Muted.

**The Tabular Rule.** Every figure uses tabular numbers, and one column uses one format.

## Layout

- The shell fills the window with 16px 24px padding (16px 12px under 760px). It's desktop-first and keeps full width.
- Panels stack 16px apart, and grid gaps are 16px. Rows of two use `1fr 1fr`. Trade setup uses `minmax(360px, .85fr) 1.6fr`.
- Risk Calc reads in task order: [1] Trade setup and [2] Result come first, so the answer sits in the first viewport. [3] Leverage comparison follows. [4] Market chart, [5] the move note and [6] Perp funding sit in a collapsible market-context group (closed by default on phones). [7] Target a liquidation price and [8] How it works close the page. Panel numbers match the `1`–`8` jump keys; 4–6 open the group first.
- Panel padding is 24px at the top (clearing the title in the rule), 20px at the sides and 20px at the bottom.
- Rows inside panels are 12px apart. Section breaks are 16px dashed rules. Stat rows are split by dashed rules with 12px vertical padding.
- Table cells are 4px 12px with a 24px line height. Header cells are 8px 12px.
- Breakpoints: 1100px stacks the paired grids and the paper arena, and drops stat grids to two columns. 760px hides the header tagline and network info and shrinks the result figure.
- Everything sits on a 4px grid. Panel titles are offset -11px to centre a 22px line on the border, which is the only off-grid value.

## Elevation & Depth

It's flat. There are no shadows in the terminal. Depth comes from ink steps (Ink Black → Hover Ink → Selected Row) and hairlines. Popovers, the wallet menu and info pops are bordered ink boxes with no shadow. The help overlay dims the page behind it with rgba(6, 6, 8, .84).

**The Ruled Box Rule.** If something needs separating, give it a hairline or a dashed rule, never a shadow or a glow.

## Shapes

Corners are square: 0 on panels, buttons, inputs, selects, tabs, badges, skeletons and the wallet button. The only exceptions are 2px on watchlist colour swatches and circles for chart event dots and the price-map ticks.

Inputs are underline-only fields: a 1px dashed Rule Grey bottom border that turns Cursor Violet on focus and Loss Red when invalid. Section labels start with `── `, and disclosures use `▸` and `▾`.

## Components

**Panel.** A ruled box with its title in the top border. A hairline border on Ink Black, square corners and 24/20/20 padding. The title strip (`.t-ttl`) reads `[n] Title [i]`, with an optional right-side label (`.t-ttl-r`) in Dim Ink.

**Keycap.** The signature. `[k]` in Cursor Violet (`.k`) before every action label in the nav, panel titles, links and buttons. Field labels are Dim Ink, never violet. Labels next to keys use Dim Ink in the nav and turn Paper White on hover or when current. Keycap hints are Cursor Violet, hidden from screen readers where they sit inside a button or label, and hidden on touch devices.

**Primary button.** The one decisive action on a view, such as "enter arena". A Cursor Violet fill with Ink Black text at weight 500, 8px 16px padding and square corners. On hover the fill lightens 14% toward white; on press it scales to .98.

**Outline button.** A hairline border, Cursor Violet text and 6px 16px padding. Hover fills it with Selected Row. When disabled it drops to 40% opacity.

**Chip** (`.t-opt`). A text option such as `2×` or `10×`. Dim Ink, turning Paper White on hover. When selected it gets a Selected Row background, Cursor Violet text and a 1px violet underline. Long and short use the green or red tint version.

**Call buttons** (paper arena). Full-width with a 1px border and 12px padding, in weight 500 green (up) or red (down). Hover fills with Selected Row and a press scales to .98.

**Inputs.** Underline-only, 15px text, with the unit in Dim Ink on the right.

**Navigation.** It sits in the header panel's top rule: `[R] Risk Calc  [P] Paper trade  …`. The current view reads Paper White.

**Tables.** Headers are Dim Ink at weight 400 and right-aligned, with text columns left-aligned. Rows show Hover Ink on hover, and the selected row gets Selected Row plus a violet `›` cursor column.

**Wordmark.** "OMNIFI" drawn on a 5×7 pixel grid at 32px, in Paper White with the slash mark in Cursor Violet. It's flat and solid.

**Network status.** `■ Solana Mainnet`, with an 8px green square that turns red when the RPC is unreachable. The latency figure is Paper White and its label Dim Ink.

**Info pop** (`[i]`). Dim Ink, turning Cursor Violet when open. It opens a bordered Ink Black box up to 440px wide with 12px padding and 13px text.

## Do's and Don'ts

### Do:
- **Do** give every action a `[k]` keycap in Cursor Violet (#ab9dff).
- **Do** set every figure in the mono family with tabular numbers.
- **Do** separate with hairlines (rgba(236, 236, 240, .16)) and dashed Rule Grey (#34343b) rules.
- **Do** keep all spacing on the 4px grid: 8, 12, 16, 20 and 24px.
- **Do** mark selection with Selected Row (#1c1c21), violet text and a 1px underline.
- **Do** keep transitions to colour, background, border and transform at 160ms (120ms for a press) on `cubic-bezier(.22, 1, .36, 1)`, and only under `prefers-reduced-motion: no-preference`.
- **Do** write plain lowercase labels joined with middle dots, such as "planning tool · estimates only · no orders placed", and name every data source.

### Don't:
- **Don't** use hue gradients, gradient borders (`border-image`), gradient text or glows.
- **Don't** add a second accent hue. Links are Secondary Ink (#d6d6db), not cyan.
- **Don't** fill a block with green or red, or use them as decoration.
- **Don't** use yellow or amber for "coming soon" or other neutral states. Amber means stale or caution.
- **Don't** use weights above 500, negative letter spacing below 20px, uppercase tracked labels or italics.
- **Don't** round corners, apart from 2px swatches and circular dots.
- **Don't** add shadows.
- **Don't** use exclamation marks, hype words, emoji or trailing periods on labels.
- **Don't** animate `left`, `width` or `height`, or loop motion on anything that isn't live.

## Implementation notes

- `src/terminal.css` holds the terminal theme. It sets the `--t-*` palette on `:root[data-theme^='terminal']` and remaps the base tokens (`--bg`, `--surface`, `--line`, `--text`, `--mint` and the rest) so legacy panels and shadcn controls follow it.
- `src/styles.css` (the `legacy` layer) and `src/index.css` (Tailwind and the shadcn mapping) are the base layer underneath. Their old Plex/mint palette is never shown, because `App.jsx` always sets `data-theme` to `terminal-violet` or `terminal-mono`.
- If this file and the code disagree, the code wins. Update this file.
