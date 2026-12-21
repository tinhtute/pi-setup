// Run: node tests/test-package-selection.mjs
// Pure template checks: no package installation, credentials, or network calls.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const settings = JSON.parse(readFileSync(
	new URL("../config/settings.json", import.meta.url), "utf8",
));
const models = JSON.parse(readFileSync(
	new URL("../config/models.json", import.meta.url), "utf8",
));
const sources = settings.packages.map((entry) => typeof entry === "string" ? entry : entry.source);
const packageIds = sources.map((source) => source.startsWith("npm:")
	? source.replace(/@[^@/]+$/, "") : source);
assert.equal(new Set(packageIds).size, packageIds.length, "package identities must not be duplicated");
// The minimal set: one web layer, one tool each for todo/ask, one delegation layer,
// one goal layer. Anything else has to earn its tool schema. No model provider ships
// here any more: `pi-antigravity` was removed on 2026-11-25 (the default is the
// mistral subscription plugin below), so credentials stay a per-machine concern.
const expected = [
	"npm:pi-web-access",
	"npm:@juicesharp/rpiv-ask-user-question",
	"npm:@tintinweb/pi-tasks",
	"npm:pi-subagents@0.90.0",
	"npm:@narumitw/pi-goal",
	// Vendored 2026-10-23: pi-pretty was forked into extensions/pi-pretty so its
	// renderer can be changed (working-indicator split, gradient work) without
	// shipping a private npm package. Upstream v0.8.0, MIT. It adds no tool of its
	// own (it re-registers read/edit) and owns neither ctx.ui.setHeader nor
	// ctx.ui.setFooter, so custom-banner.ts and custom-footer.ts keep their jobs.
	"extensions/pi-pretty",
	// The mistral subscription plugin is the default provider's sign-in route. Swapped on
	// 2026-12-03 from the URL form (`5omeOtherGuy/pi-mistral-subscription`) to this fork,
	// which is what the machine installed and signs in with. It moved from `https://` to
	// `git:` along the way, so it now owes a ref like every other git package: see the pin
	// assertion below.
	"git:github.com/heyhuynhgiabuu/pi-oauth-mistral@a8bd5055d5f4c0a617b19f4d1e874c62f656f0d4",
	// pi-emphasis draws the reply contract (`[[Done]]` pills, label icons, tree lines).
	// It stays a git package rather than a vendored copy (owner's call, 2026-11-19) but
	// is pinned to a commit: the branch tip used to be whatever upstream pushed last.
	"git:github.com/johnlindquist/pi-emphasis@f884b736c489944ee778ab951c7f78580f137b02",
];
assert.deepEqual([...sources].sort(), [...expected].sort(), "the package list is exactly the tracked set");

// A `git:` package must name the commit or tag it resolves to. Without a ref pi
// reconciles to the remote branch tip on every start, so the machine silently runs
// whatever upstream pushed; the reply contract is not something to take on drift.
//
// The rule stops at `git:` on purpose. Pi documents `git:host/repo@ref` as the pinnable
// form and treats a commit or tag as pinned, while a bare `git:host/repo` reconciles to
// the branch tip on every start. A `https://` source has no documented ref syntax at
// all, which is one reason the mistral plugin was not kept in that form.
for (const source of sources) {
	if (!source.startsWith("git:")) continue;
	assert.match(
		source,
		/@(?:[0-9a-f]{40}|v?\d+\.\d+\.\d+)$/,
		`a git package must be pinned to a commit or a tag: ${source}`,
	);
}

// The reply-style contract has exactly one home: the extension above. The repo once
// carried it in a global AGENTS.md; a 0-byte leftover was still installed and read as
// "no instructions" while the extension supplied the real rules, which is the ambiguity
// this pins away. Since 2026-12-05 a repo-root AGENTS.md is allowed only as the
// zhrn-managed harness entrypoint: non-empty, wholly inside the ZHRN markers, and
// carrying none of the reply-style rules that belong to the extension.
const agentsMd = new URL("../AGENTS.md", import.meta.url);
if (existsSync(agentsMd)) {
	const body = readFileSync(agentsMd, "utf8");
	assert.match(
		body,
		/<!-- ZHRN:BEGIN -->[\s\S]*<!-- ZHRN:END -->/,
		"a shipped AGENTS.md must be the zhrn-managed block",
	);
	assert(!/reply.style/i.test(body), "the reply-style contract lives in the extension, not AGENTS.md");
}
assert(
	!readFileSync(new URL("../setup/install.sh", import.meta.url), "utf8").includes("AGENTS.md"),
	"install.sh must not install an AGENTS.md",
);

