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
