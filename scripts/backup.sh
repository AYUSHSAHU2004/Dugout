#!/usr/bin/env bash
# Saves the whole database into backups/ and keeps the newest 3 files. Runs every night (see server-setup.sh).
set -euo pipefail
cd "$(dirname "$0")/.."

umask 077 # The backup holds password hashes, so only the owner may read it.
mkdir -p backups
file="backups/krikbuzz-$(date -u +%Y%m%d-%H%M%S).dump"

# Under another name until it is complete, so a failed backup never replaces a good one.
trap 'rm -f "$file.part"' EXIT
docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U krikbuzz -d krikbuzz --format=custom > "$file.part"
mv "$file.part" "$file"

ls -1 backups/krikbuzz-*.dump | sort -r | tail -n +4 | xargs -r rm --
echo "$(date -u +%FT%TZ) saved $file ($(du -h "$file" | cut -f1))"
