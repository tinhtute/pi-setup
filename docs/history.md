# History

Dated rationale the README no longer carries. Git history has the full detail;
this page keeps the decisions a future pass should not re-litigate blind.
Entries are newest first.

## 2026-12-21 — default moves to Fireworks Nexus

`nexus login` + `nexus pi` set `defaultProvider: fireworks`, `defaultModel: auto`,
added the five `fireworks` rows to the machine's `models.json`, and installed
`extensions/fireworks-nexus/` (machine-local, `.nexus-owned`). The CLI minted a
seven-day API key into the keychain and `auth.json`.

The CLI was removed the same day, replaced by a hand-created long-lived key
stored under keychain service `FireworksAI` / account `fireworks-api-key`, with
`auth.json` pointing at it through the `!security find-generic-password …`
command form. The pre-Nexus copies of `settings.json`, `models.json` and
`auth.json` live at `~/.pi/agent/backups/nexus-cli-removed/` (including
`nexus pi off`'s own snapshots). See README, "Providers and credentials".

## 2026-12-03 — mistral plugin swap, template re-syncs (pi 1.8.0)

Three moves in one evening. The mistral sign-in plugin was swapped from the
`5omeOtherGuy/pi-mistral-subscription` URL source to
`git:github.com/heyhuynhgiabuu/pi-oauth-mistral`, pinned to `a8bd505` (v1.1.1):
a `git:` source without a ref follows the branch tip, and the URL form has no
documented ref syntax at all. `extensionChangelogVersions` had been left a
release behind (`@narumitw/pi-goal` 0.55.11 vs 0.55.12, no entry at all for
`pi-subagents@0.90.0`). Pi itself moved to 1.8.0.

## 2026-11-25 — pi-antigravity and the account pool removed

The provider was the Antigravity models plus `google_search` / `generate_image`;
`extensions/account-pool/` existed only to hold per-model cooldowns across
requests, because the provider's own rotation worked inside a single request.
Once the default moved to the mistral subscription plugin, the provider was
gone and the extension had nothing left to steer: 622 lines plus a 331-line
test for an `auth.json` entry nobody rewrote. The cost is `google_search` and
`generate_image`; `pi-web-access` covers the search side.

## 2026-11-19 — the palette contract, and the skill-warning cleanup

- `custom-footer.ts` stopped hardcoding nine 256-colour escapes and started
  asking `extensions/tui-palette/palette.ts` for theme tokens, so `/theme`
  repaints it and it can never disagree with the banner or the confirm dialog.
  Parity-era notes are in `docs/plans/done/` and
  `.monows/plans/completed/tui-palette-contract.md`.
- `[Skill warnings]` cost 19 lines on every start: 18 name collisions from
  `~/.agents/skills/synced/<uuid>_<uuid>/` carrying nine skills twice, plus one
  conflict on `tldraw-offline` in both skill roots. Both duplicate trees were
  removed; `tests/test-skill-health.mjs` now fails the gate the moment the
  external sync drops them back in.

## 2026-11-18 — pi-tasks replaces rpiv-todo

`@tintinweb/pi-tasks` replaced `@juicesharp/rpiv-todo` (`todo` had measured 738
calls). Task storage is `session-global` in `~/.pi/agent/tasks-config.json`.

## 2026-10-26 — pi-lens and pi-memory dropped

`pi-lens` had replaced `pi-lsp-extension` + `context-mode` on 2026-10-23, but it
was adopted because it replaced two packages, not because its tools were used:
five of its eight tools were always in the schema, the other three needed
`pi_lens_activate_tools` first, and the LSP servers were installed separately
anyway. `grep` + `read` + the shell do the same job. Its Java LSP scripts
(`~/.pi/agent/scripts/install-java-lsp.sh`, `jdtls`, `google-java-format`) are
dead weight and safe to delete.

`pi-memory` (+ `qmd`) never called qmd per turn under the default
`PI_MEMORY_SNAPSHOT=stable`: `MEMORY.md`, the daily log and the scratchpad were
read straight into the prompt, so six `memory_*` tools were schema cost for a
store that only changed when written to. Search ran only when asked, then cost
9–57 s and 1.7 GB — qmd loads three GGUF models per invocation (embedding
318 MB, HyDE expansion 1.2 GB, reranker 610 MB). Tuning the HyDE model down was
tried and reverted: `Qwen3-0.6B` cannot emit HyDE text at all, so semantic
search silently degraded to one vector query and missed unaccented Vietnamese
queries entirely. The notes stay readable as plain markdown.

## 2026-10-23 — pi-lsp-extension, context-mode, then pi-lens

`pi-lsp-extension` + `context-mode` were dropped. `pi-lens` replaced both: LSP
diagnostics plus symbol search and ast-grep without a second client pool, while
`context-mode`'s output sandboxing overlapped `/rewind` and added nine `ctx_*`
tools to every request.

## 2026-10-22 — pi-pigment reverted, pi-pretty adopted

`pi-pigment` (render-only decorators for the eight built-in tool renderers) was
added to the template on 2026-10-21 and reverted: it was never installed on the
machine, so the template only carried drift. `@heyhuynhgiabuu/pi-pretty` was
installed the same day by choice and vendored into `extensions/pi-pretty/` on
2026-10-23 so its renderer could be changed.

## 2026-10-21 — the stock-renderer reset (pi 1.4.0)

Commit `a6ac4c0`, "return tool, code, skill and summary UI to stock", removed
`code-block.ts`, `compact-tools.ts`, `skill-highlight-editor.ts`,
`skill-invoke-chip.ts`, `skill-transcript-badge.ts` and
`transcript-summary-cards.ts`. They no longer exist to delete, which is why the
uninstall list is short.

## Pi release fixes that mattered here

The setup carries no patches: stock release, nothing under
`~/.pi/agent/install/<version>/node_modules/` edited after install, no
`*.patch` / `*.orig` / apply-after-update step. So a release fix means a note,
not a local change. Pi 1.4.0 (2026-10-21), ordered by how much they hurt here:

| Fix | Issue | Why it landed here |
| :--- | :--- | :--- |
| Compaction and branch summaries use the model's output limit | [#9512](https://github.com/earendil-works/pi/issues/9512), [#9075](https://github.com/earendil-works/pi/issues/9075) | `generateSummary()` / `generateSummaryWithUsage()` ignore `reserveTokens` now, so long reasoning no longer fails with "generation hit the token cap". `/rewind` pushes context to the edge, so compaction runs often. |
| Extension tools stay active after resume and `/tree` | [#11062](https://github.com/earendil-works/pi/issues/11062), [#11075](https://github.com/earendil-works/pi/issues/11075) | `rewind` registers a command and hooks; extension tools installed mid-session used to come back inactive. |
| Concurrent extension dialogs no longer hang | [#11166](https://github.com/earendil-works/pi/issues/11166), [#9909](https://github.com/earendil-works/pi/issues/9909) | A second `select`/`confirm`/`input`/`editor` used to replace the first and never settle its promise. |
| Extension imports of `@earendil-works/pi-ai/models` resolve | [#11156](https://github.com/earendil-works/pi/issues/11156) | The subpath is aliased by the extension loader. |
| Sessions survive a response cut off at the output limit | [#11227](https://github.com/earendil-works/pi/issues/11227) | The truncated tool call is dropped with its results instead of leaving an orphan. |
| Terminal modes are torn down on abnormal exit | [#11170](https://github.com/earendil-works/pi/issues/11170) | No more escape sequences flooding the shell prompt. |
| Suspending Pi no longer suspends the clipboard helper | [#11179](https://github.com/earendil-works/pi/issues/11179) | Ctrl+Z with `wl-copy`/`xclip`/`xsel` running used to hang paste. |
| `grep` ignores `RIPGREP_CONFIG_PATH` | [#11203](https://github.com/earendil-works/pi/issues/11203), [#11230](https://github.com/earendil-works/pi/pull/11230) | The tool runs `rg --no-config`. |
| `mcp.json` with a UTF-8 BOM parses | [#11191](https://github.com/earendil-works/pi/issues/11191) | A BOM used to skip every server. |

One behavioural change, not a fix: `before_provider_headers` handlers no longer
see the OpenRouter, NVIDIA NIM, and OpenCode attribution headers (they come from
pi-ai's client identity). No extension in this repo reads them.
