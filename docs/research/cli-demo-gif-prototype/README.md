# PROTOTYPE: README demo GIF (throwaway)

This prototype answers [#209](https://github.com/ecarlste/x4-modkit/issues/209). It lives only on the `prototype/cli-demo-gif` branch and is never merged. The findings, sources and verdict are in [`research/cli-demo-gif`](https://github.com/ecarlste/x4-modkit/tree/research/cli-demo-gif/docs/research/cli-demo-gif.md).

The question: can an agent script a short demo of x4-modkit from the README, render it to a GIF headlessly, and get the same result on every run? And which tool should do it, VHS v2 or asciinema + agg?

The answer: yes, and use VHS. Both tools rendered the scenario below, and both produced identical text output across 3 runs.

| | [VHS v2.0.0](vhs/demo.gif) | [asciinema 3.2.1 + agg 1.9.0](asciinema/demo.gif) |
|---|---|---|
| GIF | 113 KB, 1250×426, 22 s | 58 KB, 1188×449, 24 s |
| Script | [`vhs/demo.tape`](vhs/demo.tape) | [`asciinema/demo.sh`](asciinema/demo.sh), a typing driver, plus [`asciinema/render.sh`](asciinema/render.sh) |

![VHS render](vhs/demo.gif)

![asciinema + agg render](asciinema/demo.gif)

## Scenario

[`scripts/demo/`](../../../scripts/demo):

- `setup.ts <dir>` builds a fake install with `x4-modkit/testing`: `libraries/wares.xml` with 2 wares. It also builds a mod, `cheap_cells`, whose diff patches the energycells `@max` price under a typo'd id `energycels`. It writes `x4.env` and symlinks the two scripts below into `<dir>`. It is idempotent, takes about 0.1 s and prints nothing.
- `check-patches.ts` runs `checkPatches({cwd, env: {}})` and prints `formatReport(report, {color: true})`. It exits 1 on FAIL. `env: {}` keeps a user-level `x4.env` out of the run.
- `merged.ts <game path> [sel]` runs `mergedFile` and `mergedXml({provenance: true})`, printing one slice per line.

The beats shown in the GIF:

1. `cat cheap_cells/libraries/wares.xml`
2. `node check-patches.ts`, which shows a red FAIL
3. `sed -i 's/energycels/energycells/' cheap_cells/libraries/wares.xml`
4. `node check-patches.ts`, which shows a green PASS
5. `node merged.ts libraries/wares.xml //price`

The expected text for each tool is in `*/demo.txt`.

## Running it again

**These files are not portable as committed.**

- The scripts import core through relative paths (`../../packages/core/src/…`), so run them from this branch's checkout after `npm ci`.
- `vhs/demo.tape`, `vhs/render.sh`, `vhs/fonts.conf` and `asciinema/render.sh` hard-code the node path from this machine's fnm install and the scratch paths of the session that rendered them. Replace those paths before you run anything.

Tools, all installed without root:

- **VHS:** the v2.0.0 release tarball, ffmpeg from the BtbN static build, and JetBrains Mono v2.304, which fontconfig finds through a private `FONTCONFIG_FILE` (`vhs/fonts.conf`).
- **asciinema:** the asciinema 3.2.1 and agg 1.9.0 musl binaries, gifsicle 1.96 (`apt-get download` + `dpkg -x`), and JetBrains Mono through `agg --font-dir`.

## What to fix before a real version

- `formatReport`'s no-match line is 128 columns wide, so the GIF needs about 130 columns. GitHub then scales it down to about 880 px.
- Import the package by name, and find node through the environment instead of a hard-coded path.
- `LoopOffset 95%` gives a good thumbnail but jumps back to an empty prompt at the loop.
- Pin VHS, and check that the GIF exists after each render. VHS v0.12.0 once exited 0 without writing one (#787).
