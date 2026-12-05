#!/usr/bin/env bash
# Downloads the large binary assets that are not kept in git.
#   - 3D avatar: mpfb.glb (MakeHuman/MPFB, CC0) from the TalkingHead repo        ~37 MB
#   - Kokoro voices (Apache-2.0) for HeadTTS                                       ~0.5 MB each
# The Kokoro model itself (~92 MB) downloads automatically on the first server start.
set -euo pipefail
cd "$(dirname "$0")/.."

AVATAR_URL="https://raw.githubusercontent.com/met4citizen/TalkingHead/main/avatars/mpfb.glb"
VOICE_BASE="https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/main/voices"
VOICES=(af_heart af_bella)

mkdir -p public/avatars tts/voices

if [ ! -s public/avatars/mpfb.glb ]; then
  echo "Downloading avatar…"
  curl -fSL -o public/avatars/mpfb.glb "$AVATAR_URL"
fi

for v in "${VOICES[@]}"; do
  if [ ! -s "tts/voices/$v.bin" ]; then
    echo "Downloading voice $v…"
    curl -fSL -o "tts/voices/$v.bin" "$VOICE_BASE/$v.bin"
  fi
done

echo "Assets ready."
ls -la public/avatars tts/voices
