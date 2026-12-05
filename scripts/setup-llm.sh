#!/usr/bin/env bash
# First-install setup for the LOCAL tutor brain (no cloud AI):
#   1. Install Ollama (free, open-source local model runner) if missing.
#   2. Start it if it isn't running.
#   3. Download the model (default gemma3:4b, ~3.3 GB). The model is NOT kept in the repo.
#
# Change the model:  LLM_MODEL=qwen3:4b npm run setup   (and start the server with the same LLM_MODEL)
set -euo pipefail

MODEL="${LLM_MODEL:-gemma3:4b}"
OLLAMA_URL="${OLLAMA_URL:-http://127.0.0.1:11434}"

if ! command -v ollama >/dev/null 2>&1; then
  echo "Ollama is not installed."
  if [[ "$(uname)" == "Darwin" ]] && command -v brew >/dev/null 2>&1; then
    echo "Installing Ollama with Homebrew…"
    brew install ollama
  elif [[ "$(uname)" == "Linux" ]]; then
    echo "Install it with:  curl -fsSL https://ollama.com/install.sh | sh"
    echo "(or see https://ollama.com/download), then run this script again."
    exit 1
  else
    echo "Download and install it from https://ollama.com/download, then run this script again."
    exit 1
  fi
fi

if ! curl -fsS "$OLLAMA_URL/api/version" >/dev/null 2>&1; then
  echo "Starting Ollama…"
  (ollama serve >/dev/null 2>&1 &)
  for _ in $(seq 1 40); do
    curl -fsS "$OLLAMA_URL/api/version" >/dev/null 2>&1 && break
    sleep 0.25
  done
fi

echo "Downloading the tutor model: $MODEL (first time only)…"
# Network blips happen on a 3 GB download; `ollama pull` resumes where it stopped, so just retry.
for attempt in 1 2 3 4 5; do
  if ollama pull "$MODEL"; then break; fi
  if [[ $attempt -eq 5 ]]; then
    echo "Could not download $MODEL. Check the internet connection and run: npm run setup:llm"
    exit 1
  fi
  echo "Download interrupted – retrying ($attempt/5)…"
  sleep 5
done

echo
echo "Local brain ready: $MODEL"
echo "Start the app with:  npm start"
