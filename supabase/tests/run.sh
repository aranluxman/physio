#!/usr/bin/env bash
# Build the whole schema in a throwaway Postgres and run the checks against it.
# Needs Postgres 15+ binaries; never touches a real project.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DIR="$(mktemp -d)"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$DIR"; RUN=(runuser -u postgres --); }
stop() { "${RUN[@]}" "$BIN/pg_ctl" -D "$DIR/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap stop EXIT
"${RUN[@]}" "$BIN/initdb" -D "$DIR/data" -U postgres -A trust >/dev/null
"${RUN[@]}" "$BIN/pg_ctl" -D "$DIR/data" -o "-k $DIR -c listen_addresses=" -w start >/dev/null
sql() { "$BIN/psql" -h "$DIR" -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
sql -f tests/00_supabase_stub.sql
# An account that predates the migration must come through intact.
sql -1 -f schema.sql
sql -c "insert into auth.users (id, email) values ('99999999-9999-9999-9999-999999999999', 'old@example.com');
  insert into physio_exercises (user_id, name, category, frequency) values
    ('99999999-9999-9999-9999-999999999999', 'Hip CAR', 'Hip Mobility', 'daily'),
    ('99999999-9999-9999-9999-999999999999', 'Butt Kicks', 'Warm-up', 'daily'),
    ('99999999-9999-9999-9999-999999999999', 'RDL', 'Hip Strength', 'daily');"
for f in migrations/*.sql; do sql -1 -f "$f"; done
test "$(sql -At -c "select string_agg(kind, ',' order by name) from physio_exercises")" = "activity,stretch,workout"
sql -c "update physio_exercises set kind = 'workout'"
sql -1 -f schema.sql
for f in migrations/*.sql; do sql -1 -f "$f"; done
test "$(sql -At -c "select count(*) from physio_exercises where kind = 'workout'")" = 3
sql -c "delete from auth.users"
sql -f tests/01_rls_test.sql
