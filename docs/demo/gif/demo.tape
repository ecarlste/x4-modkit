# The README's demo GIF. Render it with `npm run demo:gif`, which builds the scenario (scripts/demo/gif/scenario.ts),
# runs the pinned VHS on this tape and checks the text output. Run on its own, the tape has no $DEMO_DIR to cd into.
Output demo.gif
Output demo.txt

# Every Set comes before the first action: VHS ignores one placed after.
Set Shell bash
Set FontFamily "JetBrains Mono"
Set FontSize 14
# formatReport's no-match finding line is 128 columns, shown as it is (#209).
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
# VHS trims trailing spaces, so the prompt line is "$" alone.
Set WaitPattern /^\$ ?$/
Set WaitTimeout 15s

Hide
Type@1ms `PS1='\[\e[1;34m\]$\[\e[0m\] ' && cd "$DEMO_DIR" && clear`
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

# Back to the empty prompt the GIF starts on, so the loop has no jump.
Type "clear"
Sleep 400ms
Enter
Wait
Sleep 1s
