#!/usr/bin/env bash
# Read-only external acceptance; no credentials, account creation or WebSocket claims.
set -euo pipefail
origin=${1:?pass exact HTTPS origin without a trailing slash}
expected=${2:?pass a 40-character verified source SHA}
[[ "$origin" =~ ^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[1-9][0-9]{0,4})?$ && "$expected" =~ ^[a-f0-9]{40}$ ]]
# Shell verification never sends an invitation, account token, or password.
get(){ curl --proto '=https' --fail --silent --show-error --connect-timeout 5 --max-time 12 \
  -H 'Cache-Control: no-cache' "$origin/$1?verify=$(date +%s)"; }
get version.json | jq -e --arg sha "$expected" '.source==$sha and .protocol==1' >/dev/null
get readyz | jq -e '.ok==true and .protocol==1' >/dev/null
get api/v1/account/access | jq -e '.enabled==true and .requireAccount==true and .requireInvite==true' >/dev/null
printf 'HTTPS preview confirms source %s, ready PostgreSQL and required account/invitation. WSS gameplay remains a separate check.\n' "$expected"
