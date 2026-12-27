# Tallyo dashboard: income flow

For a person checking a selected financial period, the chart should be compact,
calm, and precise: **income, allocation, remainder**. A single source block
fans into labeled ledger rows. Amounts can be read without hovering.

Keep the app's existing type and Tailwind semantic tokens: `foreground` and
`muted-foreground` for labels, mono/tabular figures, `border` for row edges,
`income`/`savings`/`expense` for financial state, and chart colors for category
ribbons. Use subtle fills, 4px spacing increments and existing small radii,
without adding elevation or changing the panel styling. The same tokens work
in dark mode.

Rows stay readable at narrow widths while the ribbons compress. Categories
are keyboard-operable and focus highlights the matching ribbon. Supplemental
category detail is collapsed by default. Negative net cash flow is labeled as
a shortfall, not drawn as retained income. Privacy masking applies to both the
rows and their source amounts. Every destination has a text label and amount.

Review: compared the old and new charts with the same sample ledger in Chrome.
Checked that a 320px-wide layout does not overflow, the dark-theme fixture
masks amounts, and a focused category row can activate its drill-down.

## Shared page header

Use a compact title bar with the page name on the left, existing actions on
the right, and one bottom rule. Keep the current type and color tokens: use
`foreground` on `background`, `border` for the rule, and the usual `accent`
button for a primary action. Align the bar with the page's content gutters.
On phones, give wider action groups their own row; keep a single action
inline. A sticky header keeps the same height as the reader scrolls.

Review: checked the title-only, single-action, and grouped-action layouts in
Chrome at desktop and 320px widths. The single action stays inline on phones.

## Dashboard refinement

Keep the dashboard's four rows and mobile reading order. Align its 96rem
content shell with the compact header, and use flat, lightly bordered panels
with sentence-case heads and shared spacing. Give the cash-flow overview
tighter vertical spacing while keeping its figures the strongest type on
the page. Use orange for primary actions, amber for work
that needs attention, and green/red for outcomes rather than ordinary
incoming or outgoing amounts. Keep the category palette consistent between
the donut and income flow. Show complete rows at rest; disclose the full
recurring list and category details explicitly. Use the existing financial
queries and URL-owned transaction lens.

## Recurring forecast

Lead with a compact cash-flow strip for the next 30 days. Use neutral
amounts for expected income and outgoing, and outcome color for the net.
Below it, show a chronological forecast first and keep rule management in
its own view. Recorded and overdue occurrences stay visible with their own
labels, outside the future unpaid totals.

## Management table, toolbar and row actions

Use one `ManagementTableFrame` around management lists, with shared toolbar,
filter-chip and row-action pieces composed inside it. Desktop uses a semantic
table at `lg+` with a sticky header inside the page scroll container, fixed
column widths, sortable header indicators and 48–56px rows. Smaller screens use
the same cells as a two-column labeled record layout; never add horizontal
scrolling. Amounts stay right-aligned and tabular, row actions keep 44px touch
targets, and menus use the solid popover surface with arrow-key, Escape and
focus-return behavior. Hover, selected and in-flight rows use existing muted,
accent and border tokens. Loading and empty states keep the frame footprint.
Align ledger and reports with the shared `pageContentWidth`. Keep server
pagination and memoized rows; measure before considering virtualization.

Review: checked the primitives review surface and the real `TransactionList` /
`TransactionRow` ledger fixture in Chrome at 1440px and 390px. At desktop the
ledger computed to table/table-row, rows measured 52px and every header cell
box matched its data cell box; at mobile it computed to block/grid with no
horizontal overflow and the amount stayed beside the date. Row menus opened
with Enter, listed their actions, closed on Escape and returned focus to the
trigger.

## Transient menus

Use the theme's opaque popover surface for dropdowns, popovers, and the mobile
navigation and entity-picker drawers. Menus use a quick opacity fade; drawers
keep their slide and use a dim scrim. Keep the first set of picker results
small, with a Show more button that stays in place. Search still covers the
full list.
