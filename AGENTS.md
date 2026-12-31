# Agents

<!-- ZHRN:BEGIN -->
## Harness

Start from the requested outcome; the repository is the system of record. Read `.monows/WORKFLOW.md` and only the material the task needs.

- Answers, reviews, diagnoses, plans, and status reports are read-only.
- A bounded change needs no plan: implement and validate.
- Use one `.monows/plans/active/` file when work spans sessions, has dependencies, or needs recovery; move it to `.monows/plans/completed/` only after validation.
- Before adding an externally observable policy, find its repository authority; IF materially different choices remain open → stop before edits (a configurable default is not authority).
- Claim completion only with executable or observable evidence.

`zhrn` installs, updates, and uninstalls the harness; `zhrn plan` moves a plan one appended block line per transition. There is no task database. There is no parallel control-plane state.
<!-- ZHRN:END -->

## Provider capability data

Model capability — reasoning levels, input modalities, cost — lives in two places on
purpose: the `adaption-pi-plugin` clone, on branch `feat/newer-model-thinking-levels`, and
`config/models.json` as `modelOverrides`, which is the guard against a `pi update` reset.
The exported patch is in `patches/`; the fork carrying the branch is
`baroitrung/adaption-pi-plugin`.

Never map a thinking level from a 200 alone. Probe one request per level, confirm the
model emits reasoning tokens, then `pi update --models` and re-run
`pi --list-models adaption`. The map, the probe table, and that refresh step belong in
[docs/providers.md](docs/providers.md).
