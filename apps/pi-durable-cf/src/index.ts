// HTTP front door: one URL session id → one Durable Object → one Pi session tree.
//
// The Worker owns authentication and routing; it never talks to a model. Every
// request is answered by the object, so anything a request starts is durably
// committed before this Worker returns.

import type { Assistant } from "./agent";
import type { AppEnv } from "./env";

export { Assistant } from "./agent";

type Route = {
	session: string;
	action: "prompt" | "transcript" | "pending" | "abort";
};

const ROUTE = /^\/sessions\/([^/]{1,200})\/(prompt|transcript|pending|abort)$/;

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body, null, 2) + "\n", {
		status,
		headers: { "content-type": "application/json; charset=utf-8" },
	});
}

/**
 * Constant-time bearer check. Compares digests rather than raw strings so the
 * comparison time does not depend on where the first difference is; both sides
 * are already public-length-unknown, and SHA-256 gives equal-length inputs.
 */
async function authorized(request: Request, expected: string): Promise<boolean> {
	const header = request.headers.get("authorization") ?? "";
	const provided = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
	if (provided === "" || expected === "") return false;
	const encoder = new TextEncoder();
	const [a, b] = await Promise.all([
		crypto.subtle.digest("SHA-256", encoder.encode(provided)),
		crypto.subtle.digest("SHA-256", encoder.encode(expected)),
	]);
	const left = new Uint8Array(a);
	const right = new Uint8Array(b);
	let diff = 0;
	for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
	return diff === 0;
}

function parseRoute(pathname: string): Route | undefined {
	const match = ROUTE.exec(pathname);
	if (match === null) return undefined;
	const [, rawSession, action] = match;
	if (rawSession === undefined || action === undefined) return undefined;
	let session: string;
	try {
		session = decodeURIComponent(rawSession);
	} catch {
		return undefined;
	}
	if (session === "" || session === "." || session === "..") return undefined;
	return { session, action: action as Route["action"] };
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);

		if (url.pathname === "/health") {
			return json({ ok: true, worker: "pi-durable-cf" });
		}

		const bearer = (env as AppEnv).API_TOKEN;
		if (bearer === undefined || bearer === "") {
			return json({ error: "API_TOKEN is not set; refusing every request" }, 503);
		}
		if (!(await authorized(request, bearer))) {
			return json({ error: "unauthorized" }, 401);
		}

		const route = parseRoute(url.pathname);
		if (route === undefined) {
			return json({ error: "not found" }, 404);
		}

		const stub = env.Assistant.get(env.Assistant.idFromName(route.session));

		switch (route.action) {
			case "prompt": {
				if (request.method !== "POST") return json({ error: "use POST" }, 405);
				let body: unknown;
				try {
					body = await request.json();
				} catch {
					return json({ error: "body must be JSON" }, 400);
				}
				const prompt =
					typeof body === "object" && body !== null && "prompt" in body
						? (body as { prompt?: unknown }).prompt
						: undefined;
				if (typeof prompt !== "string" || prompt.trim() === "") {
					return json({ error: 'body must be {"prompt": "<text>"}' }, 400);
				}
				return json(await stub.prompt(prompt));
			}
			case "transcript":
				if (request.method !== "GET") return json({ error: "use GET" }, 405);
				return json(await stub.transcript());
			case "pending":
				if (request.method !== "GET") return json({ error: "use GET" }, 405);
				return json(await stub.pending());
			case "abort":
				if (request.method !== "POST") return json({ error: "use POST" }, 405);
				return json({ aborted: await stub.abort() });
		}
	},
} satisfies ExportedHandler<Env>;
