#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || $1 != --disposable ]]; then
  printf 'Usage: %s --disposable\n' "$0" >&2
  exit 2
fi

repo_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
image=$(docker compose -f "$repo_root/compose.yaml" config --images postgres)
if [[ ! $image =~ ^postgres:17\.[0-9]+-alpine@sha256:[a-f0-9]{64}$ ]]; then
  printf '%s\n' 'Expected one digest-pinned PostgreSQL 17 image from compose.yaml.' >&2
  exit 1
fi

docker run --rm -i --network none --user postgres \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,mode=1777 \
  --entrypoint bash "$image" -se <<'DRILL'
set -euo pipefail
work_dir=$(mktemp -d /var/lib/postgresql/data/drill.XXXXXX)
export PGDATA="$work_dir/pgdata" PGHOST="$work_dir" PGUSER=postgres
initdb --auth=trust --no-locale >/dev/null
pg_ctl -o "-c listen_addresses='' -k $PGHOST" -w start >/dev/null
trap 'pg_ctl -m fast -w stop >/dev/null' EXIT

createdb drill_source
createdb drill_restored
psql -X -v ON_ERROR_STOP=1 --dbname=drill_source <<'SQL'
CREATE TABLE drill_item (id integer PRIMARY KEY, title text NOT NULL);
INSERT INTO drill_item VALUES (1, 'Termodinamik II'), (2, 'Akışkanlar Mekaniği');
SQL
pg_dump --format=custom --file="$work_dir/backup.dump" drill_source
test -s "$work_dir/backup.dump"
pg_restore --exit-on-error --single-transaction --dbname=drill_restored "$work_dir/backup.dump"

for database in drill_source drill_restored; do
  psql -X -v ON_ERROR_STOP=1 --dbname="$database" --tuples-only --no-align \
    --command="SELECT id, title FROM drill_item ORDER BY id" > "$work_dir/$database.rows"
done
diff -u "$work_dir/drill_source.rows" "$work_dir/drill_restored.rows"
if [[ $(psql -XAtq --dbname=drill_restored -c "SELECT count(*) FROM pg_constraint WHERE conrelid = 'drill_item'::regclass AND contype = 'p'") != 1 ]]; then
  printf '%s\n' 'The restored primary key is missing.' >&2
  exit 1
fi
printf '%s\n' 'Backup drill passed: restored rows and primary key match the disposable source.'
DRILL
