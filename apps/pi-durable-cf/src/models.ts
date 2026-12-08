// SubQ (Subquadratic) as a pi-ai provider inside a Worker.
//
// SubQ speaks the OpenAI chat-completions API at https://api.subq.ai/v1, so the
// provider is `pi-ai`'s own openai-completions stream plus SubQ metadata. The
// catalog entry below is copied from this repo's CLI extension
// (extensions/subq-provider/lib/catalog.ts) — the same measured numbers, so a
// session costed in the Worker matches one costed in the terminal.
//
// Two things SubQ needs that the built-ins do not:
//   • Savant accepts only temperature 1, so every request pins it.
//   • `-latest` is an alias, not a measured id: it borrows the measured entry's
//     metadata, or Pi would treat it as a model without reasoning.

import { createModels, createProvider, type Models } from "@earendil-works/pi-ai/models";
import type { Model } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";

export const SUBQ_PROVIDER_ID = "subq";
export const SUBQ_BASE_URL = "https://api.subq.ai/v1";

/** The model new sessions start with. */
export const SUBQ_DEFAULT_MODEL = { provider: SUBQ_PROVIDER_ID, id: "subq-savant-latest" } as const;

const MEASURED = {
	name: "SubQ Savant 1.4",
	reasoning: true,
	input: ["text", "image"],
	contextWindow: 4_194_304,
	maxTokens: 128_000,
	thinkingLevelMap: {
		minimal: "low",
		low: "low",
		medium: "high",
		high: "high",
		xhigh: "max",
		max: "max",
	},
	samplingParams: { temperature: 1 },
	cost: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0 },
	compat: {
		supportsDeveloperRole: false,
		supportsReasoningEffort: true,
		maxTokensField: "max_tokens",
	},
} as const;

function subqModel(id: string, name: string): Model<"openai-completions"> {
	return {
		id,
		name,
		api: "openai-completions",
		provider: SUBQ_PROVIDER_ID,
		baseUrl: SUBQ_BASE_URL,
		reasoning: MEASURED.reasoning,
		input: [...MEASURED.input],
		contextWindow: MEASURED.contextWindow,
		maxTokens: MEASURED.maxTokens,
		thinkingLevelMap: { ...MEASURED.thinkingLevelMap },
		samplingParams: { ...MEASURED.samplingParams },
		cost: { ...MEASURED.cost },
		compat: { ...MEASURED.compat },
	};
}

const SUBQ_MODELS: readonly Model<"openai-completions">[] = [
	subqModel("subq-savant-latest", "SubQ Savant (latest)"),
	subqModel("subq-savant-1.4", MEASURED.name),
];

/**
 * Builds the provider. `apiKey` is the Worker secret, read once when the Durable
 * Object starts; a missing key is not an error here — the provider simply
 * reports itself unconfigured and a prompt settles `unanswered` with reason
 * `no_model`, which is easier to diagnose than a thrown startup error.
 */
export function createSubqProvider(apiKey: string | undefined) {
	return createProvider({
		id: SUBQ_PROVIDER_ID,
		name: "SubQ",
		baseUrl: SUBQ_BASE_URL,
		auth: {
			apiKey: {
				name: "SubQ API key",
				async resolve() {
					if (apiKey === undefined || apiKey === "") return undefined;
					return { auth: { apiKey }, source: "SUBQ_API_KEY" };
				},
			},
		},
		models: SUBQ_MODELS,
		api: openAICompletionsApi(),
	});
}

/** A `Models` collection holding just SubQ, ready for `Harness.open`. */
export function createSubqModels(apiKey: string | undefined): Models {
	const models = createModels();
	models.setProvider(createSubqProvider(apiKey));
	return models;
}