// Each of these was removed on 2026-10-21 after measuring real tool usage: browser-use
// alone contributed 34 of 71 tools for 23 lifetime calls.
for (const dropped of [
	"npm:pi-browser-use",
	"npm:pi-mcp-adapter",
	"npm:@latentminds/pi-quotas",
	"npm:pi-context-view",
	"npm:pi-cache-optimizer",
	"npm:@tmustier/pi-session-recap",
	"npm:pi-simplify",
	"npm:pi-diff-review@0.1.27",
	"npm:pi-condense",
	// pi-antigravity and the vendored account-pool extension that steered it were
	// removed together on 2026-11-25. The pool existed to hold per-model cooldowns
	// across requests for a provider whose own rotation only worked inside one; with
	// the provider gone the extension had nothing to steer, and mistral is the default.
	"npm:pi-antigravity",
	// pi-lsp-extension and context-mode were both dropped on 2026-10-23; pi-lens then
	// owned code intelligence and pi-memory owned memory, so neither had a job left.
	// Both successors are gone too (see below), which is the point of keeping this list.
	"npm:pi-lsp-extension",
	"npm:context-mode",
	// pi-lens replaced both on 2026-10-23 and was itself dropped on 2026-10-26: it
	// never earned its schema cost (five always-on tools plus an on-demand
	// activation path), so code intelligence is back to plain grep/read.
	"npm:pi-lens",
	// pi-memory was dropped on 2026-10-26 together with qmd and its whole
	// ~/.pi/agent/memory tree. Six memory_* tools plus scratchpad for a store that
	// was inert under the default PI_MEMORY_SNAPSHOT=stable: MEMORY.md was injected
	// as plain context either way, and search only ran when called by hand.
	"npm:pi-memory",
	// pi-pigment (render-only decorators for the eight built-in tool renderers) was
	// added to the template on 2026-10-21 and reverted on 2026-10-22. It hooks the
	// same internal renderer surface that retired code-block.ts, and it was never
	// installed on the machine, so the template only carried drift.
	"npm:pi-pigment",
]) {
	assert(!sources.includes(dropped), `${dropped} was trimmed and must not come back silently`);
}
assert(!Object.hasOwn(settings, "contextPrune"),
	"pi-condense config must not linger after the package was removed");
assert(sources.includes("npm:@narumitw/pi-goal"), "the standalone goal package must be enabled");
for (const alternate of ["npm:@tintinweb/pi-subagents", "npm:@gotgenes/pi-subagents"]) {
	assert(!packageIds.includes(alternate), "only one subagent implementation may be enabled");
}
for (const inactive of [
	"npm:pi-browser-use",
	"npm:pi-mcp-adapter",
	"npm:pi-advisor-flow",
	"npm:pi-smart-fetch",
	"npm:pi-devin-local",
	"npm:@gotgenes/pi-permission-system",
	"npm:@plannotator/pi-extension",
]) {
	assert(!packageIds.includes(inactive), `${inactive} is not selected in the synced setup`);
}
assert(!sources.some((source) => source.includes("mitsuhiko/agent-stuff") || source.startsWith("npm:mitsupi")),
	"the old mitsupi bundle must not overlap with the standalone goal/subagent packages");
// UI packages must stay render-only: a footer owner or a second tool renderer can
// silently displace extensions/custom-footer.ts or bloat the tool schema.
assert(!packageIds.some((id) => /powerline|slate|pi-coder|arnative|cc-extensions|footer/.test(id)),
	"only custom-footer.ts owns the footer; no second footer/TUI suite may be installed");
// The default theme is the generated system theme: it takes its colors from the
// terminal and follows the accent the OS reports, which is what the banner and the
// working row derive their ramp from. The bundled cyan theme stays selectable.
assert.equal(settings.theme, "system", "the generated system theme is selected");
const cyanTheme = JSON.parse(readFileSync(
	new URL("../themes/cyan.json", import.meta.url), "utf8",
));
assert.equal(cyanTheme.name, "cyan");
assert.equal(cyanTheme.colors.accent, "cyan");
assert.equal(existsSync(new URL("../themes/cyan.json", import.meta.url)), true,
	"the cyan theme stays installed even though it is no longer the default");
// The cursor belongs to the terminal: Pi positions the hardware cursor (which also keeps
// IME composition anchored) instead of hiding it and painting a reverse-video block.
assert.equal(settings.showHardwareCursor, true,
	"the terminal draws the cursor, not Pi's fake block cursor");
// The template mirrors the machine it was synced from. These values moved on
// 2026-11-19 (pi 1.5.2, the mistral subscription provider) without this file following,
// which left origin/main red; the assertions now name what the template actually ships.
// Re-synced 2026-12-03 at pi 1.8.0 (the machine moved again the same evening), then
// 2026-12-21 at pi 1.10.0 when the machine moved its default to Fireworks Nexus.
assert.equal(settings.lastChangelogVersion, "1.10.0");
// Default is Fireworks Nexus (`auto`), reached through the `fireworks` provider whose
// credential lives in auth.json (README, "Fireworks Nexus"). No key for it is committed,
// the same rule hive's credential follows.
assert.equal(settings.defaultProvider, "fireworks");
assert.equal(settings.defaultModel, "auto");
assert.equal(settings.defaultThinkingLevel, "max");
assert.equal(settings.steeringMode, "all");
// `codemode` is an extra tool surface, so it stays an explicit opt-in in the template
// rather than arriving with a package.
assert.deepEqual(settings.defaultTools, ["+codemode"], "codemode is enabled by name");
assert(!Object.hasOwn(settings, "extensions"), "builtin MCP must not stay disabled now that the adapter is gone");
assert(!Object.hasOwn(settings, "pi-browser-use"), "no browser config may linger in the template");
assert(!sources.some((source) => source === "git:github.com/ttttmr/pi-devin-oauth"),
	"the inactive Devin provider must not be reintroduced");
