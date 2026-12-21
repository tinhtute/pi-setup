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
| `extensions/confirm-guard/` | `~/.pi/agent/extensions/confirm-guard/` | Multi-file extension: asks before destructive bash commands (see [docs/confirm-guard.md](docs/confirm-guard.md)) |
| `extensions/tui-palette/` | `~/.pi/agent/extensions/tui-palette/` | Multi-file library: theme tokens shared by the footer and the confirm dialog; registers nothing |
| `scripts/get-secret.sh` | `~/.pi/agent/scripts/` | Reads one key: exported variable first, then `~/.env`; mode `700` |
| `config/settings.json` | `~/.pi/agent/settings.json` | Installed only if absent — otherwise diffed |
| `config/models.json` | `~/.pi/agent/models.json` | Provider/model overrides; no literal keys — credentials come from `auth.json` or `!get-secret.sh` |
| `config/pi-pretty.json` | `~/.pi/agent/pi-pretty.json` | Renderer config; same install rule |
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

Children still run with an unrestricted `bash` in the parent environment — use
`worktree: true` for write isolation.

## Machine → repo sync

The shared config mirrors the machine it was last synced from; the current pass is
2026-12-21 (Pi 1.10.0). `config/settings.json` carries the live package selection and
defaults (`install.sh` compares the two with `cmp`, and Pi writes the live file without a
trailing newline), `config/models.json` the provider rows. Dated rationale — dropped
packages, removed extensions, upstream fixes, provider swaps — lives in
[docs/history.md](docs/history.md), not here.

## Providers and credentials

**Default model is `fireworks/auto`** (Nexus Auto) with max thinking, in both the
template and on the machine.

`fireworks` is a built-in provider: `pi-ai` ships the client and the endpoint
(`https://api.fireworks.ai/inference/v1`, OpenAI Chat Completions), so its entry in
`config/models.json` carries no `baseUrl` and no key — only the rows Pi's bundled catalog
lacks (`auto`, the DeepSeek/GLM/MiniMax models and `-ultrafast` routers the machine had
selected) and the attribution headers Nexus wrote.

Its credential is the one key here read from the **macOS keychain** rather than a
literal: `auth.json` holds

```json
"fireworks": {
  "type": "api_key",
  "key": "!security find-generic-password -s FireworksAI -a fireworks-api-key -w"
}
```

Create the key at `nexus.fireworks.ai/settings/api-keys` — a **Nexus** account, not a
Fireworks Platform one — and store it with
`security add-generic-password -U -s FireworksAI -a fireworks-api-key -w 'fw_...'`.
The Nexus CLI (`nexus login`, `nexus pi`) used to mint this key and write these files;
it has been removed from the machine and nothing here needs it.
`extensions/fireworks-nexus/` (the Ultra-fast badge and `/rate`) is machine-local —
`nexus pi on` installs it and it is not versioned here — but it does not depend on the
CLI: it reads Pi's own `fireworks` key and calls `api.fireworks.ai` directly.

`hive` is a custom provider: `config/models.json` declares its endpoint and model list but
**no `apiKey`**. The key lives in `auth.json`, entered once with `/login` — the same place
`opencode-go` keeps its key, and the same reason neither is committed. `models.json` used
to carry `apiKey: "$HIVE_API_KEY"`, which only resolved in the one shell that exported it;
a `!get-secret.sh` command fixed that, and a stored credential replaced it afterwards.

`subq` is a provider extension (`extensions/subq-provider/`): it loads its model list from
`GET https://api.subq.ai/v1/models`, so the `models.json` entry carries identity only —
name, endpoint, api. Run `pi auth login subq --api-key` once (or `/login subq`).

`mistral` is a built-in provider reached through the `pi-oauth-mistral` OAuth plugin in
`packages`. It is no longer the default (that moved to `fireworks/auto` on 2026-12-21)
but the package stays, because signing in still needs it.

Because every credential comes from `auth.json`, a fresh clone needs one `/login` per
provider it wants to use before those models resolve. `pi auth check --provider hive`
reports readiness without printing the key.

### The secrets pattern

Pi reads provider credentials from `process.env`. That breaks the moment you
edit a key while Pi is already running — the process keeps the environment it
was launched with, so you have to restart before a new key is visible.

This setup avoids that. `get-secret.sh` reads a key from `~/.env` on demand.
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

Pi's web-access extension also supports a **command credential source**: a config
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

## Web search and research

