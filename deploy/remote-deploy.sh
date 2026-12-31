#!/usr/bin/env bash
# Run manually on the existing server; never replaces compose or database volumes.
set -euo pipefail
DEPLOY_DIR=${BBSGO_DEPLOY_DIR:-/opt/bbs-go}
COMPOSE_FILE="${DEPLOY_DIR}/docker-compose.yml"
REPO=ghcr.io/hurt56631-ui/talkami-forum
log() { echo "[deploy] $(date '+%Y-%m-%d %H:%M:%S') $*"; }
[[ -f "$COMPOSE_FILE" ]] || { echo "Missing $COMPOSE_FILE" >&2; exit 1; }
cd "$DEPLOY_DIR"
compose() { docker compose -f "$COMPOSE_FILE" "$@"; }
compose config --quiet
# Refuse to update an upstream image by accident. Let Compose resolve the tag.
images=$(compose config --images bbs-go)
if ! grep -Eq "^$REPO(:[^[:space:]]+|@sha256:[0-9a-f]{64})?$" <<<"$images"; then
  echo "The bbs-go service must use $REPO. Edit only its image field in the existing compose file, preserving ports/volumes." >&2
  exit 1
fi
log "Pulling the configured Talkami image"
compose pull bbs-go
compose up -d --no-deps bbs-go
for i in $(seq 1 45); do
  cid=$(compose ps -q bbs-go)
  status=unknown
  if [[ -n "$cid" ]]; then
    status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null || echo unknown)
  fi
  if [[ "$status" == healthy ]]; then
    log "Talkami is healthy"
    # Verify the actual unified frontend, not only the Go API health endpoint.
    if compose exec -T bbs-go sh -c 'wget -qO- http://127.0.0.1:3000/talkami-portal-config.js | grep -q "TALKAMI_PORTAL=true" && wget -qO- http://127.0.0.1:3000/ | grep -q "id=\"bottom-nav\""' ; then
      log "Talkami five-tab portal is present on port 3000"
      exit 0
    fi
    echo "Healthy API but Talkami frontend is missing" >&2
    exit 1
  fi
  if [[ "$status" != starting && "$status" != running && "$status" != unknown ]]; then
    compose logs --tail 50 bbs-go
    exit 1
  fi
  sleep 2
done
compose logs --tail 200 bbs-go
exit 1
