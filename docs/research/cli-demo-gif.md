# CLI demo GIF tools for the README

Research for [#209](https://github.com/ecarlste/x4-modkit/issues/209). The question is which tool turns a script an agent writes into a polished GIF of a terminal session for `README.md`. The script must render headlessly, render the same way each time, and run in CI. The audience is a human skimming the repo. Checked 2026-12-10: **re-check versions before you build on this**, because VHS v2 was six days old at the time.

The working prototype (the demo scenario, a VHS tape, the asciinema driver and both GIFs) is on [`prototype/cli-demo-gif`](https://github.com/ecarlste/x4-modkit/tree/prototype/cli-demo-gif/docs/research/cli-demo-gif-prototype).

Sources:

- **[VHS]** charmbracelet/vhs repo, README, releases and issues: https://github.com/charmbracelet/vhs (v2.0.0 release: https://github.com/charmbracelet/vhs/releases/tag/v2.0.0)
- **[VHSA]** charmbracelet/vhs-action: https://github.com/charmbracelet/vhs-action
- **[ASC]** asciinema CLI: https://github.com/asciinema/asciinema, asciicast v3: https://docs.asciinema.org/manual/asciicast/v3/
- **[AGG]** agg: https://github.com/asciinema/agg, usage: https://docs.asciinema.org/manual/agg/usage/
- **[GH]** each repo's releases, last commit, stars, archived flag and licence, read with `gh api` on 2026-12-10
- **[BAKE]** our own bake-off on 2026-12-10 (WSL2, Node 26.13), see [Bake-off](#bake-off)
- **[CAMO]** community post on GitHub image size limits: https://dev.to/voyz/adding-large-external-gifs-to-github-readme-md-over-10mb-limit-49k2 (unverified, not an official source)

## Summary

- **Recommendation: VHS v2.0.0, pinned to an exact version.** Fall back to v0.12.1 if a v2 bug bites. It's one maintained tool covering a text script (the tape), typing, `Wait` on output, `Hide`/`Show` for setup, window styling, text output for checks, and an official GitHub Action. [VHS, VHSA, BAKE]
- **Runner-up: asciinema 3.2.1 + agg 1.9.0.** The tools are active and the GIFs are smaller, but asciinema can't type. You need a homemade driver (we wrote a 40-line bash script), and agg draws no window chrome. [ASC, AGG, BAKE]
- **terminalizer is ruled out.** Its last commit was 2024-08-29, it records live rather than from a script, and its Electron renderer needs a display. [GH]
- Both GIFs came out tiny (58–113 KB for about 23 s), so size doesn't decide it. [BAKE]
- Either way, the authoring agent can check a render without looking at it. Grep the text output (`Output demo.txt` in VHS, `asciinema convert -f txt` for asciinema) for FAIL, then PASS. In VHS a `Wait` that times out also fails the run. [VHS, ASC, BAKE]

## Landscape

| Tool | Status (2026-12-10) | Input | Real cmds | Headless/CI | Verdict |
|---|---|---|---|---|---|
| charmbracelet/vhs | v2.0.0 2026-12-04, 21.6k★, MIT | `.tape` DSL | yes | yes, `vhs-action@v3` | **pick** |
| asciinema 3.x + agg | v3.2.1 2026-06-16 / v1.9.0 2026-05-29, GPL-3.0 | none; records `--command` | yes | yes, `rec --headless` | runner-up |
| demo-magic | commit 2026-09, no releases, MIT | bash `pe "cmd"` | yes | inside `asciinema rec` | a driver for asciinema; we wrote our own |
| terminalizer | npm 0.12.0, last commit 2024-08-29 | records live into YAML | recorded | needs xvfb (Electron) | out: abandoned |
| autocast | v0.1.0 2023-07, dormant, GPL-3.0 | YAML | yes (expectrl) | yes | out: dormant, hang reports (#9 open) |
| asciinema-automation | last commit 2024-07 | script plus directives | yes (pexpect) | yes | out: dormant |
| asciinema-scenario | archived 2023 | scenario | **fakes output** | yes | out |
| spielbash | last commit 2021 | YAML via tmux | yes | ? | out: dead |
| t-rec-rs | v0.8.2 2025-12 | screen capture | yes | no (needs X11) | out |
| termtosvg | archived 2020 | live | yes | partial | out |
| svg-term-cli | last commit 2019 | `.cast` → SVG | n/a | yes | out: unmaintained |
| termsvg | v0.13.0 2026-11-09 | `.cast` → SVG/GIF/WebM | n/a | yes | maybe, as an SVG route (see Open questions) |
| doitlive | commit 2026-12-07 | session file, a human presses keys | yes | no | out: for live talks |
| ascii-gif (tamnd) | created 2026-06, 165★ | VHS tape | yes | yes | out: thin wrapper over VHS defaults |
| shellwright (dwmkerr) | push 2026-11-27, 47★, **no licence** | agent drives it live through MCP | yes | yes | not now: young and unlicensed |
| terminal-demo-studio | 0.3.0 2026-02, then silent | YAML over vhs | yes | Docker | out: abandoned |
| Kap / Peek | Kap macOS only / Peek archived | screen recorders | | no | out |

[GH; asciinema rows: ASC, AGG]

## VHS v2

- **The v2 rewrite:** v2.0.0 (2026-12-04) dropped ttyd and headless Chrome. It renders the terminal itself on charm.land/cvt (x/vt), so **ffmpeg** is the only runtime dependency left. Older blog posts and issues about Chrome sandboxing no longer apply. The Go module is `charm.land/vhs/v2`, and the README still shows the old `go install` path. [VHS]
- **Maintenance:** releases v0.10.0 (2025-06), v0.11.0 (2026-03), v0.12.0 (2026-09-09), v0.12.1 (2026-09-24), v2.0.0. Commit bursts in 2026-11 and 2026-12. 167 open issues, and most v2 work comes from one maintainer. [VHS]
- **Tape commands:** `Output`, `Require`, `Set`, `Type[@speed]`, `Sleep`, `Wait[+Screen|+Line][@timeout] /regex/`, `Hide`/`Show`, `Screenshot`, `Copy`/`Paste`, `Source`, `Env`, plus keys (`Enter`, `Ctrl+X`, arrows, `ScrollUp`/`ScrollDown`, …). [VHS]
- **`Set` options:** FontFamily, FontSize, Framerate, Width/Height or Rows/Columns (v0.12+), LetterSpacing, LineHeight, PlaybackSpeed, Padding, Margin, MarginFill, BorderRadius, WindowBar, Theme (about 300 named), TypingSpeed, LoopOffset, CursorBlink, Shell, WaitPattern, WaitTimeout. **A `Set` placed after an action is silently ignored** (except TypingSpeed). [VHS]
- **How `Wait` works:** it polls every 10 ms against the current line (the default) or the whole screen. The default pattern is `/>$/`, the timeout 15 s, and a timeout fails the run with the last value seen. [VHS]
- **Shells start without rc files** (`bash --noprofile --norc`, `zsh --no-rcs`), so PATH, nvm/fnm and aliases aren't loaded. Set them in a hidden setup step. [VHS]
- **Text output:** `Output demo.txt` writes the visible screen after every command, separated by `─` lines, and v2 leaves the hidden lines out. [VHS]
- **`vhs validate <tape>`** parses a tape without running it, which makes it a good lint step. [VHS]
- **vhs-action@v3** (2026-12-04) installs VHS v2, ffmpeg and JetBrains Mono. Inputs: `path`, `version`, `token`, `install-fonts`. There are examples for auto-commit and PR comments. [VHSA]
- Known issues:
  - [#843](https://github.com/charmbracelet/vhs/issues/843): extra padding even at `Padding 0`. We confirmed about 13 px at 0. [VHS, BAKE]
  - [#842](https://github.com/charmbracelet/vhs/issues/842): `Output dir/` writes no PNGs in v2. [VHS]
  - [#810](https://github.com/charmbracelet/vhs/issues/810): wide characters at line end are dropped. [VHS]
  - [#657](https://github.com/charmbracelet/vhs/issues/657) and [#659](https://github.com/charmbracelet/vhs/issues/659): text output and `Wait+Screen` after scrolling. Both were filed before v2 and are unverified on v2, so keep the demo within the visible rows. [VHS]
  - [#787](https://github.com/charmbracelet/vhs/issues/787): v0.12.0 exited 0 without writing a GIF on ubuntu-24.04, fixed in v0.12.1. **Always check that the output file exists.** [VHS]
  - [#800](https://github.com/charmbracelet/vhs/issues/800): `vhs serve` is unauthenticated (RCE). **Don't run it.** [VHS]
  - Go regexp has no lookahead ([#614](https://github.com/charmbracelet/vhs/issues/614)). There's no "screen settled" wait ([#682](https://github.com/charmbracelet/vhs/issues/682)). An inherited `PROMPT_COMMAND` can break bash ([#691](https://github.com/charmbracelet/vhs/issues/691)). [VHS]
- **Skills built around VHS exist** (e.g. apify/mcpc `record-demo`, `@marcfargas/skills` `vhs`). They predate v2, so their advice about Chrome or ttyd is stale. None was vetted. [GH]

## asciinema 3 + agg

- **asciinema 3.x** (a Rust rewrite): `rec --headless` (automatic when there's no TTY), `--command`, `--window-size COLSxROWS`, `--idle-time-limit`, `--return` (passes through the exit status). `convert -f txt` gives plain text. Static musl binaries are available. It **can't drive input**: typing has to come from whatever `--command` runs. [ASC]
- **asciicast v3** is NDJSON. Each event is `[interval, code, data]`, where interval is the time since the previous event and the codes are `o`, `i`, `m` (marker), `r` and `x` (exit). You can retime or trim a cast as text without re-recording, but `o` data is raw escape output, so editing it is risky for anything beyond plain typing. [ASC]
- **agg 1.9.0** renders GIFs with gifsicle:
  - themes (dracula by default, also github-dark, nord, monokai, …);
  - `--font-dir`, `--font-family`, `--font-size`, `--line-height`, `--speed`, `--idle-time-limit`, `--fps-cap`, `--last-frame-duration`;
  - `--select` (1.9) renders a range by time or by marker.

  It has no window bar, padding or rounded corners. Colour emoji (COLRv1) isn't supported, and grapheme issue #122 is open. [AGG]
- No official GitHub Action: download the two static binaries. [ASC, AGG]
- asciinema-player can't run in a GitHub README because GitHub strips scripts. [ASC]

## Bake-off

Both tools rendered the same scenario on 2026-12-10, under the same style targets: about 130 columns, dark theme, JetBrains Mono, about 50 ms per character, about 20–30 s, under 2 MB, everything installed without root.

The scenario:

1. `cat` a mod diff whose selector has a typo (`energycels`).
2. Run `checkPatches` + `formatReport`: red **FAIL** (`unallowed no-match … matched 0`).
3. Fix it with `sed`.
4. Rerun: green **PASS**.
5. Show the merged `<price>` lines with provenance (`mk:layer`, `mk:src`).

It runs on a fake install built with `x4-modkit/testing`, so it needs no game, network or API key. [BAKE]

| | VHS v2.0.0 | asciinema 3.2.1 + agg 1.9.0 + gifsicle 1.96 |
|---|---|---|
| Install (no root) | release tarball (verified with `checksums.txt`) + BtbN static ffmpeg (pinned dated tag, checksums) + JetBrains Mono via a private `FONTCONFIG_FILE` | musl binaries (sha256 checked against GitHub asset digests) + gifsicle via `apt-get download`/`dpkg -x` + `--font-dir` |
| GIF | 113 KB, 1250×426, 22.3 s, 557 frames (Framerate 30, played at 25 fps) | 58 KB, 1188×449, 24.2 s, 115 frames (fps-cap 15, `--lossy=30`) |
| Render time | about 30 s (mostly real-time recording) | about 24 s |
| Tries to get right | 4 tapes | 2 |
| What broke | `WaitPattern /\$ $/` never matched, because VHS trims trailing spaces; `/^\$ ?$/` works. Hidden `Type` at 50 ms wasted about 20 s, so use `Type@1ms`. #843 padding. | 21 rows was one too few. ffmpeg `-ss` on a GIF lands a frame late. The cast header recorded a scratch path; pass the driver path through an env var. |
| 3 consecutive renders | `demo.txt` identical; GIF size within 0.5%; 556–560 frames | `demo.txt` identical; 113–116 frames (typing jitter) |
| Look | window bar with traffic lights, rounded corners, margin, catppuccin-mocha | flat dark rectangle, github-dark, a blank line between beats |

What the findings mean for the demo itself:

- **Width:** `formatReport`'s no-match finding line is **128 columns**, so either GIF needs about 130 columns. GitHub scales a 1250 px image down to about 880 px, which makes the text small. [BAKE]
- **Thumbnail and loop:** `LoopOffset` makes the first frame (the README thumbnail) the finished screen, but the loop then jumps back to an empty prompt. [BAKE]
- **Colour:** `formatReport` adds colour only with `{color: true}` and never checks `isTTY`, so the demo must pass it. [BAKE]
- **No CLI for checks:** the package has no CLI for the checks (core is a library, `x4-mod-mcp` is stdio, and `x4-mod-runner` targets Windows/WSL). The demo is a small script around the library, run as `node check-patches.ts`. [BAKE]

## Open questions

- Does a CSS-animated SVG (termsvg) play inside a README `<img>` on github.com? If it does, it would be sharper and smaller than a GIF. Not tested.
- GitHub's README image size limit: the about 10 MB camo limit is community lore, and a GIF committed to the repo bypasses camo. [CAMO]
- Has VHS v2 fixed #657 and #659 (scrolling)? Not tested; the demo never scrolls.
- Is GIF output stable byte for byte? No, for both tools; only the text output is stable. Diff the text, never the GIF. [BAKE]
