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

![Setup architecture](docs/images/setup.png)

Diagram source: `docs/images/setup.tldraw` (re-export with `docs/images/setup.post.js`, drawn
in the tldraw offline app).

## What gets installed

| From | To | Notes |
| :--- | :--- | :--- |
| `extensions/*.ts` | `~/.pi/agent/extensions/` | Gradient banner, statusline footer, `$skill` autocomplete |
| `extensions/rewind/` | `~/.pi/agent/extensions/rewind/` | Trim old tool results from the model context (`/rewind`) |
| `extensions/research-deep/` | `~/.pi/agent/extensions/research-deep/` | One question to every search provider at once (`research_deep` tool) |
| `extensions/subq-provider/` | `~/.pi/agent/extensions/subq-provider/` | SubQ provider, discovers `subq-savant-*` from `GET /v1/models`; needs `SUBQ_API_KEY` |
| `extensions/confirm-guard/` | `~/.pi/agent/extensions/confirm-guard/` | Asks before destructive bash commands — [docs/confirm-guard.md](docs/confirm-guard.md) |
| `extensions/tui-palette/` | `~/.pi/agent/extensions/tui-palette/` | Theme-token library shared by the footer and the confirm dialog; registers nothing |
| `scripts/get-secret.sh` | `~/.pi/agent/scripts/` | Reads one key: exported variable first, then `~/.env`; mode `700` |
| `config/*.json` | `~/.pi/agent/*.json` | `settings.json`, `models.json`, `pi-pretty.json`, `web-search.example.json`; no literal keys |

`install.sh` is idempotent. It copies a file only when the contents differ, and
backs up anything it overwrites to `<file>.backup.<timestamp>`. A directory under
`extensions/` that contains an `index.ts` is copied as one unit, because that is how
Pi loads a multi-file extension; its backup goes to
`~/.pi/agent/backups/extensions/<name>.<timestamp>/` instead, since Pi would happily
load a `<name>.backup.<timestamp>/` sibling as a second copy of the extension.

Your live `settings.json`, `models.json`, and `web-search.json` are **never
clobbered** on a re-run — the script prints a unified diff and leaves the decision
to you. Pass `--force` to overwrite anyway (a backup is still taken).

## Providers and credentials

**Default model is `fireworks/auto`** (Nexus Auto) with max thinking, in both the
template and on the machine. Providers and where each key lives:

| Provider | Kind | Credential |
| :--- | :--- | :--- |
| `fireworks` (Nexus) | built-in + `models.json` rows | macOS keychain, `auth.json` reads it via `!security find-generic-password …` |
| `hive` | custom, endpoint in `models.json` | `auth.json` via `/login` |
| `subq` | provider extension | `auth.json` via `pi auth login subq --api-key` |
| `mistral` | built-in + `pi-oauth-mistral` OAuth plugin | `auth.json` (no longer the default; kept for sign-in) |
| search keys (Exa, TinyFish, Firecrawl) | `web-search.json` | `~/.env` through `get-secret.sh` |

`fireworks` carries no `baseUrl` and no key in `models.json` — the client and the
endpoint ship with `pi-ai`; the entry only adds the rows Pi's catalog lacks
(`auto`, the `-ultrafast` routers) and the attribution headers Nexus wrote. Create
the key at `nexus.fireworks.ai/settings/api-keys` (a **Nexus** account), store it
with `security add-generic-password -U -s FireworksAI -a fireworks-api-key -w 'fw_...'`.
The Nexus CLI used to do all of that; it has been removed, and
`extensions/fireworks-nexus/` keeps working without it. The full story — the
secrets pattern, the `!command` form, `/login` per provider — is in
[docs/providers.md](docs/providers.md).

![Credential flow](docs/images/credentials.png)

Diagram source: `docs/images/credentials.tldraw` (re-export with
`docs/images/credentials.post.js`).

## Extensions

Plain TypeScript, loaded directly from `~/.pi/agent/extensions/`; the header and footer
activate automatically in TUI mode. Disable any file through `pi config` (or delete it)
and `/reload` to change the look.

