#!/usr/bin/env bash
# Prepares a new Ubuntu server. Running it again changes nothing.
#
#   sudo bash scripts/server-setup.sh
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this with sudo." >&2
  exit 1
fi
app_user="${SUDO_USER:-ubuntu}"
app_dir="$(cd "$(dirname "$0")/.." && pwd)"
export DEBIAN_FRONTEND=noninteractive

echo "== Docker, from Docker's own package list"
if ! command -v docker >/dev/null; then
  apt-get update -q
  apt-get install -yq ca-certificates curl
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
usermod -aG docker "$app_user" # Takes effect at the next login.

echo "== Open-file limit: every connected fan is an open file"
wanted='{ "default-ulimits": { "nofile": { "Name": "nofile", "Soft": 65535, "Hard": 65535 } } }'
if [ "$(cat /etc/docker/daemon.json 2>/dev/null)" != "$wanted" ]; then
  echo "$wanted" > /etc/docker/daemon.json
  systemctl restart docker
fi
systemctl enable -q docker

echo "== 2 GB swap, only used when the memory is nearly full"
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi
swapon --show=NAME --noheadings | grep -qx /swapfile || swapon /swapfile
echo "vm.swappiness=10" > /etc/sysctl.d/90-swap.conf
sysctl -q -p /etc/sysctl.d/90-swap.conf

echo "== Time sync: logins expire by the clock, and fans see how old a ball is"
timedatectl set-ntp true

echo "== Backup every night at 22:00 UTC, which is 3:30 in India"
echo "0 22 * * * $app_user bash $app_dir/scripts/backup.sh >> $app_dir/backup.log 2>&1" > /etc/cron.d/dugout-backup

echo
docker --version
docker compose version
echo "Open files in a container: $(docker run --rm redis:8-alpine sh -c 'ulimit -n')"
swapon --show
timedatectl | grep -E "synchronized|NTP"
echo "Done. Log out and in again, so that $app_user may use docker."