`config/web-search.example.json` routes search through **Exa → TinyFish → Firecrawl →
DuckDuckGo**, cheapest-capable first and keyless last. `extensions/research-deep/` adds
the `research_deep` tool: the same queries to every provider at once, ranked by how many
providers returned each url — agreement is the signal, and the model receives urls, not
prose. Routing rules, the credential merge snippet, the remote-extraction fields, and the
fan-out contract are in [docs/web-search.md](docs/web-search.md).

## Extensions

Plain TypeScript, loaded directly from `~/.pi/agent/extensions/`; the header and footer
activate automatically in TUI mode. Disable any file through `pi config` (or delete it)
and `/reload` to change the look.

| Extension | What it does | Commands |
| :--- | :--- | :--- |
| `custom-banner.ts` | Replaces the TUI header with a gradient TINHTUTE banner; centers and truncates by display width, compact fallback on narrow terminals | `/custom-header`, `/builtin-header` |
| `custom-footer.ts` | Replaces the footer with the Claude Code statusline, painted in theme tokens | `/custom-footer`, `/builtin-footer` — details in [docs/custom-footer.md](docs/custom-footer.md) |
| `confirm-guard/` | Asks before destructive bash commands (`git push` by default) | `/confirm-guard status`, `/confirm-guard reload` — [docs/confirm-guard.md](docs/confirm-guard.md) |
| `rewind/` | Trims what the model re-reads on every request without editing the session; tool results older than the last N messages collapse into one-line stubs, user and assistant messages are never touched | `/rewind`, `/rewind keep 12`, `/rewind min 400`, `/rewind status`, `/rewind off` |
| `dollar-skill.ts` | Types `$skill-name` → `/skill:skill-name` on submit, with `$`-autocomplete; supports pipeline chains such as `$think -> $work` | — |
| `subq-provider/` | Registers SubQ as a provider, discovers `subq-savant-*` from `GET /v1/models`; a `-latest` alias borrows the measured entry's metadata; `subq-snap-*` decision models are filtered out | `/model` |
| `research-deep/` | `research_deep` fan-out tool (see [docs/web-search.md](docs/web-search.md)) | — |
| `pi-pretty/` | Vendored renderer fork: read preview, bash summary, prompt box, working/thinking indicators | config in [docs/pi-pretty.md](docs/pi-pretty.md) |

Notes that survive from the deeper write-ups:

- `pi-pretty` is configured by `config/pi-pretty.json`, installed when absent and diffed
  otherwise — the live file is the one a person tunes:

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

  Everything except `background.*` is read once at startup, so a change needs a Pi
  **restart**, not just `/reload`. `extensions/custom-banner.ts` keeps its own fixed
  rainbow (`#22d3ee → #60a5fa → #a78bfa → #f472b6 → #fb923c`) — a signature, not a
  status surface, so it does not follow the theme. The full story (prompt box, five-stop
  gradient, Shiki themes) is in [docs/pi-pretty.md](docs/pi-pretty.md).
- `/rewind` works through Pi's `context` hook, whose returned messages are exactly what
  the provider receives, so **nothing is written to the session file** — `/rewind off` is
  instant and lossless, and a resume restores the armed state from a custom entry. The
  first pass announces how much it saved; after that it stays quiet.
- Two renderer settings matter here: `markdown.codeBlockIndent` is `""` so code fences
  print flush-left (`settings-manager.js` reads it with `??`, so an empty string is
  honoured rather than treated as unset), and `showHardwareCursor` is `true`, so Pi
  positions the terminal's own cursor (which keeps IME composition anchored) instead of
  painting a reverse-video block — the shape comes from the terminal (Ghostty runs
  `cursor-style = bar`). Toggle it from `/settings`.

## Packages

`config/settings.json` lists the packages this setup keeps. Seven were measured
against 158 sessions of real tool usage; `@heyhuynhgiabuu/pi-pretty` was added by
choice:

| Package | Why it stays |
| :--- | :--- |
| `pi-web-access` | `web_search`, `fetch_content`, `source_check` |
| `@tintinweb/pi-tasks` | `Task*` tools, task widget, `/tasks`; replaced `@juicesharp/rpiv-todo` on 2026-11-18 |
| `@juicesharp/rpiv-ask-user-question` | `ask_user_question` |
| `pi-subagents@0.90.0` | `subagent`, `bg_wait`, FleetView |
| `@narumitw/pi-goal` | `goal_*` tools and `/goal` |
| `@heyhuynhgiabuu/pi-pretty` | message and tool rendering (see [docs/pi-pretty.md](docs/pi-pretty.md)); re-registers `read`/`bash`/`find`/`grep`, owns no header or footer |
| `git:github.com/johnlindquist/pi-emphasis@f884b73…` | the reply-style contract: `[[Done]]` pills, label icons, tree lines. Kept as a git package pinned to a commit on the owner's call, so an upstream push cannot change how replies look mid-week |

