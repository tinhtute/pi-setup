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
