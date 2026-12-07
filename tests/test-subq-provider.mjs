// Run from the repo root: node tests/test-subq-provider.mjs
//
// Drives the real extension through jiti, the same way the other extension tests in this
// repo load TS. `fetch` is stubbed, so no request leaves the machine and no SubQ key is
// needed.
//
// Contract:
//   R1  the provider registers as `subq` on the SubQ endpoint, seeded with Savant,
//   R2  no network → the seed is returned and nothing is fetched,
//   R3  no stored credential → the seed is returned and nothing is fetched,
//   R4  a /models answer replaces the list: measured ids keep their metadata, id
//       unmeasured ids register with the conservative profile, Snap stays out,
//   R5  the request carries the bearer key and the caller's abort signal,
//   R6  a failing catalog costs the new ids, never the seeded model.
import assert from "node:assert/strict";
import { resolve } from "node:path";

import { jitiEntry, load, piAliases } from "./lib/pi-modules.mjs";

const { createJiti } = await load(jitiEntry);
const jiti = createJiti(import.meta.url, { alias: { ...piAliases } });

const factory = (await jiti.import(resolve("extensions/subq-provider/index.ts"))).default;
const catalog = await jiti.import(resolve("extensions/subq-provider/lib/catalog.ts"));

const SAVANT = "subq-savant-1.4";

/** Register the extension against a fake api and return what it registered. */
function register() {
	let registered = null;
	factory({
		registerProvider(id, config) {
			registered = { id, config };
		},
	});
	assert.ok(registered, "the factory must call pi.registerProvider");
	return registered;
}

/** Call refreshModels with a stubbed fetch; returns the models and the calls made. */
async function refresh(context, respond) {
	const calls = [];
	const original = globalThis.fetch;
	globalThis.fetch = async (url, options) => {
		calls.push({ url: String(url), options });
		return respond(String(url), options);
	};
	try {
		const models = await register().config.refreshModels({
			allowNetwork: true,
			signal: new AbortController().signal,
			credential: { type: "api_key", key: "test-key" },
			...context,
		});
		return { models, calls };
	} finally {
		globalThis.fetch = original;
	}
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {
	status,
	headers: { "content-type": "application/json" },
});

let failures = 0;
async function test(name, fn) {
	try {
		await fn();
		console.log(`  ok   ${name}`);
	} catch (error) {
		failures += 1;
		console.error(`  FAIL ${name}\n       ${error.message}`);
	}
}

const { id, config } = register();

// R1 — registration
await test("R1 registers subq on the SubQ endpoint, seeded with Savant", () => {
	assert.equal(id, "subq");
	assert.equal(config.name, "SubQ");
	assert.equal(config.baseUrl, catalog.BASE_URL);
	assert.equal(config.api, "openai-completions");
	assert.deepEqual(config.models.map((model) => model.id), [SAVANT]);
	assert.equal(config.models[0].contextWindow, 4_194_304);
	assert.equal(config.models[0].samplingParams.temperature, 1);
	assert.deepEqual(config.models[0].thinkingLevelMap, {
		minimal: "low",
		low: "low",
		medium: "high",
		high: "high",
		xhigh: "max",
		max: "max",
	});
});

// R2 — offline
await test("R2 no network returns the seed without a request", async () => {
	const { models, calls } = await refresh({ allowNetwork: false }, () => json({ data: [] }));
	assert.deepEqual(models.map((model) => model.id), [SAVANT]);
	assert.equal(calls.length, 0);
});

// R3 — no credential
await test("R3 no credential returns the seed without a request", async () => {
	const { models, calls } = await refresh({ credential: undefined }, () => json({ data: [] }));
	assert.deepEqual(models.map((model) => model.id), [SAVANT]);
	assert.equal(calls.length, 0);
});

// R4 — discovery
await test("R4 /models replaces the list, keeps measurements, drops Snap", async () => {
	const { models } = await refresh({}, () => json({
		object: "list",
		data: [
			{ id: "subq-snap-1.3", name: "SubQ Snap 1.3" },
			{ id: "subq-savant-1.5", name: "SubQ Savant 1.5" },
			{ id: SAVANT, name: "SubQ Savant 1.4 (renamed upstream)" },
		],
	}));
	assert.deepEqual(models.map((model) => model.id), [SAVANT, "subq-savant-1.5"],
		"the measured model sorts first and Snap is filtered out");
	const savant = models[0];
	assert.equal(savant.name, "SubQ Savant 1.4", "a rename must not drop the measured metadata");
	assert.equal(savant.contextWindow, 4_194_304);
	assert.equal(savant.cost.output, 0.5);
	const unmeasured = models[1];
	assert.equal(unmeasured.name, "SubQ Savant 1.5");
	assert.equal(unmeasured.reasoning, false);
	assert.equal(unmeasured.contextWindow, 128_000);
	assert.equal(unmeasured.samplingParams.temperature, 1);
});

// R4b — alias
await test("R4b subq-savant-latest borrows the measured metadata", async () => {
	const { models } = await refresh({}, () => json({
		data: [
			{ id: "subq-savant-latest", name: "SubQ Savant Latest" },
			{ id: SAVANT, name: "SubQ Savant 1.4" },
			{ id: "subq-unmeasured-9", name: "Unmeasured" },
		],
	}));
	assert.deepEqual(models.map((model) => model.id), [SAVANT, "subq-savant-latest", "subq-unmeasured-9"],
		"an alias sorts with the measured models, not with the unmeasured ones");
	const alias = models.find((model) => model.id === "subq-savant-latest");
	assert.equal(alias.reasoning, true, "the alias must not hide Savant's reasoning");
	assert.equal(alias.contextWindow, 4_194_304);
	assert.equal(alias.cost.output, 0.5);
	assert.equal(alias.name, "SubQ Savant Latest", "the alias keeps the API's display name");
	assert.deepEqual(alias.thinkingLevelMap, models[0].thinkingLevelMap);
});

// R5 — request shape
await test("R5 the request carries the bearer key and the caller's signal", async () => {
	const controller = new AbortController();
	const { calls } = await refresh({ signal: controller.signal }, () => json({ data: [] }));
	assert.equal(calls.length, 1);
	assert.equal(calls[0].url, "https://api.subq.ai/v1/models");
	assert.equal(calls[0].options.headers.Authorization, "Bearer test-key");
	assert.equal(calls[0].options.signal, controller.signal);
});

// R6 — failure
await test("R6 a failing catalog returns the seed instead of throwing", async () => {
	const { models } = await refresh({}, () => json({ error: "unauthorized" }, 401));
	assert.deepEqual(models.map((model) => model.id), [SAVANT]);
});

await test("R6 an unreachable host also returns the seed", async () => {
	const { models } = await refresh({}, () => {
		throw new Error("ECONNREFUSED");
	});
	assert.deepEqual(models.map((model) => model.id), [SAVANT]);
});

if (failures > 0) {
	console.error(`\n${failures} failure(s)`);
	process.exit(1);
}
console.log("PASS: subq provider registration, offline seed, discovery mapping, request shape, failure fallback");
