---
name: OmniFi Risk Calc
character: sober, exact, a little cautionary
colors:
  dark:
    bg: "#121213"
    surface: "#18181a"
    raised: "#212124"
    hover: "#2a2a2e"
    field: "#141416"
    line: "rgba(237, 237, 237, .08)"
    line-strong: "rgba(237, 237, 237, .14)"
    text: "#ededed"
    fg-2: "#a1a1a6"
    fg-3: "#85858b"
    mint: "#c4ebd1"
    mint-ink: "#10291a"
    positive: "#4cc38a"
    negative: "#ff6369"
    amber: "#e5b45a"
  light:
    bg: "#fafafa"
    surface: "#ffffff"
    raised: "#f4f4f5"
    hover: "#ebebed"
    field: "#ffffff"
    line: "rgba(23, 23, 23, .08)"
    line-strong: "rgba(23, 23, 23, .16)"
    text: "#171717"
    fg-2: "#525252"
    fg-3: "#6b6b6b"
    mint: "#206845"
    mint-ink: "#ffffff"
    positive: "#15803d"
    negative: "#dc2626"
    amber: "#8a5a0b"
typography:
  sans: "IBM Plex Sans"
  mono: "IBM Plex Mono"
  weights: [400, 500]
  rare-emphasis: 600
  scale:
    result: "clamp(40px, 4.4vw, 56px) / 1.05"
    page-title: "32px / 40px"
    live-price: "24px / 32px"
    panel-title: "20px / 28px"
    body: "14px / 20px"
    label: "13px / 20px"
    meta: "12px / 16px"
rounded:
  control: 8px
  inner-card: 12px
  panel: 16px
  tick: 1px
spacing:
  grid: 4px
  page-edge: [32px, 24px, 16px]
  panel-padding: [24px, 20px, 16px]
  control-height: 40px
motion:
  ease: "cubic-bezier(.22, 1, .36, 1)"
---

# OmniFi Risk Calc design

Risk Calc is a planning tool for perpetual futures traders. You enter a position, and it shows your P&L at a scenario price and where you get liquidated. The interface should feel like an instrument rather than a trading floor. It stays quiet, figures read as measurements, and red is saved for the one thing that can hurt you.

Source of truth:

- `src/styles.css` holds the app's tokens and component styles. It loads into the `legacy` cascade layer.
- `src/index.css` is the entry. It holds Tailwind, the shadcn token mapping and the dark variant.
- `src/components/ui/` holds the shadcn components (Base UI, style `base-nova`).

If this file and the code disagree, the code wins. Update this file.

## Colors

The theme is set by `data-theme` on `<html>`. Dark is the default, and `data-theme="light"` swaps every token at once.

| Role | Token | Use |
|---|---|---|
| Page | `--bg` | Page background, top bar |
| Panel | `--surface` | Panels, popovers |
| Raised | `--raised` | Inner cards, live price box, tinted rows, muted/secondary/accent in shadcn |
| Hover | `--hover` | Hover step above raised |
| Field | `--field` | Input wells, chart stage |
| Hairline | `--line` | Panel borders, dividers |
| Strong hairline | `--line-strong` | Input borders, the price map rail |
| Primary text | `--text` | Headings, figures |
| Secondary text | `--fg-2` | Labels, descriptions, icons |
| Muted text | `--fg-3` | Meta, units, captions |
| Accent | `--mint` | Primary action, focus ring, brand mark. Nothing else |
| Profit | `--positive` | Gains, Long, live feed status |
| Loss | `--negative` | Losses, Short, liquidation, errors |
| Caution | `--amber` | Connecting or stale feed states |

How the shadcn tokens map onto these (`src/index.css`):

| shadcn token | Points at |
|---|---|
| `background` | `--bg` |
| `card`, `popover` | `--surface` |
| `primary` / `primary-foreground` | `--mint` / `--mint-ink` |
| `secondary`, `muted`, `accent` | `--raised` |
| `muted-foreground` | `--fg-2` |
| `destructive` | `--negative` |
| `border` | `--line` |
| `input` | `--line-strong` |
| `ring` | `--mint` |

The stylesheet also exposes `positive` and `negative` as Tailwind colors (`text-positive`, `bg-negative/10`).

Rules:

- **Mint and profit green are different colors.** Mint is chrome: the primary action, focus and selection. `--positive` is data: a gain. Never swap them.
- **Green and red only carry meaning.** They mark P&L, trade direction and liquidation. They are not decoration.
- **Tints use `color-mix`.** For example, the gain result card is `color-mix(in srgb, var(--positive) 9%, var(--surface))` with a 20% border. Don't hardcode tinted hexes.
- **Depth on dark comes from surface steps and hairlines.** Shadows are used only by `--shadow-float`, for popovers.
- **Contrast.** On the light theme, mint and the semantic colors are dark shades so they pass 4.5:1 as text.

## Typography

- **IBM Plex Sans** is used for all interface text.
- **IBM Plex Mono** with `tabular-nums` is used for every figure: inputs, outputs, prices, metrics, the result amount, table cells and price map labels. Add the `num` class to any new element that shows a number.
- **Weights are 400 and 500.** 600 is used only for the wordmark. Hierarchy comes from size and color, not weight.
- **Sentence case everywhere.** No uppercase tracked labels.
- **Short strings take no trailing period.** That covers headings, labels, buttons and captions. Paragraphs of several sentences keep their periods.
- **Tight tracking is only for large display text.** The result amount is `-.03em` and the page title `-.01em`. Small text is never tightened.
- **Number formatting is consistent.** Minus is the true minus sign (`−`). Units are split from the amount and set at `.4em` with 72% opacity on the hero result. Price digits follow `priceDigits()` in `App.jsx`.

