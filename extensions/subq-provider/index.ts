// SubQ provider — Savant chat, with the model list read from SubQ's own API.
//
// `config/models.json` can declare a static endpoint, but SubQ adds and retires model
// versions on its own schedule: `subq-snap-1.2` was deprecated on 2026-12-04 while the
// community package still pins it. A `refreshModels` provider asks
// `GET https://api.subq.ai/v1/models` instead, so a new Savant version shows up in
// `/model` after pi refreshes, with no edit here.
//
// The failure modes are chosen so the provider never disappears:
//   • no network, no credential, or a non-2xx answer → the seeded Savant entry stays,
//   • ids this file has not measured register anyway, with a conservative profile,
//   • Snap is filtered out in catalog.ts: it is a Decisions API model, not chat.
//
// See extensions/subq-provider/lib/catalog.ts for the metadata table.

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { BASE_URL, FALLBACK_MODELS, fetchCatalog } from "./lib/catalog.ts";

export default function subqProvider(pi: ExtensionAPI): void {
	pi.registerProvider("subq", {
		name: "SubQ",
		baseUrl: BASE_URL,
		api: "openai-completions",
		models: FALLBACK_MODELS,
		async refreshModels(context) {
			if (!context.allowNetwork) return FALLBACK_MODELS;
			const credential = context.credential;
			const apiKey = credential?.type === "api_key" ? credential.key : undefined;
			if (apiKey === undefined || apiKey === "") return FALLBACK_MODELS;
			try {
				const models = await fetchCatalog({
					apiKey,
					baseUrl: context.baseUrl ?? BASE_URL,
					signal: context.signal,
				});
				return models.length > 0 ? models : FALLBACK_MODELS;
			} catch {
				// A dead catalog costs the unmeasured ids, not the seeded one.
				return FALLBACK_MODELS;
			}
		},
	});
}
