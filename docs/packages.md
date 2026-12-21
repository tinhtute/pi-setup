# Packages

`config/settings.json` lists the packages this setup keeps. Seven were measured
against 158 sessions of real tool usage; `@heyhuynhgiabuu/pi-pretty` was added by
choice:

| Package | Why it stays |
| :--- | :--- |
| `pi-web-access` | `web_search`, `fetch_content`, `source_check` |
| `@tintinweb/pi-tasks` | `Task*` tools, task widget, `/tasks`; replaced `@juicesharp/rpiv-todo` on 2026-11-18 |
| `@juicesharp/rpiv-ask-user-question` | `ask_user_question` |
| `pi-subagents@0.90.0` | `subagent`, `bg_wait`, FleetView |
| `@narumitw/pi-goal` | `goal_*` tools and `/goal` |
| `@heyhuynhgiabuu/pi-pretty` | message and tool rendering (see [pi-pretty.md](pi-pretty.md)); re-registers `read`/`bash`/`find`/`grep`, owns no header or footer |
| `git:github.com/johnlindquist/pi-emphasis@f884b73…` | the reply-style contract: `[[Done]]` pills, label icons, tree lines. Kept as a git package pinned to a commit on the owner's call, so an upstream push cannot change how replies look mid-week |

`pi-tasks` runs standalone here: `TaskExecute` and auto-cascade speak
`@tintinweb/pi-subagents`' RPC (`subagents:rpc:ping` / `:spawn` / `:consume`), while
`pi-subagents@0.90.0` answers on `subagents:rpc:v1:*`. Until
[tintinweb/pi-tasks#50](https://github.com/tintinweb/pi-tasks/issues/50) lands an
adapter, those two tools report that no subagent backend is present. Task storage
is set to `session-global` in `~/.pi/agent/tasks-config.json`, so task files live
under the agent dir instead of a `.pi/tasks/` in every repository.

Restart Pi or run `/reload` after changing the package selection. Packages that
were measured and dropped live in [history.md](history.md).

## Worker agents

No custom agent profile is shipped. `pi-subagents`' own `worker` is used as-is, with its
strict allowlist (`read, grep, find, ls, bash, edit, write, contact_supervisor`).

Children still run with an unrestricted `bash` in the parent environment — use
`worktree: true` for write isolation.

## Peer dependencies (`typebox`)

`@juicesharp/rpiv-ask-user-question` imports `typebox` but only declares it as a
**peer** dependency. npm does not install peers transitively, and pi's package
manager does not either, so the extension dies at load with
`Cannot find module 'typebox'` — and the failure is invisible: `ask_user_question`
simply is not in the tool list, with no error in the TUI.

`setup/install.sh` installs it into pi's own tree (`~/.pi/agent/npm`), because that
is the `node_modules` the extension resolves from. It pins the version pi itself
bundles (read from `pi-coding-agent/node_modules/typebox`) rather than taking
npm's latest: two TypeBox copies in one process mean the registered parameter
schema is not the one pi validates against, and the tool registers but never
reaches the model's tool list.

Note that `ask_user_question` is deliberately stripped in non-interactive runs
(`pi --print`, RPC without a UI). The extension reconciles the active set against
`ctx.hasUI` on every turn, so its absence there is expected, not a break.

## Reply style (pi-emphasis) and AGENTS.md

`pi-emphasis` supplies the reply contract that used to live in a global
`AGENTS.md`: label every reply, name states with a fixed pill vocabulary, give
every red or yellow pill the action it needs. `~/.pi/agent/AGENTS.md` was emptied
when that contract moved into the extension, and nothing in this repo installs an
`AGENTS.md` — `tests/test-package-selection.mjs` keeps it that way, because two
homes for one contract is how the file ends up contradicting the renderer.
