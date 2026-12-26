#!/usr/bin/env bash
# Starts the newest version, or goes back to an older one. Run it on the server.
#
#   bash scripts/deploy.sh                 the newest image of main
#   bash scripts/deploy.sh <commit hash>   the image of that commit (the full hash)
set -euo pipefail
cd "$(dirname "$0")/.."

export IMAGE_TAG="${1:-latest}"
compose="docker compose -f docker-compose.prod.yml"

# Stops here if .env or a secret is missing.
$compose config --quiet

domain=$(grep '^DOMAIN=' .env | cut -d= -f2)
server_ip=$(grep '^SERVER_IP=' .env | cut -d= -f2)

# Too many failed tries, and Let's Encrypt gives no certificate for an hour.
domain_ip=$(getent ahostsv4 "$domain" | awk 'NR == 1 { print $1 }')
if [ -z "$server_ip" ] || [ "$domain_ip" != "$server_ip" ]; then
  echo "$domain points to '$domain_ip' and not to SERVER_IP '$server_ip'. Nothing was changed." >&2
  exit 1
fi
grep -q '^LLM_MODERATION_API_KEY=.' .env || echo "Note: no AI key in .env. The app uses its fallbacks."

$compose pull --quiet
# Only containers with a new image or new settings are replaced. Waits until all are healthy.
if ! $compose up -d --wait --wait-timeout 180; then
  $compose ps -a
  $compose logs --tail 60 app
  echo "FAILED: not healthy after 3 minutes." >&2
  exit 1
fi

# Takes over a changed Caddyfile. Fans are then disconnected once and come back. Does nothing if it is the same.
$compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile 2>/dev/null

# From outside, through Caddy. The first time, the certificate takes some seconds.
for try in $(seq 30); do
  health=$(curl -s --max-time 5 "https://$domain/api/health" || true)
  [ "$health" = '{"status":"ok"}' ] && break
  sleep 2
done

$compose ps
docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}'
free -m
if [ "$health" != '{"status":"ok"}' ]; then
  $compose logs --tail 30 caddy
  echo "FAILED: https://$domain/api/health answers '$health'." >&2
  exit 1
fi
docker image prune -f >/dev/null # Old versions of the app that have no name any more.
echo "OK: https://$domain/api/health answers $health"
