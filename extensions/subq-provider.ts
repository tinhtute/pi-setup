// SubQ provider: Subquadratic's models, discovered rather than hardcoded.
//
// SubQ publishes GET /v1/models (public, no key needed). That list carries three
// kinds of entries, and pi can only drive one of them:
//
//   • subq-savant-*  — chat + reasoning, 4M context, OpenAI-compatible. This is
//                      what pi uses.
//   • subq-snap-*    — "decision" models behind POST /v1/systemone (noul/choice/
//                      score). Not a chat model; registering them here would put
//                      an unroutable entry in /model.
//   • -latest        — aliases that move when a new version ships. Kept, because
//                      following the alias is a legitimate choice.
//
// The API list gives id, name and owner only — no context window, no price. Those
// come from the published rate card below, which is why refreshing still needs a
// metadata table; only the model IDs are discovered.
//
// Endpoint choice: Chat Completions, not Responses. The Responses API stores
// history server-side (previous_response_id) that pi never uses, ignores image
// parts silently, always reports cached_tokens: 0 (so pi would overstate cost),
// and reports a max_output_tokens-truncated answer as status "completed" — pi
// reads Chat Completions' finish_reason: "length" to detect that.
//
// Savant quirks pi must respect:
//   • temperature is fixed at 1. Any other value is a 400, so samplingParams
//     must never set it. pi only sends temperature when a model declares it.
//   • Reasoning cannot be turned off: reasoning_effort "none" is a 400. "off"
//     therefore maps to "low" instead of hiding or sending none.
//   • Recommendation is max_tokens > 16k; reasoning bills from the same budget,
//     so a small cap bills tokens and returns empty content.

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const BASE_URL = "https://api.subq.ai/v1";

/** Metadata shared by the whole Savant family. Pricing: docs.subq.ai/using-the-api/models/ */
const SAVANT = {
	input: ["text", "image"] as ("text" | "image")[],
	reasoning: true,
	cost: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0 },
	contextWindow: 4_000_000,
	// Above SubQ's 16k floor, and enough that reasoning does not eat the answer.
	maxTokens: 65_536,
	thinkingLevelMap: {
		off: "low",
		minimal: "low",
		low: "low",
		medium: "high",
		high: "high",
		xhigh: "max",
		max: "max",
	},
} as const;

/** Used when the catalog cannot be fetched, so /model still works offline. */
const FALLBACK = [{ id: "subq-savant-1.4", name: "SubQ Savant 1.4" }];

function toModel(entry: { id: string; name?: string }) {
	return {
		...SAVANT,
		type: "chat" as const,
		id: entry.id,
		name: entry.name ?? entry.id,
	};
}

export default function (pi: ExtensionAPI) {
	pi.registerProvider("subq", {
		name: "SubQ",
		baseUrl: BASE_URL,
		api: "openai-completions",
		apiKey: "$SUBQ_API_KEY",
		models: FALLBACK.map(toModel),
		async refreshModels(context) {
			const base = context.baseUrl ?? BASE_URL;
			try {
				const response = await fetch(`${base}/models`, { signal: context.signal });
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				const body = (await response.json()) as { data?: { id: string; name?: string }[] };
				const chat = (body.data ?? []).filter((entry) => entry.id.startsWith("subq-savant"));
				if (context.signal.aborted) return FALLBACK.map(toModel);
				if (chat.length === 0) return FALLBACK.map(toModel);
				return chat.map(toModel);
			} catch {
				// Offline, rate-limited, or SubQ changed the endpoint: keep the last
				// known model instead of dropping the provider out of /model.
				return FALLBACK.map(toModel);
			}
		},
	});
}
