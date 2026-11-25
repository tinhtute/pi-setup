// Fan one research question out to every configured search provider at once, then
// hand the model only what it can act on: deduped urls, ranked by how many providers
// independently returned them.
//
// Why this exists: pi's own web_search routes each query to *one* provider (see
// searchRouting in web-search.json). That keeps a single lookup cheap, but it throws
// away the one signal several providers give for free — agreement. A url that exa,
// tinyfish and firecrawl all answer with is usually the canonical source; a url only
// one of them returns is where the long tail lives, and that is often the page that
// actually answers the question. A single-provider answer cannot tell them apart.
//
// The second half of the win is context: providers return prose, the model needs
// urls. A typical 3x2 fan-out produces ~30k chars of answer text. Only the ranked
// list leaves this module, so ~97% of what the providers said is paid for once and
// never re-sent.
//
// Everything here is pure. The caller injects the search executor, so fan-out,
// ranking and rendering are testable without a network call.

/** A provider/query pair. One HTTP search per pair. */
export interface ProviderCall {
	provider: string;
	query: string;
}

/** A link as it came out of a provider's answer. `url` is already normalized. */
export interface Link {
	url: string;
	title?: string;
}

/** A link after ranking, with the provenance the model needs to judge it. */
export interface RankedSource extends Link {
	host: string;
	/** Providers that returned this url, in first-seen order. */
	providers: string[];
	/** How many times it appeared across all answers. */
	hits: number;
}

/** One settled fan-out call. `raw` is the provider payload, untouched. */
export interface Outcome {
	call: ProviderCall;
	ok: boolean;
	raw?: unknown;
	error?: string;
}

export interface Failure {
	provider: string;
	query: string;
	error: string;
}

export interface Report {
	ranked: RankedSource[];
	/** Distinct urls before the `top` cut. */
	unique: number;
	/** Characters the providers returned, i.e. what was kept out of context. */
	rawChars: number;
	okCount: number;
	failed: Failure[];
	wallMs: number;
}

export const DEFAULT_PROVIDERS = ["exa", "tinyfish", "firecrawl"] as const;
export const MAX_QUERIES = 4;
export const MAX_PROVIDERS = 4;
export const DEFAULT_NUM_RESULTS = 3;
export const DEFAULT_TOP = 8;

/** Query parameters that identify a campaign, not a document. */
const TRACKING = new Set([
	"fbclid",
	"gclid",
	"mc_cid",
	"mc_eid",
	"ref",
	"referrer",
	"source",
	"utm_campaign",
	"utm_content",
	"utm_medium",
	"utm_source",
	"utm_term",
]);

/**
 * Canonical form of a url, or undefined when it is not one.
 *
 * Two links to the same page must collapse to one key, so the scheme becomes https,
 * `www.` is dropped, the fragment and tracking parameters go, a trailing slash goes,
 * and the host is lowercased. Path case is preserved: `/Docs` and `/docs` are
 * genuinely different pages on some servers.
 */
export function normalizeUrl(raw: string): string | undefined {
	const trimmed = raw.trim().replace(/[.,;:!?)\]}>'"\u201d\u2019]+$/u, "");
	if (!trimmed) return undefined;
	const withScheme = /^https?:\/\//i.test(trimmed)
		? trimmed
		: /^www\./i.test(trimmed)
			? `https://${trimmed}`
			: undefined;
	if (!withScheme) return undefined;

	let parsed: URL;
	try {
		parsed = new URL(withScheme);
	} catch {
		return undefined;
	}
	// `localhost`, `example` and bare IPs end up here; a research source has a dot.
	if (!parsed.hostname.includes(".")) return undefined;

	const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
	const params = [...parsed.searchParams.entries()]
		.filter(([key]) => !TRACKING.has(key.toLowerCase()) && !/^utm_/i.test(key))
		.sort(([a], [b]) => a.localeCompare(b));
	const query = new URLSearchParams(params).toString();
	const path = parsed.pathname.replace(/\/+$/, "");
	return `https://${host}${path}${query ? `?${query}` : ""}`;
}

export function hostOf(url: string): string {
	try {
		return new URL(url).hostname;
	} catch {
		return "";
	}
}

