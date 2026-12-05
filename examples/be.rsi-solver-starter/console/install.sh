#!/bin/sh
set -eu
cd "$(dirname "$0")"
console_dir=$(pwd)
root=$(git rev-parse --show-toplevel)
cd "$root"
pnpm --filter @ancrel/tokens --filter @ancrel/ui --filter @ancrel/workspace --filter @ancrel/client-core run build
mkdir -p "$console_dir/.packages"
for name in tokens ui workspace client-core; do
  pnpm -C "packages/frontend/$name" pack --pack-destination "$console_dir/.packages"
done
cd "$console_dir"
pnpm install --ignore-workspace --lockfile=false --strict-peer-dependencies
