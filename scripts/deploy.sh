#!/usr/bin/env bash
# For a dedicated, approved runner behind the public TLS/WSS proxy. No account or service is provisioned.
set -euo pipefail
sha=${1:?immutable source SHA}; [[ "$sha" =~ ^[0-9a-f]{40}$ ]]
port=${ARENA_PORT:-8080}; [[ "$port" =~ ^[0-9]+$ ]]
work=$(mktemp -d); probe="arena-probe-${sha:0:12}"; name=gherkin-arena; old=gherkin-arena-previous
trap 'docker rm -f "$probe" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
gh release download "arena-$sha" --dir "$work"
(cd "$work" && sha256sum -c SHA256SUMS && test "$(jq -r .source version.json)" = "$sha")
mkdir "$work/src"; tar -xzf "$work/arena-$sha.tar.gz" -C "$work/src"
image="gherkin-arena:$sha"
# Do not rebuild the client: deploy the exact JS/art verified and attached to the release.
docker build -f "$work/src/ops/Dockerfile.release" -t "$image" "$work/src"
common=(--init --cap-drop=ALL --security-opt=no-new-privileges -e PORT=8080)
check(){ local port=$1; for i in {1..30}; do if curl -fsS --max-time 2 "http://127.0.0.1:$port/healthz" >/dev/null && test "$(curl -fsS --max-time 2 "http://127.0.0.1:$port/version.json" | jq -r .source)" = "$sha"; then return 0; fi; sleep 1; done; return 1; }
docker run -d --name "$probe" "${common[@]}" -p 127.0.0.1::8080 "$image" >/dev/null
probe_port=$(docker inspect -f '{{(index (index .NetworkSettings.Ports "8080/tcp") 0).HostPort}}' "$probe"); check "$probe_port"
if docker container inspect "$name" >/dev/null 2>&1; then docker rm -f "$old" >/dev/null 2>&1 || true; docker stop -t 25 "$name" >/dev/null; docker rename "$name" "$old"; fi
if ! docker run -d --restart unless-stopped --name "$name" "${common[@]}" -p "127.0.0.1:$port:8080" "$image" >/dev/null || ! check "$port"; then
  docker rm -f "$name" >/dev/null 2>&1 || true
  if docker container inspect "$old" >/dev/null 2>&1; then docker rename "$old" "$name"; docker start "$name" >/dev/null; fi
  exit 1
fi
