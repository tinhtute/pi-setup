# Custom footer

`extensions/custom-footer.ts` replaces the TUI footer with the same statusline
Claude Code renders, driven by Pi's own session data:

```text
👾 Opus 5.5 · high · ☂  ━━━───── 42% · ϟ 2.4k tpm · ★ 85% ◷ 5m · ⌥ main
```

Segment order, thresholds, spacing, and glyphs come from `~/.claude/statusline.sh`,
so the two lines stay interchangeable. Colours do not: each segment asks
`extensions/tui-palette/palette.ts` for a theme token, so `/theme` repaints the
footer and it can never disagree with the banner or the confirm dialog. Adds
`/custom-footer` and `/builtin-footer` to switch between this and Pi's own
footer, which restores the cwd, usage/cost totals, and other extension statuses.

## Segments

- `👾 model` in the theme's `accent`, then `effort` in `muted`. The effort
  segment is dropped when Pi reports no thinking level or `off`, exactly as the
  script drops an absent `.effort.level`.
- Context is one monochromatic segment: a weather icon (`☀` <25, `☁` <50,
  `☂` <75, `☇` <90, `↯` 90+) plus an eight-cell bar and the percentage. Fill is
  `floor(percent) * 8 / 100` cells, so it sits one cell lower than rounding
  would put it near a boundary. Colour is `dim` below 50%, `warning` from 50%,
  `error` from 75%. An unknown percentage renders as `0%`, matching the
  script's `// 0` default.
- `ϟ N tpm` is **output tokens over summed API duration** —
  `Σ output_tokens / Σ durationMs` across assistant messages on the active
  branch, deduplicated by response id. Auxiliary usage entries (cache warming)
  are excluded. Hidden when either side is zero. Formatting follows Claude:
  `999`, `1.0k`, `10k`.
- `★ N%` is the latest assistant's `cacheRead / (input + cacheRead + cacheWrite)`,
  floored to a whole percent: `success` from 90%, `warning` from 70%, `error`
  below.
- `◷ Nm` counts down from that response's timestamp plus the model's declared
  `promptCache` lifetime (`long` when the response wrote 1h-safe tokens).
  `❄ cold` replaces it when the lifetime has passed or the model declares none.
- `✗N cause` counts responses whose cached prefix lost more than half its
  tokens. The label follows the script: `idle` (TTL expiry, yellow), `tools`,
  `sys`, `server`, else the raw cause. A miss older than ten minutes loses its
  label and turns dim. A prefix rebuild announced by compaction or a branch
  summary is not a miss.
- `⌥ branch` in the theme's `accent`, omitted outside a Git repository.

## The cache fields are a heuristic

Pi exposes no prompt-cache accounting, so the extension reconstructs misses from
the transcript and takes the TTL from `promptCache` in `models.json` — which no
model currently declares, so `❄ cold` is what you will normally see.

## Rendering

The footer re-renders every 30 seconds (matching Claude Code's
`refreshInterval`) and on model, thinking, and branch changes; the timer is
cleared on shutdown. Every line is truncated to the terminal width.

`tui-palette/` is a library rather than an extension — its `index.ts` registers
nothing and exists only so `install.sh`'s directory loop ships it. The banner is
deliberately outside that palette: its rainbow is a signature, and
`tests/test-palette-theme.mjs` pins every one of its five colours.

Until 2026-11-19 the footer hardcoded nine 256-colour escapes to match the
script byte for byte; that rule is gone (see `docs/history.md`).
