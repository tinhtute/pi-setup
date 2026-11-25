// Run from the repo root: node tests/test-research-deep.mjs
// For other install layouts: PI_NODE_MODULES=/path/to/node_modules node tests/test-research-deep.mjs
//
// Drives the real extension through jiti, the same way the other extension tests in
// this repo load TS. Nothing is copied or built, and no network call is made: the
// search executor is faked, so fan-out, ranking and rendering are asserted directly.
//
// Contract:
//   R1  the same page from different providers collapses to one url,
//   R2  provider agreement orders the report,
//   R3  a failing provider costs only its own results,
//   R4  one call per provider/query pair, all in flight together,
//   R5  only urls reach the model; provider prose is counted, not forwarded,
//   R6  an empty query list is rejected without a single call.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

import { jitiEntry, load, piAgentEntry, piAliases } from "./lib/pi-modules.mjs";

const { createJiti } = await load(jitiEntry);

// typebox is a flat dependency of the pi install, not an @earendil-works package, so
// it is resolved from pi's own package rather than through pkgFile().
const typeboxEntry = createRequire(piAgentEntry).resolve("typebox");
const jiti = createJiti(import.meta.url, { alias: { ...piAliases, typebox: typeboxEntry } });

const research = await jiti.import(resolve("extensions/research-deep/lib/research.ts"));
const {
	analyze,
	buildCalls,
	extractLinks,
	hostOf,
	linksFromJson,
	normalizeUrl,
	rankSources,
	renderReport,
	tidyList,
	truncate,
	DEFAULT_PROVIDERS,
	DEFAULT_TOP,
	MAX_PROVIDERS,
	MAX_QUERIES,
} = research;
const researchDeep = (await jiti.import(resolve("extensions/research-deep/index.ts"))).default;

let passed = 0;
const check = (name, fn) => {
	fn();
	passed += 1;
	console.log(`  ok ${name}`);
};

// --- url normalization (R1) ------------------------------------------------------

check("normalizeUrl collapses scheme, www, fragment, tracking and slashes", () => {
	const expected = "https://code.claude.com/docs/en/code-mode";
	const inputs = [
		"http://code.claude.com/docs/en/code-mode",
		"https://www.code.claude.com/docs/en/code-mode",
		"https://Code.Claude.com/docs/en/code-mode/",
		"https://code.claude.com/docs/en/code-mode#section",
		"https://code.claude.com/docs/en/code-mode?utm_source=news&utm_medium=email",
		"https://code.claude.com/docs/en/code-mode).", // provider punctuation
		"  https://code.claude.com/docs/en/code-mode  ",
	];
	for (const input of inputs) assert.equal(normalizeUrl(input), expected, input);
	assert.equal(hostOf(expected), "code.claude.com");
});

check("normalizeUrl keeps path case and meaningful query params", () => {
	assert.equal(normalizeUrl("https://a.dev/Docs"), "https://a.dev/Docs");
	assert.equal(normalizeUrl("https://a.dev/docs"), "https://a.dev/docs");
	assert.equal(normalizeUrl("https://a.dev/watch?v=2&ref=x"), "https://a.dev/watch?v=2");
});

check("normalizeUrl rejects anything that is not a public url", () => {
	for (const input of ["", "   ", "not a url", "localhost:3000/x", "file:///tmp/a.md", "/docs/x", "example"]) {
		assert.equal(normalizeUrl(input), undefined, input);
	}
});

// --- link extraction (R1, R5) ----------------------------------------------------

check("extractLinks reads the three provider shapes", () => {
	const tinyfish = "Answer text.\nSource: Pi Coding Agent (https://pi.dev/docs/latest/codemode)";
	const firecrawl = "Intro\n\n[What is Codemode](https://github.com/badlogic/pi-mono#codemode)\n";
	const prose = "See https://example.com/a/b for detail, and https://example.com/a/b again.";

	assert.deepEqual(extractLinks(tinyfish), [
		{ url: "https://pi.dev/docs/latest/codemode", title: "Pi Coding Agent" },
	]);
	assert.deepEqual(extractLinks(firecrawl), [
		{ url: "https://github.com/badlogic/pi-mono#codemode".replace("#codemode", ""), title: "What is Codemode" },
	]);
	// Same url twice in one answer is one link.
	assert.equal(extractLinks(prose).length, 1);
});