// Providers format links differently and none of them promises a schema: tinyfish
// writes `Source: Title (url)`, firecrawl answer mode writes markdown, and both
// sometimes drop a bare url in prose. All three shapes are read here, richest first,
// so a titled markdown link wins over the same url found bare later.
const SOURCE_LINE = /Source:\s*([^\n(]{1,160}?)\s*\((https?:\/\/[^\s)]+)\)/g;
const MARKDOWN_LINK = /\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)]+)\)/g;
const BARE_URL = /https?:\/\/[^\s)"'<>\]]+/g;

// Scraped answers carry page furniture: reddit avatars, sprite sheets, fonts. They are
// urls, they are useless as sources, and one of them outranking a real page would make
// the whole ranking look broken. Only unambiguous asset types are dropped — a `.ts` or
// `.json` link can be the document someone wanted.
const ASSET_URL = /\.(png|jpe?g|gif|svg|webp|ico|bmp|avif|css|woff2?|ttf|otf|eot|mp4|webm|mov|mp3|wav|ogg|zip|gz|tar|exe|dmg)$/i;

/** Every distinct document url in `text`, with the best title found for it. */
export function extractLinks(text: string): Link[] {
	const found = new Map<string, Link>();
	const add = (url: string, title?: string) => {
		const normalized = normalizeUrl(url);
		// Check the path, not the whole url: `logo.png?width=64` is still an image.
		if (!normalized || ASSET_URL.test(normalized.split("?")[0])) return;
		const existing = found.get(normalized);
		// A markdown image's alt text (`![avatar](...)`) is not a page title, and
		// providers sometimes wrap a title in stray brackets.
		const cleanTitle = title
			?.trim()
			.replace(/^!\s*/, "")
			.replace(/^\[|\]$/g, "")
			.replace(/\s+/g, " ");
		if (!existing) found.set(normalized, { url: normalized, title: cleanTitle || undefined });
		else if (!existing.title && cleanTitle) existing.title = cleanTitle;
	};

	for (const match of text.matchAll(SOURCE_LINE)) add(match[2], match[1]);
	for (const match of text.matchAll(MARKDOWN_LINK)) add(match[2], match[1]);
	for (const match of text.matchAll(BARE_URL)) add(match[0]);
	return [...found.values()];
}

const URL_FIELDS = ["url", "link", "href", "sourceUrl", "source_url"] as const;
const TITLE_FIELDS = ["title", "name", "headline", "label"] as const;
const JSON_DEPTH_LIMIT = 8;

/**
 * Links anywhere in a provider payload.
 *
 * Providers disagree about shape: one returns `queries[].answer` prose, another
 * `results[{url,title}]`. Rather than branch per provider and break when one changes
 * its response, walk the payload and take every string and every `{url,title}` pair
 * found. Over-collecting a stray url costs one line; missing the source costs the
 * whole search.
 */
export function linksFromJson(value: unknown, depth = 0): Link[] {
	if (depth > JSON_DEPTH_LIMIT) return [];
	if (typeof value === "string") return extractLinks(value);
	if (Array.isArray(value)) return value.flatMap((item) => linksFromJson(item, depth + 1));
	if (!value || typeof value !== "object") return [];

	const record = value as Record<string, unknown>;
	const links: Link[] = [];
	const urlField = URL_FIELDS.find(
		(field) => typeof record[field] === "string" && /^https?:\/\//i.test(record[field] as string),
	);
	if (urlField) {
		const title = TITLE_FIELDS.map((field) => record[field]).find(
			(candidate): candidate is string => typeof candidate === "string" && candidate.trim().length > 0,
		);
		links.push(
			...extractLinks(record[urlField] as string).map((link) => (title ? { ...link, title } : link)),
		);
	}
	for (const [key, child] of Object.entries(record)) {
		// The url and title fields were just read; walking them again would add the same
		// link a second time, untitled.
		if (urlField && (key === urlField || (TITLE_FIELDS as readonly string[]).includes(key))) continue;
		links.push(...linksFromJson(child, depth + 1));
	}
	return links;
}

/** One call per provider/query pair; providers are the outer loop so they interleave. */
export function buildCalls(queries: string[], providers: string[]): ProviderCall[] {
	const calls: ProviderCall[] = [];
	for (const provider of providers) {
		for (const query of queries) calls.push({ provider, query });
	}
	return calls;
}

/**
 * Sources sorted by provider agreement, then by how often they appeared.
 *
 * Agreement is the signal: 3/3 beats 2/3 beats 1/3. Ties fall back to first-seen
 * order, which is the providers' own ranking, so the result stays stable across runs
 * when the payloads are the same.
 */
