#!/usr/bin/env bash
# Deploy the committed backend/ to the shared Factory droplet.
#
#   deploy/droplet/deploy-marketing.sh            # deploys HEAD
#
# Builds the image ON the droplet (the DO registry is at its 5-repo limit),
# pins the tag in /opt/factory/docker-compose.yml, recreates only the
# marketing-* containers, runs migrations and checks health.
# Uncommitted changes are NOT deployed (git archive of HEAD).
set -euo pipefail

HOST="${DROPLET_HOST:-root@144.126.227.55}"
REPO_ROOT="$(git rev-parse --show-toplevel)"
TAG="$(git -C "$REPO_ROOT" rev-parse --short=7 HEAD)"
IMAGE="registry.digitalocean.com/factory-reg/marketing-api:${TAG}"
HEALTH_URL="${HEALTH_URL:-https://api.marketing.p23africa.com/api/v1/health}"

echo "==> Uploading backend/ @ ${TAG}"
git -C "$REPO_ROOT" archive --format=tar HEAD backend \
  | ssh "$HOST" "rm -rf /opt/factory/build/marketing && mkdir -p /opt/factory/build/marketing && tar -x -C /opt/factory/build/marketing"

echo "==> Building ${IMAGE} on the droplet"
ssh "$HOST" "cd /opt/factory/build/marketing/backend && docker build -t '${IMAGE}' . > /opt/factory/build/marketing-build-${TAG}.log 2>&1 || { tail -40 /opt/factory/build/marketing-build-${TAG}.log; exit 1; }"

echo "==> Switching containers to ${TAG}"
ssh "$HOST" bash -s <<EOF
set -euo pipefail
cd /opt/factory
sed -i "s|registry.digitalocean.com/factory-reg/marketing-api:[A-Za-z0-9_.-]*|${IMAGE}|g" docker-compose.yml
docker compose up -d --force-recreate --no-deps marketing-php marketing-queue marketing-scheduler
if docker compose config --services | grep -x marketing-engine-queue >/dev/null; then docker compose up -d --force-recreate --no-deps marketing-engine-queue; else echo 'marketing-engine-queue is not in the compose file yet (see deploy/droplet/README.md)'; fi
docker compose up -d --force-recreate --no-deps marketing-nginx
for i in \$(seq 1 30); do
  docker exec factory-marketing-php-1 php artisan --version >/dev/null 2>&1 && break
  sleep 2
done
docker exec factory-marketing-php-1 php artisan migrate --force
docker exec factory-marketing-php-1 php artisan db:seed --class='Database\\Seeders\\RoleSeeder' --force
# Keep the 3 most recent marketing images.
docker images registry.digitalocean.com/factory-reg/marketing-api --format '{{.Tag}}' | tail -n +4 \
  | xargs -r -I{} docker rmi registry.digitalocean.com/factory-reg/marketing-api:{} >/dev/null 2>&1 || true
EOF

echo "==> Health check ${HEALTH_URL}"
for i in $(seq 1 20); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    curl -fsS "$HEALTH_URL"; echo
    echo "==> Deployed ${TAG}"
    exit 0
  fi
  sleep 3
done
echo "Health check failed for ${HEALTH_URL}" >&2
exit 1
