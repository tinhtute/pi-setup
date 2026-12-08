// One Durable Object per conversation. Pi Durable owns everything about a run —
// transcript, retries, tool calls, restart recovery — and the Agents SDK's
// Lifecycle owns the one Cloudflare alarm that wakes it again.
//
// The alarms are the part worth understanding before changing anything here:
// Pi keeps its sleeps in memory, so it reports the next time it needs a process
// through `onWake`; the harness turns that into the object's single alarm and
// completes the job when Pi has nothing to do, which is what lets the object
// hibernate. Do not arm `ctx.storage.setAlarm` yourself, and do not pass `onWake`
// to `Harness.open` — `instrument()` adds it.

import { DurableObject } from "cloudflare:workers";
import { createRegistry, Harness, type ToolRegistration } from "@earendil-works/pi-durable";
import { obj } from "@earendil-works/pi-schema";
import type { Models } from "@earendil-works/pi-ai";
import { PiHarness } from "agents/harness/pi";
import { Lifecycle } from "agents/lifecycle";
import { createSubqModels, SUBQ_DEFAULT_MODEL } from "./models";
import type { AppEnv } from "./env";

const ClockParams = obj({});

const clock: ToolRegistration<typeof ClockParams> = {
	name: "clock",
	description: "Return the current UTC time in ISO 8601.",
	parameters: ClockParams,
	// Nothing outside this object changes, so Pi may run it again after an eviction.
	replay: "safe",
	async execute() {
		return { output: [{ type: "text", text: new Date().toISOString() }] };
	},
};

/** One registry per object: Pi keeps every open Harness subscribed until it closes. */
function createAppRegistry() {
	const registry = createRegistry();
	registry.install({
		name: "app",
		sections: [
			{
				key: "app",
				tag: false,
				render: () =>
					"You are a durable assistant hosted in a Cloudflare Durable Object. " +
					"Answers survive eviction and deploys; work interrupted mid-run is resumed or reported, never silently replayed.",
			},
		],
		tools: [clock],
	});
	return registry;
}

export type PromptResult = {
	operationId: string;
	status: "done" | "unanswered";
	text: string | null;
	reason: string | null;
};

export class Assistant extends DurableObject<Env> {
	private readonly models: Models;
	private readonly registry: ReturnType<typeof createAppRegistry>;
	private readonly harness: PiHarness;
	private readonly lifecycle: Lifecycle<Env>;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.models = createSubqModels((env as AppEnv).SUBQ_API_KEY);
		this.registry = createAppRegistry();

		this.harness = new PiHarness({
			// Runs at startup and again after a storage error, so it must be safe to repeat.
			harness: ({ storage, context, instrument }) =>
				Harness.open(
					storage,
					instrument({
						models: this.models,
						registry: this.registry,
						settings: {
							// A failed run must not leave a caller's input queued forever behind it:
							// settle it `unanswered` with reason `run_failed` and let the caller retry.
							afterFailedRun: "withdraw",
						},
						// Failures that do not fail the calling operation still need a trace in
						// `wrangler tail`: a faulted task, a restart-limit cut-off, a closed store.
						onReport: (report) => {
							console.error("[pi] report", report.kind, report);
						},
					}),
					context,
				),
			defaults: {
				model: SUBQ_DEFAULT_MODEL,
				thinkingLevel: "low",
				// One run may not loop on tools forever; hitting this ends it `unanswered`.
				maxTurns: 24,
			},
			agentName: "pi-durable-cf",
		});

		this.lifecycle = Lifecycle.install(this).use(this.harness);
	}

	/**
	 * Submit a prompt and wait for the answer. The session is durably written before
	 * the model runs, so a client that disconnects does not cancel the work.
	 */
	async prompt(text: string): Promise<PromptResult> {
		const result = await this.harness.prompt(text);
		return {
			operationId: result.operationId,
			status: result.status,
			text: result.text ?? null,
			reason: result.reason ?? null,
		};
	}

	/** The session's transcript since its newest reset, as Pi stores it. */
	async transcript(): Promise<unknown[]> {
		return [...(await this.harness.messages())];
	}

	/** Not-settled operations: queued or running. */
	async pending(): Promise<unknown[]> {
		return [...(await this.harness.pending())];
	}

	/** Stop everything running in the session, withdrawing its queued inputs. */
	async abort(): Promise<boolean> {
		return this.harness.abort();
	}
}
