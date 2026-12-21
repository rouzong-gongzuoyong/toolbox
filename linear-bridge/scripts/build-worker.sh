#!/usr/bin/env bash
set -euo pipefail
bash scripts/build.sh
./node_modules/.bin/esbuild worker/index.js --bundle --format=esm --platform=neutral --target=es2022 --outfile=dist/server/index.js
node scripts/validate-artifact.mjs
