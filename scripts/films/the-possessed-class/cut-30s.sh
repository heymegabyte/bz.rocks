#!/usr/bin/env bash
# Build the precise first-30s teaser from the 6 MiniMax opening clips.
# Each MiniMax clip is ~6s; segments retimed so each is <=6s and they sum to 30.0s,
# cut to the vocal phrasing, center-cropped to 2.39, scored to the song's first 30s.
# Re-runnable (idempotent): reads cached clips, overwrites the output.
set -euo pipefail

ROOT="/Users/Apple/emdash/repositories/bz.rocks"
ID="the-possessed-class"
CLIPS="$ROOT/.cache/veo/$ID/clips"
WORK="$ROOT/.cache/veo/$ID/cut30"
AUDIO="$ROOT/public/audio/$ID.mp3"
OUT="$ROOT/scripts/films/$ID/opening-30s.mp4"
mkdir -p "$WORK"

shots=(m0 m1 m2 m3 m4 m5)
lens=(5.0 5.0 5.0 5.0 5.0 5.0)   # sum = 30.0 (each MiniMax clip is 6s; take first 5s)

: > "$WORK/list.txt"
for i in "${!shots[@]}"; do
  s="${shots[$i]}"; L="${lens[$i]}"
  src="$CLIPS/$s.mp4"
  [ -f "$src" ] || { echo "MISSING clip: $src" >&2; exit 1; }
  seg="$WORK/seg-$s.mp4"
  ffmpeg -nostdin -y -i "$src" -t "$L" \
    -vf "scale=1920:-2,crop=1920:800,setsar=1,fps=30" \
    -an -c:v libx264 -crf 18 -preset veryfast -pix_fmt yuv420p "$seg" 2>/dev/null
  echo "file '$seg'" >> "$WORK/list.txt"
done

reel="$WORK/reel.mp4"
ffmpeg -nostdin -y -f concat -safe 0 -i "$WORK/list.txt" -c copy "$reel" 2>/dev/null
ffmpeg -nostdin -y -i "$reel" -i "$AUDIO" \
  -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "$OUT" 2>/dev/null

dur=$(ffprobe -v error -show_entries format=duration -of default=nk=1:nw=1 "$OUT")
sz=$(( $(stat -f%z "$OUT") / 1000000 ))
echo "WROTE $OUT  (${dur}s, ${sz}MB)"
