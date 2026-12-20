#!/usr/bin/env bash
# For a dedicated, approved runner behind the public TLS/WSS proxy. No account or service is provisioned.
set -euo pipefail
sha=${1:?immutable source SHA}; [[ "$sha" =~ ^[0-9a-f]{40}$ ]]
port=${ARENA_PORT:-8080}; [[ "$port" =~ ^[0-9]+$ ]]
# Fail before image/probe/live-container work when protected configuration is absent.
origin_pattern='^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[1-9][0-9]{0,4})?$'
invite_length=0
if [[ -v ARENA_PREVIEW_INVITE ]]; then invite_length=${#ARENA_PREVIEW_INVITE}; fi
if [[ -z "${DATABASE_URL:-}" || ! "${PUBLIC_ORIGIN:-}" =~ $origin_pattern ||
      ( -n "${ACCOUNT_TRUST_PROXY_HOPS:-}" && ! "${ACCOUNT_TRUST_PROXY_HOPS}" =~ ^[0-9]+$ ) ]] ||
   (( invite_length < 24 || invite_length > 512 )); then
  echo 'Protected arena runtime configuration is missing or invalid.' >&2
  exit 1
fi

work=$(mktemp -d); attempt=${work##*/}; probe="arena-probe-$attempt"
name=gherkin-arena; old=gherkin-arena-previous; live_id=; transition=0

private_ready(){
  local base="http://127.0.0.1:$1" policy
  policy=$(curl -fsS --max-time 2 "$base/api/v1/account/access" 2>/dev/null) || return 1
  jq -e '.enabled==true and .requireAccount==true and .requireInvite==true' <<<"$policy" >/dev/null 2>&1 || return 2
  curl -fsS --max-time 7 "$base/readyz" 2>/dev/null | jq -e '.ok==true and .protocol==1' >/dev/null
}
check(){
  local port_to_check=$1 expected_sha=${2:-} i
  for i in {1..30}; do
    if private_ready "$port_to_check"; then
      if [[ -z "$expected_sha" ]] ||
         test "$(curl -fsS --max-time 2 "http://127.0.0.1:$port_to_check/version.json" 2>/dev/null | jq -r .source)" = "$expected_sha"; then return 0; fi
    elif [[ $? == 2 ]]; then
      echo 'Arena reported an incompatible access policy.' >&2
      return 2
    fi
    sleep 1
  done
  echo 'Arena did not become ready with the requested revision and account policy.' >&2
  return 1
}
inspect(){ docker container inspect -f "$1" "$2" 2>/dev/null; }
restore(){
  local occupant
  # Only remove the failed deployment with the label for this exact attempt.
  occupant=$(inspect '{{.Id}}' "$name") || occupant=
  if [[ -n "$occupant" && "$occupant" != "$live_id" ]]; then
    [[ "$(inspect '{{ index .Config.Labels "dev.gherkin.arena.deploy" }}' "$name")" == "$attempt" ]] || return 1
    docker rm -f "$name" >/dev/null || return 1
  fi
  [[ -n "$live_id" ]] || return 0
  case "$(inspect '{{.Name}}' "$live_id")" in
    "/$name") : ;; # Stop or rename failed before Docker moved the old name.
    "/$old") docker rename "$live_id" "$name" || return 1 ;;
    *) return 1 ;;
  esac
  if [[ "$(inspect '{{.State.Running}}' "$live_id")" != true ]]; then
    docker start "$live_id" >/dev/null || return 1
  fi
  # The old revision also passed this exact check before the swap; never leave an unverified fallback running.
  if ! check "$port"; then
    docker stop -t 25 "$live_id" >/dev/null || return 1
    return 1
  fi
}
cleanup(){
  local status=$?
  trap - EXIT; trap '' INT TERM
  if (( transition )) && ! restore; then
    echo 'Could not verify a private rollback. Keep the public proxy gate closed and inspect the runner.' >&2
    status=1
  fi
  docker rm -f "$probe" >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

gh release download "arena-$sha" --dir "$work"
(cd "$work" && sha256sum -c SHA256SUMS && test "$(jq -r .source version.json)" = "$sha")
mkdir "$work/src"; tar -xzf "$work/arena-$sha.tar.gz" -C "$work/src"
image="gherkin-arena:$sha"
# Do not rebuild the client: deploy the exact JS/art verified and attached to the release.
docker build -f "$work/src/ops/Dockerfile.release" -t "$image" "$work/src"
# Pass variable names only; secrets never appear in arguments or shell output.
common=(--init --cap-drop=ALL --security-opt=no-new-privileges -e PORT=8080
  --env DATABASE_URL --env PUBLIC_ORIGIN --env ARENA_PREVIEW_INVITE)
if [[ -n "${ACCOUNT_TRUST_PROXY_HOPS:-}" ]]; then common+=(--env ACCOUNT_TRUST_PROXY_HOPS); fi

docker run -d --name "$probe" "${common[@]}" -p 127.0.0.1::8080 "$image" >/dev/null
probe_port=$(docker inspect -f '{{(index (index .NetworkSettings.Ports "8080/tcp") 0).HostPort}}' "$probe")
check "$probe_port" "$sha"
live_id=$(inspect '{{.Id}}' "$name") || live_id=
if [[ -n "$live_id" ]]; then
  # Existing public/unready installations are not valid private rollback candidates.
  if ! private_ready "$port"; then
    echo 'Current arena is not a verified private rollback target; explicit maintenance handoff is required.' >&2
    exit 1
  fi
  if docker container inspect "$old" >/dev/null 2>&1 && ! docker rm "$old" >/dev/null; then
    echo 'Could not clear the previous slot; the live container was not changed.' >&2
    exit 1
  fi
fi
transition=1
if [[ -n "$live_id" ]]; then
  docker stop -t 25 "$live_id" >/dev/null
  docker rename "$live_id" "$old"
fi
docker run -d --restart unless-stopped --name "$name" --label "dev.gherkin.arena.deploy=$attempt" \
  "${common[@]}" -p "127.0.0.1:$port:8080" "$image" >/dev/null
check "$port" "$sha"
transition=0