## Layout

- The content is capped at 1376px wide. Page edges are 32px, then 24px below 850px, then 16px below 600px.
- The workspace is two columns: the trade setup panel (`minmax(340px, 400px)`) and the result panel (fluid). The chart and the analysis tabs sit below them.
- The layout stacks into one column below 850px.
- Breakpoints are 1100, 850, 600 and 390px.
- Spacing sits on a 4px grid. Space inside a group is smaller than space between groups, for example 8px from a label to its field and 24px between form blocks.

## Shapes and elevation

- Radius nests. Panels are 16px, inner cards 12px, controls 8px, and ticks and rails 1–2px. The shadcn `--radius` is `0.5rem`.
- Borders are 1px hairlines from `--line`.
- The top bar is flat. It has a bottom hairline and no blur or shadow.

## Components

Use shadcn components for controls. Keep the app-specific pieces as plain CSS in `styles.css`.

| Need | Use |
|---|---|
| Number input with a unit | `Field` + `InputGroup` + `InputGroupInput className="num"` + `InputGroupAddon align="inline-end"`, at a height of 40px (`h-10`) |
| Stepper | `InputGroupButton size="icon-sm"` with an `aria-label` |
| Two or three options | `ToggleGroup variant="outline" spacing={0}`. The value is an array |
| Long / Short | A ToggleGroup tinted with `aria-pressed:bg-positive/10 aria-pressed:text-positive` (the negative equivalent for Short) |
| Source or exchange picker | `Select` with an `items` array |
| Scenario price | `Slider`. The value is an array |
| Analysis views | `Tabs` with `TabsList variant="line"` |
| Leverage comparison | `Table`. The current row has `data-state="selected"` and a `Badge` reading "Current" |
| Optional settings | `Collapsible` with a ghost `Button` trigger |
| Status | `Badge`, colored with `text-positive` or `text-negative` |
| Warnings | `Alert` |
| No data yet | `Empty` |
| Navigation menu | `DropdownMenu` with a radio group, and an outline icon `Button` as the trigger |
| External link | `Button nativeButton={false} render={<a … />}` |

Base UI notes: triggers take a `render` prop, not `asChild`. Icons inside buttons get `data-icon="inline-start"` or `data-icon="inline-end"` and no size classes.

### App-specific pieces

These stay as plain CSS:

- **Hero result.** The P&L at the scenario price. It is the largest figure on the screen, tinted green or red by outcome.
- **Metric grid.** A label and a mono figure, with no icons or sparklines.
- **Price map.** The one rich moment on the screen. It is a horizontal rail with:
  - the entry, mark and scenario points;
  - a hatched red zone past liquidation;
  - a move bar colored by outcome.

  Labels near either end flip their anchor (`anchor-start` / `anchor-end`) so they never clip.
- **Liquidation tick.** This is the signature. A 2px red vertical bar sits before every liquidation price: in metrics (`.metric.liq strong::before`), in the comparison table (`td.liq-cell::before`) and as the tall tick on the price map. Use it wherever liquidation appears and nowhere else.

## Motion

- There is one easing curve, `--ease`.
- Transitions are only for color, background, border and shadow, at 160ms. A button press scales to .98 over 120ms.
- Don't animate layout properties (`left`, `width`, `height`). The price map moves instantly as the slider drags.
- Nothing moves on its own. The live feed dot is static.
- `prefers-reduced-motion` is respected. Transitions are set only under `no-preference`.
- `prefers-contrast: more` strengthens the hairlines and the muted text.

## Voice

- Use plain, specific labels: "Entry price", "Liquidation price", "P&L at scenario price".
- Don't use exclamation marks, hype words or emoji.
- Join meta with commas, not middle dots: "Long, 10×".
- A disclaimer says what the tool is: "Planning tool, estimates only, no orders placed".
- An error says what is wrong and how to fix it.

## Do's and don'ts

| Do | Don't |
|---|---|
| Set every figure in Plex Mono with tabular numbers | Mix proportional and tabular figures in one column |
| Keep mint for the primary action and focus | Use mint for a gain or as decoration |
| Mark liquidation with the red tick | Add new red accents to signal importance |
| Use shadcn variants and semantic tokens | Override component colors with raw hexes or `dark:` classes |
| Space with `gap-*` on a 4px grid | Use `space-y-*` or one-off values like `mt-[13px]` |
| Write sentence-case labels without periods | Use uppercase tracked eyebrows |
| Use weights 400 and 500 | Use 600–700 for headings |

## Responsive

- Below 850px the panels stack in reading order: trade setup, result, chart, analysis.
- Below 600px:
  - the metric and scenario grids drop to two columns;
  - the result amount drops to 40px;
  - headers stack;
  - the chart is 360px tall.
- The price map keeps a minimum width of 520px and scrolls sideways rather than squashing its labels.
- Text never goes below 12px.

## Known gaps

- **Light theme.** It is defined but has not been reviewed visually since the shadcn conversion. Dropdown, select and popover open states haven't been checked either.
- **Paper Trade.** `PaperTrade.jsx` is unmounted and still uses the older plain CSS controls (`.direction-switch`, `.input-wrap`, `.paper-*`). Convert it to shadcn when it returns.
- **Panels.** They are plain `.panel` divs, not shadcn `Card`.
- **Bundle size.** Base UI roughly doubled the JS bundle (about 173 KB gzipped).
- **High-contrast borders.** The `prefers-contrast: more` rule still targets the removed `.leverage-stepper` and `.share-button` classes. The shadcn controls don't get the thicker borders yet.
- **Advanced controls.** They are disabled placeholders behind a "Coming later" badge.
