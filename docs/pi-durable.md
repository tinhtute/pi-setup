# Pi Durable

Working note. What `@earendil-works/pi-durable` is, how its durability actually
works, and what it does not do. Notes only — nothing here is installed by
`setup/install.sh`, and Pi Durable does not replace the Pi coding agent.

Re-checked against `@earendil-works/pi-durable@1.5.2` on 2026-11-19, the same
minor as the `@earendil-works/pi-coding-agent@1.5.2` this repo now runs.
Official sources only: the published package, its CHANGELOG, and the Earendil
repository. The exception is
[Durable side effects](#durable-side-effects-what-survives-a-crash-mid-tool-call),
which compares Pi with two other implementations and therefore cites their
documentation, named inline.

## What it is

A durable agent harness: a library for building agent applications that outlive
the process running them. Conversations, model turns, tool calls and application
state are committed to storage **before** anything is shown. If the process
dies, a new process opens the same storage and continues from the last
checkpoint.

It shipped with Pi 1.0 on 2026-10-01 as an experimental package (MIT). The
positioning in the announcement is explicit: it does not replace the coding
agent, which stays a terminal TUI driven by one person on one machine; Pi Durable
is the framework you build agentic applications with, coding agents included. It
shares `pi-ai` (model access) and `@earendil-works/chord` (documents,
cancellation, telemetry context) with the coding agent.

The API changes between releases. Treat any code in these notes as a sketch.

## Changes in 1.5 that matter here

1.5.0 is a breaking release, so 1.4.0 sample code does not compile. The parts
that change how an integration is shaped:

- Tool schemas come from `@earendil-works/pi-schema` (`obj`, `str`, `num`), not
  `@earendil-works/pi-ai`'s TypeBox re-export; `typebox` is no longer a
  dependency.
- `Storage.commit(batches, receive, context)` replaces
  `commit(writes, adopt, context)`: one call stores a group of commits, each its
  own atomic commit, and reports `{ stored, refused? }`. Custom backends must
  migrate; `commitWrites()` from `/testing` seeds a storage the old way.
- `watchEvents()` and the `AgentEvent` stream are gone. Clients render committed
  state from `watch()` instead, so every fact a renderer needs lives in the
  conversation view rather than in an event type.
- A conversation view's `entries` is a window (50 at attach, up to 100), not the
  whole transcript; older entries are paged with `entries()`.
- Streamed progress is stored in batches: watchers see each update at once, but
  storage receives them with the next dependent commit and at latest after
  `settings.progress.persistWithinMs` (default 1,000 ms). Set it to `0` for the
  old one-write-per-partial behaviour.
- A task cut off `settings.restartLimit` times in a row now **ends** (with
  diagnostic code `restart_limit`, reported as `task_interrupted`) instead of
  being parked for `retry()`; recover by resuming the work with
  `session.continue()` or a new submission.

## Core model

| Concept | What it is |
| --- | --- |
| Harness | One open storage plus the machinery that runs agents on it. `Harness.open(storage, { models, registry, env }, context)` |
| Conversation | A transcript of immutable entries. `root()` creates it on first use; `fork(entryId)` shares history without copying |
| Entry | One record: `pi.user`, `pi.assistant`, `pi.tool-result`, `pi.system`, `pi.reset`, or your own kind |
| Commit | One atomic write. `conversation.commit((tx) => ...)` appends entries, edits documents and creates tasks together — all or nothing |
| Document | Typed JSON state stored beside the transcript and changed in the same commits, so it cannot disagree with it (`defineDoc`) |
| Task | A durable state machine with a checkpoint per step, phases, timers that survive restarts, and an owner |
| Submission | Input handed to a conversation (`submit`), with a `requestId` for exactly-once, and `wait()` for the settlement |
| Extension | Named bundle of prompt sections, tools, hooks, wraps and tasks |
| Registry | The extensions this process installed. Mutable while the harness runs |
| Agent | Per-conversation model, thinking level, extensions, tools, instructions and cwd — stored as names, resolved on use |

Two vocabulary notes, because the same thing has three names across the stack:
Pi Durable says *conversation*, the Cloudflare `PiHarness` wrapper says *session*
(root id `"1"`), and some third-party write-ups say *lane* — a word that appears
nowhere in 1.5.2's README or `dist`. See
[pi-durable-cloudflare.md](pi-durable-cloudflare.md#vocabulary).

## Durability semantics

These are the behaviours that matter, and they are what make the design
different from "write a JSON file at the end of the turn":

- Model request cut off mid-stream: the partial answer stays in the transcript,
  marked aborted, and the request is sent again — it counts as a failed attempt
  under `settings.retry`, so it waits for the backoff first. With no retry left
  the run ends unanswered with reason `interrupted`. How much of the stream
  survives is bounded by `settings.progress.persistWithinMs` (default 1,000 ms).
- Work that keeps crashing its process ends instead of looping: after
  `settings.restartLimit` cuts in a row (default 5) a tool call gets a
  `restart_limit` error result and a model request ends its run `restart_limit`.
- Tool cut off: it reruns **only** if it declares `replay: "safe"`. Otherwise the
  model is told the call was interrupted, with the output stored so far, and
  decides what to do.
- `requestId` on a submission makes it exactly-once: a client that retries after
  a crash gets the original submission back instead of asking twice.
- Aborts cascade bottom-up through the ownership tree. Each task cleans up its
  own effects in `abort` — the canonical example is refunding a payment whose
  sibling failed (`policy: "failFast"`).
- Tasks are foreground by default (the conversation is idle only when they
  finish) or background (`background: true`, survives the Esc that aborts the
  turn).
- Hooks can run again after a crash, so a hook that makes a decision stores it in
  a memo (`api.memo`), where the first write wins.
- Sleep deadlines are stored on an injected clock, so every process that opens
  one storage must use the same clock. With `onWake`, the harness arms no timer
  for sleeps at all; it tells the host what `harness.wake()` says and the host
  keeps the alarm. (The Node environment, file watcher and image worker still
  keep their own timers.)

## Durable side effects: what survives a crash mid-tool-call

The question a durable agent lives or dies on is narrower than "is the session
stored": a tool call was dispatched, the process died before its result landed,
and the next process has to decide. Every implementation below has an answer,
and none of them promises exactly-once **effects**. The durable layer records
that a call was dispatched — exactly-once **intent** — and the side effect is
made safe by an idempotency key the tool owns.

| | Interrupted tool call | What is actually guaranteed |
| --- | --- | --- |
| Pi Durable | Reruns **only** if the tool declares `replay: "safe"`; otherwise the model is told the call was interrupted, with the output stored so far | Exactly-once submission via `requestId`; effects belong to the tool |
| deepseek-harness `session-checkpoint-policy` | Never auto-retries. Recovery stores `TOOL_OUTCOME_UNKNOWN`, and the model must verify state or ask a human | "Durable execution intent, not exactly-once effects" |
| Cloudflare Agents / Think | A restart mid-reply recovers the *turn* instead of reading a half-written message; a pending approval survives because the waiting call is part of the stored message | Turn and message level only; the docs claim no tool-level idempotency |

### Checkpoint ordering

deepseek-harness is the clearest worked example, because it names one barrier
per event that must not be lost. All three come *before* the thing they protect:

1. **Before the model request** — the buffered request is flushed before the
   adapter stream is constructed, so a crash cannot replay an unpersisted
   request.
2. **Before the top-level tool body** — the recorded call is durable before any
   external effect can happen; a nested dispatch reuses the outer call's
   checkpoint rather than creating its own.
3. **At `agent/pre-step`** — the preceding step's response and its ordered tool
   results are flushed before the next request is derived.

Two details are worth copying whatever the harness:

- A checkpoint rejection is **fail-closed**: the model adapter or tool body does
  not run when the durable write fails.
- A cancellation that lands while a checkpoint flush is pending returns a
  canonical `ABORTED_BEFORE_DISPATCH` result instead of entering the tool body.

### Rules for a Pi Durable integration

1. **Barrier before the side effect, not after.** Write the call, run the tool,
   write the result. The batching window is the loss window: with
   `settings.progress.persistWithinMs` at its 1,000 ms default, a side-effecting
   tool started inside an unflushed window can be lost entirely.
2. **The idempotency key is the durable call id**, never a timestamp or a random
   value. deepseek-harness states the rule plainly: forward the call id to any
   provider that accepts an idempotency key. Without a stable key, no amount of
   durability reaches the effect layer.
3. **Unknown is not a retry.** After a resume the first action is a verification
   read — does the branch exist, did the row land, was the mail accepted — and
   only then a decision. Pi hands that decision to the model, which is the right
   level, but the model needs to be told to verify; left alone it retries.
4. **`replay: "safe"` is for pure reads only.** Never for a deploy, a payment, an
   email, a merge or a `git push`. A wrong declaration silently converts the
   safety net into the hazard.
5. **An approval gate belongs in the durable record**, not in UI state. Cloudflare
   gets this right: the waiting call lives in the stored message, so a restart
   cannot skip the human. On Pi the gate is a `beforeTool` hook plus `api.memo`,
   and `api.memo` is also what keeps a hook that runs again after a crash from
   deciding twice.

### Where the sources disagree

- **Pi reruns a `replay: "safe"` tool automatically; deepseek-harness does not
  retry even then.** The difference is real. An automatic rerun saves a
  round-trip for a cheap pure read, but "safe" is the tool author's claim, and a
  wrong claim turns the rerun into damage. Lean on Pi's behaviour when you own
  the tool, and on the no-retry rule when the tool arrives from someone else's
  MCP server.
- **Cloudflare's "durable" is not Pi Durable's "durable".** Cloudflare keeps the
  transcript and the turn alive across hibernate; it says nothing about tool
  effects. Reading its session docs as a tool-level guarantee is a
  misunderstanding.

Re-checked 2026-11-25 against the sources named below. The deepseek-harness
README was the only source two of three search providers agreed on; the
remaining hits were single-provider blog posts and were not used.

## Storage

| Backend | Import | Notes |
| --- | --- | --- |
| Memory | `MemoryStorage` | Nothing persisted |
| IndexedDB | `IndexedDbStorage.open(name)` | Browser. One owner at a time — wrap in a Web Lock rather than opening it in two tabs |
| SQLite | `openNodeSqliteStorage(path)` | One file, WAL, `synchronous = NORMAL`: commits survive process crashes, the newest may be lost on power or host failure |
| JSONL | `openNodeJsonlStorage(dir, context)` | Append-only, `{ fsync: true }` to flush before each commit marker. Keeps the whole history in memory too — use SQLite for long runs |
| Cloudflare Durable Object | `openDurableObjectSqliteStorage(ctx.storage)` | The DO's SQLite; Pi commits are storage transactions |

- Only the working set stays in memory: active transcripts, live tasks, pending
  submissions. Compaction bounds an active transcript, so a conversation of tens
  of thousands of messages still fits.
- **One process owns a storage at a time.** There is no cross-process locking.
  Other clients attach to the process that owns it.
- The interface is small enough to reimplement on a key-value store or Postgres,
  and the package ships a conformance suite for checking a backend.
- SQLite can namespace its tables (`{ prefix: "pi_" }`) so it can share a
  database with someone else's schema. Changing the prefix does not migrate
  existing data.
- The portable SQLite and JSONL cores use no Node APIs, so they run on Bun or in
  a Durable Object given a small adapter.

## Execution environments

Tools that need files or a shell get them from an execution environment. The
package ships a Node environment (`NodeExecutionEnv({ cwd })`); the interface is
small, so a remote one is possible. The `env` function builds the environment per
tool call from the conversation's cwd, which means **the harness can run on one
machine while its tools run on another**, and each conversation can run in a
different place. That is the property worth remembering when thinking about
which machine the code lives on — see
[multi-machine-continuity.md](multi-machine-continuity.md).

## Compaction and reset

Compaction is a task like any other: a background summary starts at
`backgroundTokens` before the limit, the conversation only waits at
`reserveTokens`, and the summary lands at the next turn boundary. If a provider
still rejects a request as too long, the harness compacts and retries once. Older
messages always stay in storage.

`reset(handoff)` starts a new context from a handoff note, and a tool can request
the same by returning `control: { handoff }`. Nothing is deleted, so a second
tool can still search the whole history — the basis for agents that hand off to
themselves and look things up later.

## Multiplayer and UI

Everything a UI needs is committed state, so any number of clients can attach to
any conversation: a value first, then each commit with its exact operations
(small, socket-friendly), which a client applies with `applyImmutable()` from
`@earendil-works/chord/delta`. The watch lives in memory, so a restarted process
means a new watch; a reconnect is cheap because the value is a window and
`watch(from)` sends only the entries a client missed. `submit(..., { whenBusy:
"steer" })` joins the running work after the current tool round; the default
queues a follow-up as its own run.

## Size and examples

About 15,000 lines of source without tests (~150k tokens for GPT, ~250k for
Claude); the storage backends alone are about 3,000 lines that a typical
integration never needs to read. The announcement ships two demos: a small coding
agent and a vacation planner (~1,300 lines of TypeScript, mostly TUI).
Thirty-plus worked examples live in `packages/durable/test/examples` in the Pi
repository.

## Limits

Pi Durable itself:

- Experimental; the API moves between releases.
- No built-in approval or permission step for tool calls; build one with a
  [`beforeTool` hook plus `api.memo`](https://earendil.com/posts/pi-durable/).
- No persisted cursor: a watch is in-memory and starts from a window of entries,
  not an event log you can seek.
- `abort()` waits until the conversation is idle; a tool that ignores its signal
  keeps it busy.
- No conversation deletion.
- A Pi minor is one-way for storage: a conversation written by 1.5 is unreadable
  to 1.4.
- TypeScript by choice ("the easiest way to bootstrap this"), with a Rust port
  not ruled out.

Cloudflare `PiHarness` (Agents SDK, beta) adds its own, listed in
[pi-durable-cloudflare.md](pi-durable-cloudflare.md#limits-cloudflare-documents):
one model request streaming over 15 minutes can be cut off by the alarm
boundary, background completion is noticed up to 30 seconds late, and a running
session does not drain on eviction.

## Sources

- Pi Durable announcement — <https://earendil.com/posts/pi-durable/>
- `@earendil-works/pi-durable@1.5.2` `README.md` (storage backends, `onWake`,
  restart limit) and `CHANGELOG.md` (1.5.0 breaking changes, 1.5.1, 1.5.2) —
  <https://www.npmjs.com/package/@earendil-works/pi-durable>
- `packages/durable/README.md` at tag `v1.5.2` —
  <https://github.com/earendil-works/pi/blob/v1.5.2/packages/durable/README.md>
- Cloudflare Agents docs, Pi harness (limitations) —
  <https://developers.cloudflare.com/agents/harnesses/pi/>
- deepseek-harness `session-checkpoint-policy` README (checkpoint barriers,
  `TOOL_OUTCOME_UNKNOWN`, the intent-versus-effects rule) —
  <https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/session/session-checkpoint-policy/README.md>
- Cloudflare Agents docs, Sessions (a session is the transcript, stored in the
  Durable Object's SQLite, turn recovery on restart) —
  <https://developers.cloudflare.com/agents/concepts/sessions>
