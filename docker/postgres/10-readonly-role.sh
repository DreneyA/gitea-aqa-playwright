#!/bin/sh
# Creates the role used by src/db. SELECT-only is enforced by PostgreSQL, not by convention.
set -eu
psql -v ON_ERROR_STOP=1 -v qa_user="$QA_DB_USER" -v qa_password="$QA_DB_PASSWORD" \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE :"qa_user" LOGIN PASSWORD :'qa_password' CONNECTION LIMIT 40;
GRANT pg_read_all_data TO :"qa_user";
ALTER ROLE :"qa_user" SET default_transaction_read_only = on;
SQL
