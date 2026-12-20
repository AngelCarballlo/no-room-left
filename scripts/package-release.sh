#!/usr/bin/env bash
set -euo pipefail
sha=$(git rev-parse --verify HEAD)
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
# Release packages are assembled only from a clean checkout and its tested build.
git diff --quiet && git diff --cached --quiet || { echo 'Tracked source has changes' >&2; exit 1; }
test -s apps/client/dist/index.html
out=${1:-release}; mkdir -p "$out"
out=$(cd "$out" && pwd)
stage=$(mktemp -d); trap 'rm -rf "$stage"' EXIT
git archive "$sha" | tar -xf - -C "$stage"
cp -r apps/client/dist "$stage/apps/client/dist"
printf '{"source":"%s","protocol":1}\n' "$sha" > "$stage/apps/client/dist/version.json"
tar -C "$stage" -czf "$out/arena-$sha.tar.gz" .
tar -C "$stage/apps/client/dist" -czf "$out/client-$sha.tar.gz" .
cp "$stage/apps/client/dist/version.json" "$out/version.json"
(cd "$out" && sha256sum "arena-$sha.tar.gz" "client-$sha.tar.gz" version.json > SHA256SUMS)
