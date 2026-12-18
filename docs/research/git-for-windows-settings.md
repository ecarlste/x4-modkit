# Git for Windows settings for a repo this size

Research for [#264](https://github.com/ecarlste/x4-modkit/issues/264), under map [#259](https://github.com/ecarlste/x4-modkit/issues/259). It feeds the git-settings rung [#274](https://github.com/ecarlste/x4-modkit/issues/274). Facts with sources, then candidates to measure. Nothing here was benchmarked: every speed claim below is the source's, not ours.

Repo shape (WSL checkout, 2026-12-18): 946 tracked files, a 123 KB index (version 2), about 370 directories outside `node_modules/` and `.git/`, 130 refs, 10 worktrees. Nested worktrees live under `.claude/worktrees/` inside the main checkout and are git-ignored. `git count-objects -v` reports 6,502 loose objects and no packs. Origin is SSH (`git@github.com:`), and the repo is public.

## Sources

All fetched 2026-12-18. Git for Windows is at v2.56.1(2) (November 30th 2026).

- **[CFG]** Git for Windows' config docs, `Documentation/config/{core,feature,index,gc,maintenance,fetch,fsmonitor--daemon}.adoc` on `git-for-windows/git` `main`. Upstream text matches git-scm.com's [git-config](https://git-scm.com/docs/git-config), plus the Windows-only keys (`core.fscache`, `core.sha1dcBackend`, `core.WSLCompat`).
- **[UPD]** [git-update-index(1)](https://git-scm.com/docs/git-update-index), sections UNTRACKED CACHE, FILE SYSTEM MONITOR, `--index-version`.
- **[FSMD]** [git-fsmonitor--daemon(1)](https://git-scm.com/docs/git-fsmonitor--daemon).
- **[SCALAR]** [scalar(1)](https://git-scm.com/docs/scalar), and `scalar.c` (`set_recommended_config`, `register_dir`) on `git-for-windows/git` `main`.
- **[MAINT]** [git-maintenance(1)](https://git-scm.com/docs/git-maintenance).
- **[RN]** Git for Windows [ReleaseNotes.md](https://github.com/git-for-windows/build-extra/blob/main/ReleaseNotes.md) (build-extra `main`).
- **[ISS]** Installer script [`installer/install.iss`](https://github.com/git-for-windows/build-extra/blob/main/installer/install.iss) (build-extra `main`).
- **[SRC]** Upstream git source on `git/git` `master`: `builtin/fsmonitor--daemon.c`, `compat/fsmonitor/fsm-listen-win32.c`, `compat/fsmonitor/fsm-path-utils-win32.c`, `compat/fsmonitor/fsm-settings-win32.c`, `fsmonitor-settings.c`, `fsmonitor-ipc.c`, `setup.c` (`daemonize`), `builtin/gc.c`. Also Git for Windows' `config.mak.uname` and `setup.c`.
- **[D3251]** Git for Windows discussion [#3251 "FSMonitor"](https://github.com/git-for-windows/git/discussions/3251), comments by maintainer dscho.
- **[I4570]** Git for Windows issue [#4570](https://github.com/git-for-windows/git/issues/4570): the installer stops offering FSMonitor.
- **[I1940]** Git for Windows issue [#1940](https://github.com/git-for-windows/git/issues/1940) (open): untracked-cache tests fail with FSCache on.
- **[I6535]** Git for Windows issue [#6535](https://github.com/git-for-windows/git/issues/6535) (open): every UCRT64 process starts 15–25 ms slower in locale setup, and `LC_ALL=C` removes it.
- **[SYM]** [gitforwindows.org/symbolic-links](https://gitforwindows.org/symbolic-links).
- **[WRAP]** `mingw-w64-git/git-wrapper.c` on `git-for-windows/MINGW-packages` `main`: the `cmd\git.exe` launcher.

## Summary

- **No index or filesystem setting removes the fixed cost of starting a process.** `core.fsmonitor`, `core.untrackedCache`, `feature.manyFiles`, `index.version 4`, `index.skipHash`, `core.fscache` and `core.preloadIndex` cut the work a command does *per file* (lstat, directory scans, index size). At 946 files and a 123 KB index, that work is small. A ~0.1 s per-command cost will barely move.
- **What does touch per-process cost is outside git config.** In v2.56 (UCRT64), Git's gettext and locale setup adds about 12 ms to every `git.exe` start, and about 23 ms to some MSYS tools. `LC_ALL=C` removes it [I6535]. v2.56.1(2) also "optimized a little" the startup of `git.exe` [RN], and the next release makes `cmd\git.exe` and `bin\bash.exe` start faster [RN]. `cmd\git.exe` is a launcher that starts the real `git.exe` as a child and waits for it, so a call through it costs two processes [WRAP].
- **FSMonitor is the wrong tool at this size.** Git for Windows' maintainer says it "is most useful in large repositories and actually hurts performance in small-to-medium sized ones" [D3251]. Git for Windows recommends enabling it per repository, not globally [I4570, RN v2.46.0]. It also starts one long-lived daemon per worktree, which the SessionStart hook would trigger for all 10 worktrees.
- **Untracked cache is unreliable on Windows.** Scalar turns it *off* on Windows, because new files don't always update the directory's mtime right away [SCALAR src]. An open issue shows its tests failing with FSCache on [I1940]. `feature.manyFiles` turns it on, so `feature.manyFiles` should not be used as a bundle here.
- **Automatic gc can't run in the background on Windows.** Git for Windows builds with `NO_POSIX_GOODIES`, so `daemonize()` fails and `gc --auto` runs in the foreground, inside the `commit`, `fetch` or `merge` that triggered it [SRC]. This clone already holds 6,502 loose objects against a `gc.auto` threshold of 6,700 [CFG]. It is the one maintenance setting likely to show up as a visible stall.
- **New opt-in:** `core.sha1dcBackend=accel` (v2.56.1(2)) gives hardware-accelerated collision-detecting SHA-1 [RN, CFG]. It speeds hashing (index checksums, object writes, pack verification on fetch), which is per-byte work and small here. It's cheap to try.

## Per-command cost vs per-tree cost

The SessionStart hook (`.claude/hooks/session-start-sync.sh`) runs, with 10 worktrees, roughly: 1 `fetch`, 2 `worktree list`, about 10 small ref and rev commands on this checkout, `status --porcelain` twice here plus once per other worktree, and `for-each-ref` once per other worktree. That is about 30 `git.exe` starts, plus one `gh` network call. Most lines also pipe through `tr`, `sed`, `grep` or `wc`, and the status calls run under `timeout`. Each of those is an MSYS process with its own start cost. Only the `status` calls scan the tree. Everything else reads a handful of refs.

| Kind of cost | What reduces it |
|---|---|
| Starting each process (`git.exe`, MSYS tools) | `LC_ALL=C` [I6535]; not going through `cmd\git.exe` [WRAP]; newer Git for Windows [RN]; fewer processes in the hook (code change, out of scope here) |
| Scanning the tree (`status`, `diff`, `add`, `commit`, `switch`) | `core.fscache` (already on), `core.preloadIndex` (already on), and at much larger sizes `core.fsmonitor` and `core.untrackedCache` |
| Reading or writing the index | `index.version 4`, `index.skipHash`, `index.threads` (already on), `core.sha1dcBackend=accel` |
| Object and pack work (`fetch`, `commit`, `log`) | Keeping objects packed (gc/maintenance), commit-graph (`core.commitGraph` on by default), `core.sha1dcBackend=accel` |

## Setting by setting

### `core.fscache` (Windows only, on by default)

- **What it does:** "Git for Windows uses this to bulk-read and cache lstat data of entire directories (instead of doing lstat file by file)." [CFG]
- **Default:** the installer's "Enable file system caching" option, checked by default, writes `core.fscache=true` to the **system** config [ISS]. FSCache has been on by default since v2.8.0 (2016) [RN]. The Portable edition has turned it on since v2.25.1 [RN].
- **Helps:** tree-walking commands (`status`, `add`, `checkout`, `reset`) [RN]. Recent fixes: "accelerates more `git add` scenarios" and a parallel-checkout bug fix, both since v2.54.0 [RN].
- **Doesn't help:** process start.
- **Breaks:** the untracked cache's tests fail with it on (open since 2018) [I1940]. See `core.untrackedCache`.
- **Scope:** leave it in the system config as installed. Verify with `git config --show-origin core.fscache`.

### `core.preloadIndex` (on by default)

- "When enabled, Git will do the index comparison to the filesystem data in parallel, allowing overlapping IO's. Defaults to true." It helps most on high-latency filesystems [CFG].
- **Helps:** `diff` and `status` on large trees. **Doesn't help:** process start.
- **Scope:** nothing to set. Just don't turn it off.

### `core.fsmonitor` (built-in daemon on Windows)

- **What it does:** with `core.fsmonitor=true`, commands like `git status` ask a background daemon for changed paths and start the daemon if needed. This avoids an lstat on every file [CFG, FSMD, UPD]. The built-in monitor is available on Windows and macOS [CFG].
- **Size guidance:** dscho (Git for Windows maintainer), 2024-07-15: "most useful in large repositories and actually hurts performance in small-to-medium sized ones" [D3251]. #4570: "FSMonitor is only really needed very large repos … advise them to set it locally on their monorepos" [I4570]. The v2.46.0 release note: "Users are encouraged to enable this on a per-repository basis" [RN].
- **Worktrees:** the daemon "watch[es] a single working directory" [FSMD]. Each worktree gets its own daemon, and the first command in it pays the spawn and connect cost [SRC `fsmonitor-ipc.c`]. In a linked worktree `.git` is a file, so the daemon adds a second watch on the gitdir (`.git/worktrees/<name>`) [SRC `fsmonitor--daemon.c`]. Because `core.fsmonitor` is in the shared config, the hook's `git -C <wt> status` would start a daemon in every worktree it visits. That means 10 long-lived processes after one session start.
- **Nested worktrees:** the main checkout's daemon watches its whole tree, including `.claude/worktrees/**` (ignored by git but still on disk). An `npm ci` in any nested worktree floods that watch. If the kernel buffer overflows, the daemon forces a resync, which is a full rescan [SRC `fsm-listen-win32.c`].
- **ReFS / Dev Drive:** none of the primary sources say anything about ReFS or Dev Drive. The Windows listener uses `ReadDirectoryChangesW` [SRC]. The only incompatibility checks on Windows are bare repos, VFS for Git, and drives that report `DRIVE_REMOTE`, which is refused unless `fsmonitor.allowRemote=true` [SRC `fsmonitor-settings.c`, `fsm-settings-win32.c`, `fsm-path-utils-win32.c`]. A local Dev Drive is not `DRIVE_REMOTE`, so it should be accepted, but that is not verified. (Separately, a v2.48.1 regression that stopped Git writing files on ReFS was fixed in the release after v2.49.0 [RN].)
- **Breaks:** Git ≤ 2.35.1 reads `true` as a hook path. Older tools that bundle their own git can misbehave [CFG]. Reported third-party breakage includes Unity Package Manager [D3251]. If the clone's `.git/config` is also read by WSL git over `/mnt/<drive>`, Linux git would try its own daemon there. The socket can't live on NTFS [FSMD], so keep the setting out of a config that WSL git reads.
- **Scope:** per-clone, if ever. Not global, not repo-documented. **Not a candidate at this size.**

### `core.untrackedCache`

- **What it does:** records directory mtimes so `status` can skip re-reading unchanged directories. It "assumes that mtime is working on your machine" [UPD, CFG]. Test with `git update-index --test-untracked-cache` [UPD].
- **Windows:** Scalar's source: "Scalar's Functional Tests demonstrated that the untracked cache feature is unreliable on Windows … freshly created files seem not to update the directory's `lastModified` time immediately … with a sad heart, we disable this very useful feature on Windows" [SCALAR src]. Also [I1940].
- **Risk here:** a missed untracked file makes `status --porcelain` under-report. The hook uses that count to decide whether the main checkout is clean before `switch`/`merge --ff-only`, and whether a worktree is "safe to remove". `switch` and `merge` would still refuse to overwrite an untracked file, but a false "0 uncommitted" on a worktree is a wrong instruction to the user.
- **Helps:** only untracked scans of large trees, and about 370 directories is small.
- **Scope:** leave it unset (`keep`). **Not a candidate.**

### `feature.manyFiles`

- A bundle: `index.skipHash=true`, `index.version=4`, `core.untrackedCache=true` [CFG].
- It brings in the untracked cache above, so **don't use it as a bundle.** If wanted, set the two index settings on their own.

### `index.version 4`

- Path-prefix compression "reduces index size by 30%-50% on large repositories, which results in faster load time" [UPD]. It "does not affect existing repositories" until the index is rewritten. Use `git update-index --index-version 4` to convert in place [CFG, UPD].
- **Compatibility:** Git since 1.8.0 (2012), libgit2 since 2016, JGit since 2020. "It should be considered mature technology" [UPD].
- **Helps here:** a 123 KB index would shrink to roughly 60–85 KB. Parsing is already sub-millisecond at this size, so expect nothing measurable.
- **Scope:** global (`git config --global index.version 4`) is safe. Low value.

### `index.skipHash`

- "do not compute the trailing hash for the index file. This accelerates Git commands that manipulate the index, such as `git add`, `git commit`, or `git status`." [CFG]
- **Risk:** Git < 2.13.0 refuses the index, and Git < 2.40.0 reports an error in `git fsck` [CFG]. The WSL and Windows gits here are 2.56, so the risk is only bundled old gits in other tools. Scalar sets it [SCALAR].
- **Helps here:** hashing 123 KB per index write is negligible. Even less with `core.sha1dcBackend=accel`.
- **Scope:** global or per-clone. Low value.

### `index.threads` (on by default)

- Defaults to `true` (auto CPU count) [CFG]. Multithreaded index load only kicks in for large indexes. Nothing to set.

### `core.sha1dcBackend` (new in Git for Windows v2.56.1(2))

- "`c` keeps the original C code and is the default, `accel` selects accelerated C, and `rust` selects the Rust implementation" [CFG]. The release note calls it "the most exciting part about this release" and asks for feedback in discussion #6577 [RN].
- **Helps:** anything that hashes: index writes, `add`/`commit` object writes, pack checksums on `fetch`. **Doesn't help:** process start.
- **Risk:** new code paths, still collision-detecting. Other gits ignore the unknown key.
- **Scope:** global, in the Windows user config. **Candidate.**

### `core.symlinks`

- Git for Windows "disables support for symbolic links by default (it will still read them when it encounters them)", unless the installer detects Developer Mode [SYM]. The installer writes the choice to the system config [ISS]. Creating symlinks needs `SeCreateSymbolicLinkPrivilege` or Developer Mode [SYM].
- **Here:** the repo tracks **no** symlinks (`git ls-files -s` has no mode `120000`). So the setting has no effect on this repo's git speed. (v2.56.1(2) fixed slow checkouts of repos with many symlinks [RN], which doesn't apply here.)
- **Scope:** leave the installer's choice. **Not a speed lever.**

### gc and `git maintenance`

- `gc.auto` defaults to 6700 loose objects. `git gc --auto` runs after "some Porcelain commands" [CFG]. `maintenance.auto` (default true) runs `git maintenance run --auto` after commands that write [CFG, MAINT].
- **Windows:** `gc.autoDetach`/`maintenance.autoDetach` default to true, but Git for Windows builds with `NO_POSIX_GOODIES`, so `daemonize()` returns `ENOSYS`. gc's comment: "failure to daemonize is ok, we'll continue in foreground" [SRC]. **Auto gc on Windows blocks the command that triggered it.**
- **Here:** this clone has 6,502 loose objects and 0 packs. A fresh Windows clone starts packed, but loose objects build up the same way (small fetches below `fetch.unpackLimit` and local commits stay loose).
- **`git maintenance start`:** registers the repo and schedules `git maintenance run --schedule=…` through `schtasks` (tasks named `Git Maintenance (<frequency>)`) [MAINT]. It sets `maintenance.strategy=incremental` if unset. That runs hourly `prefetch`+`commit-graph`, daily `loose-objects`+`incremental-repack` and weekly `pack-refs`, and never `gc` [MAINT]. It also sets `maintenance.auto=false` in the repo, which removes the foreground stall [MAINT]. **Cost:** "these background tasks create a console window visible to the current user" unless switched to "Run whether user is logged in or not", which needs a password [MAINT]. The hourly `prefetch` also does an SSH fetch every hour.
- **Scope:** per-clone (writes `maintenance.repo` to global config, `maintenance.auto=false` to the repo). **Candidate**, in one of two forms: (a) `git maintenance start`, accepting the console flash; or (b) keep auto-gc but run `git gc` (or `git maintenance run --task=loose-objects --task=incremental-repack`) by hand now and then, so the threshold is never crossed in the middle of a command.

### `scalar register`

- Adds the enlistment to `scalar.repo` (global) and writes the recommended settings into the repo's `config`, only where unset [SCALAR src]. It runs `git maintenance start` and starts the FSMonitor daemon if supported [SCALAR src].
- **The settings it writes on Windows** [SCALAR]: `am.keepCR=true`, `commitGraph.changedPaths=true`, `commitGraph.generationVersion=1`, `core.autoCRLF=false`, `core.logAllRefUpdates=true`, `core.safeCRLF=false`, `credential.https://dev.azure.com.useHttpPath=true`, `feature.experimental=false`, `feature.manyFiles=false`, `fetch.showForcedUpdates=false`, `fetch.unpackLimit=1`, `fetch.writeCommitGraph=false`, `gc.auto=0`, `gui.GCWarning=false`, `index.skipHash=true`, `index.threads=true`, `index.version=4`, `log.excludeDecoration=refs/prefetch/*`, `merge.renames=true`, `merge.stat=false`, `pack.useBitmaps=false`, `pack.usePathWalk=true`, `receive.autoGC=false`, `status.aheadBehind=false`, `core.untrackedCache=false`, `http.sslBackend=schannel`, plus `core.fsmonitor=true`.
- **For this repo:** it's tuned for monorepos. It turns FSMonitor on (wrong at this size), uses `gc.auto=0` and relies on scheduled maintenance, and sets `status.aheadBehind=false`, which changes `git status` output. `core.autoCRLF=false` agrees with this repo's LF checkout (#260). **Not a candidate as a whole.** Its useful parts for us are `index.version 4`, `index.skipHash` and maintenance, covered above.

## Candidates for #274

Measure each against the rung before it, one at a time, on the bench script's git workflows and the SessionStart hook.

| # | Change | What it helps | Risk | Scope |
|---|---|---|---|---|
| 1 | `LC_ALL=C` for git (and the hook's MSYS tools) on Git for Windows 2.56.x | **Per-process start**: about 12 ms per `git.exe`, more for some MSYS tools [I6535] | English-only messages. User-wide, it changes locale for every MSYS tool (UTF-8 handling in `less`, `grep` and others). Safer scoped to the hook or a shell profile than system-wide. May become moot when #6535 is fixed | Environment, not git config. In the hook script, or user env, documented in the repo |
| 2 | Upgrade to the newest Git for Windows and keep it current | **Per-process start** (`git.exe` startup trimmed in v2.56.1(2), launchers faster in the next release [RN]) | None beyond normal upgrades | Machine. Repo-documented minimum version |
| 3 | Make sure the hook and tools call `ucrt64\bin\git.exe` directly, not `cmd\git.exe` | **Per-process start**: one process per call instead of two [WRAP] | `/ucrt64/bin` is not a stable path across releases. Git for Windows says only `cmd\git.exe` is "guaranteed to stay stable" [RN]. Inside Git Bash, `PATH` already puts the real binary first | Machine (PATH). Check, don't change, unless the trace shows the wrapper |
| 4 | `core.sha1dcBackend=accel` | Hashing in index writes, commits and fetch | New opt-in code (v2.56.1(2)) | Global (Windows user config) |
| 5 | Maintenance: `git maintenance start`, or a manual `git gc` routine | Stops foreground auto-gc stalls in `commit`/`fetch`/`merge`. Keeps objects packed for `log` and `fetch` | Hourly console flash and hourly SSH prefetch (start). Or a manual step someone must remember (gc) | Per-clone. Repo-documented |
| 6 | `index.version 4` + `index.skipHash=true` (not `feature.manyFiles`) | Index read/write, negligible at 123 KB | Very old bundled gits | Global. Low priority: try only if the rung has time |

**Leave as they are:** `core.fscache=true` and `core.preloadIndex=true` (already on, so verify only), `core.symlinks` (no symlinks tracked).

**Do not enable:** `core.fsmonitor` (hurts small repos, adds a daemon per worktree, nested-worktree event floods), `core.untrackedCache` and `feature.manyFiles` (unreliable mtime on Windows, under-reported `status` feeds the hook's decisions), and `scalar register` (brings both in).

**To measure first, not set:** run the hook with `GIT_TRACE2_PERF=1` (see [api-trace2](https://git-scm.com/docs/api-trace2)) to split each git call into process start, config read and real work. That shows whether anything beyond rows 1–3 can move it.

## For the map

- The hook's cost is mostly process count, not git settings. About 30 `git.exe` starts plus about as many MSYS helper processes (`tr`, `sed`, `wc`, `grep`, `timeout`, `$(…)` subshells) and one `gh` network call. That strengthens the "fewer processes in the SessionStart hook" item under *Not yet specified*.
- [I6535] is a fresh, specific per-process cost (locale init) that #265 (process-start research) should cover. Git for Windows issue [#6471](https://github.com/git-for-windows/git/issues/6471) (open) reports that every `exec()` from Git Bash leaks a kernel token object, ~660k over 3 weeks of agent use. That matters for long agent sessions on Windows and may be worth a look in #265.
- Origin is SSH, and Git for Windows' SSH is an MSYS `ssh.exe`. Fetching a public repo over HTTPS (keeping push on SSH via `pushurl`) or using Windows' own OpenSSH through `core.sshCommand` are possible `fetch` levers. No primary source here measures either, so they are leads for the bench, not findings.
