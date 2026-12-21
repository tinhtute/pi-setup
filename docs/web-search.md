# Web search and research

How `pi-web-access` is routed here, and the `research_deep` fan-out built on it.
Config file: `~/.pi/agent/web-search.json`; this repo ships the template as
`config/web-search.example.json` (installed when absent, diffed otherwise).

## Search routing

Search goes **Exa → TinyFish → Firecrawl → DuckDuckGo** — cheapest-capable
first, keyless last, so an expired or missing key degrades instead of failing.
The first three read their keys from `~/.env` through `get-secret.sh`;
DuckDuckGo needs no credential. The fetch provider order is unchanged from
pi-web-access defaults minus `search1api`, which the extension dropped as a
fetch provider (leaving it in the list failed every fetch at startup).

Search falls back on `transient`, `quota`, `network`, `invalid-response`, and
`unsupported` — the only five kinds the loader accepts; anything else refuses to
load the whole extension. A provider whose credential does not resolve is
skipped before the call, which is what lets the keyless tail keep search alive.
An explicit provider request stays strict and does not use the fallback route;
the allowlist also rejects explicit requests for other providers.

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

Remove top-level `provider` and `searchProvider` fields if present: they
override `searchRouting`. Run `/reload` after changing the config. Exporting
keys inside Pi's bash tool does not update Pi's own environment; with the
command credential sources above, exports and restarts are not needed when
adding or rotating a key in `~/.env`.

| Provider | Key | Role |
| :--- | :--- | :--- |
| Firecrawl | `FIRECRAWL_API_KEY` | Search + extraction fallback |
| Exa | `EXA_API_KEY` | Search |
| TinyFish | `TINYFISH_API_KEY` | Search + fetch |
| Brave | `BRAVE_API_KEY` | Search |
| Tavily | `TAVILY_API_KEY` | Search |

Some networks get flagged by hosted scrapers, which then refuse keyless
requests with HTTP 403; there a key is mandatory.

## Two fields to read before enabling remote extraction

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

## research_deep: do the providers agree?

`extensions/research-deep/` answers the one question `searchRouting` cannot:
*do the providers agree?* Routing sends each query to a single provider, so a
research step sees one index. The `research_deep` tool sends the same queries to
every provider at once, collapses duplicate urls, and ranks what is left by how
many providers returned it.

```text
research-deep: 3 providers x 2 queries, 6/6 ok, 3.1s
14 unique url(s) from 29695 chars of provider payload

[3/3 exa+tinyfish+firecrawl] https://code.claude.com/docs/en/code-mode — Run tool calls from code
[2/3 tinyfish+firecrawl] https://www.infoq.com/news/2026/11/claude-code-mode
[1/3 tinyfish] https://platform.claude.com/docs/agents-and-tools/tool-use/programmatic-tool-calling

context saved: 97.5%
```

Agreement is the signal only a fan-out produces: 3/3 is usually canonical, 1/3
is the long tail — and the long tail is often the page that actually answers
the question. The second half of the win is context: providers answer in prose,
the model receives urls, so most of what was paid for is never re-sent, and the
`context saved` line prints only when the fan-out really did pay for itself.

It reaches search through `ctx.executeTool("web_search", …)`, so it needs no key
of its own: every credential, allowlist and fallback rule comes from
`web-search.json`. One call per provider/query pair runs together, and a dead
provider costs only its own results — it appears as `failed:` in the report
instead of failing the tool.

Defaults are 3 providers (Exa, TinyFish, Firecrawl), 3 results each, 8 urls
reported; the tool takes 1–4 queries, so a call costs one search per provider
per query. Use it when a claim needs corroboration, when the topic is contested,
or when one index looks thin. A single lookup stays on plain `web_search` —
three paid calls to answer a question one already answered is waste.

`node tests/test-research-deep.mjs` covers the whole contract offline: url
canonicalisation, the three provider payload shapes, agreement ranking, a
failing or throwing provider, parallel fan-out, and the empty-query rejection.
