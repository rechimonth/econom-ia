#!/usr/bin/env bash
# Fail-closed Supabase staging migration.
# Requires an independently provisioned staging project and a recoverable backup.
# Never use this script for production.

set -euo pipefail
umask 077

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

fail() { printf 'ERROR: %s\n' "$1" >&2; exit 1; }

ENVIRONMENT="${SUPABASE_ENVIRONMENT:-}"
PROJECT_REF="${1:-${SUPABASE_STAGING_PROJECT_REF:-}}"
STAGING_REF="${SUPABASE_STAGING_PROJECT_REF:-}"
PRODUCTION_REF="${SUPABASE_PRODUCTION_PROJECT_REF:-}"
DB_URL="${SUPABASE_STAGING_DB_URL:-}"
SERVICE_ROLE_KEY="${SUPABASE_STAGING_SERVICE_ROLE_KEY:-}"
APPLY="${CONFIRM_STAGING_MIGRATION:-no}"
CONFIRMED_STAGING_REF="${SUPABASE_CONFIRM_STAGING_PROJECT_REF:-}"
CONFIRM_MANAGED_BACKUP="${CONFIRM_MANAGED_BACKUP:-false}"
CONFIRM_STAGING_SCOPE="${CONFIRM_STAGING_SCOPE:-false}"
BACKUP_ENCRYPTION_KEY="${SUPABASE_STAGING_BACKUP_ENCRYPTION_KEY:-}"

