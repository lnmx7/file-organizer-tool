#!/usr/bin/env bash
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Node.js is not installed: https://nodejs.org"; exit 1; }
node index.js "$@"
