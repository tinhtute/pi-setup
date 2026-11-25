// /research-deep — ask every search provider at once, keep only the urls.
//
// pi's web_search routes one query to one provider, so a research step sees a single
// index and cannot tell a source that three providers agree on from one that a single
// provider guessed. This tool fans the same queries out to every provider, then
// reports deduped urls ranked by agreement, plus how much provider text was withheld.
//
//   • one HTTP search per provider/query pair, all in flight together,
//   • a dead provider costs its own results and nothing else,
//   • the model gets urls and counts; the prose that produced them is dropped.
//
// Skill-level counterpart: playbook "research" step 1. Use this for the risky or
// contested questions where agreement matters, and plain web_search for a one-off
// lookup — three paid calls to answer a question one call already answered is waste.

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { AgentToolResult } from "@earendil-works/pi-agent-core";
import { Type } from "typebox";
import {
	DEFAULT_NUM_RESULTS,
	DEFAULT_PROVIDERS,
	DEFAULT_TOP,
	MAX_PROVIDERS,
	MAX_QUERIES,
	analyze,
	buildCalls,
	renderReport,
	tidyList,
	type Outcome,
} from "./lib/research.ts";

/**
 * Payload of a nested call, wherever the tool put it.
 *
 * A tool result has three places to hide an answer and pi tools use all of them:
 * `content` carries the prose a model would read, `structuredContent` carries a schema
 * result, and `details` carries whatever the tool felt like attaching. For web_search,
 * `details` is *metadata* (query and provider counts, character totals) while the answer
 * text — the only part with urls in it — is a content block. Reading only `details`
 * returns zero sources, so all three are handed over and the extraction walker sorts it
 * out.
 */
function payloadOf(result: AgentToolResult<unknown>): unknown {
	const structured = (result as { structuredContent?: unknown }).structuredContent;
	const details = (result as { details?: unknown }).details;
	return [result.content, structured, details];
}

function errorTextOf(result: AgentToolResult<unknown>): string {
	const parts = result.content
		.filter((block): block is { type: "text"; text: string } => block.type === "text")
		.map((block) => block.text);
	return parts.join(" ").trim() || "call failed";
}

export default function researchDeepExtension(pi: ExtensionAPI): void {
	pi.registerTool({
		name: "research_deep",
		label: "Research (all providers)",
		description:
			"Run the same research queries across every search provider at once and get deduped urls ranked by how many providers returned them. " +
			"Agreement is the signal: 3/3 is usually canonical, 1/3 is the long tail a single provider would miss. " +
			"Only urls leave the tool, so most provider prose never reaches the context.",
		promptSnippet:
			"Cross-check a research question against several search providers at once, ranked by agreement",
		promptGuidelines: [
			"Use research_deep when a claim needs corroboration, when the topic is contested, or when a single provider's index looks thin.",
			"Prefer a plain web_search for a single lookup: research_deep spends one paid search per provider per query.",
			"Give research_deep 1-2 focused queries rather than one broad one; every query multiplies the calls.",
		],
		parameters: Type.Object({
			queries: Type.Array(Type.String({ description: "Focused search query" }), {
				minItems: 1,
				maxItems: MAX_QUERIES,
				description: `1-${MAX_QUERIES} focused queries, each sent to every provider`,
			}),
			providers: Type.Optional(
				Type.Array(Type.String(), {
					minItems: 1,
					maxItems: MAX_PROVIDERS,
					description: `Provider names; defaults to ${DEFAULT_PROVIDERS.join(", ")}`,
				}),
			),
			numResults: Type.Optional(
				Type.Integer({ minimum: 1, maximum: 10, description: `Results per provider (default ${DEFAULT_NUM_RESULTS})` }),
			),
			top: Type.Optional(
				Type.Integer({ minimum: 1, maximum: 20, description: `Urls to report (default ${DEFAULT_TOP})` }),
			),
		}),
		annotations: { readOnlyHint: true, openWorldHint: true },
		// It reaches web_search only, but a late-registered provider must still be listed
		// for the call to resolve, so declare the full reach.
		reachesTools: () => "all",
		async execute(_toolCallId, params, signal, _onUpdate, ctx) {
			const queries = tidyList(params.queries, [], MAX_QUERIES);
			if (queries.length === 0) {
				return {
					content: [{ type: "text", text: "research_deep needs at least one non-empty query." }],
					details: { ranked: [], unique: 0, rawChars: 0, okCount: 0, failed: [], wallMs: 0 },
				};
			}
			const providers = tidyList(params.providers, DEFAULT_PROVIDERS, MAX_PROVIDERS);
			const numResults = params.numResults ?? DEFAULT_NUM_RESULTS;
			const calls = buildCalls(queries, providers);

			const startedAt = Date.now();
			const outcomes: Outcome[] = await Promise.all(
				calls.map(async (call) => {
					try {
						const outcome = await ctx.executeTool(
							"web_search",
							{ query: call.query, provider: call.provider, numResults },
							{ signal },
						);
						if (outcome.isError) {
							return { call, ok: false, error: errorTextOf(outcome.result) };
						}
						return { call, ok: true, raw: payloadOf(outcome.result) };
					} catch (error) {
						return { call, ok: false, error: error instanceof Error ? error.message : String(error) };
					}
				}),
			);

			const report = analyze(outcomes, { top: params.top, wallMs: Date.now() - startedAt });
			return {
				content: [{ type: "text", text: renderReport(report, { providers, queries }) }],
				details: {
					ranked: report.ranked,
					unique: report.unique,
					rawChars: report.rawChars,
					okCount: report.okCount,
					failed: report.failed,
					wallMs: report.wallMs,
				},
			};
		},
	});
}
