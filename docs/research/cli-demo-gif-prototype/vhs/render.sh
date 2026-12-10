#!/bin/bash
# usage: render.sh <tape> <outdir>
set -e
export PATH=/tmp/claude-1000/-home-ecarlste-workspace-x4-modkit/f5fcb62f-3ad5-4603-8fa1-474437c954f2/scratchpad/bakeoff-vhs/dl/ffmpeg/ffmpeg-n8.1.4-6-gb017be31ff-linux64-gpl-8.1/bin:/usr/bin:/bin
export FONTCONFIG_FILE=/tmp/claude-1000/-home-ecarlste-workspace-x4-modkit/f5fcb62f-3ad5-4603-8fa1-474437c954f2/scratchpad/bakeoff-vhs/work/fonts.conf
mkdir -p "$2"; cp "$1" "$2/demo.tape"; cd "$2"
/usr/bin/time -f 'render %e s' /tmp/claude-1000/-home-ecarlste-workspace-x4-modkit/f5fcb62f-3ad5-4603-8fa1-474437c954f2/scratchpad/bakeoff-vhs/dl/vhs/vhs_2.0.0_Linux_x86_64/vhs demo.tape
ls -l demo.gif demo.txt
ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=width,height,nb_read_frames -show_entries format=duration -of compact demo.gif
