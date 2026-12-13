# Disabled: this legacy Management API path bypassed the standard staged CLI release gate.
# Use scripts/deploy-supabase.sh, which requires an explicit staging identity, a backup,
# a dry-run and a separate apply confirmation. Production is intentionally not supported.
#!/usr/bin/env bash
set -euo pipefail
echo 'This migration path is disabled. Use scripts/deploy-supabase.sh with a verified staging project.' >&2
exit 2