| Extension | What it does | Commands | Details |
| :--- | :--- | :--- | :--- |
| `custom-banner.ts` | Gradient TINHTUTE banner; centers and truncates by display width, compact fallback on narrow terminals | `/custom-header`, `/builtin-header` | — |
| `custom-footer.ts` | The Claude Code statusline, painted in theme tokens | `/custom-footer`, `/builtin-footer` | [docs/custom-footer.md](docs/custom-footer.md) |
| `confirm-guard/` | Asks before destructive bash (`git push` by default) | `/confirm-guard status`, `/confirm-guard reload` | [docs/confirm-guard.md](docs/confirm-guard.md) |
| `rewind/` | Trims what the model re-reads without editing the session; tool results older than the last N messages collapse into one-line stubs, user and assistant messages are never touched, `/rewind off` is instant and lossless | `/rewind`, `/rewind keep 12`, `/rewind min 400`, `/rewind status`, `/rewind off` | — |
| `dollar-skill.ts` | `$skill-name` → `/skill:skill-name` on submit, with `$`-autocomplete and pipeline chains such as `$think -> $work` | — | — |
| `subq-provider/` | Registers SubQ, discovers `subq-savant-*` from `GET /v1/models`; `-latest` borrows the measured metadata; `subq-snap-*` filtered out | `/model` | — |
| `research-deep/` | `research_deep` fan-out: same queries to every provider, ranked by agreement | — | [docs/web-search.md](docs/web-search.md) |
| `pi-pretty/` | Vendored renderer fork: read preview, bash summary, prompt box, working/thinking indicators | — | [docs/pi-pretty.md](docs/pi-pretty.md) |

Two renderer settings matter here: `markdown.codeBlockIndent` is `""` so code
fences print flush-left (`settings-manager.js` reads it with `??`, so an empty
string is honoured rather than treated as unset), and `showHardwareCursor` is
`true`, so Pi positions the terminal's own cursor (which keeps IME composition
anchored) instead of painting a reverse-video block — the shape comes from the
terminal (Ghostty runs `cursor-style = bar`). Toggle it from `/settings`.

`pi-pretty` is configured by `config/pi-pretty.json`, installed when absent and
diffed otherwise — the live file is the one a person tunes:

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
status surface, so it does not follow the theme.

## Web search and research

`config/web-search.example.json` routes search through **Exa → TinyFish → Firecrawl →
DuckDuckGo**, cheapest-capable first and keyless last. `research_deep` fans the same
queries out to every provider and ranks urls by agreement. Routing rules, the
credential merge snippet, and the remote-extraction fields are in
[docs/web-search.md](docs/web-search.md).

## Packages, agents, and the reply contract

Seven packages earned their tool schemas against 158 sessions of usage; why each
stays, the `typebox` peer-dependency trap, the `pi-subagents` worker allowlist, and
why `AGENTS.md` ships empty are in [docs/packages.md](docs/packages.md).

## Tests

```bash
node tests/run-all.mjs          # every test file, one summary
node tests/test-rewind.mjs      # or run one
```

`tests/lib/pi-modules.mjs` finds Pi's runtime modules on its own, in both layouts:
the installer (`~/.pi/agent/install/releases/<version>/node_modules`) and a global
package install (Homebrew, mise, nvm, `npm -g`). Set
`PI_NODE_MODULES=/path/to/node_modules` to override the search. The suite covers
footer thresholds and themes, the confirm guard, the rewind contract, search
config, subq discovery, package selection, skill health, and the secret helper.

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
│   ├── packages.md            # package table, worker agents, AGENTS.md rule
│   ├── pi-pretty.md           # rendering and indicators
│   ├── pi-durable*.md         # research notes (nothing here is installed)
│   ├── pi-pretty-feature-inventory.md
│   ├── providers.md           # providers, credentials, the secrets pattern
│   ├── web-search.md          # routing, credentials, research_deep
│   └── images/                # setup.png + credentials.png, .tldraw sources, post scripts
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
   [docs/providers.md](docs/providers.md)).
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
