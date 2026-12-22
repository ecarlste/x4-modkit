# Developing on Windows

x4-modkit is developed on native Windows ([ADR 0007](adr/0007-x4-modkit-is-developed-on-native-windows.md)). Out of the box, a Windows clone is slower than CI's `windows-latest` runner: on the main dev machine, `npm ci` took 11.4 s against CI's 6.2 s, and `CI=1 npm test` took 363 s against 167 s. This page lists the setup that closes that gap, step by step, with what each step was measured to save in [#259](https://github.com/ecarlste/x4-modkit/issues/259). Every step is optional. They are listed in the order to do them.

After all of them, the same machine runs every workflow under CI's time:

| Workflow | CI (`windows-latest`) | Here, set up |
|---|---:|---:|
| `npm ci` (warm cache) | 6.2 s | 2.2 s |
| `npm run typecheck` | 2.0 s | 0.92 s |
| `CI=1 npm test` | 167 s | 120 s |
| `npm run contract` | 6.7 s | 5.2 s |

The examples use `X:` for the Dev Drive and `X:\workspace\x4-modkit` for the clone. Use your own letter and folder.

## Before you start

- **Tools:** Git for Windows, Node 26 or later and the GitHub CLI (`gh`). Git Bash runs the SessionStart hook and the repo's `.sh` scripts.
- **Git credentials:** run `gh auth setup-git`, so git pushes with `gh`'s sign-in. Git Credential Manager can block a push from a fresh clone, waiting on a sign-in window nobody sees.
- **A clone made before [#260](https://github.com/ecarlste/x4-modkit/pull/260)** keeps CRLF files on disk, even after a pull or `git reset --hard`, while `git status` calls it clean. `npm run contract` then fails with "lockfiles out of date". `git ls-files --eol | grep w/crlf` in Git Bash lists the affected files. To fix it, run `git rm -r --cached -q .` and then `git reset --hard` (this discards uncommitted changes). A clone made since then is fine whatever `core.autocrlf` says.

## 1. Make a Dev Drive

A [Dev Drive](https://learn.microsoft.com/windows/dev-drive/) is a ReFS volume that Defender scans in performance mode: it scans file opens after the fact instead of making them wait. It needs Windows 11 build 22621.2338 or later. It cuts the cost of touching many files (the clone, `node_modules`, the npm cache, `TEMP`), not the cost of starting a process.

1. **Create it** (admin): Settings > System > Storage > Advanced storage settings > Disks & volumes > **Create dev drive**. Resizing an existing volume to make a partition is the better choice: it's faster than a virtual disk and mounts at boot. The minimum is 50 GB, and ReFS can't shrink later, so leave room. The dev machine uses 200 GB. If you must use a virtual disk, make it a fixed-size VHDX, not a dynamic one, and attach it at startup with a scheduled task.
2. **Give it a drive letter only.** Don't also mount it in a folder: git resolves the real path, so `includeIf "gitdir:..."` settings stop matching ([git-for-windows/git#5581](https://github.com/git-for-windows/git/issues/5581)).
3. **Check it** (admin): `fsutil devdrv query X:` should say it's trusted. If not, run `fsutil devdrv trust X:`. Windows Security > Virus & threat protection > Manage settings > Dev Drive protection should show "Defender Performance mode is enabled".
4. **Allow the filters that step 2 needs** (admin): `fsutil devdrv setFiltersAllowed /volume X: "WinSetupMon, FileInfo"`, then reboot, or add `/f` to remount at once with nothing open on `X:`. Windows Update needs `WinSetupMon` once `TEMP` is there, and `FileInfo` lets Resource Monitor and the Windows Performance Recorder see file names on it. Each call replaces the whole list.
5. **Clone onto it** and run `npm ci`.

Measured: moving the clone took `npm ci` from 9.25 to 7.77 s. git writes got a little faster (`commit` −13%). Typecheck, the contract gate, git reads and the SessionStart hook don't change, because they're bound by process starts.

## 2. Put the npm cache and `TEMP` on the Dev Drive

Set them for your user only, not machine-wide. No admin is needed, and it's easy to undo:

```powershell
setx npm_config_cache X:\packages\npm
setx TEMP X:\temp
setx TMP X:\temp
```

Then sign out and back in, so every program picks up the new `TEMP`. The old cache (`%LOCALAPPDATA%\npm-cache`) can be deleted once nothing looks wrong.

Measured: the npm cache took `npm ci` from 7.77 to 6.72 s. `TEMP` took the suite from 144 to 130 s (−10%), because the tests build their fixtures there.

**What it costs:** heavy file churn, such as the suite's own, makes a ReFS volume freeze for up to about 2 s and refuse some opens with `EPERM`, whatever file they name. The next try works. Core's async reads of an install try again by themselves, but the runner's reads and the tests' own file calls don't, so a test that fails once with `EPERM` may be this: run it again. [#300](https://github.com/ecarlste/x4-modkit/issues/300) has the details, and its comments hold the script that reproduces it. The faster suite is still worth it.

To undo:

```powershell
setx TEMP "$env:LOCALAPPDATA\Temp"
setx TMP "$env:LOCALAPPDATA\Temp"
reg delete HKCU\Environment /v npm_config_cache /f
```

## 3. Exclude the clone from Defender

Performance mode doesn't cover what `npm ci` pays for: Defender scans each file it writes into `node_modules` as the file is closed. One path exclusion for the clone removes that (admin PowerShell):

```powershell
Add-MpPreference -ExclusionPath X:\workspace\x4-modkit
```

Worktrees under `.claude\worktrees\` are inside it. To undo, run `Remove-MpPreference -ExclusionPath X:\workspace\x4-modkit`.

**What it costs:** nothing in the clone is scanned, on write or on read. That includes `node_modules` and whatever an npm install script writes there. Behaviour monitoring still runs. Weigh that before you add it. CI's runner has Defender off for the whole machine.

Measured: `npm ci` went from 6.60 to **2.19 s**. The suite didn't change.

Exclude nothing else. These were measured and aren't worth what they expose:

| Exclusion | Gain | Why not |
|---|---|---|
| The npm cache | none | The clone exclusion already skips the files extracted from it. |
| `TEMP` | suite −1.7% (2.2 s) | Every program on the machine uses `TEMP`, and it's a common place for malware to drop files. |
| `node.exe` (process exclusion) | suite −3.5% | Nothing any Node process opens, anywhere on the machine, is scanned. |

## 4. Set `LANG=C.UTF-8`

Git for Windows sets up translations for your language each time it starts, about 25 ms per git process, even for English. A `C` locale skips it:

```powershell
setx LANG C.UTF-8
```

Programs started afterwards pick it up. Restart your terminals and editor.

Measured: each git command got about 20 ms faster (`git status` 69 → 49 ms), the SessionStart hook 3.45 → 2.93 s, and the suite **130.5 → 120.1 s** (−8%), because the scripts tests start a lot of git. The suite has since set `LC_ALL=C` for its own git, so that gain no longer needs this step. Your own git commands and the hook still do.

**What it costs:** git's messages are in English. `C.UTF-8` keeps UTF-8 in Git Bash's tools, which plain `C` would lose (`less` would show `git log`'s em-dashes as escapes). Use `LANG` rather than `LC_ALL`, so you can still override single categories. To undo, run `reg delete HKCU\Environment /v LANG /f`.

## Optional: skip git's launcher

This one is an extra, not one of the steps above. The `git` that PowerShell, npm and your editor find is `Git\cmd\git.exe`, a launcher that starts the real `git.exe` and waits for it. Every git command starts two processes. Git Bash already puts the real one first, so the SessionStart hook and the repo's `.sh` scripts skip the launcher anyway.

To skip it everywhere else, add the folder that holds the real `git.exe` to the machine `PATH`, just above `C:\Program Files\Git\cmd` (admin):

1. Find the folder: `C:\Program Files\Git\ucrt64\bin` in current Git for Windows releases, `mingw64\bin` in older ones. Use whichever holds `git.exe`.
2. Open System Properties > Environment Variables, select `Path` under **System variables**, and click Edit.
3. Click New, enter the folder, and use Move Up until it sits directly above `C:\Program Files\Git\cmd`. Not higher: that folder also holds a `curl.exe`, and above `C:\WINDOWS\system32` it would hide Windows' own.
4. Open a new terminal. `(Get-Command git).Source` should now print the folder from step 1.

Measured: about 9 ms per git command started from PowerShell or npm, and the suite −2.6%. On the dev machine, `git`, `gh` (including `gh auth setup-git`'s credential helper) and the SessionStart hook all worked with the new order.

**What it costs:** it's a hand edit of the machine `PATH`. Reinstalling or updating Git for Windows may remove or reorder the entry, and a release that renames the folder leaves it pointing nowhere. Either way git still works, through the launcher again: check `(Get-Command git).Source` after an update. Everything else in that folder (`curl.exe`, `openssl.exe`, `tclsh.exe` and others) now comes before any later `PATH` entry, so check that nothing below `Git\cmd` has a program of the same name. To undo, delete the entry.

## Measured and not needed

These were benched on the dev machine and gave little or nothing:

| Setting | Measured |
|---|---|
| High performance or Ultimate power plan | Within noise of Balanced on every workflow. |
| A BIOS update | The suite −4% and `npm ci` −10% on the dev machine's board. Worth doing for its own sake, not required. |
| Memory at its rated speed (XMP or D.O.C.P.) | 1–4%. The workflows aren't bound by memory or clock speed. |
| CPU overclocking (PBO, Curve Optimizer) | About 2–3%, and PBO failed a stress test on the dev machine. |
| git's `core.fsmonitor`, `core.untrackedCache`, `feature.manyFiles`, `scalar` | Not measurable at this repo's size: each git command spends its time starting, not reading the work tree. |
| git's `core.sha1dcBackend=accel`, `core.fsync=committed` with `core.fsyncMethod=batch`, `git maintenance start` | No change on `commit`, `switch` or the hook. |
| `NODE_COMPILE_CACHE` | About 3% of the contract gate and nothing measurable elsewhere: npm already caches its own code, and Vitest transforms test files itself. Don't set it. |

## What's left

Most of what remains is the cost of starting a process, about 50 ms for `node -e 0` and 30–50 ms for a git command, against a few milliseconds on Linux. No setting reaches it. Where the code starts fewer processes, the suite and the SessionStart hook get faster for everyone. [#259](https://github.com/ecarlste/x4-modkit/issues/259) tracks those changes.

Background programs that write files all the time cost scans too. On the dev machine, ASUS Armoury Crate's logs took 4.4 s of Defender scans during one suite run, so the benches ran with its services stopped. What that's worth day to day wasn't measured.
