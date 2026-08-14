# Trusplex Design System

Trusplex is a provider-agnostic control plane for web operations: every provider in your stack behind one typed contract, one dashboard for 95% of operational work, and the same normalized state exposed to an AI agent that can finally read your whole project and write to it safely. Tagline: **"One contract over every provider. One dashboard for the operator. One surface the agent can actually see."**

The name = **truss** (structure that holds because every member's role is typed and known) + **plexus/multiplex** (many signals, one channel). CLI shorthand: `trus`.

**Sources provided** (all in `uploads/`, no codebase, Figma, or logo was given):
- `uploads/trusplex-pitch.md` — product pitch v0.1: problem, mechanisms, personas, pricing, naming.
- `uploads/capability-tier-map.md` — the T1–T4 capability tier reference (core product vocabulary).
- `uploads/compass_artifact_wf-60510fc7…markdown.md` — market/competitive/positioning research.

**No product exists yet.** Everything visual here is an original system designed from these documents, not a recreation. The UI kits are canonical designs for the two obvious surfaces (app, marketing site).

## Content fundamentals

Voice: **declarative, intellectually honest, quantified.** The pitch argues in short bold claims backed by numbers, and names its own risks ("What could kill this"). Copy this register.

- Sentence case everywhere; headlines end with periods. No exclamation marks, no emoji.
- Bold one clause per paragraph — the claim, not decoration: "**Aggregation is not normalization.**"
- Second person for the operator ("you are the integration layer"), first person plural sparingly.
- Machine strings are always mono and exact: capability ids lowercase snake_case (`dns`, `object_storage`, `edge_proxy`), extensions namespaced (`ext.cloudflare.proxied`), records verbatim (`p=none`).
- Tiers are written T1–T4 with their names: T1 Normalize, T2 Wrap, T3 Passthrough, T4 Capture.
- Numbers over adjectives: "2,500+ endpoints through exactly two tools," "95%," "forty minutes of copy-paste costs one message."
- Honesty is a feature: state what the product is *not*; flag risks plainly.

## Visual foundations

- **Themes.** Dark is the default (`:root`); light is first-class under `[data-theme="light"]`. Same token names in both.
- **Color.** Violet-cast neutrals; one flat violet accent (`--accent`, oklch 0.72 0.15 290 dark / 0.52 light) — never a gradient, anywhere. Tier colors are brand vocabulary: T1 green, T2 cyan, T3 amber, T4 = the accent (Capture is "own it" — the brand's own tier). Status colors alias tiers (`--ok`, `--warn`, `--danger`, `--info`), each with a `-soft` alpha wash for backgrounds.
- **Type.** Archivo (400–700) for UI and body; Fragment Mono (400 only) for code, labels, AND display headlines — the signature: headlines read like terminal output, with emphasis via accent color, never weight. Labels: 11px mono, uppercase, 0.08em tracking. Body 14px/1.6.
- **Spacing.** 4px grid (`--space-1…24`). Radii tight: 3px chips, 6px controls, 10px cards; full radius only for dots/switches. Control heights 28/32/40px.
- **Elevation.** Dark theme separates with 1px borders only — resting shadows are `none`. Light theme adds soft shadows. Overlays (dialogs, toasts, tooltips) get shadows in both.
- **Backgrounds.** Flat token surfaces. No imagery, textures, or illustrations exist. The only decorative device is the "structural rule": a 1px hairline with 6px node dots (accent dot at one end) — the truss motif.
- **Motion.** Quiet and fast: 120ms hovers, 200ms dropdowns/toasts, 320ms dialogs, one easing (`--ease`). Entrances are fade + small translateY. Pulse rings only on genuinely live status dots. No bounces.
- **Hover:** background shifts up one surface step (`--surface-raised`) or border brightens; **press:** 1px translateY; **focus:** 2px offset violet ring (`--ring`).
- **Transparency/blur:** none — only the dialog scrim and `-soft` color washes.
- **Cards:** `--surface-card`, 1px `--border-1`, 10px radius, 16px padding, optional bordered header row.
- **Tables** are a first-class surface: uppercase mono column headers, 1px row rules, row hover raises, mono for machine values, dim for secondary.
- **Diffs** everywhere writes appear: red `-` / green `+` lines in a bordered mono block. Every destructive or linked write goes through a Dialog showing one.

## Iconography

- **No icon set was provided.** Substituted: **Lucide** from CDN (`https://unpkg.com/lucide@latest`, `data-lucide` + `lucide.createIcons()`), 15px, 1.5px stroke — matches the hairline-border aesthetic. Flagged for replacement if the brand adopts its own set.
- Unicode glyphs are used as micro-icons where an icon would be heavy: `▾` select chevron, `×`/`✕` remove/close, `—` empty cells.
- No emoji, ever. No drawn/AI-generated imagery. **No logo exists** — the wordmark is plain type: `trusplex` lowercase in Fragment Mono, with `plex` in the accent color (see `guidelines/wordmark.html`).

## Fonts

No font binaries were provided. Loaded from Google Fonts CDN in `tokens/fonts.css`: **Archivo** (400/500/600/700) and **Fragment Mono** (400 + italic). If Trusplex adopts licensed fonts, drop the files in `assets/fonts/` and replace the `@import` with `@font-face` rules.

## Components

Standard inventory (no source defined one): Button, IconButton, Input, Select, Checkbox, Radio, Switch, Card, Badge, Tag, Tabs, Dialog, Toast, Tooltip.

**Intentional additions** (product vocabulary the pitch demands):
- **TierBadge** — T1–T4 markers; the tier map is the product's core concept.
- **CapabilityChip** — capability ids are the unit of the whole system.
- **StatusDot** — health/liveness primitive for uptime, deploys, agents.

Import via `window.TrusplexDesignSystem_143d69` from `_ds_bundle.js`.

## Index

- `styles.css` → `tokens/` (fonts, colors, typography, spacing, effects, base)
- `guidelines/` — 15 specimen cards (Brand, Colors, Type, Spacing groups)
- `components/actions/` Button, IconButton · `forms/` Input, Select, Checkbox, Radio, Switch · `display/` Card, Badge, Tag, TierBadge, CapabilityChip, StatusDot · `navigation/` Tabs · `overlay/` Dialog, Tooltip · `feedback/` Toast — each with `.d.ts`, `.prompt.md`, and a showcase card
- `ui_kits/dashboard/` — the control plane app (interactive: overview, dns + linked-write dialog, portability ledger, audit, agent; dark/light toggle)
- `ui_kits/website/` — marketing landing page
- `thumbnail.html` — homepage tile
- `SKILL.md` — agent skill entry point

## Fixes applied in-repo (2026-08-14)

- **Black-text-on-dark bug (root cause).** `tokens/typography.css` declared `--text-body` and `--text-code` as *font shorthands* while `tokens/colors.css` declares the same names as *color aliases*. The later import won the cascade, so every `color: var(--text-body)` / `color: var(--text-code)` was invalid at computed-value time and fell back to browser-default black — black body and code text on the dark theme's near-black surfaces. The font shorthands are now `--font-body` / `--font-code` (all `font:` call sites updated); the color aliases keep their names. Never declare a `--text-*` token in typography.css that colors.css also declares.
- `color-scheme: dark` / `light` added to the theme scopes as defense-in-depth, so any future invalid color declaration falls back to a theme-appropriate default instead of black.
- `guidelines/color-accent.html` swatch label chips used a hardcoded dark scrim that broke in light theme; now the theme-adaptive `color-mix(in oklab, var(--bg-0) 70%, transparent)` chip used by the sibling neutrals cards.