check("a titled link wins over the same url found bare later", () => {
	const text = "https://example.com/x\n\n[Real Title](https://example.com/x)";
	const [link] = extractLinks(text);
	assert.equal(link.url, "https://example.com/x");
	assert.equal(link.title, "Real Title");
});

check("linksFromJson follows whichever payload shape a provider uses", () => {
	const prose = { queries: [{ query: "q", answer: "Source: A (https://a.dev/x)" }] };
	const structured = { results: [{ url: "https://b.dev/y", title: "B" }] };
	assert.deepEqual(linksFromJson(prose), [{ url: "https://a.dev/x", title: "A" }]);
	assert.deepEqual(linksFromJson(structured), [{ url: "https://b.dev/y", title: "B" }]);
	// Deep nesting still yields the link; the depth guard stops runaway payloads.
	assert.equal(linksFromJson({ a: { b: { c: [{ d: ["https://c.dev/z"] }] } } }).length, 1);
});

// --- ranking (R2) ---------------------------------------------------------------

const observations = [
	{ provider: "exa", links: [{ url: "https://shared.dev/doc", title: "Doc" }, { url: "https://exa-only.dev/a" }] },
	{ provider: "tinyfish", links: [{ url: "https://shared.dev/doc" }, { url: "https://tail.dev/t" }] },
	{ provider: "firecrawl", links: [{ url: "https://shared.dev/doc" }, { url: "https://tail.dev/t" }] },
];

check("rankSources puts the agreed url first and keeps first-seen titles", () => {
	const ranked = rankSources(observations);
	assert.equal(ranked[0].url, "https://shared.dev/doc");
	assert.deepEqual(ranked[0].providers, ["exa", "tinyfish", "firecrawl"]);
	assert.equal(ranked[0].title, "Doc");
	// 2/3 ahead of 1/3, and ties keep provider order.
	assert.deepEqual(
		ranked.map((source) => `${source.providers.length}:${source.url}`),
		["3:https://shared.dev/doc", "2:https://tail.dev/t", "1:https://exa-only.dev/a"],
	);
});

check("rankSources counts hits separately from agreement", () => {
	const ranked = rankSources([
		{ provider: "exa", links: [{ url: "https://a.dev/x" }, { url: "https://a.dev/x" }] },
		{ provider: "exa", links: [{ url: "https://a.dev/x" }] },
		{ provider: "exa", links: [{ url: "https://b.dev/y" }] },
	]);
	assert.equal(ranked[0].url, "https://a.dev/x");
	assert.equal(ranked[0].hits, 3);
	assert.deepEqual(ranked[0].providers, ["exa"], "one provider repeated is not agreement");
});

// --- merge and report (R3, R5) ---------------------------------------------------

const outcomes = [
	{ call: { provider: "exa", query: "q1" }, ok: true, raw: { queries: [{ answer: "https://shared.dev/doc" }] } },
	{ call: { provider: "tinyfish", query: "q1" }, ok: true, raw: { queries: [{ answer: "Source: D (https://shared.dev/doc)" }] } },
	{ call: { provider: "firecrawl", query: "q1" }, ok: false, error: "429 quota" },
];

check("analyze reports failures without dropping healthy results", () => {
	const report = analyze(outcomes, { top: 5, wallMs: 1234 });
	assert.equal(report.okCount, 2);
	assert.equal(report.unique, 1);
	assert.deepEqual(report.failed, [{ provider: "firecrawl", query: "q1", error: "429 quota" }]);
	assert.equal(report.wallMs, 1234);
	// rawChars counts only payloads that arrived.
	assert.equal(report.rawChars, JSON.stringify(outcomes[0].raw).length + JSON.stringify(outcomes[1].raw).length);
});

check("analyze cuts to top but still reports the true unique count", () => {
	const many = Array.from({ length: 12 }, (_, i) => ({
		call: { provider: "exa", query: "q" },
		ok: true,
		raw: { results: [{ url: `https://a.dev/${i}` }] },
	}));
	const report = analyze(many, { top: 3 });
	assert.equal(report.ranked.length, 3);
	assert.equal(report.unique, 12);
});

