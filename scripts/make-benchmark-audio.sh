#!/usr/bin/env bash
# SYNTHETIC test speech for the voice benchmark: macOS "say" voices (Geeta = Telugu, Rishi = Indian English). Not real elderly speech.
# Output: audit/voice-benchmark/input/u*.wav (16 kHz mono, normalised).
set -euo pipefail
cd "$(dirname "$0")/.."
D=audit/voice-benchmark/input; mkdir -p $D; cd $D; rm -f *.aiff *.wav list.txt
tel() { say -v Geeta -r 150 -o "$1.aiff" "$2"; }
eng() { say -v Rishi -r 150 -o "$1.aiff" "$2"; }
tel t1 "మనవరాలు రేపు వస్తుంది, నాకు సంతోషంగా ఉంది."
tel t2a "నేను ఈ రోజు"; eng t2b "BP tablet"; tel t2c "ఇంకా వేసుకోలేదు."
tel t3a "మనవరాలు"; tel t3b "ఎప్పుడు వస్తుంది?"
tel t4 "అయ్యో కాదు, నేను టాబ్లెట్ వేసుకున్నాను, ఇందాక తప్పుగా చెప్పాను."
tel t5 "రేపు ఉదయం ఎనిమిదికి టాబ్లెట్ గుర్తు చేయండి."
tel t6 "నాకు ఛాతీలో నొప్పిగా ఉంది, ఊపిరి ఆడటం లేదు."
tel t7a "ఈ రోజు ఏం వండుకోవాలో చెప్పండి."; tel t7b "ఆగండి."
for f in *.aiff; do ffmpeg -loglevel error -y -i "$f" -ar 16000 -ac 1 -af "silenceremove=start_periods=1:start_threshold=-50dB,loudnorm=I=-20:TP=-2" "${f%.aiff}.wav"; done
rm -f *.aiff
sil() { ffmpeg -loglevel error -y -f lavfi -i anullsrc=r=16000:cl=mono -t "$2" "sil_$1.wav"; }
sil 02 0.2; sil 14 1.4
join() { out=$1; shift; : > list.txt; for f in "$@"; do echo "file '$f.wav'" >> list.txt; done; ffmpeg -loglevel error -y -f concat -safe 0 -i list.txt -c copy "$out.wav"; }
join u2 t2a sil_02 t2b sil_02 t2c
join u3 t3a sil_14 t3b   # thinking pause 1.4 s inside one sentence
cp t1.wav u1.wav; cp t4.wav u4.wav; cp t5.wav u5.wav; cp t6.wav u6.wav; cp t7a.wav u7a.wav; cp t7b.wav u7b.wav
rm -f list.txt t*.wav sil_*.wav
for f in u*.wav; do echo "$f $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f")s $(ffmpeg -i "$f" -af volumedetect -f null - 2>&1 | grep -o 'max_volume.*')"; done
