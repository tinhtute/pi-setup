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

## hive, subq, mistral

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