check("renderReport shows agreement, counts and the withheld payload size", () => {
	const report = analyze(outcomes, { top: 5, wallMs: 3100 });
	const text = renderReport(report, { providers: ["exa", "tinyfish", "firecrawl"], queries: ["q1"] });
	assert.match(text, /3 providers x 1 queries, 2\/3 ok, 3\.1s/);
	assert.match(text, /1 unique url\(s\) from 110 chars of provider payload/);
	assert.match(text, /\[2\/3 exa\+tinyfish\] https:\/\/shared\.dev\/doc — D/);
	assert.match(text, /failed: firecrawl: 429 quota/);
	// A tiny payload is not a saving, so no false claim.
	assert.doesNotMatch(text, /context saved/);
});

check("renderReport claims a saving only when the fan-out paid off", () => {
	const bulky = [
		{
			call: { provider: "exa", query: "q1" },
			ok: true,
			raw: { queries: [{ answer: `${"prose ".repeat(400)}https://big.dev/doc` }] },
		},
		{ call: { provider: "tinyfish", query: "q1" }, ok: true, raw: { queries: [{ answer: "Source: D (https://big.dev/doc)" }] } },
	];
	const text = renderReport(analyze(bulky, { top: 5, wallMs: 3050 }), {
		providers: ["exa", "tinyfish"],
		queries: ["q1"],
	});
	assert.match(text, /context saved: 9[0-9]\.\d%/);
});

check("renderReport says so when nothing came back", () => {
	const report = analyze([{ call: { provider: "exa", query: "q" }, ok: false, error: "boom" }], {});
	const text = renderReport(report, { providers: ["exa"], queries: ["q"] });
	assert.match(text, /no urls returned/);
	assert.match(text, /failed: exa: boom/);
});

check("asset urls from scraped page furniture never become sources", () => {
	const text =
		"[![avatar](https://styles.redditmedia.com/t5/a/b.png?width=64&s=x)](https://reddit.com/r/PiCodingAgent/)" +
		"\ncdn: https://cdn.dev/app.css and https://cdn.dev/font.woff2";
	assert.deepEqual(extractLinks(text), [{ url: "https://reddit.com/r/PiCodingAgent", title: undefined }]);
});

// --- tool wiring (R4, R6) ---------------------------------------------------------

/** Fake ExtensionToolContext that records calls and proves they overlap. */
function fakeContext(handler) {
	const calls = [];
	let inFlight = 0;
	let maxInFlight = 0;
	return {
		calls,
		get maxInFlight() {
			return maxInFlight;
		},
		executeTool: async (name, args) => {
			calls.push({ name, args });
			inFlight += 1;
			maxInFlight = Math.max(maxInFlight, inFlight);
			try {
				await new Promise((resolve) => setImmediate(resolve));
				return await handler(name, args);
			} finally {
				inFlight -= 1;
			}
		},
	};
}

/** The registered research_deep tool definition, captured from a fake ExtensionAPI. */
function registeredTool() {
	let captured;
	researchDeep({
		registerTool: (definition) => {
			captured = definition;
		},
	});
	assert.ok(captured, "extension must register research_deep");
	return captured;
}

const ok = (payload) => ({ isError: false, result: { content: [{ type: "text", text: "ok" }], details: payload } });

check("one nested search per provider/query pair, run in parallel", async () => {
	const tool = registeredTool();
	const ctx = fakeContext(async (_name, args) => ok({ queries: [{ answer: `https://${args.provider}.dev/q` }] }));
	const result = await tool.execute("id", { queries: ["q1", "q2"], providers: ["exa", "tinyfish"] }, undefined, () => {}, ctx);

	assert.equal(ctx.calls.length, 4);
	assert.deepEqual(
		ctx.calls.map((call) => call.name),
		["web_search", "web_search", "web_search", "web_search"],
	);
	assert.deepEqual(
		ctx.calls.map((call) => `${call.args.provider}:${call.args.query}`).sort(),
		["exa:q1", "exa:q2", "tinyfish:q1", "tinyfish:q2"],
	);
	assert.equal(ctx.calls[0].args.numResults, 3, "default numResults is passed through");
	assert.ok(ctx.maxInFlight > 1, `calls must overlap, saw ${ctx.maxInFlight}`);
	assert.equal(result.details.okCount, 4);
});

check("a provider error becomes a failed entry, not a thrown tool", async () => {
	const tool = registeredTool();
	const ctx = fakeContext(async (_name, args) =>
		args.provider === "exa"
			? { isError: true, result: { content: [{ type: "text", text: "429 quota exceeded" }] } }
			: ok({ queries: [{ answer: "https://ok.dev/x" }] }),
	);
	const result = await tool.execute("id", { queries: ["q"], providers: ["exa", "tinyfish"] }, undefined, () => {}, ctx);

	assert.equal(result.details.okCount, 1);
	assert.deepEqual(result.details.failed, [{ provider: "exa", query: "q", error: "429 quota exceeded" }]);
	assert.match(result.content[0].text, /failed: exa: 429 quota exceeded/);
});

