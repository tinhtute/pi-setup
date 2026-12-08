// Secrets come from `wrangler secret put` in production and from `.dev.vars`
// locally. `wrangler types` only knows about them when a local `.dev.vars`
// exists, so this is a local shape rather than a global `Env` declaration: the
// code compiles whether or not the generated types already include them.
export type AppEnv = Env & {
	readonly SUBQ_API_KEY?: string | undefined;
	readonly API_TOKEN?: string | undefined;
};
