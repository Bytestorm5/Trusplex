# ADR-0005 — The design system lives in the repo as an agent skill

**Status:** accepted · **Date:** 2026-08-14

## Context

The Trusplex Design System (tokens, 17 components, guidelines, two UI kits, brand voice) was delivered as a standalone bundle. It needs to be (a) usable by agents doing future UI work, and (b) the single source of truth the production `packages/ui` port tracks.

## Decision

- The full design system is committed at `.claude/skills/trusplex-design/` with its `SKILL.md` entry point, so any agent session in this repo can load it (`/trusplex-design`) for mocks, marketing pages, or production UI work.
- `packages/ui` is the production port: the same tokens and class names, components as typed React (TSX), all CSS in one static stylesheet (no runtime injection). Class names are kept identical (`tpx-*`) so the skill's guidance applies verbatim to production code.

## The contrast bug (fixed here, do not reintroduce)

The delivered bundle had a real bug matching the report "black text over dark backgrounds", root-caused during import:

- `tokens/colors.css` declares `--text-body`/`--text-code` as **color aliases**; `tokens/typography.css` re-declared the same names as **font shorthands**. The later import wins the cascade at equal specificity, so every `color: var(--text-body)` / `color: var(--text-code)` received a font shorthand — invalid at computed-value time → the property fell back to inherited browser-default black → black body/code text on the dark theme's near-black surfaces (light theme survived by accident).
- Fix: the font shorthands are renamed `--font-body`/`--font-code` and every `font:` call site updated; the color aliases keep their names. `color-scheme: dark|light` added per theme scope as defense-in-depth. A hardcoded dark scrim in `guidelines/color-accent.html` (unreadable in light theme) now uses the theme-adaptive `color-mix` chip the sibling cards already used.
- The rule going forward: **never declare a `--text-*` token in typography.css that colors.css also declares.** The skill's readme documents the same.
