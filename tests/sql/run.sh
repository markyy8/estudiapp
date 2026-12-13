#!/usr/bin/env bash
# Ejecuta todas las migraciones de supabase/migrations en orden; después, otra vez las que dicen ser idempotentes
# (se pegan a mano en el SQL Editor y pueden ejecutarse dos veces),
# sobre un Postgres vacío con lo mínimo de Supabase, y luego tests/sql/checks.sql.
# Uso: PGHOST=… PGPORT=… PGUSER=postgres tests/sql/run.sh   (en CI, el servicio postgres del workflow)
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGOPTIONS="${PGOPTIONS:-} -c client_min_messages=warning"
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -d "${PGDATABASE:-postgres}")
"${PSQL[@]}" -c "drop schema if exists public cascade; create schema public; grant all on schema public to public;" >/dev/null
"${PSQL[@]}" -f tests/sql/supabase_stub.sql >/dev/null
for pass in 1 2; do
  for f in supabase/migrations/*.sql; do
    if [ "$pass" = 2 ] && ! grep -qi "idempotent" "$f"; then continue; fi
    "${PSQL[@]}" -f "$f" >/dev/null 2>/tmp/sql-err.txt || { echo "FAILED (pass $pass): $f"; cat /tmp/sql-err.txt; exit 1; }
    grep -v "WARNING\|HINT\|NOTICE\|^$\|already exists, skipping\|does not exist, skipping" /tmp/sql-err.txt || true
  done
  echo "migrations, pass $pass: ok"
done
"${PSQL[@]}" -f tests/sql/checks.sql
