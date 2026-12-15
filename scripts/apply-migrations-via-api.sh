#!/usr/bin/env bash
# Disabled legacy bypass. Use deploy-supabase.sh with the staging safety gates.
set -euo pipefail
echo 'This legacy Management API migration path is disabled. Use scripts/deploy-supabase.sh with a verified staging project, backup and dry-run.' >&2
exit 2
