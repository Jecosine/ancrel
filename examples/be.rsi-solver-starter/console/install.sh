#!/bin/sh
set -eu
cd "$(dirname "$0")"
# A copied console can use ANCREL_ROOT and an optional fresh ANCREL_TARBALL_DIR.
root=${ANCREL_ROOT:-$(git rev-parse --show-toplevel)}
exec node "$root/examples/consumers/install-console.mjs"
