# Dev Drive and Defender performance mode

Research for [#263](https://github.com/ecarlste/x4-modkit/issues/263), on the map [#259](https://github.com/ecarlste/x4-modkit/issues/259). It feeds the ladder rung [#272](https://github.com/ecarlste/x4-modkit/issues/272).

**Question:** what do Dev Drive and Defender's performance mode change for this repo's workloads, and what are the gotchas of putting the clone (with worktrees), `npm_config_cache` and `TEMP`/`TMP` on one?

**Answer, in short:**

- A Dev Drive is a ReFS volume on which Filter Manager attaches **only antivirus filters** by default, and on which Defender, when the drive is **trusted**, scans file opens **asynchronously** ("open now, scan later") instead of synchronously. Nothing else about Defender changes. Microsoft documents no change to process-creation scanning, and `node.exe`, `git.exe` and `bash.exe` live on `C:` anyway, so **Dev Drive does not reduce the per-process start cost** that #265 is about. It reduces the cost of each file open, create and write in the clone, the npm cache and `TEMP`.
- ReFS has everything this repo uses: junctions (npm workspace links are junctions), hard links, reparse points, 32K-character paths, change notifications. It lacks 8.3 short names and the per-directory case-sensitivity flag, neither of which this repo needs.
- **Block cloning** (Windows 11 24H2 and later) makes `CopyFile` a metadata operation. Node's `fs.copyFile` uses `CopyFileW`, so it benefits. `npm ci` (tar extraction from the cache) and `git checkout`/`git worktree add` (writes from the object store) don't copy files, so they get **no** block-clone benefit.
- Microsoft recommends the npm cache on a Dev Drive (with `npm_config_cache`) and suggests moving `TEMP`/`TMP` there too, with one required extra: the `WinSetupMon` filter, which Windows Update needs.
- **Use a partition, not a VHDX**, if `E:` will shrink far enough: Microsoft says a partition is generally faster, and it mounts at boot like any volume. A VHDX mounting at boot is undocumented and widely reported not to happen. **Size: 200 GB** (the minimum is 50 GB; this repo needs under 5 GB today; ReFS can't shrink later).
- **Admin is needed** to create the drive, to trust or untrust it, to change its filter list and for machine-wide (`/M`) environment variables. A trusted drive needs no step to mount at boot if it's a partition. Per-user environment variables need no admin.
- A side finding for #264/#274: Git for Windows flushes every new loose object to disk by default, and on a Dev Drive `core.fsync=committed` cuts that cost by about 2.2 ms per object.

The checklist for #272 is at the end.

## 1. What performance mode defers, and what it doesn't

From [Protect Dev Drive using performance mode](https://learn.microsoft.com/en-us/defender-endpoint/microsoft-defender-endpoint-antivirus-performance-mode) (Microsoft Learn, updated 2026-12-05):

- "Performance mode reduces the performance impact of Microsoft Defender Antivirus scans for files stored on designated Dev Drive." It "can run only on Dev Drive", and "real-time protection must be turned on for performance mode to function". It "doesn't change standard real-time protection running on volumes with operating systems or other volumes formatted as `FAT32` or `NTFS`."
- The mechanism: "deferring security scans until after the open file operation has completed, instead of performing the security scan synchronously while the file operation is being processed." The page's table: off is "Opening a file initiates a real-time protection scan. Open now, scan now." On is "File open operations are scanned asynchronously. Open now, scan later."
- It "doesn't apply to high cpu or high memory usage scenarios" in `MsMpEng.exe`: the scans still happen and still cost CPU. They just stop blocking the caller.
- It's described as better than exclusions: exclusions "block security scans altogether".
- Requirements: Windows 11, Defender as the primary antivirus, real-time protection on, antimalware platform `4.18.2303.8` or later, security intelligence `1.385.1455.0` or later.
- It's on by default for a trusted Dev Drive. An **untrusted** Dev Drive gets synchronous real-time protection, like any volume.
- To check it: Windows Security > Virus & threat protection > Manage settings > Dev Drive protection > **See volumes** shows, for each volume, whether "Defender Performance mode is enabled". `Get-MpPreference` reports `PerformanceModeStatus` as `1` when it's **enabled** and `0` when disabled, the reverse of the Intune values. `Set-MpPreference -PerformanceModeStatus Enabled` (admin) turns it on machine-wide.

**Process creation.** Neither the Defender page nor [the Dev Drive page](https://learn.microsoft.com/en-us/windows/dev-drive/) says anything about process creation or image loads. They only speak of file opens. The Dev Drive page does warn that you should check whether asynchronous scanning "meets your needs for handling binaries", and it says developer tools "should be stored on your C: drive and not in a Dev Drive". So:

- The executables this repo starts (`node.exe`, `git.exe`, `bash.exe` and Git for Windows' MSYS tools) stay on `C:` under normal synchronous real-time protection, Dev Drive or not. *(Inference: Dev Drive can't change scans of files that aren't on it.)*
- The `.js`, `.ts`, `.json` and `.cmd` files those processes open in the clone, `node_modules`, the npm cache and `TEMP` are file opens on the Dev Drive, so they're scanned asynchronously.
- So Dev Drive addresses per-file cost, not per-process cost. Per-process cost stays with #265.

## 2. Filter drivers

From [the Dev Drive page](https://learn.microsoft.com/en-us/windows/dev-drive/) and the [`fsutil devdrv` reference](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/fsutil-devdrv):

- "By default, Filter Manager will turn OFF all filters on a Dev Drive, with the exception of antivirus filters", meaning filters in the `FSFilter Anti-Virus` altitude range 320000–329999. Defender's filter is `WdFilter`, attached by default. "Any product or features requiring additional filters will not work unless the filter is added to Dev Drive."
- The filter policy "is honored only for a trusted dev drive". An untrusted Dev Drive lets every filter attach.
- To list: `fsutil devdrv query` (machine-wide policy: enabled, AV allowed, allowed filters) and `fsutil devdrv query X:` (whether `X:` is a Dev Drive, whether it's trusted, which filters are allowed and **which are attached now**). `fltmc instances -v X:` also lists attached filter instances (this is standard Filter Manager tooling; the Dev Drive page uses `fltmc filters` to find Process Monitor's filter name).
- To allow: `fsutil devdrv setFiltersAllowed /volume X: "A, B"` for one volume, or without `/volume` for every Dev Drive. Each call **replaces** the list, not adds to it. Changes take effect at the next mount, or straight away with `/f`, which force-dismounts the volume.
- Filters this map may need, from Microsoft's table:

  | Need | Filter |
  |---|---|
  | `TEMP`/`TMP` on the Dev Drive (Windows Update writes there) | `WinSetupMon` |
  | Windows Performance Recorder or Resource Monitor showing file names | `FileInfo` |
  | Process Monitor | `ProcMon##` (find the number with `fltmc filters` while it runs) |

  The `FileInfo` row matters for #269's Defender recording and for any WPR trace of the bench on the Dev Drive. *(Inference: whether `New-MpPerformanceRecording` loses detail without `FileInfo` isn't documented.)*
- To find what a scenario needs, Microsoft's tip is to untrust the drive, run the scenario, note what attached, re-trust and allow those filters.

## 3. ReFS behaviour that matters here

From the [ReFS overview feature table](https://learn.microsoft.com/en-us/windows-server/storage/refs/refs-overview):

| Feature | ReFS | Relevance |
|---|---|---|
| Junctions/soft links, junction points, reparse points | Yes | npm workspace links. `@npmcli/arborist` links workspaces with `symlink(rel, node.path, 'junction')` ([`reify.js`](https://github.com/npm/cli/blob/latest/workspaces/arborist/lib/arborist/reify.js)). `node_modules/.bin` on Windows holds `.cmd`/`.ps1`/sh shim files, not links |
| Hard links | Yes | |
| Max path | 32K characters, the same as NTFS | The Win32 `MAX_PATH` limit is an OS and app setting (`LongPathsEnabled`, Git's `core.longpaths`) and Dev Drive doesn't change it |
| Change notifications, USN journal, file IDs, oplocks | Yes | Vitest watch mode, Git's fsmonitor |
| Short (8.3) names | **No** ("many short names are simulated through symlinks") | A tool that calls `GetShortPathName` on a Dev Drive path gets the long path back. A `TEMP` on the Dev Drive also stops `os.tmpdir()` ever returning an 8.3 `~1` path |
| Transactions (TxF), object IDs, disk quotas, ODX | No | Not used here |
| Shrinking | **No** | A Dev Drive can grow but never shrink, so size it once with headroom |
| Bootable, removable media | No | The drive must be on a fixed internal disk. The 990 PRO qualifies |
| Block clone | ReFS only | See below |

**Case sensitivity.** Windows is case-insensitive by default on ReFS as on NTFS. The per-directory case-sensitive flag (`fsutil file setCaseSensitiveInfo`) needs NTFS: "The case sensitivity attribute can only be set on directories within an NTFS-formatted file system" ([WSL case sensitivity](https://learn.microsoft.com/en-us/windows/wsl/case-sensitivity)). The Windows CI runner is case-insensitive too, so nothing changes.

**WSL access.** WSL can read a Dev Drive under `/mnt/x`, but "you should not expect to see any performance improvement", and the WSL `metadata` mount option "is not supported on ReFS volumes" ([Dev Drive FAQ](https://learn.microsoft.com/en-us/windows/dev-drive/#does-dev-drive-work-with-wsl-project-files)). The WSL clone should stay in ext4.

**Block cloning.** "Beginning in Windows 11 24H2 & Windows Server 2025, Block cloning is now supported on Dev Drive", and "block cloning occurs natively in supported Windows copy operations" ([Block cloning on ReFS](https://learn.microsoft.com/en-us/windows-server/storage/refs/block-cloning)). Source and destination must be on the same ReFS volume. What uses it here:

- **Node's `fs.copyFile` and `fs.cp`: yes.** On Windows, libuv's `fs__copyfile` calls `CopyFileW` ([`src/win/fs.c`](https://github.com/libuv/libuv/blob/v1.x/src/win/fs.c)), so 24H2 clones on a Dev Drive. `COPYFILE_FICLONE_FORCE` returns `ENOSYS` on Windows. In this repo, `copyFile` and `cp` show up in `packages/runner/src/deploy.ts`, `run-record.ts`, `packages/runner/test/helpers.ts` and some `scripts/` tests. They only clone when source and target are both on the Dev Drive, for example a fixture copied into `TEMP` once `TEMP` is on it.
- **`npm ci`: no.** Arborist installs each package with `pacote.extract` (a tarball from the cache, unpacked), not a file copy.
- **Git: no.** Checkout and `worktree add` write files from the object store. Using block cloning for worktrees is an open feature request, [git-for-windows/git#6423](https://github.com/git-for-windows/git/issues/6423).

**Git on ReFS.**

- [git-for-windows/git#6504](https://github.com/git-for-windows/git/issues/6504) (open): Git for Windows calls `FlushFileBuffers()` on every new loose object unless `core.fsync` is set. Measured on a ReFS Dev Drive, `git add -A` of 200 new blobs takes 555.9 ms with a flush per object and 198.4 ms batched, about 2.2 ms per object. On NTFS with real-time scanning, batching was slightly *slower*. The same reporter found Git 2.55 in WSL2 ext4 7.4–8× faster than the Dev Drive on an agent-style "commit all changes" task. This is evidence for #264/#274, and a measure of how far Dev Drive alone falls short of WSL parity.
- [git-for-windows/git#5581](https://github.com/git-for-windows/git/issues/5581) (closed, won't change): a Dev Drive mounted both as a drive letter and as a folder makes Git resolve the real path to the letter, so `includeIf "gitdir:"` on the folder path never matches. **Mount it at a drive letter only.**

## 4. `TEMP`/`TMP` on a Dev Drive

What Microsoft says ([Dev Drive page](https://learn.microsoft.com/en-us/windows/dev-drive/)):

- The Dev Drive is for "repositories, package caches, working directories, and temp folders".
- In the Visual Studio FAQ: "We also recommend that you consider redirecting `%TEMP%` and `%TMP%` envvars to Dev Drive. This will require also adding the `WinSetupMon` filter, which is needed for the Windows Update process. … Many programs use these, so beware of potential side effects."
- In the filter table, `WinSetupMon` is "Used during OS Upgrade. Required if user moves TEMP environment variable to Dev Drive."

What could break:

- **Windows Update / OS upgrade**, unless `WinSetupMon` is allowed. This is the only breakage Microsoft names.
- Anything that needs a filter other than antivirus and works under `TEMP`. Microsoft's table lists Docker (`bindFlt`, `wcifs`), ProjFS (`PrjFlt`), AppLocker managed installers (`applockerfltr`) and Defender for Endpoint EDR (`MsSecFlt`). *(Inference: an installer that unpacks into `%TEMP%` and depends on one of those would misbehave. Microsoft doesn't list specific installers.)*
- 8.3 short names don't exist under `TEMP` (see §3).
- Microsoft also says not to install applications on a Dev Drive. This concerns installers that default to `TEMP` only for staging.

Scope: a **per-user** `TEMP`/`TMP` (in `HKCU\Environment`, the "User variables" half of the Environment Variables dialog) can be set without admin and only affects this user. Machine-wide variables live in `HKLM\…\Session Manager\Environment` and need admin ([Environment Variables](https://learn.microsoft.com/en-us/windows/win32/procthread/environment-variables)). Services running as SYSTEM keep `C:\Windows\Temp`. New values only reach processes started afterwards, so restart terminals, the IDE and Claude Code, or sign out and back in. *(Inference: a per-user change is the smaller, easily reverted step for rung 3. Microsoft's npm example uses `setx /M`, but per-user `setx` without `/M` works the same for one user.)*

## 5. Partition or VHDX, and the size

**Microsoft's trade-off** ([Dev Drive page](https://learn.microsoft.com/en-us/windows/dev-drive/#how-to-choose-between-using-a-disk-partition-or-vhd)):

- Partition: "will generally offer faster performance because it directly uses the physical disk without any additional layers", but it's "less flexible, since resizing partitions can be more complex and risky".
- VHD: "may have slightly lower performance due to the overhead of managing the virtual disk layer", but it's flexible and portable. The Settings flow recommends **VHDX** and **dynamically expanding**, defaults to a location on `C:\`, and suggests a per-user directory.

**Dynamic versus fixed** ([Hyper-V storage I/O performance](https://learn.microsoft.com/en-us/windows-server/administration/performance-tuning/role/hyper-v-server/storage-io-performance)): a fixed file "has the lowest CPU overhead … because read and write operations don't need to look up the mapping of the block" and is "less likely to fragment". With a dynamic file, a block's first write "increases the number of disk I/Os required for the write, increasing CPU usage", and "reads and writes to existing blocks incur disk access and CPU overhead when looking up the blocks' mapping". So a dynamic VHDX costs something on first writes, which `npm ci` and `TEMP` do constantly, plus a lookup on every I/O. Microsoft gives no figure for a Dev Drive.

**Mounting at boot.** A partition mounts at boot like any volume. Microsoft's Dev Drive docs say **nothing** about whether a VHDX created in Settings re-attaches at boot. A Microsoft Q&A thread ([Dev Drive must be re-attached after computer restart](https://learn.microsoft.com/en-us/answers/questions/1779331/dev-drive-must-be-re-attached-after-computer-resta)) reports one that doesn't, with no resolution, and community scripts add a startup scheduled task that runs `diskpart attach vdisk`. A VHDX would need that task, which is admin to create, and the task would need checking after each reboot.

**Shrinking `E:` for a partition.** `E:` is NTFS, 3.7 TB with 555 GB free (86% used), and holds the WSL distro's VHDX. Settings' "Resize an existing volume" option (or `diskpart shrink`) only shrinks NTFS, and only "to the point where the unmovable files are located", such as the page file or shadow-copy storage ([Shrink a basic volume](https://learn.microsoft.com/en-us/windows-server/storage/disk-management/shrink-a-basic-volume)). Whether 200 GB can come off the end of a volume this full isn't known until it's tried. The Shrink dialog shows the most it can take. A failed shrink leaves the volume unchanged.

**Recommendation for #272:**

1. **A partition**, carved from `E:` by shrinking it. It's faster (Microsoft), mounts at boot with no extra step, and takes away the dynamic-VHDX first-write cost as a variable in the measurements.
2. **Fallback: a fixed-size VHDX** on `E:` (not `C:`, which has 13 GB free), if the shrink can't free 200 GB. Choose fixed over dynamic so the bench measures the drive and not the VHDX growing. Add the startup attach task, and confirm after one reboot that the drive is back and still trusted.
3. **Size: 200 GB.** Today the clone's `.git` is 36 MB, each worktree's `node_modules` is about 200 MB (10 worktrees, 4 with `node_modules`), and `~/.npm` is 1.9 GB in WSL. The floor is 50 GB. ReFS can't shrink, and a partition can only grow into space right after it. 200 GB leaves room for this repo's worktrees, the npm cache, `TEMP` and later the other X4 projects the map says may move (out of scope here), while leaving `E:` 355 GB free.

## 6. What needs admin

| Step | Admin? | Source |
|---|---|---|
| Create a Dev Drive (Settings, `Format /DevDrv`, `Format-Volume -DevDrive`) | **Yes** ("Local administrator permissions"; "You must be a member of the Admin group to format a hard drive") | [Dev Drive page](https://learn.microsoft.com/en-us/windows/dev-drive/) |
| Shrink `E:` | **Yes** (Backup Operators or Administrators) | [Shrink a basic volume](https://learn.microsoft.com/en-us/windows-server/storage/disk-management/shrink-a-basic-volume) |
| Trust it | No step at creation: Dev Drives "are automatically designated as trusted … during the original formatting time". Re-trusting (`fsutil devdrv trust`) needs an elevated prompt | Dev Drive page |
| Query trust and filters (`fsutil devdrv query`) | The Dev Drive page runs it elevated | |
| Allow filters (`setFiltersAllowed`), for example `WinSetupMon` | **Yes** ("an administrator of the device") | [`fsutil devdrv`](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/fsutil-devdrv) |
| Performance mode | No step: on by default for a trusted drive. `Set-MpPreference` needs admin | Defender page |
| Mount at boot | Partition: no step. VHDX: a startup scheduled task (admin) | §5 |
| `npm_config_cache`, `TEMP`, `TMP` per user | No | [Environment Variables](https://learn.microsoft.com/en-us/windows/win32/procthread/environment-variables) |
| The same machine-wide (`setx /M`) | Yes | |

## Checklist for #272 (the user runs the admin steps)

`X:` below stands for the new drive's letter. Pick a free one and use it only as a drive letter, never also as a folder mount (§3).

**Before you start (no admin):**

1. `winver` shows build **22621.2338 or later**. Block cloning needs **24H2 (26100) or later**; note which you have.
2. In PowerShell: `Get-MpComputerStatus | Select AMProductVersion, AntivirusSignatureVersion, RealTimeProtectionEnabled, AMRunningMode`. You need platform ≥ `4.18.2303.8`, signatures ≥ `1.385.1455.0`, real-time `True` and mode `Normal`, which means Defender is the primary antivirus.

**Create (admin):**

3. Settings > System > Storage > Advanced storage settings > Disks & volumes > **Create dev drive** > **Resize an existing volume** > choose `E:`. Shrink it by **200 GB** (204,800 MB), then set Label `Dev`, the drive letter `X:` and Size: all of it.
   - If the resize won't free 200 GB, stop and tell the agent. The fallback is a **fixed-size VHDX** at `E:\DevDrive\dev.vhdx` (Create new VHD > VHDX > **Fixed size** > 200 GB) plus a startup task that attaches it.
4. In an elevated PowerShell: `fsutil devdrv query X:`. It should say it is a **trusted** developer volume, list `WdFilter` attached and nothing else that isn't antivirus. Also run `fltmc instances -v X:`. Paste both outputs into #272.
   - If it says not trusted: `fsutil devdrv trust X:`, then reboot or run it with `/f` while nothing is open on `X:`.
5. Windows Security > Virus & threat protection > Manage settings > Dev Drive protection > **See volumes**: `X:` should show "Dev Drive is enabled, and Defender Performance mode is enabled".

**Before rung 3 (`TEMP`), admin:**

6. `fsutil devdrv setFiltersAllowed /volume X: WinSetupMon`, then reboot, or add `/f` with nothing open on `X:`. If you also want WPR or Process Monitor to see file names on `X:` for #269, put them in the same call, because each call replaces the list: `fsutil devdrv setFiltersAllowed /volume X: "WinSetupMon, FileInfo"`.

**The rungs themselves, no admin:**

7. Rung 1: clone to `X:\src\x4-modkit` (or another path on `X:`), then `npm ci`.
8. Rung 2: `mkdir X:\packages\npm`, then run `setx npm_config_cache X:\packages\npm` and open new terminals. You can delete the old cache (`%LocalAppData%\npm-cache`) or move it across.
9. Rung 3: `mkdir X:\temp`, then `setx TEMP X:\temp` and `setx TMP X:\temp`. Sign out and back in so everything picks it up. To revert, set them back to `%USERPROFILE%\AppData\Local\Temp`.

**After one reboot:** `X:` is there, `fsutil devdrv query X:` still says trusted, and See volumes still shows performance mode.

## Still open

- **Whether 200 GB will come off `E:`** (§5). Only the Shrink dialog can say.
- **The VHDX mounting at boot** is undocumented. It only matters for the fallback.
- **How much of the gap is per-file and how much per-process.** Dev Drive only touches per-file cost. #265 and the baseline split the two.
- **Antivirus-filter behaviour beyond file opens** (writes, renames, closes) under performance mode isn't documented. Only "file open operations" are named as asynchronous. The bench decides.

## Sources

- [Set up a Dev Drive on Windows 11](https://learn.microsoft.com/en-us/windows/dev-drive/), Microsoft Learn, updated 2026-11-13
- [Protect Dev Drive using performance mode](https://learn.microsoft.com/en-us/defender-endpoint/microsoft-defender-endpoint-antivirus-performance-mode), Microsoft Learn, updated 2026-12-05
- [`fsutil devdrv`](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/fsutil-devdrv), Microsoft Learn
- [ReFS overview](https://learn.microsoft.com/en-us/windows-server/storage/refs/refs-overview) and [Block cloning on ReFS](https://learn.microsoft.com/en-us/windows-server/storage/refs/block-cloning), Microsoft Learn
- [Hyper-V storage I/O performance](https://learn.microsoft.com/en-us/windows-server/administration/performance-tuning/role/hyper-v-server/storage-io-performance), Microsoft Learn
- [Shrink a basic volume](https://learn.microsoft.com/en-us/windows-server/storage/disk-management/shrink-a-basic-volume), Microsoft Learn
- [Case sensitivity (WSL)](https://learn.microsoft.com/en-us/windows/wsl/case-sensitivity), Microsoft Learn
- [Environment Variables](https://learn.microsoft.com/en-us/windows/win32/procthread/environment-variables), Microsoft Learn
- [Dev Drive: performance, security and control for developers](https://blogs.windows.com/windowsdeveloper/2023/06/01/dev-drive-performance-security-and-control-for-developers/), Windows Developer Blog (up to 30% on builds; I/O-heavy work gains most)
- libuv [`src/win/fs.c`](https://github.com/libuv/libuv/blob/v1.x/src/win/fs.c) (`fs__copyfile`), npm [`arborist/lib/arborist/reify.js`](https://github.com/npm/cli/blob/latest/workspaces/arborist/lib/arborist/reify.js)
- Git for Windows issues [#6504](https://github.com/git-for-windows/git/issues/6504), [#6423](https://github.com/git-for-windows/git/issues/6423), [#5581](https://github.com/git-for-windows/git/issues/5581)
- Microsoft Q&A, [Dev Drive must be re-attached after computer restart](https://learn.microsoft.com/en-us/answers/questions/1779331/dev-drive-must-be-re-attached-after-computer-resta) (community, low trust)
