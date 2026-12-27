#!/usr/bin/env bash
set -euo pipefail
: "${APP_DIR:=/srv/continuum}"
: "${MIGRATIONS_APPROVED:=no}"
: "${BACKUP_CONFIRMED:=no}"
: "${INITIAL_DEPLOY:=no}"
[ "$(id -u)" -ne 0 ] || { echo 'Run as deploy, not root'; exit 1; }
cd "$APP_DIR"
[ -z "$(git status --short)" ] || { echo 'Checkout must be clean'; exit 1; }
state="$APP_DIR/deploy/runtime"
releases="$APP_DIR/deploy/releases"
mkdir -p "$state" "$releases"
exec 9>"$state/deploy.lock"
flock -n 9 || { echo 'Another deployment is running'; exit 1; }
activation_started=no
finish() {
  local status=$?
  trap - EXIT
  if [ "$status" -ne 0 ] && [ "$activation_started" = yes ]; then
    echo "Activation failed for $fingerprint; runtime and database are preserved. Deploy a corrected release." >&2
  fi
  if ! python3 deploy/scripts/prune-releases.py "$APP_DIR/deploy" --temporary-only; then
    echo 'Temporary deployment cleanup failed' >&2
    if [ "$status" -eq 0 ]; then status=1; fi
  fi
  exit "$status"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
python3 deploy/scripts/prune-releases.py "$APP_DIR/deploy" --temporary-only
set -a
. ./deploy/env/api.env
set +a
: "${APP_DOMAIN:?APP_DOMAIN required}"
[ "${#BETTER_AUTH_SECRET}" -ge 32 ]
if [ "${PREPARE_ONLY:-no}" != yes ]; then
  systemctl cat continuum-web | grep -Fq "$APP_DIR/deploy/scripts/start-web.sh" || { echo 'Install the verified release web launcher first'; exit 1; }
fi
fingerprint=$(node scripts/ci/release.mjs fingerprint)
image="continuum-release-api:$fingerprint"
compose=(docker compose -f docker-compose.prod.yml)
old_container=$("${compose[@]}" ps -q api)
old_image=''
if [ "$INITIAL_DEPLOY" = yes ]; then
  [ -z "$old_container" ] && [ ! -e "$state/current.json" ] && [ ! -e "$state/previous.json" ] && [ ! -e "$APP_DIR/deploy/current" ] && [ ! -L "$APP_DIR/deploy/current" ] || { echo 'Initial deploy requires no previous runtime'; exit 1; }
  "${compose[@]}" up -d --wait --wait-timeout 60 postgres
  table_count=$("${compose[@]}" exec -T postgres sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('"'"'pg_catalog'"'"','"'"'information_schema'"'"');"')
  [ "$table_count" = 0 ] || { echo 'Initial deploy refuses a non-empty database'; exit 1; }
  if [ ! -d "$releases/$fingerprint" ]; then
    CONTINUUM_API_IMAGE="$image" "${compose[@]}" build api
  fi
  manifest_image=$(docker image inspect "$image" --format '{{.Id}}')
  printf '[]\n' > "$state/applied.json"
else
  [ -n "$old_container" ] || { echo 'No API runtime; use INITIAL_DEPLOY=yes only for a new empty installation'; exit 1; }
  old_image=$(docker inspect "$old_container" --format '{{.Image}}')
  manifest_image="$old_image"
  "${compose[@]}" exec -T -w /app/apps/api api node -e '
const {PrismaService}=require("./dist/prisma/prisma.service");const db=new PrismaService();
db.$queryRawUnsafe("SELECT migration_name AS name, checksum, finished_at AS finished, rolled_back_at AS \"rolledBack\" FROM _prisma_migrations")
.then(rows=>console.log(JSON.stringify(rows))).finally(()=>db.$disconnect()).catch(()=>process.exitCode=1);
' > "$state/applied.json"
fi
old_web=$(readlink -f "$APP_DIR/deploy/current" || true)
if [ ! -d "$old_web" ]; then old_web=''; fi
if [ -n "$old_web" ]; then
  [[ "$old_web" =~ ^$releases/[a-f0-9]{64}$ ]] || { echo 'Unexpected current web path'; exit 1; }
fi
wait_http() {
  local url=$1
  for i in {1..30}; do
    if curl --connect-timeout 2 --max-time 5 -fsS "$url" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  echo "Not ready: $url" >&2
  return 1
}
if [ -f "$state/current.json" ] && [ "$(python3 -c 'import json,sys;d=json.load(open(sys.argv[1]));print(d["fingerprint"]+":"+d["apiImageId"])' "$state/current.json")" = "$fingerprint:$old_image" ] && [ "$old_web" = "$releases/$fingerprint" ]; then
  wait_http http://127.0.0.1:3000/ready
  wait_http http://127.0.0.1:3001/login
  echo 'This checked source is already deployed'
  exit 0
fi
NEXT_PUBLIC_API_BASE_URL="https://$APP_DOMAIN/api" node scripts/ci/release.mjs manifest "$state" "$manifest_image"
mv "$state/release.json" "$state/candidate.json"
pending=$(python3 deploy/scripts/release_state.py migrations "$state/candidate.json" "$state/applied.json")
if [ -n "$pending" ] && { [ "$MIGRATIONS_APPROVED" != yes ] || { [ "$INITIAL_DEPLOY" != yes ] && [ "$BACKUP_CONFIRMED" != yes ]; }; }; then
  echo 'New migrations require MIGRATIONS_APPROVED=yes and BACKUP_CONFIRMED=yes (except verified empty initial deploy)'
  exit 1
fi
prepared="$releases/$fingerprint"
validate_prepared() {
  python3 deploy/scripts/release_state.py prepared "$1/release.json" "$fingerprint" "$image" "$(docker image inspect "$image" --format '{{.Id}}')" "https://$APP_DOMAIN/api"
  python3 deploy/scripts/release_state.py assets "$1/web/apps/web"
}
if [ ! -d "$prepared" ]; then
  stage=$(mktemp -d "$releases/.prepare-XXXXXX")
  mkdir "$stage/source"
  git archive HEAD | tar -x -C "$stage/source"
  if [ "$INITIAL_DEPLOY" != yes ]; then CONTINUUM_API_IMAGE="$image" "${compose[@]}" build api; fi
  pnpm --dir "$stage/source" install --frozen-lockfile --prefer-offline --prod=false
  if [ -d "$APP_DIR/deploy/cache/next" ]; then
    mkdir -p "$stage/source/apps/web/.next"
    cp -a "$APP_DIR/deploy/cache/next" "$stage/source/apps/web/.next/cache"
  fi
  NEXT_PUBLIC_API_BASE_URL="https://$APP_DOMAIN/api" pnpm --dir "$stage/source" build:web
  mv "$stage/source/apps/web/.next/standalone" "$stage/web"
  cp -a "$stage/source/apps/web/.next/static" "$stage/web/apps/web/.next/static"
  cp -aL "$stage/source/apps/web/public" "$stage/web/apps/web/public"
  if [ -d "$stage/source/apps/web/.next/cache" ]; then
    mkdir -p "$APP_DIR/deploy/cache"
    rm -rf "$APP_DIR/deploy/cache/next"
    mv "$stage/source/apps/web/.next/cache" "$APP_DIR/deploy/cache/next"
  fi
  image_id=$(docker image inspect "$image" --format '{{.Id}}')
  NEXT_PUBLIC_API_BASE_URL="https://$APP_DOMAIN/api" node scripts/ci/release.mjs manifest "$stage" "$image_id"
  rm -rf "$stage/source"
  validate_prepared "$stage"
  mv "$stage" "$prepared"
else
  validate_prepared "$prepared"
fi
cp "$prepared/release.json" "$state/candidate.json"
if [ "${PREPARE_ONLY:-no}" = yes ]; then echo "Prepared $fingerprint; runtime unchanged"; exit 0; fi
export CONTINUUM_API_IMAGE="$image"
activation_started=yes
if [ -n "$pending" ]; then
  if [ -n "$old_container" ]; then "${compose[@]}" stop api; fi
  "${compose[@]}" run --rm -T --no-deps api sh -lc 'cd /app/apps/api && exec ./node_modules/.bin/prisma migrate deploy'
fi
"${compose[@]}" up -d --no-build --pull never --no-deps api
ln -sfn "$prepared" "$state/web-next"
mv -Tf "$state/web-next" "$APP_DIR/deploy/current"
sudo -n systemctl restart continuum-web
wait_http http://127.0.0.1:3000/ready
wait_http http://127.0.0.1:3001/login
wait_http "https://$APP_DOMAIN/api/ready"
wait_http "https://$APP_DOMAIN/login"
python3 - "$state" "$old_image" "$old_web" <<'PY'
import json,sys
from pathlib import Path
state,old_image,old_web=Path(sys.argv[1]),sys.argv[2],sys.argv[3]
old={'apiImageId':old_image,'webPath':old_web or None,'fingerprint':Path(old_web).name if old_web else None}
if old_image:
    (state/'previous.json').write_text(json.dumps(old))
(state/'candidate.json').replace(state/'current.json')
PY
activation_started=no
python3 deploy/scripts/prune-releases.py "$APP_DIR/deploy"
echo "Deploy checks passed: $fingerprint (cached VPS build, no data backup created)"