`pi-tasks` runs standalone here: `TaskExecute` and auto-cascade speak
`@tintinweb/pi-subagents`' RPC (`subagents:rpc:ping` / `:spawn` / `:consume`), while
`pi-subagents@0.90.0` answers on `subagents:rpc:v1:*`. Until
[tintinweb/pi-tasks#50](https://github.com/tintinweb/pi-tasks/issues/50) lands an
adapter, those two tools report that no subagent backend is present. Task storage
is set to `session-global` in `~/.pi/agent/tasks-config.json`, so task files live
under the agent dir instead of a `.pi/tasks/` in every repository.

Provider-backed delegation needs a separate end-to-end check; configuration sync does
not prove it. Restart Pi or run `/reload` after changing the package selection.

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

### Reply style (pi-emphasis) and AGENTS.md

`pi-emphasis` supplies the reply contract that used to live in a global
`AGENTS.md`: label every reply, name states with a fixed pill vocabulary, give
every red or yellow pill the action it needs. `~/.pi/agent/AGENTS.md` was emptied
when that contract moved into the extension, and nothing in this repo installs an
`AGENTS.md` — `tests/test-package-selection.mjs` keeps it that way, because two
homes for one contract is how the file ends up contradicting the renderer.

## Tests

```bash
node tests/run-all.mjs          # every test file, one summary
node tests/test-rewind.mjs      # or run one
```

`tests/lib/pi-modules.mjs` finds Pi's runtime modules on its own, in both layouts:
the installer (`~/.pi/agent/install/releases/<version>/node_modules`) and a global
package install (Homebrew, mise, nvm, `npm -g`), where `pi-tui` and `jiti` sit in
`pi-coding-agent`'s nested `node_modules` rather than beside it. Set
`PI_NODE_MODULES=/path/to/node_modules` to override the search. The suite covers
footer thresholds and themes, the confirm guard, the rewind contract, search
config, subq discovery, package selection, skill health, and the secret helper.
After installing, run `/reload` in Pi to check the visual components.

## Layout

```
pi-setup/
├── config/
│   ├── models.json
│   ├── pi-pretty.json
│   ├── settings.json
│   └── web-search.example.json
├── docs/
│   ├── confirm-guard.md       # dialog design, patterns, bypass
│   ├── custom-footer.md       # segments, cache heuristics
│   ├── history.md             # dated rationale the README no longer carries
│   ├── multi-machine-continuity.md
│   ├── pi-pretty.md           # rendering and indicators
│   ├── pi-durable*.md         # research notes (nothing here is installed)
│   ├── pi-pretty-feature-inventory.md
│   └── web-search.md          # routing, credentials, research_deep
├── extensions/
│   ├── confirm-guard/         # permission dialog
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
└── tests/                     # 12 test files + lib/pi-modules.mjs
```

## Manual steps after install

1. Write your keys to `~/.env` and `chmod 600 ~/.env`.
2. Create the Fireworks Nexus key and put it in the keychain (see
   "Providers and credentials" above).
3. Restart Pi so it picks up the new settings.
4. Authenticate the model providers you use (`/login`, or the provider's own flow).
5. For an existing config, merge the web-search route from
   [docs/web-search.md](docs/web-search.md) and run `/reload`.
6. Optional: add `SUBQ_API_KEY` to `~/.env` to enable the SubQ provider; use
   `subq-savant-1.4` (or `-latest`) from `/model`.

## Not in this repo

Skills live in a separate tree (`~/.agents/skills`, symlinked into
`~/.pi/agent/skills`) and are mostly third-party installs; neither is versioned
here. Sessions, caches, the browser profile, `auth.json`, and `models-store.json`
are machine-local state and are gitignored. App-managed extensions stay
machine-local too: Orca generates the `orca-*` files, herdr owns
`herdr-agent-state.ts`, Superset drops in `superset-hooks.ts`, and
`extensions/fireworks-nexus/` belongs to the (since removed) Nexus CLI.

## Skill warnings

`[Skill warnings]` is the one startup block `quietStartup: true` does not silence
— diagnostics are painted by a container that is passed
`showDiagnosticsWhenQuiet: true`, so the block is silenced by having nothing to
report, not by configuration. The usual cause is a skill tree synced twice; `node
tests/test-skill-health.mjs` calls the same `loadSkills` Pi calls at startup,
fails the gate the moment it reports anything, and prints the `rm -rf` that
clears it.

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

The list names only what this repository currently installs. Then restore any
`*.backup.<timestamp>` file you want back.

---

from therealTINHTUTE with love
