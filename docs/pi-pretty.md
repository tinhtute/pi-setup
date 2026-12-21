# pi-pretty: rendering and indicators

`extensions/pi-pretty/` is a vendored fork of `@heyhuynhgiabuu/pi-pretty`
(upstream v0.8.0, MIT) so its renderer can be changed without shipping a private
npm package. It styles what the TUI prints: a syntax-highlighted `read` preview,
a coloured `bash` exit summary, grouped `find`/`grep` results, and the boxed
prompt editor with a `❯` marker on user messages. It hooks internal surfaces —
patches to Pi's `AssistantMessageComponent` / `ToolExecutionComponent` / chat
`Container` — and every patch installs inside `session_start` behind
`ctx.mode === "tui"`, so `pi -p`, RPC and `--export` are unaffected. It owns
neither the header nor the footer, so `custom-banner.ts` and `custom-footer.ts`
keep their jobs, and its editor extends Pi's `CustomEditor`, which keeps
`dollar-skill.ts`'s `$skill` autocomplete.

Remove it with `pi remove npm:@heyhuynhgiabuu/pi-pretty` and drop the template
entry.

## Config

Lives in `~/.pi/agent/pi-pretty.json` (`PRETTY_*` environment variables win over
it). This repo ships it as `config/pi-pretty.json`; `install.sh` installs it when
absent and otherwise prints a diff — the live file is the one a person tunes:

```json
{
  "theme": "catppuccin-mocha",
  "workingIndicator": {
    "enabled": true, "text": ["Working…"], "mode": "shimmer",
    "low": "dim", "stops": "theme", "bold": true,
    "intervalMs": 33
  },
  "thinkingIndicator": { "enabled": true, "intervalMs": 33 },
  "prompt": { "border": "accent" }
}
```

Everything except `background.*` is read once at startup, so a config change
needs a Pi **restart**, not just `/reload`.

`theme` drives the `read` preview's syntax highlighting and must name a
**bundled Shiki** theme: the renderer validates the name and falls back to
`github-dark`, with a one-time warning, on anything else. It shipped unset for a
while, and because `settings.json`'s `theme: "system"` is not a Shiki name,
every read rendered in GitHub's palette under a violet terminal. The template
names `catppuccin-mocha` — of Shiki's 65 bundled themes, the one whose mauve
sits closest to the generated `system` accent — and `tests/test-palette-theme.mjs`
fails when the key is missing or names something Shiki does not ship. Diffs are
**not** covered: that needs the companion `@heyhuynhgiabuu/pi-diff`.

`icons` and `PRETTY_ICONS` went with the `ls` renderer: pi-pretty draws no tree
view any more, so there is no icon table left to switch off and the extension
needs no Nerd Font.

## The prompt box

`prompt.border` colours the prompt box's square frame (`┌ ┐ └ ┘` with `│` rails,
`❯` flush against the left rail). Absent, the key falls back to `"border"`, Pi's
own border token — the colour its reload box and dialogs use. The shipped
template names `"accent"` instead, so the box matches the accent the footer and
reply pills are painted with; the host used to hand the editor `borderMuted`,
which reads as a fixed grey on themes whose muted border is near-neutral. A
`#rrggbb` bypasses the theme, and anything unrecognised falls back to `"border"`.

At `thinkingLevel: "max"` the box — frame and `❯` icon — sweeps the banner's
five stops (`#22d3ee` → `#60a5fa` → `#a78bfa` → `#f472b6` → `#fb923c`) instead
of taking the level's flat red, interpolated across the box width. The list is
mirrored in `extensions/pi-pretty/src/indicator/theme-stops.ts` because an
extension cannot import another extension's entry module, and
`tests/test-palette-theme.mjs` fails if the two drift. Every other level keeps
`prompt.border`.