check("a provider that throws is caught the same way", async () => {
	const tool = registeredTool();
	const ctx = fakeContext(async () => {
		throw new Error("socket hang up");
	});
	const result = await tool.execute("id", { queries: ["q"], providers: ["exa"] }, undefined, () => {}, ctx);
	assert.deepEqual(result.details.failed, [{ provider: "exa", query: "q", error: "socket hang up" }]);
});

check("a real web_search result is read from its content, not its metadata details", async () => {
	const tool = registeredTool();
	const ctx = fakeContext(async () => ({
		isError: false,
		result: {
			content: [
				{
					type: "text",
					text:
						"**Provider:** firecrawl\n\nThe `codemode` tool lets the model write JavaScript.\n" +
						"Source: Codemode (https://docs.pi.dev/latest/codemode)\n\n# Comments\nIt is sad.\n" +
						"[![i](https://styles.redditmedia.com/t5/a/b.png)](https://reddit.com/r/PiCodingAgent/)",
				},
			],
			// Observed shape: counts and providers, no urls at all.
			details: { queries: ["q"], queryCount: 1, totalResults: 3, originalChars: 1886 },
		},
	}));
	const result = await tool.execute("id", { queries: ["q"], providers: ["firecrawl"] }, undefined, () => {}, ctx);

	assert.deepEqual(
		result.details.ranked.map((source) => `${source.url} | ${source.title}`),
		["https://docs.pi.dev/latest/codemode | Codemode", "https://reddit.com/r/PiCodingAgent | undefined"],
	);
});

check("a payload without details still yields urls from its text content", async () => {
	const tool = registeredTool();
	const ctx = fakeContext(async () => ({
		isError: false,
		result: { content: [{ type: "text", text: "Source: Page (https://content-only.dev/x)" }] },
	}));
	const result = await tool.execute("id", { queries: ["q"], providers: ["exa"] }, undefined, () => {}, ctx);
	assert.equal(result.details.ranked[0].url, "https://content-only.dev/x");
});

check("empty queries are rejected without a search call", async () => {
	const tool = registeredTool();
	const ctx = fakeContext(async () => ok({}));
	const result = await tool.execute("id", { queries: ["", "   "] }, undefined, () => {}, ctx);
	assert.equal(ctx.calls.length, 0);
	assert.match(result.content[0].text, /at least one non-empty query/);
});

check("registered tool exposes a schema, guidelines and its reach", () => {
	const tool = registeredTool();
	assert.equal(tool.name, "research_deep");
	assert.equal(tool.parameters.type, "object");
	assert.deepEqual(tool.parameters.required, ["queries"]);
	assert.ok(Array.isArray(tool.promptGuidelines) && tool.promptGuidelines.length > 0);
	assert.equal(tool.reachesTools(), "all");
	assert.equal(tool.annotations.readOnlyHint, true);
});

// --- small helpers ---------------------------------------------------------------

check("tidyList dedupes, clamps and falls back", () => {
	assert.deepEqual(tidyList(undefined, DEFAULT_PROVIDERS, MAX_PROVIDERS), [...DEFAULT_PROVIDERS]);
	assert.deepEqual(tidyList([" exa ", "exa", "", " firecrawl"], DEFAULT_PROVIDERS, MAX_PROVIDERS), ["exa", "firecrawl"]);
	assert.equal(tidyList(["a", "b", "c", "d", "e"], [], MAX_PROVIDERS).length, MAX_PROVIDERS);
	assert.equal(buildCalls(["q1", "q2", "q3", "q4", "q5"], ["exa"]).length, 5, "buildCalls trusts its caller");
});

check("truncate keeps short text and cuts long text", () => {
	assert.equal(truncate("  short  ", 20), "short");
	const long = truncate("x".repeat(50), 10);
	assert.equal(long.length, 10);
	assert.ok(long.endsWith("…"));
	assert.equal(DEFAULT_TOP, 8);
	assert.equal(MAX_QUERIES, 4);
});

console.log(`\nPASS ${passed} checks`);
