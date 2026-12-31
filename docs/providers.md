# Providers and credentials

**Default model is `fireworks/auto`** (Nexus Auto) with max thinking, in both the
template (`config/settings.json`) and on the machine.

## fireworks (built-in, extended by models.json)

`fireworks` is a built-in provider: `pi-ai` ships the client and the endpoint
(`https://api.fireworks.ai/inference/v1`, OpenAI Chat Completions), so its entry in
`config/models.json` carries no `baseUrl` and no key — only the rows Pi's bundled catalog
lacks (`auto`, the DeepSeek/GLM/MiniMax models and `-ultrafast` routers the machine had
selected) and the attribution headers Nexus wrote.

`auto` is the only id that routes per turn on the server; the rest are ordinary Fireworks
serverless rows.

## Its credential: the keychain

The one credential here that is not a literal or a `~/.env` key: `auth.json` holds

```json
"fireworks": {
  "type": "api_key",
  "key": "!security find-generic-password -s FireworksAI -a fireworks-api-key -w"
}
```

Create the key at `nexus.fireworks.ai/settings/api-keys` — a **Nexus** account, not a
Fireworks Platform one — and store it with
`security add-generic-password -U -s FireworksAI -a fireworks-api-key -w 'fw_...'`.
Pi runs a `!`-prefixed command when the key is first needed and caches its stdout for the
process lifetime.

The Nexus CLI (`nexus login`, `nexus pi`) used to mint that key and write these files; it
has been removed from the machine and nothing here needs it. `extensions/fireworks-nexus/`
(the Ultra-fast badge and `/rate`) is machine-local — `nexus pi on` installs it and it is
not versioned here — but it does not depend on the CLI: it reads Pi's own `fireworks` key
and calls `api.fireworks.ai` directly.

## hive, subq, mistral, adaption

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

`adaption` is also a provider extension in `packages`
(`git:github.com/adaptionlabs/adaption-pi-plugin`). It fetches the hosted models the key
can use at session start, and marks a model as thinking-capable only when its own
`KNOWN_MODELS` table has a `thinkingLevelMap` for that ID. Every hosted model is newer
than that table, so the mapping is carried in two places — deliberately:

* **The plugin clone**, on branch `feat/newer-model-thinking-levels` in
  `~/.pi/agent/git/github.com/adaptionlabs/adaption-pi-plugin`, pushed to the fork
  `baroitrung/adaption-pi-plugin`. That is the real fix: it also fills in `vision` and
  `cost` from [Models](/inference-stacks/models/index.md). The commit is exported to
  `patches/adaption-pi-plugin-thinking-levels.patch`; apply it with `git am` or open the
  fork branch as a PR against `adaptionlabs/adaption-pi-plugin` (no PR opened yet — the
  upstream repo takes pushes only from its owners).
* **`config/models.json`** repeats the same `thinkingLevelMap` per model as
  `modelOverrides`, so a `pi update` that resets the clone to `origin/main` costs nothing.
  Delete those entries once the plugin release carries the table.

Levels: `off` is sent as `none`, `minimal` stays hidden, and `medium`/`max` appear only
where the host takes them — `deepseek-v4.1-flash-1017` rejects `medium`, `qwen4-35b-a3b`
rejects `medium` and `max`. `gemma-4-31b-it` gets no map: it answers 200 to every effort
value but returns zero reasoning tokens.

A changed table does not appear at once. The listing is cached in
`~/.pi/agent/models-store.json`, so run `pi update --models` and then `pi --list-models
adaption`; the first list after a refresh can still show the old column. Probe a new ID
with one request per level before mapping it — a 200 alone proves nothing.
Because every credential comes from `auth.json`, a fresh clone needs one `/login` per
provider it wants to use before those models resolve. `pi auth check --provider hive`
reports readiness without printing the key.

## The secrets pattern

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
