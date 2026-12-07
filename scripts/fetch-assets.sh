#!/usr/bin/env bash
# Downloads the large binary assets that are not kept in git.
#   - Kokoro voices (Apache-2.0) for HeadTTS                                       ~0.5 MB each
# The Kokoro model itself (~92 MB) downloads automatically on the first server start.
set -euo pipefail
cd "$(dirname "$0")/.."

VOICE_BASE="https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/main/voices"
VOICES=(af_heart af_bella)

mkdir -p tts/voices

for v in "${VOICES[@]}"; do
  if [ ! -s "tts/voices/$v.bin" ]; then
    echo "Downloading voice $v…"
    curl -fSL -o "tts/voices/$v.bin" "$VOICE_BASE/$v.bin"
  fi
done

echo "Assets ready."
ls -la tts/voices
