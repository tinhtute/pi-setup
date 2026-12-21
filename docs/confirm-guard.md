# Confirm guard

`extensions/confirm-guard/` gates destructive bash commands: when a command
matches a pattern, Pi asks before it runs. The agent runs `bash` freely, and
some commands have no local undo — `git push` publishes to a remote.

```text
│  Bash command
│
│  This command matches a confirm-guard pattern.
│
│  git push origin main
│
│  cwd: ~/Lab/pi-setup
│
│  Do you want to proceed?
│
│  > 1. Yes                            run it this once
│    2. No                                do not run it
│
│  enter to confirm · esc to cancel · ↑↓ to choose
```

Enter accepts (Yes is preselected), Escape cancels. Declining does not fail
silently: the tool is blocked and the model receives the reason, so it asks you
instead of retrying.

## Shape and position

The dialog is copied from a real Claude Code permission prompt, measured rather
than guessed (OCR plus pixel sampling of a screenshot): a continuous dim rail
instead of a box, an emphasis-coloured title, muted metadata, the command as
plain bright text, and the selection in the emphasis colour. Five registers, no
frames, no background fills — the command has to be the most legible thing in
the dialog, because it is the thing you are agreeing to. The dialog takes the
editor slot and fills it: rail, two-column gutter, then the text, so it looks
the same on an 80-column terminal as on a 200-column one.

Position matters as much as the shape. The dialog is not an overlay: an overlay
floats in the middle of the screen, covering the conversation and detached from
it. It is pushed into the editor slot instead, so it appears directly below the
last message and directly above the footer — the same place Claude Code puts
its permission prompt. Declining or accepting removes it and restores the input
line where it was.

## Colour by role, not by hex

Colours come from theme tokens, so `/theme` repaints the dialog: the rail and
the hints are `dim`, metadata is `muted`, the command is `text`, and the
emphasis register — title, `>` pointer, selected option — is the theme's
`accent`. The *token* is chosen by role: the emphasis token must be brighter
than the rail. In some themes `accent` is darker than `dim` — the bundled
`themes/cyan.json` is exactly that case (`#4d788e` accent against a `#7e888e`
rail) — which made the selected option render dimmer than the hint text under
it; there `border` carries the emphasis instead. Everything sampled from Claude
Code's prompt originally: `border` on the generated system theme is a blue-cyan
`#56a2c7`, the wrong colour family next to a violet prompt.

`tests/test-confirm-guard.mjs` renders against every theme and asserts the
luminance ordering, not just that the colours differ.

## Patterns

Patterns live in `~/.pi/agent/confirm-guard.json`; the file is optional and
defaults to `["git push"]` when absent:

```json
{ "patterns": ["git push", "rm -rf", "git reset --hard"] }
```

`/confirm-guard status` shows the active list and where it came from;
`/confirm-guard reload` re-reads it without restarting Pi. The path honours
`PI_CODING_AGENT_DIR`, the same variable `setup/install.sh` uses.

**Turning the dialog off at launch.** An orchestrator that runs Pi unattended
in a TUI pane, and already gates these commands itself, can turn the dialog off
for that one Pi process with `--confirm-guard-allow` — `all`, or a
comma-separated list of configured patterns that pass without asking (others
still prompt):

```sh
pi --confirm-guard-allow "git push"
```

Launchers that cannot add arguments can set `PI_CONFIRM_GUARD_ALLOW` with the
same value; the flag wins when both are set. Without either, nothing changes.
There is no tool, file or slash command that turns it on mid-session, and
`/confirm-guard status` shows whether the bypass is active and for which
patterns. Two caveats: Pi rejects the flag as an unknown option when this
extension is not loaded, so pass it only where the extension is installed (the
variable is harmless everywhere); and the variable is inherited by every child
process, including a `pi` the agent starts from `bash`, while the flag is not.

## Deliberate limits

- **Literal, case-sensitive substring matching.** No regex, no shell. `git p.sh`
  does not match `git push`, and `GIT PUSH` does not either. Whitespace runs are
  collapsed first, so `git  push` and `git\tpush` cannot slip past. Because it
  is a plain substring, chained commands are covered (`echo hi && git push`
  matches) and so is the rare false positive (`echo "git push is fine"` also
  matches). Erring toward one extra prompt was the deliberate choice; a shell
  parser would be the alternative and a much larger surface. `git -C /repo push`
  is the known gap — no substring can see it, so add `"push"` or `"git -C"` if
  you use it.
- **TUI only.** Under `pi -p`, `--mode rpc`, `--mode json` nothing is asked:
  there is no one at the keyboard, and a prompt that waits forever is worse than
  running the command. The guard protects you at the terminal, not automation.
- **A broken config never disables the guard.** Invalid JSON, a wrong shape, an
  empty list, or an unreadable file all fall back to the default patterns and
  report the problem; emptying the file cannot silently turn confirmation off.
- **The dialog is inert.** Commands are agent-authored, so control bytes and
  newlines are stripped and long commands truncated before display — otherwise
  a crafted command could repaint the prompt and show you something other than
  what runs.
