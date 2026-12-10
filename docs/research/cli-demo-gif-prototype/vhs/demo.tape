# x4-modkit README demo (VHS v2.0.0)
Output demo.gif
Output demo.txt

Set Shell bash
Set FontFamily "JetBrains Mono"
Set FontSize 14
Set Columns 130
Set Rows 18
Set Theme "catppuccin-mocha"
Set TypingSpeed 50ms
Set Padding 8
Set Margin 16
Set MarginFill "#11111b"
Set WindowBar Colorful
Set BorderRadius 8
Set Framerate 30
Set LoopOffset 95%
Set WaitPattern /^\$ ?$/
Set WaitTimeout 15s

Hide
Type@1ms "export PATH=/home/ecarlste/.local/share/fnm/node-versions/v26.13.0/installation/bin:/usr/bin:/bin PS1='\[\e[1;34m\]$\[\e[0m\] '"
Enter
Type@1ms "node /home/ecarlste/workspace/x4-modkit/.claude/worktrees/spike/demo-gif/scripts/demo/setup.ts /tmp/claude-1000/-home-ecarlste-workspace-x4-modkit/f5fcb62f-3ad5-4603-8fa1-474437c954f2/scratchpad/bakeoff-vhs/demo-env && cd /tmp/claude-1000/-home-ecarlste-workspace-x4-modkit/f5fcb62f-3ad5-4603-8fa1-474437c954f2/scratchpad/bakeoff-vhs/demo-env && clear"
Enter
Wait
Show

Type "cat cheap_cells/libraries/wares.xml"
Sleep 400ms
Enter
Wait
Sleep 2s

Type "node check-patches.ts"
Sleep 400ms
Enter
Wait
Sleep 2.5s

Type "sed -i 's/energycels/energycells/' cheap_cells/libraries/wares.xml"
Sleep 400ms
Enter
Wait
Sleep 1s

Type "node check-patches.ts"
Sleep 400ms
Enter
Wait
Sleep 2s

Type "node merged.ts libraries/wares.xml //price"
Sleep 400ms
Enter
Wait
Sleep 3s