[ "$ENVIRONMENT" = "staging" ] || fail "Set SUPABASE_ENVIRONMENT=staging. This script refuses unspecified or production environments."
[ -n "$STAGING_REF" ] || fail "Set SUPABASE_STAGING_PROJECT_REF to the verified staging project ref."
[ -n "$PRODUCTION_REF" ] || fail "Set SUPABASE_PRODUCTION_PROJECT_REF so production can be excluded."
[ "$PROJECT_REF" = "$STAGING_REF" ] || fail "Target ref does not match SUPABASE_STAGING_PROJECT_REF."
[ "$CONFIRMED_STAGING_REF" = "$PROJECT_REF" ] || fail "Type the exact target in SUPABASE_CONFIRM_STAGING_PROJECT_REF before connecting."
[ "$PROJECT_REF" != "$PRODUCTION_REF" ] || fail "Refusing to target the production project."
[[ "$PROJECT_REF" =~ ^[a-z0-9-]{8,40}$ ]] || fail "The supplied staging project ref has an unexpected format."
[[ "$DB_URL" == postgresql://* || "$DB_URL" == postgres://* ]] || fail "Set SUPABASE_STAGING_DB_URL to the staging Postgres session-pooler or direct connection URL."
python3 - "$DB_URL" "$PROJECT_REF" <<'PY'
import sys
from urllib.parse import unquote, urlsplit

parsed = urlsplit(sys.argv[1])
expected_ref = sys.argv[2]
username = unquote(parsed.username or "")
host = (parsed.hostname or "").lower()

project_user = username == f"postgres.{expected_ref}"
direct_user = username == "postgres"
password = unquote(parsed.password or "")
port = parsed.port
has_password = bool(password) and not any(char in password for char in "[]")
direct = (
    host == f"db.{expected_ref}.supabase.co"
    and direct_user
    and port == 5432
)
session_pooler = (
    host.endswith(".pooler.supabase.com")
    and project_user
    and port == 5432
)
if not has_password or not (direct or session_pooler):
    print(
        "ERROR: The PostgreSQL host, port, or username do not identify the verified staging project. "
        "Use the direct db.<ref>.supabase.co:5432 endpoint with username postgres, or the "
        "official Supabase session pooler on port 5432 with username postgres.<ref>. "
        "Replace the password placeholder with the real URL-encoded database password.",
        file=sys.stderr,
    )
    sys.exit(1)
PY

[ -n "$SERVICE_ROLE_KEY" ] || fail "Set SUPABASE_STAGING_SERVICE_ROLE_KEY for read-only post-migration schema checks."
[ -n "$BACKUP_ENCRYPTION_KEY" ] && [ "${#BACKUP_ENCRYPTION_KEY}" -ge 32 ] || fail "Set a staging backup encryption key of at least 32 characters."

if command -v supabase >/dev/null 2>&1; then
  CLI=(supabase)
else
  CLI=(npx --yes supabase@2.122.1)
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_ROOT="${SUPABASE_BACKUP_DIR:-$ROOT_DIR/.local-backups/staging}"
BACKUP_DIR="$BACKUP_ROOT/$STAMP"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_ROOT" "$BACKUP_DIR"

cat > "$BACKUP_DIR/manifest.txt" <<EOF
environment=staging
project_ref=$PROJECT_REF
created_at_utc=$STAMP
git_commit=${GITHUB_SHA:-local}
backup_scope=application_schema_and_data_plus_custom_roles
backup_encryption=AES-256-CBC_PBKDF2_250000_iterations
EOF

echo "==> Creating pre-migration backup for staging ref $PROJECT_REF"
"${CLI[@]}" db dump --db-url "$DB_URL" -f "$BACKUP_DIR/roles.sql" --role-only
"${CLI[@]}" db dump --db-url "$DB_URL" -f "$BACKUP_DIR/schema.sql"
"${CLI[@]}" db dump --db-url "$DB_URL" -f "$BACKUP_DIR/data.sql" --data-only --use-copy -x "storage.buckets_vectors" -x "storage.vector_indexes"

for file in "$BACKUP_DIR/roles.sql" "$BACKUP_DIR/schema.sql" "$BACKUP_DIR/data.sql"; do
  [ -s "$file" ] || fail "Backup file is missing or empty: $(basename "$file")"
done
for file in roles.sql schema.sql data.sql; do
  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 250000 \
    -in "$BACKUP_DIR/$file" \
    -out "$BACKUP_DIR/$file.enc" \
    -pass env:SUPABASE_STAGING_BACKUP_ENCRYPTION_KEY
done
(
  cd "$BACKUP_DIR"
  sha256sum roles.sql.enc schema.sql.enc data.sql.enc > SHA256SUMS
  sha256sum -c SHA256SUMS
)
rm -f "$BACKUP_DIR/roles.sql" "$BACKUP_DIR/schema.sql" "$BACKUP_DIR/data.sql"
chmod 600 "$BACKUP_DIR"/*.enc "$BACKUP_DIR"/SHA256SUMS "$BACKUP_DIR"/manifest.txt
echo "    Encrypted backup and SHA-256 manifest created at $BACKUP_DIR"

# Keep --include-all in both preview and apply: the verified clean staging
# project has no remote migration history, and the complete local plan must
# include every pending timestamp, including older/out-of-order migrations.
echo "==> Previewing unapplied migrations (no schema changes will be made)"
"${CLI[@]}" db push --db-url "$DB_URL" --include-all --dry-run

if [ "$APPLY" != "yes" ]; then
  echo "==> Preview only. No migration was applied."
  echo "    To apply after reviewing the diff and approving the staging environment, set CONFIRM_STAGING_MIGRATION=yes."
  exit 0
fi

[ "$CONFIRM_MANAGED_BACKUP" = "true" ] || fail "Confirm that Supabase-managed backup/PITR covers Auth and Storage and the restore path is known."
[ "$CONFIRM_STAGING_SCOPE" = "true" ] || fail "Confirm that the target is isolated staging and synthetic test data is approved."

[ "${GITHUB_REF:-refs/heads/local}" = "refs/heads/main" ] || [ "${ALLOW_NON_MAIN_STAGING_RELEASE:-no}" = "yes" ] \
  || fail "The staging release workflow must run from main. For a local staging-only release, explicitly set ALLOW_NON_MAIN_STAGING_RELEASE=yes."

echo "==> Applying pending migrations to staging only"
"${CLI[@]}" db push --db-url "$DB_URL" --include-all --yes

echo "==> Verifying required application tables through the staging Data API"
API_URL="https://$PROJECT_REF.supabase.co"
for table in profiles transactions tickets ticket_items budgets financial_goals; do
  code="$(curl --silent --show-error --output "$BACKUP_DIR/verify-$table.json" --write-out '%{http_code}' \
    "$API_URL/rest/v1/$table?select=user_id&limit=0" \
    -H "apikey: $SERVICE_ROLE_KEY" \
    -H "Authorization: Bearer $SERVICE_ROLE_KEY")"
  [ "$code" = "200" ] || {
    printf 'ERROR: staging table verification failed for %s (HTTP %s). The migration may already be applied; inspect staging before retrying.\n' "$table" "$code" >&2
    exit 1
  }
done

echo "==> Staging migration and application-table checks completed."
echo "    Backup retained at: $BACKUP_DIR"
echo "    No production project was targeted."
