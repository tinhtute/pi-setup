// SubQ's model catalog, read from GET /v1/models.
//
// One SubQ key serves two products on the same host: Savant, the chat model this repo
// uses, and Snap, a Decisions API model that answers bool/choice/score questions instead
// of generating text. `/models` reports ids and display names only — no context window,
// no price, no reasoning support — so every id is mapped onto metadata this file owns:
//
//   • KNOWN holds what SubQ documents today, verified against docs.subq.ai on 2026-12-05.
//     A new model version is unknown until a line is added here; that is deliberate,
//     because inventing a 4M context or a $0.50 output rate for an id nobody measured
//     would corrupt the cost display and the compaction threshold.
//   • An id that is missing from KNOWN still registers as chat, with a conservative
//     profile: 128K context, 8K output, text only, no reasoning, price 0. It works, it
//     under-claims, and it is visible in /model as a model that still needs measuring.
//
// Snap is excluded: pi would have to send it through a classifier implementation, not a
// chat stream, and this extension ships no classifier. `@underactive/pi-subq-provider`
// carries both sides if the decision models are ever wanted.

export const BASE_URL = "https://api.subq.ai/v1";

export interface ChatModel {
	id: string;
	name: string;
	reasoning: boolean;
	input: ("text" | "image")[];
	contextWindow: number;
	maxTokens: number;
	thinkingLevelMap?: Record<string, string | null>;
	samplingParams?: Record<string, unknown>;
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
	compat?: Record<string, unknown>;
}

/** Savant accepts only temperature 1, so every SubQ chat request pins it there. */
const TEMPERATURE = { temperature: 1 };

const KNOWN: Record<string, ChatModel> = {
	"subq-savant-1.4": {
		id: "subq-savant-1.4",
		name: "SubQ Savant 1.4",
		reasoning: true,
		input: ["text", "image"],
		contextWindow: 4_194_304,
		maxTokens: 128_000,
		// Savant cannot switch reasoning off: three efforts, and the levels it lacks
		// collapse upward rather than disappearing from /thinking.
		thinkingLevelMap: {
			minimal: "low",
			low: "low",
			medium: "high",
			high: "high",
			xhigh: "max",
			max: "max",
		},
		samplingParams: TEMPERATURE,
		cost: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0 },
		compat: {
			supportsDeveloperRole: false,
			supportsReasoningEffort: true,
			maxTokensField: "max_tokens",
		},
	},
};

/**
 * `/models` lists a versioned id and a `-latest` alias side by side. The alias carries the
 * same metadata as the release it points at: without this, `subq-savant-latest` would
 * register as an unmeasured model with `reasoning: false`, and pi would hide Savant's
 * reasoning entirely. Update the target when a new Savant version is measured above.
 */
const ALIASES: Record<string, string> = {
	"subq-savant-latest": "subq-savant-1.4",
};

/** Measured metadata for an id, following one alias hop. */
function knownModel(id: string): ChatModel | undefined {
	return KNOWN[ALIASES[id] ?? id];
}

/** The offline seed: what /model offers before /models has ever answered. */
export const FALLBACK_MODELS: ChatModel[] = [KNOWN["subq-savant-1.4"] as ChatModel];

/** An unmeasured chat model: honest about the little that is known. */
export function unknownChatModel(id: string, name?: string): ChatModel {
	return {
		id,
		name: name ?? id,
		reasoning: false,
		input: ["text"],
		contextWindow: 128_000,
		maxTokens: 8_192,
		samplingParams: TEMPERATURE,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
	};
}

/** Snap answers decisions, not chat: it stays out of the chat catalog. */
export function isChatModelId(id: string): boolean {
	return !/^subq-snap/.test(id);
}

/**
 * Map a `/models` payload onto chat models. Unknown ids keep the API's display name and
 * get the conservative profile; known ids keep their measured metadata, ignoring a name
 * change so a renamed release does not silently lose its price and limits.
 */
export function catalogFromPayload(payload: unknown): ChatModel[] {
	const data = (payload as { data?: unknown })?.data;
	if (!Array.isArray(data)) return [];
	const byId = new Map<string, ChatModel>();
	for (const entry of data) {
		const id = typeof (entry as { id?: unknown })?.id === "string"
			? (entry as { id: string }).id.trim()
			: "";
		if (id === "" || !isChatModelId(id)) continue;
		const name = typeof (entry as { name?: unknown })?.name === "string"
			? (entry as { name: string }).name.trim()
			: undefined;
		const known = knownModel(id);
		if (known === undefined) {
			byId.set(id, unknownChatModel(id, name));
		} else if (KNOWN[id] !== undefined) {
			// A measured id keeps its own metadata, name included: an upstream rename
			// must not make /model read as a different model.
			byId.set(id, known);
		} else {
			// An alias keeps its own id and the API's display name, but borrows the metadata.
			byId.set(id, { ...known, id, ...(name !== undefined ? { name } : {}) });
		}
	}
	// Known models first, then the unmeasured ones: /model reads top-down.
	return [...byId.values()].sort((left, right) => {
		const known = Number(knownModel(right.id) !== undefined) - Number(knownModel(left.id) !== undefined);
		return known !== 0 ? known : left.id.localeCompare(right.id);
	});
}

export interface CatalogRequest {
	apiKey: string;
	baseUrl?: string;
	signal?: AbortSignal;
	fetchImpl?: typeof fetch;
}

/** GET /v1/models. Throws on a non-2xx answer; the caller decides what that costs. */
export async function fetchCatalog(request: CatalogRequest): Promise<ChatModel[]> {
	const base = (request.baseUrl ?? BASE_URL).replace(/\/+$/, "");
	const doFetch = request.fetchImpl ?? fetch;
	const response = await doFetch(`${base}/models`, {
		headers: { Authorization: `Bearer ${request.apiKey}`, Accept: "application/json" },
		signal: request.signal,
	});
	if (!response.ok) throw new Error(`SubQ ${base}/models answered ${response.status}`);
	return catalogFromPayload(await response.json());
}
