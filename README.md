# Pi setup

My [Pi coding agent](https://pi.dev) configuration, versioned.

Bootstrap a new machine from this repo with one script. It installs the
extensions, the secret helper, and the config files, then tells you the few
things only a human can do (API keys, provider logins).

```bash
git clone https://github.com/tinhtute/pi-setup.git
cd pi-setup
bash setup/install.sh
```

Preview first if you like — nothing is written:

```bash
bash setup/install.sh --dry-run
```

## What gets installed

| From | To | Notes |
| :--- | :--- | :--- |
| `extensions/*.ts` | `~/.pi/agent/extensions/` | Gradient banner, statusline footer, `$skill` autocomplete |
| `extensions/rewind/` | `~/.pi/agent/extensions/rewind/` | Multi-file extension: trim old tool results from the model context (`/rewind`) |
| `extensions/research-deep/` | `~/.pi/agent/extensions/research-deep/` | Multi-file extension: one question to every search provider at once, ranked by agreement (`research_deep` tool) |
| `extensions/subq-provider/` | `~/.pi/agent/extensions/subq-provider/` | Multi-file extension: SubQ (Subquadratic) provider, discovers `subq-savant-*` from `GET /v1/models`; needs `SUBQ_API_KEY` |
| `scripts/get-secret.sh` | `~/.pi/agent/scripts/` | Reads one key: exported variable first, then `~/.env`; mode `700` |
| `config/settings.json` | `~/.pi/agent/settings.json` | Installed only if absent — otherwise diffed |
| `config/models.json` | `~/.pi/agent/models.json` | Provider/model overrides; no literal keys — credentials come from `auth.json` or `!get-secret.sh` |
| `config/web-search.example.json` | `~/.pi/agent/web-search.json` | Same rule; **this is an example, edit it** |

`install.sh` is idempotent. It copies a file only when the contents differ, and
backs up anything it overwrites to `<file>.backup.<timestamp>`. A directory under
`extensions/` that contains an `index.ts` is copied as one unit, because that is how
Pi loads a multi-file extension; its backup goes to
`~/.pi/agent/backups/extensions/<name>.<timestamp>/` instead, since Pi would happily
load a `<name>.backup.<timestamp>/` sibling as a second copy of the extension.

Your live `settings.json`, `models.json`, and `web-search.json` are **never
clobbered** on a re-run — the script prints a unified diff and leaves the decision
to you. Pass `--force` to overwrite anyway (a backup is still taken).

## Worker agents

No custom agent profile is shipped. `pi-subagents`' own `worker` is used as-is, with its
strict allowlist (`read, grep, find, ls, bash, edit, write, contact_supervisor`).

`agents/worker-lsp.md` used to extend it with `pi-lens` code intelligence
(`lens_diagnostics`, `symbol_search`, `module_report`, `read_symbol`, `lsp_navigation`,
`ast_grep_*`) plus read-only memory. It was deleted on 2026-10-26 together with
`pi-lens`, so the folder is gone; `install.sh` still creates `~/.pi/agent/agents/` and
syncs any `agents/*.md` you add back, and any profile there overrides the bundled one
of the same name.

Children still run with an unrestricted `bash` in the parent environment — use
`worktree: true` for write isolation.

## Machine → repo sync

The shared config was last synced from the current machine on 2026-12-21 (Pi 1.10.0).
`config/settings.json` mirrors the live package selection (`install.sh` compares the two
with `cmp`, and Pi writes the live file without a trailing newline), and
`config/models.json` matches too. The 2026-12-21 pass carried the move of the default to
Fireworks Nexus (`defaultProvider: fireworks`, `defaultModel: auto`), the five `fireworks`
rows the machine's `models.json` gained for it, `extensionChangelogVersions`
(`pi-web-access` 0.49.0, `@narumitw/pi-goal` 0.58.4, the mistral plugin's entry gone with
the provider no longer the default), and the removal of `search1api` from
`config/web-search.example.json` — `pi-web-access` dropped it as a fetch provider, and
leaving it in the list made every fetch fail at startup. Plugins and packages uninstalled on the machine have
been removed from the repository (`pi-devin-local`, `agent-stuff`, `pi-advisor-flow`, `pi-smart-fetch`,
`pi-permission-system`, `pi-extension`, `pi-xai-oauth`), along with uninstalled extension
scripts/configs (`decision-compact.ts`, Devin client patch, `advisor.json`). Newly
installed packages on the machine (`@narumitw/pi-goal`, `pi-subagents`) are synced
into the template; the 2026-12-03 pass carried what the machine moved to since
(`@narumitw/pi-goal` 0.55.12, `@tintinweb/pi-tasks` 0.9.1, `pi-subagents` re-pinned
from 0.81.0 to 0.90.0) plus `hideThinkingBlock: true`, which is how the machine now
runs. A second pass the same evening, after Pi moved to 1.8.0, carried two things: the
mistral sign-in plugin, which the machine had swapped from the `5omeOtherGuy` URL source
to `git:github.com/heyhuynhgiabuu/pi-oauth-mistral` — now pinned to `a8bd505` (v1.1.1)
because a `git:` source without a ref follows the branch tip — and the
`extensionChangelogVersions` map, which the template had left a release behind
(`@narumitw/pi-goal` 0.55.11 vs 0.55.12, `pi-subagents@0.90.0` missing entirely). `pi-pigment` was added to the template on 2026-10-21 and reverted on 2026-10-22:
it was never installed on the machine, so the template only carried drift.
`pi-lens` was dropped on 2026-10-22 as too heavy, re-adopted on 2026-10-23 once
`pi-lsp-extension` and `context-mode` were removed, and dropped again on 2026-10-26:
its five always-on tools plus the on-demand activation path cost more than plain
`grep`/`read` returned. `@heyhuynhgiabuu/pi-pretty` was installed the same day by
choice and is synced here too, then vendored into `extensions/pi-pretty/` on 2026-10-23
so its renderer could be changed.

**Default model is `fireworks/auto`** (Nexus Auto) with max thinking, in both the
template and on the machine.

`fireworks` is a built-in provider too, and the only one the template extends with
`models` rows: `pi-ai` ships the client and the endpoint
(`https://api.fireworks.ai/inference/v1`, OpenAI Chat Completions), so the entry in
`config/models.json` carries no `baseUrl` and no key — just the rows Pi's bundled catalog
lacks (`auto`, the Nexus Auto router, plus the DeepSeek/GLM/MiniMax models and
`-ultrafast` routers the machine had selected) and the attribution headers Nexus wrote.
`auto` is the only id that routes per turn on the server; the rest are ordinary Fireworks
serverless rows.

The credential is a Nexus API key in `auth.json`, and it is the one credential here that
is read from the macOS keychain rather than a literal: `fireworks.key` is
`!security find-generic-password -s FireworksAI -a fireworks-api-key -w`, the `!command`
form Pi resolves once per process (README, "The secrets pattern"). Create the key at
`nexus.fireworks.ai/settings/api-keys` — a Nexus account, not a Fireworks Platform one —
and store it with `security add-generic-password -U -s FireworksAI -a fireworks-api-key -w 'fw_...'`.

The Nexus CLI (`nexus login`, `nexus pi`) used to mint that key and write these files; it
was removed from the machine on 2026-12-21, and nothing here needs it. `nexus pi off`
was the only undo it offered, so the pre-Nexus copies of `settings.json`, `models.json`
and `auth.json` are kept at `~/.pi/agent/backups/nexus-cli-removed/` instead.

`extensions/fireworks-nexus/` stays machine-local, like the Orca/herdr/Superset files
below: `nexus pi on` installs it, it carries a `.nexus-owned` marker, and it is not
versioned here. It does not depend on the CLI — it reads Pi's own `fireworks` key through
`ctx.modelRegistry` and calls `api.fireworks.ai` directly (the Ultra-fast badge polls
`nexusUltrafastStatus` at most every two minutes, `/rate` posts to `signals:batch` only
when invoked). A fresh machine therefore loses the badge and `/rate` unless it installs
the extension by hand; the model rows and the `auto` default come from this repo.

hive is a custom provider: `config/models.json` declares its endpoint and model list but
**no `apiKey`**. The key lives in `auth.json`, entered once with `/login` — the same place
`opencode-go` keeps its key, and the same reason neither is committed. `models.json` used
to carry `apiKey: "$HIVE_API_KEY"`, which only resolved in the one shell that exported it;
a `!get-secret.sh` command fixed that, and a stored credential replaced it afterwards.

Because the credential comes from `auth.json` either way, a fresh clone needs one `/login`
per provider it wants to use before those models resolve. `pi auth check --provider hive`
reports readiness without printing the key.

`subq` is a third provider, added 2026-12-05, and the only one that is an extension
(`extensions/subq-provider/`, synced to `~/.pi/agent/extensions/`): SubQ ships model
versions on its own schedule, so the list comes from `GET https://api.subq.ai/v1/models`
through `refreshModels` instead of a static `models.json` entry. `lib/catalog.ts` holds the
one measured model — `subq-savant-1.4`, 4M-token context, text and image input, reasoning at
`low`/`high`/`max` only, temperature pinned to `1`, $0.10 input / $0.01 cached / $0.50 output
per million tokens — plus the conservative profile every unmeasured id gets (128K context,
8K output, text only, price 0) until someone measures it. The `-latest` alias
(`subq-savant-latest`) borrows the measured entry's metadata under its own id, because the
listing carries both and an alias left unmeasured would register as `reasoning: false`. Offline, without a credential, or
behind a failing `GET /models`, the provider still offers the measured model, so a dead
catalog costs the new ids rather than the provider. Pi asks for that list when it refreshes
catalogs, which opening `/model` triggers in a session. Snap answers decisions rather than
chat and is filtered out; `@underactive/pi-subq-provider` carries that side. The key stays
out of the repo like hive's: run `pi auth login subq --api-key` once (or `/login subq`).

`mistral` is the other provider in use, and it is a built-in one: `pi-ai` ships the client
and reads the `oauth` entry in `auth.json` like any other credential. It is no longer the
default (that moved to `fireworks/auto` on 2026-12-21) but the package stays, because
signing in still needs it. What core does *not*
ship is the flow — the sign-in against `console.mistral.ai` and the token refresh both live
in `pi-oauth-mistral` (installed as `git:github.com/heyhuynhgiabuu/pi-oauth-mistral`, pinned
to `a8bd505`; until 2026-12-03 the template named `5omeOtherGuy/pi-mistral-subscription`
instead), which is why that package stays in `packages`. Drop it and the account works until
the access token expires, then strands, because nothing left can refresh it. Its model
also survives without the plugin only by luck: Pi's bundled catalog has no
`deepseek-v4-1-flash-1017`, so the model arrives from the online catalog, with the
package's overlay standing behind that.

`config/models.json` also carries the `opencode-go` session-affinity compat overrides that
keep that proxy channel on one backend.

Orca-generated `orca-*` extensions stay machine-local and are managed by Orca.
`herdr-agent-state.ts` is the same deal: herdr installs it and overwrites it on update,
and so is `superset-hooks.ts`, which the Superset terminal app drops in to emit its
lifecycle hooks (a no-op outside a Superset pane). None of the three is versioned here.
Do not copy credentials, sessions, caches, trust decisions, browser profiles,
or installed package directories into this repo.

## The secrets pattern

Pi reads provider credentials from `process.env`. That breaks the moment you
edit a key while Pi is already running — the process keeps the environment it
was launched with, so you have to restart before a new key is visible.

This setup avoids that. `get-secret.sh` reads a key from `~/.env` on demand:

The lookup order is: an exported variable first, then the file. So a one-off
`HIVE_API_KEY=... pi` overrides the stored key without editing `~/.env`, and a
key you keep in `~/.env` works with no shell setup at all:

```sh
#!/bin/sh
# Usage: get-secret.sh KEY_NAME [ENV_FILE]
key="$1"
file="${2:-$HOME/.env}"
case "$key" in *[!A-Za-z0-9_]* | [0-9]* | "") exit 2 ;; esac   # no regex, no eval

value=$(printenv "$key" 2>/dev/null) && [ -n "$value" ] && { printf '%s\n' "$value"; exit 0; }
[ -f "$file" ] || exit 3
sed -n "s/^${key}=//p" "$file" | head -1 | sed -e "s/^'//" -e "s/'$//" -e 's/^"//' -e 's/"$//'
```

`tests/test-get-secret.mjs` locks that contract down: env beats file, empty env
falls through, quotes are stripped, and bad key names exit 2 instead of reaching
`sed` as a regex.

Pi's web-access extension supports a **command credential source**: a config
value starting with `!` is run as a shell command, and its stdout becomes the
credential. So instead of a bare environment reference:

```json
"firecrawlApiKey": "$FIRECRAWL_API_KEY"
```

use the command form:

```json
"firecrawlApiKey": "!$HOME/.pi/agent/scripts/get-secret.sh FIRECRAWL_API_KEY"
```

| | `$ENV_VAR` | `!get-secret.sh KEY` |
| :--- | :--- | :--- |
| Restart needed after rotating a key | yes | no |
| Key present in `process.env` (visible to child processes) | yes | no |
| Works when Pi started before you added the key | no | yes |

Store keys in `~/.env`, one `KEY=value` per line, mode `600`:

```bash
chmod 600 ~/.env
```

```sh
FIRECRAWL_API_KEY=fc-xxxxxxxx
EXA_API_KEY=xxxxxxxx
TINYFISH_API_KEY=sk-tinyfish-xxxxxxxx
```

## Rewind: keep the decisions, drop the bulk

`extensions/rewind/` trims what the model re-reads on every request without editing the
session. Tool results older than the last N messages collapse into one-line stubs; user
and assistant messages are never touched.

```text
/rewind                 arm it (keep 8 messages, min 1500 chars)
/rewind keep 12         keep a larger verbatim tail
/rewind min 400         prune smaller results too
/rewind status          show settings and the last pass
/rewind off             restore the full transcript
```

It works through Pi's `context` hook, whose returned messages are exactly what the
provider receives, so **nothing is written to the session file** — `/rewind off` is
instant and lossless, and a resume restores the armed state from a custom entry. The
first pass announces how much it saved; after that it stays quiet.

## Web search providers

`config/web-search.example.json` routes search through **Exa → TinyFish → Firecrawl →
DuckDuckGo**, cheapest-capable first and keyless last, so an expired or missing key
degrades instead of failing. The first three read their keys from `~/.env` through
`get-secret.sh`; DuckDuckGo needs no credential at all. The existing fetch provider
order is unchanged.

Search falls back on `transient`, `quota`, `network`, `invalid-response`, and
`unsupported` — the only five kinds the loader accepts; anything else refuses to load
the whole extension. A provider whose credential does not resolve is skipped before the
call, which is what lets the keyless tail keep search alive. An explicit provider request
stays strict; it does not use the fallback route. The search allowlist also rejects
explicit requests for other providers.

For an existing installation, merge these fields into
`~/.pi/agent/web-search.json` (keep the rest of your config):

```json
{
  "webSearch": {
    "allowedProviders": ["exa", "tinyfish", "firecrawl", "duckduckgo"]
  },
  "searchRouting": {
    "providers": ["exa", "tinyfish", "firecrawl", "duckduckgo"],
    "fallbackOn": ["transient", "quota", "network", "invalid-response", "unsupported"]
  },
  "exaApiKey": "!$HOME/.pi/agent/scripts/get-secret.sh EXA_API_KEY",
  "tinyfishApiKey": "!$HOME/.pi/agent/scripts/get-secret.sh TINYFISH_API_KEY",
  "firecrawlApiKey": "!$HOME/.pi/agent/scripts/get-secret.sh FIRECRAWL_API_KEY"
}
```

Remove top-level `provider` and `searchProvider` fields if present: they override
`searchRouting`. Run `/reload` after changing the config. The installer leaves
existing live config untouched unless you pass `--force`, which overwrites the
whole file rather than merging it.

Exporting keys inside Pi's bash tool does not update Pi's own environment. With
the command credential sources above, exports and restarts are not needed when
adding or rotating a key in `~/.env`.

Before enabling remote extraction, read these two fields:

**`firecrawlFreshScrape`** — `false` means Firecrawl operates cache-only
(`lockdown: true`): the Firecrawl server will not make fresh outbound requests
to target URLs. Only set `true` for a Firecrawl deployment whose own egress is
isolated or allowlisted. This extension can preflight URLs you submit, but it
cannot control what the Firecrawl server fetches.

**`fetchRouting.allowRemoteHostedProviders`** — remote `fetch_content` calls
skip third-party hosted providers unless this is `true`. Firecrawl is not in
that group, so Firecrawl search works either way; the flag only affects the
hosted *fetch* fallbacks (Jina, TinyFish, and friends). Set it to `false` if you
do not want fetched URLs handed to those services.

Add TinyFish and Firecrawl keys to `~/.env` for the default search route. Other
providers below are supported, but search providers outside the allowlist need
an explicit config change:

| Provider | Key | Role |
| :--- | :--- | :--- |
| Firecrawl | `FIRECRAWL_API_KEY` | Search + extraction fallback |
| Exa | `EXA_API_KEY` | Search |
| TinyFish | `TINYFISH_API_KEY` | Search + fetch |
| Brave | `BRAVE_API_KEY` | Search |
| Tavily | `TAVILY_API_KEY` | Search |

Config file: `~/.pi/agent/web-search.json`.

> Some networks get flagged by hosted scrapers, which then refuse keyless
> requests with HTTP 403. If that happens, a key is mandatory.

## Research across providers

`extensions/research-deep/` answers the one question `searchRouting` cannot: *do the
providers agree?* Routing sends each query to a single provider, so a research step
sees one index. The `research_deep` tool sends the same queries to every provider at
once, collapses duplicate urls, and ranks what is left by how many providers returned
it.

```text
research-deep: 3 providers x 2 queries, 6/6 ok, 3.1s
14 unique url(s) from 29695 chars of provider payload

[3/3 exa+tinyfish+firecrawl] https://code.claude.com/docs/en/code-mode — Run tool calls from code
[2/3 tinyfish+firecrawl] https://www.infoq.com/news/2026/11/claude-code-mode
[1/3 tinyfish] https://platform.claude.com/docs/agents-and-tools/tool-use/programmatic-tool-calling

context saved: 97.5%
```

Agreement is the signal only a fan-out produces: 3/3 is usually canonical, 1/3 is the
long tail — and the long tail is often the page that actually answers the question. The
second half of the win is context. Providers answer in prose, the model receives urls,
so most of what was paid for is never re-sent, and the `context saved` line is only
printed when the fan-out really did pay for itself.

It reaches search through `ctx.executeTool("web_search", …)`, so it needs no key of its
own: every credential, allowlist and fallback rule comes from `web-search.json`. One
call per provider/query pair runs together, and a dead provider costs only its own
results — it appears as `failed:` in the report instead of failing the tool.

Defaults are 3 providers (Exa, TinyFish, Firecrawl), 3 results each, 8 urls reported;
the tool takes 1–4 queries, so a call costs one search per provider per query. Use it
when a claim needs corroboration, when the topic is contested, or when one index looks
thin. A single lookup stays on plain `web_search` — three paid calls to answer a
question one already answered is waste.

`node tests/test-research-deep.mjs` covers the whole contract offline: url
canonicalisation, the three provider payload shapes, agreement ranking, a failing or
throwing provider, parallel fan-out, and the empty-query rejection.

## Extensions

**`custom-banner.ts`** — replaces the default TUI header with a gradient
TINHTUTE banner. Centers and truncates using terminal display widths, with a
compact fallback on narrow terminals. Adds `/custom-header` and `/builtin-header`
to switch between headers at runtime.

**`custom-footer.ts`** — replaces the TUI footer with the same statusline Claude
Code renders, driven by Pi's own session data:

```text
👾 Opus 5.5 · high · ☂  ━━━───── 42% · ϟ 2.4k tpm · ★ 85% ◷ 5m · ⌥ main
```

Segment order, thresholds, spacing, and glyphs come from `~/.claude/statusline.sh`, so the
two lines stay interchangeable. Colours do not: each segment asks
`extensions/tui-palette/palette.ts` for a pi theme token, so `/theme` repaints the footer
and it can never disagree with the working indicator, the banner's neighbours, or the
confirm dialog. Until 2026-11-19 the footer hardcoded nine 256-colour escapes to match the
script byte for byte; that rule is gone (see `docs/plans/done/` for the parity-era notes
and `.monows/plans/completed/tui-palette-contract.md` for the replacement).

- `👾 model` in the theme's `accent`, then `effort` in `muted`. The effort segment is dropped
  when Pi reports no thinking level or `off`, exactly as the script drops an
  absent `.effort.level`.
- Context is one monochromatic segment: a weather icon (`☀` <25, `☁` <50, `☂` <75,
  `☇` <90, `↯` 90+) plus an eight-cell bar and the percentage. Fill is
  `floor(percent) * 8 / 100` cells, so it sits one cell lower than rounding would
  put it near a boundary. Colour is `dim` below 50%, `warning` from 50%, `error` from 75%.
  An unknown percentage renders as `0%`, matching the script's `// 0` default.
- `ϟ N tpm` is **output tokens over summed API duration** — `Σ output_tokens /
  Σ durationMs` across assistant messages on the active branch, deduplicated by
  response id. Auxiliary usage entries (cache warming) are excluded. It is hidden
  when either side is zero. Formatting follows Claude: `999`, `1.0k`, `10k`.
- `★ N%` is the latest assistant's `cacheRead / (input + cacheRead + cacheWrite)`,
  floored to a whole percent: `success` from 90%, `warning` from 70%, `error` below.
- `◷ Nm` counts down from that response's timestamp plus the model's declared
  `promptCache` lifetime (`long` when the response wrote 1h-safe tokens). `❄ cold`
  replaces it when the lifetime has passed or the model declares none.
- `✗N cause` counts responses whose cached prefix lost more than half its tokens.
  The label follows the script: `idle` (TTL expiry, yellow), `tools`, `sys`,
  `server`, else the raw cause. A miss older than ten minutes loses its label and
  turns dim. A prefix rebuild announced by compaction or a branch summary is not a
  miss.
- `⌥ branch` in the theme's `accent`, omitted outside a Git repository.

The cache fields are a heuristic, not Claude Code's ledger: Pi exposes no
prompt-cache accounting, so the extension reconstructs misses from the transcript
and takes the TTL from `promptCache` in `models.json` — which no model currently
declares, so `❄ cold` is what you will normally see. The footer re-renders every
30 seconds (matching Claude Code's `refreshInterval`) and on model, thinking, and
branch changes; the timer is cleared on shutdown. Every line is truncated to the
terminal width. Adds `/custom-footer` and `/builtin-footer` to switch between this
and Pi's own footer, which restores the cwd, usage/cost totals, and other
extension statuses.

**`dollar-skill.ts`** — types `$skill-name` and rewrites it to
`/skill:skill-name` on submit, plus `$`-triggered autocomplete over installed
skills. Also supports multi-skill pipeline chains such as `$think -> $work`
or `$think ➔ $work`, combining stages sequentially into a single pipeline prompt.

**`subq-provider/`** — registers SubQ (Subquadratic) as a provider and discovers its
chat models from `GET https://api.subq.ai/v1/models` at startup, so a new
`subq-savant-*` release shows up in `/model` without editing a file. Only the IDs are
discovered: the listing carries no context window and no price, so a metadata table
supplies 4M tokens, a 65.5K output limit, and $0.10 in / $0.50 out / $0.01 cached input.
A `-latest` alias resolves to the measured release it points at (`ALIASES`), so it keeps
Savant's reasoning and limits instead of falling back to the unmeasured profile.
The `subq-snap-*` decision models are filtered out — they answer on `/v1/systemone` with
typed `noul`/`choice`/`score` results, not as a chat model.

The provider runs on Chat Completions, not the Responses API. pi is a stateless client,
so the Responses API's server-side history is unused; it also drops image parts without
an error, reports `cached_tokens: 0` on every turn (pi would overstate cost by treating
every input token as uncached), and calls a `max_output_tokens`-truncated answer
`status: "completed"` — pi reads `finish_reason: "length"` to detect that. Savant fixes
`temperature` at 1 and rejects `reasoning_effort: "none"`, so the models declare no
`samplingParams` and `thinkingLevelMap` sends `low` for `off`. Needs `SUBQ_API_KEY`; with
no resolvable credential pi keeps the extension loaded but hides the provider from
`/model`.

These extensions are plain TypeScript, loaded directly from
`~/.pi/agent/extensions/`; the header and footer activate automatically in TUI mode.
Tool rendering, skill chips, and summary cards are back to Pi's stock presentation — the
custom versions were removed on 2026-10-21 and survive only in git history. The tool
renderers stay stock from this repository's side: `pi-pigment` decorates
the same eight built-in renderers through `registerToolRenderer`, so it was reverted on
2026-10-22. The one rendering package this setup carries instead is
`@heyhuynhgiabuu/pi-pretty` (see below), which owns neither the header nor the footer.

Code fences are Pi's renderer with one setting changed: `markdown.codeBlockIndent` is `""`,
so blocks print flush-left instead of carrying the default two-space indent
(`settings-manager.js` reads it with `??`, so an empty string is honoured rather than
treated as unset).

Editor cursor: `showHardwareCursor` is `true`, so Pi positions the terminal's own cursor
(which also keeps IME composition anchored) instead of hiding it and painting a
reverse-video block. The shape therefore comes from the terminal — Ghostty runs
`cursor-style = bar`, so the cursor is a vertical line. Change the shape in the terminal,
or toggle the setting from `/settings`.

Disable any file through `pi config` (or delete it) and `/reload` to change
the look.

### Run the tests

From the repository root:

```bash
node tests/run-all.mjs          # every test file, one summary
node tests/test-rewind.mjs      # or run one
```

`tests/lib/pi-modules.mjs` finds Pi's runtime modules on its own, in both layouts:
the installer (`~/.pi/agent/install/releases/<version>/node_modules`) and a global
package install (Homebrew, mise, nvm, `npm -g`), where `pi-tui` and `jiti` sit in
`pi-coding-agent`'s nested `node_modules` rather than beside it. Set
`PI_NODE_MODULES=/path/to/node_modules` to override the search. Tests cover light/dark themes, context
and cache thresholds, hidden unknown cache usage, session TPM and formatting,
narrow terminals, emoji/Unicode, live updates, commands, and subscription cleanup.
After installing, run `/reload` in Pi to check both components visually.

## Packages

`config/settings.json` lists the packages this setup keeps. Seven were measured
against 158 sessions of real tool usage; `@heyhuynhgiabuu/pi-pretty` was added by
choice on 2026-10-22:

| Package | Why it stays |
| :--- | :--- |
| `pi-web-access` | `web_search`, `fetch_content`, `source_check` |
| `@tintinweb/pi-tasks` | `Task*` tools, task widget, `/tasks`; replaced `@juicesharp/rpiv-todo` on 2026-11-18 — `todo` measured 738 calls |
| `@juicesharp/rpiv-ask-user-question` | `ask_user_question` (36 calls) |
| `pi-subagents@0.90.0` | `subagent`, `bg_wait`, FleetView |
| `@narumitw/pi-goal` | `goal_*` tools and `/goal` |
| `@heyhuynhgiabuu/pi-pretty` | message and tool rendering (see below); re-registers `read`/`bash`/`find`/`grep`, owns no header or footer |

`pi-tasks` runs standalone here: `TaskExecute` and auto-cascade speak
`@tintinweb/pi-subagents`' RPC (`subagents:rpc:ping` / `:spawn` / `:consume`), while
the `pi-subagents@0.90.0` above answers on `subagents:rpc:v1:*`. Until
[tintinweb/pi-tasks#50](https://github.com/tintinweb/pi-tasks/issues/50) lands an
adapter, those two tools report that no subagent backend is present. Task storage
is set to `session-global` in `~/.pi/agent/tasks-config.json`, so task files live
under the agent dir instead of a `.pi/tasks/` in every repository.

Dropped, and why they should not come back without a measurement:

- **`pi-antigravity` + `extensions/account-pool/`** — removed together on 2026-11-25.
  The provider was the Antigravity models plus `google_search` / `generate_image`; the
  pool extension existed only to hold per-model cooldowns across requests, because the
  provider's own rotation worked inside a single request. Once the default moved to the
  mistral subscription plugin, the provider was gone and the extension had nothing left
  to steer: 622 lines plus a 331-line test for an `auth.json` entry nobody rewrote. What
  the removal costs is `google_search` and `generate_image`; `web_search`,
  `fetch_content`, and `source_check` from `pi-web-access` cover the search side.
- **`pi-browser-use` + `pi-mcp-adapter`** — 34 of 71 tools in every request for 23
  lifetime calls; the adapter existed to bridge that plugin's `plugin.json`.
- **`@latentminds/pi-quotas`, `pi-context-view`, `pi-session-recap`, `pi-simplify`,
  `pi-cache-optimizer`, `pi-diff-review`** — commands and UI only, zero measured use;
  quota and context state already show in the footer.
- **`pi-lsp-extension` + `context-mode`** — dropped on 2026-10-23, briefly replaced by `pi-lens`.
  `pi-lens` carried the LSP diagnostics `pi-lsp-extension` had plus symbol search and ast-grep,
  without a second client pool; `context-mode`'s output sandboxing overlapped `/rewind`
  while adding nine `ctx_*` tools to every request.
- **`pi-lens`** — dropped again on 2026-10-26. It was adopted on 2026-10-23 only because it
  replaced two other packages, not because its tools were used: five of its eight tools were
  always in the schema, the other three needed `pi_lens_activate_tools` first, and the LSP
  servers were installed separately anyway. `grep` + `read` + the shell do the same job for
  this workflow. Its Java LSP scripts (`~/.pi/agent/scripts/install-java-lsp.sh`, `jdtls`,
  `google-java-format`) are now dead weight and safe to delete.
- **`pi-memory` (+ `qmd`)** — dropped on 2026-10-26. Under the default
  `PI_MEMORY_SNAPSHOT=stable` it never called qmd per turn: `MEMORY.md`, today's daily log and
  the scratchpad were read straight into the prompt, so the six `memory_*` tools were schema
  cost for a store that only changed when written to explicitly. Search only ran when asked
  for, and then cost 9-57 s and 1.7 GB because qmd loads three GGUF models per invocation
  (embedding 318 MB, HyDE expansion 1.2 GB, reranker 610 MB). The notes themselves stay
  readable as plain markdown; `read` + `grep` cover the same job. Tuning the HyDE model down
  was tried and reverted — `Qwen3-0.6B` cannot emit HyDE text at all, so semantic search
  silently degraded to one vector query and missed unaccented Vietnamese queries entirely.

One trial was retired the other way: `context-mode` rewrote tool output and context, which
`/rewind` already covered, so it went in favour of `pi-lens` for code intelligence. When
`pi-lens` itself left, nothing replaced it — plain tools cover the gap.

Restart Pi or run `/reload` after changing the package selection.

### Peer dependencies (`typebox`)

`@juicesharp/rpiv-ask-user-question` imports `typebox` but only declares it as a
**peer** dependency. npm does not install peers transitively, and pi's package
manager does not either, so the extension dies at load with
`Cannot find module 'typebox'` — and the failure is invisible: `ask_user_question`
simply is not in the tool list, with no error in the TUI.

`setup/install.sh` installs it into pi's own tree (`~/.pi/agent/npm`), because that
is the `node_modules` the extension resolves from. It pins the version pi itself
bundles (read from `pi-coding-agent/node_modules/typebox`) rather than taking
npm's latest: two TypeBox copies in one process mean the registered parameter
schema is not the one pi validates against, and the tool registers but never
reaches the model's tool list.

Note that `ask_user_question` is deliberately stripped in non-interactive runs
(`pi --print`, RPC without a UI). The extension reconciles the active set against
`ctx.hasUI` on every turn, so its absence there is expected, not a break.

### Message and tool rendering (pi-pretty)

`@heyhuynhgiabuu/pi-pretty` styles what the TUI prints: a syntax-highlighted `read` preview,
a coloured `bash` exit summary, grouped `find`/`grep` results, and the
boxed prompt editor with a `❯` marker on user messages. It hooks internal surfaces — patches to Pi's
`AssistantMessageComponent` / `ToolExecutionComponent` / chat `Container` — and every patch
installs inside `session_start` behind `ctx.mode === "tui"`, so `pi -p`, RPC and `--export`
are unaffected.

Config lives in `~/.pi/agent/pi-pretty.json` (`PRETTY_*` environment variables win over it).
This repo ships it as `config/pi-pretty.json`; `install.sh` installs it when absent and
otherwise prints a diff — the live file is the one a person tunes:

```json
{
  "theme": "catppuccin-mocha",
  "workingIndicator": {
    "enabled": true, "text": ["Working…"], "mode": "shimmer",
    "low": "dim", "stops": "theme", "bold": true,
    "intervalMs": 33
  },
  "thinkingIndicator": { "enabled": true, "intervalMs": 33 },
  "prompt": { "border": "accent" }
}
```

Everything except `background.*` is read once at startup, so a config change needs a Pi
**restart**, not just `/reload`. The file used to carry `toolStyle: "claudecode"`; that
style and its key are gone, so the template no longer ships it.

`prompt.border` colours the prompt box's square frame (`┌ ┐ └ ┘` with `│` rails, `❯` flush
against the left rail). Absent, the key falls back to `"border"`, Pi's own border token — the colour its reload box and
dialogs use. The shipped template names `"accent"` instead, so the box matches the accent the
footer and reply pills are painted with; the host used to hand the editor `borderMuted`, which
reads as a fixed grey on themes whose muted border is near-neutral. A `#rrggbb` bypasses the
theme, and anything unrecognised falls back to `"border"`. The key is read at startup like the
others, so changing it needs a restart.

At `thinkingLevel: "max"` the box — frame and `❯` icon — sweeps the banner's five stops
(`#22d3ee` → `#60a5fa` → `#a78bfa` → `#f472b6` → `#fb923c`) instead of taking the level's flat
red, interpolated across the box width. The list is mirrored in
`extensions/pi-pretty/src/indicator/theme-stops.ts` because an extension cannot import another
extension's entry module, and `tests/test-palette-theme.mjs` fails if the two drift. Every
other level keeps `prompt.border`.

Outside that, the frame does **not** follow Pi's `editor.borderColor`. Pi reassigns that field at startup and
on every theme change to the current thinking level's colour, so honouring it would mean the
key never applies while thinking is on — the `❯` icon is what carries the thinking level
(it always has). With no palette from the extension the inherited colour is used.
`extensions/pi-pretty/test/prompt-editor.test.ts` pins the token lookup, the thinking-level
assignment and the fallback.

`icons` and `PRETTY_ICONS` went with the `ls` renderer: pi-pretty draws no tree view any
more, so there is no icon table left to switch off and the extension needs no Nerd Font.
`theme` drives the `read` preview's syntax highlighting and must name a **bundled Shiki**
theme: the renderer validates the name and falls back to `github-dark`, with a one-time
warning, on anything else. It shipped unset for a while, and because `settings.json`'s
`theme: "system"` is not a Shiki name, every read rendered in GitHub's palette under a
violet terminal. The template now names `catppuccin-mocha` — of Shiki's 65 bundled themes,
the one whose mauve sits closest to the generated `system` accent — and
`tests/test-palette-theme.mjs` fails when the key is missing or names something Shiki does
not ship. Diffs are **not** covered: that needs the
companion `@heyhuynhgiabuu/pi-diff`. It owns neither the header nor the footer, so
`custom-banner.ts` and `custom-footer.ts` keep their jobs, and its editor extends Pi's
`CustomEditor`, which keeps `dollar-skill.ts`'s `$skill` autocomplete.

Remove it with `pi remove npm:@heyhuynhgiabuu/pi-pretty` and drop the template entry.

For extension work, the most complete distillation going is `.claude/skills/pi-plugin-dev` in
[`fredcamaral/drawers`](https://github.com/fredcamaral/drawers) — extension API, event
contract, UI surfaces, traps, testing and publishing, with references distilled from a pinned
pi snapshot. That repository carries **no licence**, so it is a reading reference and not an
installed skill; Pi's own `docs/extensions.md` and `docs/tui.md` stay the source of truth, and
the installed pi version wins over any citation.

### Reply style and pills (pi-emphasis)

`git:github.com/johnlindquist/pi-emphasis` is one of the two git dependencies this repo does
not vendor. It stays a git package — the owner's call on 2026-11-19 — pinned to commit
`f884b73` so an upstream push cannot change how replies look mid-week; a test fails if any
`git:` package loses its commit or tag, which is also why the mistral plugin above carries a
commit rather than its `v1.1.1` tag. It draws `[[Done]]` / `[[Failed]]` pills, an icon
per lead label, bold anchors, `→` arrows and `├──` tree lines, and it supplies the contract
that used to live in a global `AGENTS.md`: label every reply, name states with a fixed pill
vocabulary, and give every red or yellow pill the action it needs.

`~/.pi/agent/AGENTS.md` was emptied when that contract moved into the extension, so the
file is 0 bytes on this machine. Nothing in this repo installs an `AGENTS.md`, and
`tests/test-package-selection.mjs` keeps it that way: two homes for one contract is how the
file ends up contradicting the renderer.

Both the footer and the confirm dialog paint through `extensions/tui-palette/palette.ts`,
which is a library rather than an extension — its `index.ts` registers nothing and exists
only so `install.sh`'s directory loop ships it. The banner is deliberately outside that
palette: its rainbow is a signature, and `tests/test-palette-theme.mjs` pins every one of
its five colours.

### Parallel subagents and goals

- `npm:pi-subagents@0.90.0`: parallel/background delegation and FleetView.
  Use `/subagents-fleet` to inspect runs. Keep only one subagent implementation
  enabled. The pin moved from 0.81.0 on 2026-12-03 — none of the releases between
  them carries a `Breaking:` entry, so the tool surface this setup calls is
  unchanged; what arrived is workflow and run bookkeeping (a `label` per run,
  `globalConcurrencyLimit` on a named `parallel`, finished workflows pruned from
  disk instead of growing `async-subagent-runs`, Herdr `machine: "local"`).
- `npm:@narumitw/pi-goal`: the selected standalone goal package, replacing the
  previous filtered `agent-stuff` goal extension.

Restart Pi or run `/reload` after changing the package selection. Provider-backed
delegation needs a separate end-to-end check; configuration sync does not prove it.

## Pi release fixes that matter here

This setup carries no patches: the machine runs the stock release, no file under
`~/.pi/agent/install/<version>/node_modules/` is edited after install (every `dist/**`
mtime equals the install time), and there is no `*.patch` / `*.orig` / apply-after-update
step anywhere. So when a release fixes something this setup used to trip over, there is
nothing local to remove — only a note to keep.

Pi 1.4.0 (2026-10-21) fixed these, ordered by how much they hurt here:

| Fix | Issue | Why it lands here |
| :--- | :--- | :--- |
| Compaction and branch summaries use the model's output limit | [#9512](https://github.com/earendil-works/pi/issues/9512), [#9075](https://github.com/earendil-works/pi/issues/9075) | `generateSummary()` and `generateSummaryWithUsage()` ignore `reserveTokens` now, so long reasoning no longer fails with "generation hit the token cap". `/rewind` pushes context to the edge, so compaction runs often. |
| Extension tools stay active after resume and `/tree` | [#11062](https://github.com/earendil-works/pi/issues/11062), [#11075](https://github.com/earendil-works/pi/issues/11075) | `rewind` registers a command and hooks; tools from an extension installed mid-session used to come back inactive. |
| Concurrent extension dialogs no longer hang | [#11166](https://github.com/earendil-works/pi/issues/11166), [#9909](https://github.com/earendil-works/pi/issues/9909) | A second `select`/`confirm`/`input`/`editor` used to replace the first and never settle its promise. Twenty-one extension entries is enough surface for that to bite. |
| Extension imports of `@earendil-works/pi-ai/models` resolve | [#11156](https://github.com/earendil-works/pi/issues/11156) | The subpath is aliased by the extension loader, so `clampThinkingLevel` and friends load instead of failing the whole extension. |
| Sessions survive a response cut off at the output limit | [#11227](https://github.com/earendil-works/pi/issues/11227) | The truncated tool call is dropped together with its results, instead of leaving an orphan that made every later request fail validation. |
| Terminal modes are torn down on abnormal exit | [#11170](https://github.com/earendil-works/pi/issues/11170) | No more mouse-tracking, focus-reporting, Kitty-keyboard, or alternate-screen escape sequences flooding the shell prompt. |
| Suspending Pi no longer suspends the clipboard helper | [#11179](https://github.com/earendil-works/pi/issues/11179) | Ctrl+Z with `wl-copy`/`xclip`/`xsel` running used to hang paste in the shell. |
| `grep` ignores `RIPGREP_CONFIG_PATH` | [#11203](https://github.com/earendil-works/pi/issues/11203), [#11230](https://github.com/earendil-works/pi/pull/11230) | The tool runs `rg --no-config`, so a `--fixed-strings` in an rc file cannot silently turn a regex search into a literal one. |
| `mcp.json` with a UTF-8 BOM parses | [#11191](https://github.com/earendil-works/pi/issues/11191) | A BOM used to skip every server in the file, and made `pi mcp add`/`remove` fail. |

One change here is behavioural rather than a fix: `before_provider_headers` handlers no
longer see the OpenRouter, NVIDIA NIM, and OpenCode attribution headers, because they now
come from pi-ai's client identity. No extension in this repo reads them.

## Layout

```
pi-setup/
├── config/
│   ├── models.json
│   ├── pi-pretty.json
│   ├── settings.json
│   └── web-search.example.json
├── extensions/
│   ├── confirm-guard/         # dim-rail permission dialog
│   ├── custom-banner.ts
│   ├── custom-footer.ts
│   ├── dollar-skill.ts
│   ├── pi-pretty/             # vendored renderer fork
│   ├── research-deep/         # research_deep tool
│   ├── rewind/                # /rewind
│   ├── subq-provider/         # SubQ provider + model discovery
│   └── tui-palette/           # theme tokens, shared; registers nothing
├── apps/
│   └── pi-durable-cf/         # Pi Durable in a Durable Object, SubQ models
├── scripts/
│   ├── get-secret.sh
│   └── test-custom-footer.mjs
├── setup/
│   └── install.sh
└── tests/
    ├── lib/pi-modules.mjs      # locates Pi's runtime modules
    ├── run-all.mjs
    ├── test-confirm-guard.mjs
    ├── test-custom-footer.mjs
    ├── test-get-secret.mjs
    ├── test-git-hooks.mjs
    ├── test-package-selection.mjs
    ├── test-palette-theme.mjs
    ├── test-peer-deps.mjs
    ├── test-research-deep.mjs
    ├── test-rewind.mjs
    ├── test-skill-health.mjs
    └── test-web-search-config.mjs
```

## Manual steps after install

1. Write your keys to `~/.env` and `chmod 600 ~/.env`.
2. Restart Pi so it picks up the new settings.
3. Authenticate the model providers you use (`/login`, or the provider's own flow).
4. For an existing config, merge the TinyFish/Firecrawl route above and run
   `/reload`. Adjust the search allowlist and route if you use other providers.
5. Optional: add `SUBQ_API_KEY` to `~/.env` to enable the SubQ provider; use
   `subq-savant-1.4` (or `-latest`) from `/model`.

## Not in this repo

Skills live in a separate tree (`~/.agents/skills`, symlinked into
`~/.pi/agent/skills`) and are mostly third-party installs. Neither is versioned
here. Sessions, caches, the browser profile, `auth.json`, and `models-store.json`
are machine-local state and are gitignored. Orca manages
its generated `orca-*` extensions separately; they are not copied into this repo.

## Skill warnings

`[Skill warnings]` is the one startup block `quietStartup: true` does not silence. The
setting hides the `[Extensions]`/`[Skills]`/`[Prompts]` listing; diagnostics are painted by a
separate container that is passed `showDiagnosticsWhenQuiet: true` at both the startup and
the `/reload` call sites. So the block is silenced by having nothing to report, not by
configuration — and no local switch or `ctx.ui.setHeader` reaches it, because that container
is private to `InteractiveMode`.

On 2026-11-19 it cost 19 lines on every start and every `/reload`, all of it duplication
rather than broken skills:

- **18 name collisions** from `~/.agents/skills/synced/<uuid>_<uuid>/` carrying nine skills
twice — `docs`, `docx`, `google-workspace`, `import-memory`, `morning`, `pdf`, `pptx`,
`skill-creator`, `xlsx`.
- **1 conflict** on `tldraw-offline`, present in both `~/.pi/agent/skills/` and
`~/.agents/skills/`.

Both duplicate trees were removed the same day, and the machine now loads 39 skills with 0
diagnostics. The synced buckets come from an external sync, so they can come back:
`node tests/test-skill-health.mjs` calls the same `loadSkills` Pi calls at startup and fails
the moment it reports anything, naming the colliding pairs and printing the `rm -rf` that
clears them. It runs as part of `node tests/run-all.mjs`, so a reappearing sync bucket fails
the gate instead of costing 19 lines a start.

Pi itself would still be quieter if startup diagnostics followed `quietStartup`, or collapsed
into one summary line that `/resources` expands. That is an upstream change; this setup runs
the stock release (see “Pi release fixes that matter here”), so the guard plus the cleanup is
the local answer.

## Uninstall

Remove what was installed:

```bash
rm -rf ~/.pi/agent/extensions/pi-pretty
rm ~/.pi/agent/extensions/custom-banner.ts
rm ~/.pi/agent/extensions/custom-footer.ts
rm ~/.pi/agent/extensions/dollar-skill.ts
rm -r ~/.pi/agent/extensions/subq-provider
rm -r ~/.pi/agent/extensions/confirm-guard
rm -rf ~/.pi/agent/extensions/research-deep
rm -rf ~/.pi/agent/extensions/rewind
rm -rf ~/.pi/agent/extensions/tui-palette
rm ~/.pi/agent/scripts/get-secret.sh
```

The list names only what this repository currently installs. Earlier entries
(`code-block.ts`, `compact-tools.ts`, `skill-highlight-editor.ts`,
`skill-invoke-chip.ts`, `skill-transcript-badge.ts`,
`transcript-summary-cards.ts`) were removed on 2026-10-21 in `a6ac4c0` —
"return tool, code, skill and summary UI to stock" — so they no longer exist to
delete.

Then restore any `*.backup.<timestamp>` file you want back.

---

from therealTINHTUTE with love

## Confirming destructive commands

The agent runs `bash` freely, and some commands have no local undo — `git push`
publishes to a remote. `extensions/confirm-guard/` gates them: when a bash
command matches a pattern, Pi asks before it runs.

```
│  Bash command
│
│  This command matches a confirm-guard pattern.
│
│  git push origin main
│
│  cwd: ~/Lab/pi-setup
│
│  Do you want to proceed?
│
│  > 1. Yes                            run it this once
│    2. No                                do not run it
│
│  enter to confirm · esc to cancel · ↑↓ to choose
```

The shape is copied from a real Claude Code permission prompt, measured rather
than guessed (OCR plus pixel sampling of a screenshot): a continuous dim rail
instead of a box, an emphasis-coloured title, muted metadata, the command as
plain bright text, and the selection in the emphasis colour. Five registers, no
frames, no background fills — the command has to be the most legible thing in the
dialog, because it is the thing you are agreeing to. The dialog takes the editor
slot and fills it: rail, two-column gutter, then the text, so it looks the same
on an 80-column terminal as on a 200-column one.

Colours are theme tokens, so `/theme` repaints the dialog: the rail and the hints are
`dim`, metadata is `muted`, the command is `text`, and the emphasis register — title,
`>` pointer, selected option — is the theme's `accent`, the colour you read as the
theme's primary colour. One exception: a theme whose accent is *darker* than its own
`dim` would render the selection as if disabled. The bundled `cyan` theme is exactly
that case (`#4d788e` accent against a `#7e888e` rail), so there `border` carries the
emphasis instead. Everything sampled from Claude Code's prompt originally: `border`
on the generated system theme is a blue-cyan `#56a2c7`, which is the wrong colour
family next to a violet prompt.

**Position matters as much as the shape.** The dialog is not an overlay: an
overlay floats in the middle of the screen, covering the conversation and
detached from it. It is pushed into the editor slot instead, so it appears
directly below the last message and directly above the footer — the same place
Claude Code puts its permission prompt. Declining or accepting removes it and
restores the input line where it was.

The colours come from theme tokens, not hardcoded hex, but the *token* is chosen
by role: the emphasis token must be brighter than the rail. In some themes
`accent` is darker than `dim` (the bundled `cyan` theme is one), which made the
selected option render dimmer than the hint text under it — the opposite of what
a selection should look like. The suite therefore renders against every theme in
`~/.pi/agent/themes` and asserts the luminance ordering, not just that the colours
differ.

Enter accepts (Yes is preselected), Escape cancels. Declining does not fail
silently: the tool is blocked and the model receives the reason, so it asks you
instead of retrying.

Patterns live in `~/.pi/agent/confirm-guard.json`; the file is optional and
defaults to `["git push"]` when absent:

```json
{ "patterns": ["git push", "rm -rf", "git reset --hard"] }
```

`/confirm-guard status` shows the active list and where it came from;
`/confirm-guard reload` re-reads it without restarting Pi. The path honours
`PI_CODING_AGENT_DIR`, the same variable `setup/install.sh` uses.

**Turning the dialog off at launch.** An orchestrator that runs Pi unattended in a
TUI pane, and already gates these commands itself, can turn the dialog off for that
one Pi process with `--confirm-guard-allow` — `all`, or a comma-separated list of
configured patterns that pass without asking (others still prompt):

```sh
pi --confirm-guard-allow "git push"
```

Launchers that cannot add arguments can set `PI_CONFIRM_GUARD_ALLOW` with the same
value; the flag wins when both are set. Without either, nothing changes. There is
no tool, file or slash command that turns it on mid-session, and `/confirm-guard
status` shows whether the bypass is active and for which patterns. Two caveats: Pi
rejects the flag as an unknown option when this extension is not loaded, so pass it
only where the extension is installed (the variable is harmless everywhere); and
the variable is inherited by every child process, including a `pi` the agent starts
from `bash`, while the flag is not.

Three deliberate limits:

- **Literal, case-sensitive substring matching.** No regex, no shell. `git p.sh`
  does not match `git push`, and `GIT PUSH` does not either. Whitespace runs are
  collapsed first, so `git  push` and `git\tpush` cannot slip past. Because it is
  a plain substring, chained commands are covered (`echo hi && git push` matches)
  and so is the rare false positive (`echo "git push is fine"` also matches).
  Erring toward one extra prompt was the deliberate choice; a shell parser would
  be the alternative and is a much larger surface. `git -C /repo push` is the known
  gap — no substring can see it, so add `"push"` or `"git -C"` if you use it.
- **TUI only.** Under `pi -p`, `--mode rpc`, `--mode json` nothing is asked: there
  is no one at the keyboard, and a prompt that waits forever is worse than running
  the command. The guard protects you at the terminal, not automation.
- **A broken config never disables the guard.** Invalid JSON, a wrong shape, an
  empty list, or an unreadable file all fall back to the default patterns and
  report the problem; emptying the file cannot silently turn confirmation off.
- **The dialog is inert.** Commands are agent-authored, so control bytes and
  newlines are stripped and long commands truncated before display — otherwise a
  crafted command could repaint the prompt and show you something other than what
  runs.

## Working and thinking indicators

`pi-pretty` owns both rows, so this repo does not fight it with an extension. An earlier
`gradient-working.ts` called `ctx.ui.setWorkingIndicator({ frames })` with glyph-only
frames; that displaced pi-pretty's frames, and because pi-pretty puts the **label inside
its frames** (pi's own message is blank in that mode), the row lost the words `Working…`
and kept only the icon.

Colours now come from `~/.pi/agent/pi-pretty.json` — the same file `install.sh` seeds from
`config/pi-pretty.json`:

```json
{
  "workingIndicator": {
    "enabled": true, "text": ["Working…"], "mode": "shimmer",
    "low": "dim",
    "stops": "theme",
    "bold": true, "intervalMs": 33
  },
  "thinkingIndicator": { "enabled": true, "intervalMs": 33 }
}
```

Five stops, not three tiers. pi-pretty quantises a cell into `low`/`mid`/`high` by default, which
makes a wide band read as three flat blocks with visible steps where the tiers meet. With `stops`
the same intensity curve is interpolated per cell, so neighbours differ by a few RGB units.

`stops: "theme"` means those five stops are the theme's own accent, stepped in lightness with the
accent in the middle:

```text
mix(accent,black,.42) → mix(accent,black,.20) → accent → mix(accent,white,.22) → mix(accent,white,.45)
```

On the generated `system` theme (accent `#a393d6`) that reads `#5f557c → #8276ab → #a393d6 → #b7abdf
→ #ccc4e8`, and `/theme` repaints the working row, the loader labels, and the hidden-thinking row
with no config edit. It used to be a fixed rainbow, which painted the same five colours under every
theme — including the cyan one, which is why the band looked cyan beside a violet prompt.

`low` is the resting colour, and it is the other half of that fix. The band is off the text for 12
of 28 frames, so painting the whole range all the time would leave most cells bright and lose the
contrast against the prompt border — those resting cells and the `⠋` glyph take `low`, and
`low: "dim"` makes them a theme token too. It used to be the literal `#4d788e`, the `cyan` value of
the bundled cyan theme. That is also why `mid`/`high` are absent from the config: the gradient
painter never reads them (`src/indicator/frames.ts`), and leaving them in implies they still do
something. `stops` is what makes the band follow the theme instead of three flat tiers.

The ASCII banner is the exception: `extensions/custom-banner.ts` keeps its own fixed rainbow
(`#22d3ee → #60a5fa → #a78bfa → #f472b6 → #fb923c`, cyan through orange). It is a signature rather
than a status surface, so it does not follow the theme.

A 256-colour terminal reports an indexed accent with no RGB channels; the ramp then falls back to
the theme's `text` token, and if that is indexed too the row falls back to the three tiers rather
than inventing a colour. An explicit `#rrggbb` list still works and pins the band whatever the
theme is.

Drop `stops` (or set `[]`) to go back to the three tiers; `mid`/`high` only matter on that path.

The same band paints every `Loader` label, not just `Working…`: `Compacting context…`,
`Auto-compacting…`, `Summarizing branch…`, the retry countdown, the chat's bash
`Running…` row, `BorderedLoader` dialogs, and extension loaders built on `Loader` such
as pi-tui-kit's `TaskLoader`. They arrive through two seams — `setMessage` for later
updates, the `Loader` constructor for the label a component is created with — and
`src/indicator/gradient.ts` hooks both. They all compose the loader as a child and render
it, so moving the text into frames never drops it. Each keeps its spinner glyph, which is
why a row does not shift when the host swaps one status for another.