assert(!Object.hasOwn(settings["pi-browser-use"] ?? {}, "executablePath"),
	"shared browser config must use automatic discovery, not a machine-specific executablePath");
// models.json may carry compat overrides for a built-in provider, or a whole custom
// provider definition. Either way credentials never live here: a custom provider must
// name an environment variable (`$VAR`), never a literal key.
const providers = Object.entries(models.providers ?? {});
assert(providers.length > 0, "models.json must configure at least one provider");
for (const [id, provider] of providers) {
	if (provider.modelOverrides) {
		assert(provider.apiKey === undefined, `${id}: override-only providers must not declare credentials`);
		assert(provider.baseUrl === undefined, `${id}: the provider endpoint comes from Pi, not the repo`);
		const overrides = Object.entries(provider.modelOverrides ?? {});
		assert(overrides.length > 0, `${id}: expected model-scoped compat overrides`);
		for (const [model, override] of overrides) {
			assert.deepEqual(Object.keys(override), ["compat"], `${id}/${model}: only compat may be overridden here`);
			assert(override.compat.sendSessionAffinityHeaders === true, `${id}/${model}: session affinity stays enabled`);
		}
		continue;
	}
	// A provider pi-ai already ships (fireworks) needs no baseUrl: the client and the
	// endpoint come from Pi, and models.json only adds the rows Pi's bundled catalog
	// lacks (`auto` and the Nexus routers). Its credential comes from auth.json.
	if (id === "fireworks") {
		assert(provider.baseUrl === undefined, "fireworks: the endpoint comes from Pi, not the repo");
		assert(!Object.hasOwn(provider, "apiKey"),
			"fireworks: no apiKey in models.json — the key belongs in auth.json");
		assert(provider.models.some((model) => model.id === "auto"),
			"fireworks: `auto` is the row Nexus Auto needs");
		for (const model of provider.models) {
			assert(typeof model.id === "string" && model.id.length > 0, "fireworks: every model needs an id");
		}
		continue;
	}
	// Full custom provider: endpoint and model list are declared, the key is not.
	assert(typeof provider.baseUrl === "string" && /^https:\/\//.test(provider.baseUrl),
		`${id}: a custom provider needs an https baseUrl`);
	if (provider.apiKey !== undefined) {
		// pi resolves two non-literal forms: `$VAR` (read from the process environment)
		// and `!command` (run it, use stdout). Anything else would be a committed secret.
		const isEnvRef = /^\$\{?[A-Z_][A-Z0-9_]*\}?$/.test(provider.apiKey);
		const isCommand = provider.apiKey.startsWith("!");
		assert(isEnvRef || isCommand,
			`${id}: apiKey must be $MY_KEY or !command, never a literal secret`);
		assert(!/^(sk-|ghp_|AIza)/.test(provider.apiKey), `${id}: apiKey looks like a literal secret`);
	}
	// subq is registered by an extension that owns its model list; the entry here carries
	// identity only, and the block below pins that. Every other custom provider must list
	// its models, because models.json is the only source they have.
	if (id === "subq") continue;
	assert(Array.isArray(provider.models) && provider.models.length > 0,
		`${id}: a custom provider needs at least one model entry`);
	for (const model of provider.models) {
		assert(typeof model.id === "string" && model.id.length > 0, `${id}: every model needs an id`);
	}
}
assert(models.providers["opencode-go"]?.modelOverrides?.["deepseek-v4.1-flash"],
	"the default model keeps its session-affinity override");
// hive is a custom provider whose credential lives in auth.json, configured once with
// /login — the same place opencode-go keeps its key. models.json must therefore not carry
// an apiKey for it: a second source would silently take over if auth.json lost the entry,
// hiding the fact that nobody had logged in.
const hive = models.providers.hive;
if (hive) {
	assert(!Object.hasOwn(hive, "apiKey"),
		"hive: no apiKey in models.json — the key belongs in auth.json via /login");
}
// subq is a provider extension: it loads its model list from GET /v1/models, so the
// models.json entry carries identity only (name, endpoint, api). A `models` list here
// would be a second source that silently wins, and an apiKey would hide a missing login.
// tests/test-subq-provider.mjs pins what the extension registers.
const subq = models.providers.subq;
assert(subq, "subq: models.json keeps the provider identity so /login can store a key");
assert.equal(subq.baseUrl, "https://api.subq.ai/v1", "subq: the endpoint is pinned");
assert(!Object.hasOwn(subq, "models"), "subq: the extension owns the catalog — no static list here");
assert(!Object.hasOwn(subq, "apiKey"),
	"subq: no apiKey in models.json — the key belongs in auth.json via /login");
console.log("PASS: synced packages, standalone goal/subagents, fireworks default, models.json compat, "
	+ "browser autodetection, removed packages absent, no literal secrets");
