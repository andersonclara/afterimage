#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export POSTGRES_PASSWORD="$(openssl rand -hex 32)"
export AFTERIMAGE_TEST_DB_PASSWORD="$POSTGRES_PASSWORD"
db=$(docker run -d --rm -e POSTGRES_PASSWORD -e POSTGRES_USER=afterimage -p 127.0.0.1::5432 postgres:17)
cleanup() {
  if [[ -n ${api:-} ]]; then kill "$api" || true; fi
  docker stop "$db" >/dev/null
}
trap cleanup EXIT
port=$(docker port "$db" 5432/tcp | cut -d: -f2)
export SPRING_DATASOURCE_URL="jdbc:postgresql://127.0.0.1:$port/afterimage"
export AFTERIMAGE_TEST_JDBC_URL="$SPRING_DATASOURCE_URL"
for i in {1..60}; do
  docker exec "$db" pg_isready -h 127.0.0.1 -U afterimage && break
  sleep 1
done
cd services/api
sh mvnw -B package
java -jar target/api-*.jar --server.address=127.0.0.1 --server.port=18481 --afterimage.archive.show-fixtures=true &
api=$!
export AFTERIMAGE_API_TARGET=http://127.0.0.1:18481
curl -fsS --retry 45 --retry-connrefused --retry-delay 1 "$AFTERIMAGE_API_TARGET/api/health"
kill -0 "$api"
cd ../../apps/web
CI=true npm run test:e2e