export function rankSources(observations: { provider: string; links: Link[] }[]): RankedSource[] {
	const ranked = new Map<string, RankedSource & { order: number }>();
	let order = 0;

	for (const { provider, links } of observations) {
		for (const link of links) {
			const existing = ranked.get(link.url);
			if (existing) {
				existing.hits += 1;
				if (!existing.providers.includes(provider)) existing.providers.push(provider);
				if (!existing.title && link.title) existing.title = link.title;
				continue;
			}
			ranked.set(link.url, {
				url: link.url,
				title: link.title,
				host: hostOf(link.url),
				providers: [provider],
				hits: 1,
				order: order++,
			});
		}
	}

	return [...ranked.values()]
		.sort(
			(a, b) =>
				b.providers.length - a.providers.length || b.hits - a.hits || a.order - b.order,
		)
		.map(({ order: _order, ...source }) => source);
}

function payloadSize(raw: unknown): number {
	try {
		return JSON.stringify(raw)?.length ?? 0;
	} catch {
		return 0;
	}
}

/** Merge settled calls into a ranked, measurable report. */
export function analyze(outcomes: Outcome[], options: { top?: number; wallMs?: number } = {}): Report {
	const observations = outcomes
		.filter((outcome) => outcome.ok)
		.map((outcome) => ({ provider: outcome.call.provider, links: linksFromJson(outcome.raw) }));
	const all = rankSources(observations);
	return {
		ranked: all.slice(0, Math.max(1, options.top ?? DEFAULT_TOP)),
		unique: all.length,
		rawChars: outcomes.reduce((total, outcome) => total + (outcome.ok ? payloadSize(outcome.raw) : 0), 0),
		okCount: outcomes.filter((outcome) => outcome.ok).length,
		failed: outcomes
			.filter((outcome) => !outcome.ok)
			.map((outcome) => ({
				provider: outcome.call.provider,
				query: outcome.call.query,
				error: outcome.error ?? "unknown error",
			})),
		wallMs: options.wallMs ?? 0,
	};
}

/**
 * The text the model sees.
 *
 * Header first, because "how much did this cost and how much was thrown away" is what
 * decides whether the next research step is affordable. Then one line per source with
 * its agreement count — the model can pick the 3/3 source and skip the 1/3 ones
 * without fetching any of them first.
 */
export function renderReport(report: Report, context: { providers: string[]; queries: string[] }): string {
	const calls = report.okCount + report.failed.length;
	const lines = [
		`research-deep: ${context.providers.length} providers x ${context.queries.length} queries, ${report.okCount}/${calls} ok, ${(report.wallMs / 1000).toFixed(1)}s`,
	];

	const body: string[] = [];
	if (report.ranked.length === 0) {
		body.push("no urls returned");
	} else {
		for (const source of report.ranked) {
			const title = source.title ? ` — ${truncate(source.title, 90)}` : "";
			body.push(
				`[${source.providers.length}/${context.providers.length} ${source.providers.join("+")}] ${source.url}${title}`,
			);
		}
		if (report.unique > report.ranked.length) {
			body.push(`(${report.unique - report.ranked.length} more url(s) below the cut)`);
		}
	}

	if (report.failed.length > 0) {
		const detail = report.failed
			.slice(0, 3)
			.map((failure) => `${failure.provider}: ${truncate(failure.error, 60)}`)
			.join("; ");
		body.push(`failed: ${detail}${report.failed.length > 3 ? ` (+${report.failed.length - 3})` : ""}`);
	}

	const content = `${lines[0]}\n${report.unique} unique url(s) from ${report.rawChars} chars of provider payload\n\n${body.join("\n")}`;
	// Small payloads can shrink the report to more than they contained (a 40-char answer
	// with one url). Claiming a saving there would be a lie, so the line only appears
	// when the fan-out actually paid for itself.
	const saved = report.rawChars > 0 ? 100 - (content.length / report.rawChars) * 100 : 0;
	return saved >= 1 ? `${content}\n\ncontext saved: ${saved.toFixed(1)}%` : content;
}

export function truncate(text: string, max: number): string {
	const clean = text.replace(/\s+/g, " ").trim();
	return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

/** Clamp a caller's list to the fan-out budget and drop blanks. */
export function tidyList(values: string[] | undefined, fallback: readonly string[], max: number): string[] {
	const cleaned = (values ?? []).map((value) => value.trim()).filter(Boolean);
	const chosen = cleaned.length > 0 ? cleaned : [...fallback];
	return [...new Set(chosen)].slice(0, max);
}
