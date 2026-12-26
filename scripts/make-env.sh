#!/usr/bin/env bash
# Makes the .env file of the server with new random secrets. It shows none of them, and never replaces a file.
#
#   bash scripts/make-env.sh <domain> <public IP of this server> <admin email>
set -euo pipefail
cd "$(dirname "$0")/.."

if [ $# -ne 3 ]; then
  echo "Usage: make-env.sh <domain> <server IP> <admin email>" >&2
  exit 1
fi
if [ -e .env ]; then
  echo ".env exists already. Nothing was changed." >&2
  exit 1
fi

umask 077 # New files can only be read by their owner.
cat > .env <<END
DOMAIN=$1
SERVER_IP=$2
DB_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
ADMIN_EMAIL=$3
ADMIN_PASSWORD=$(openssl rand -hex 16)
END
chmod 600 .env
echo "Made .env. Now add the LLM_* lines (see .env.example)."