Outside that, the frame does **not** follow Pi's `editor.borderColor`. Pi
reassigns that field at startup and on every theme change to the current
thinking level's colour, so honouring it would mean the key never applies while
thinking is on — the `❯` icon is what carries the thinking level. With no
palette from the extension the inherited colour is used.
`extensions/pi-pretty/test/prompt-editor.test.ts` pins the token lookup, the
thinking-level assignment and the fallback.

## Working and thinking indicators

`pi-pretty` owns both rows, so this repo does not fight it with an extension. An
earlier `gradient-working.ts` called `ctx.ui.setWorkingIndicator({ frames })`
with glyph-only frames; that displaced pi-pretty's frames, and because
pi-pretty puts the **label inside its frames** (Pi's own message is blank in
that mode), the row lost the words `Working…` and kept only the icon.

Five stops, not three tiers. pi-pretty quantises a cell into `low`/`mid`/`high`
by default, which makes a wide band read as three flat blocks with visible steps
where the tiers meet. With `stops` the same intensity curve is interpolated per
cell, so neighbours differ by a few RGB units.

`stops: "theme"` means those five stops are the theme's own accent, stepped in
lightness with the accent in the middle:

```text
mix(accent,black,.42) → mix(accent,black,.20) → accent → mix(accent,white,.22) → mix(accent,white,.45)
```

On the generated `system` theme (accent `#a393d6`) that reads
`#5f557c → #8276ab → #a393d6 → #b7abdf → #ccc4e8`, and `/theme` repaints the
working row, the loader labels, and the hidden-thinking row with no config edit.
It used to be a fixed rainbow, which painted the same five colours under every
theme — including the cyan one, which is why the band looked cyan beside a
violet prompt.

`low` is the resting colour, and it is the other half of that fix. The band is
off the text for 12 of 28 frames, so painting the whole range all the time
would leave most cells bright and lose the contrast against the prompt border —
those resting cells and the `⠋` glyph take `low`, and `low: "dim"` makes them a
theme token too. It used to be the literal `#4d788e`, the `cyan` value of the
bundled cyan theme. That is also why `mid`/`high` are absent from the config:
the gradient painter never reads them (`src/indicator/frames.ts`), and leaving
them in implies they still do something.

The ASCII banner is the exception: `extensions/custom-banner.ts` keeps its own
fixed rainbow (`#22d3ee → #60a5fa → #a78bfa → #f472b6 → #fb923c`, cyan through
orange). It is a signature rather than a status surface, so it does not follow
the theme.

A 256-colour terminal reports an indexed accent with no RGB channels; the ramp
then falls back to the theme's `text` token, and if that is indexed too the row
falls back to the three tiers rather than inventing a colour. An explicit
`#rrggbb` list still works and pins the band whatever the theme is.

Drop `stops` (or set `[]`) to go back to the three tiers; `mid`/`high` only
matter on that path.

The same band paints every `Loader` label, not just `Working…`: `Compacting
context…`, `Auto-compacting…`, `Summarizing branch…`, the retry countdown, the
chat's bash `Running…` row, `BorderedLoader` dialogs, and extension loaders
built on `Loader` such as pi-tui-kit's `TaskLoader`. They arrive through two
seams — `setMessage` for later updates, the `Loader` constructor for the label a
component is created with — and `src/indicator/gradient.ts` hooks both. They all
compose the loader as a child and render it, so moving the text into frames
never drops it. Each keeps its spinner glyph, which is why a row does not shift
when the host swaps one status for another.

## Reading reference

For extension work, the most complete distillation going is
`.claude/skills/pi-plugin-dev` in
[`fredcamaral/drawers`](https://github.com/fredcamaral/drawers) — extension API,
event contract, UI surfaces, traps, testing and publishing, with references
distilled from a pinned pi snapshot. That repository carries **no licence**, so
it is a reading reference and not an installed skill; Pi's own
`docs/extensions.md` and `docs/tui.md` stay the source of truth, and the
installed pi version wins over any citation.
