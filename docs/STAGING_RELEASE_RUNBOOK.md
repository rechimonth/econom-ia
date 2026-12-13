# Econom-IA — Staging and controlled launch runbook

This process is deliberately fail-closed. It must never be run against production. The current database CI job is an isolated local Supabase stack; this runbook describes the separate hosted staging gate.

## 1. Environment separation

Create or identify a **separate Supabase staging project**. Do not use a branch or project that contains production user records as a staging substitute. The staging project ref must be different from the production project ref.

In GitHub, create an Environment named `staging` and configure at least one required reviewer. Add these Environment variables:

- `SUPABASE_STAGING_PROJECT_REF`: exact staging project ref.
- `SUPABASE_PRODUCTION_PROJECT_REF`: exact production project ref, used only as a deny-list.

Add these Environment secrets:

- `SUPABASE_STAGING_DB_URL`: staging PostgreSQL session-pooler connection string from Supabase **Connect**. Keep the password URL-encoded. A direct connection may require IPv6 support on GitHub-hosted runners.
- `SUPABASE_STAGING_SERVICE_ROLE_KEY`: staging service-role key, only for post-migration schema checks and creating/deleting the temporary smoke-test users. It must never be a production key.
- `SUPABASE_STAGING_ANON_KEY`: staging anon/publishable key, used by the two independent user sessions during the staging smoke test.
- `SUPABASE_STAGING_BACKUP_ENCRYPTION_KEY`: a random passphrase of at least 32 characters, used to encrypt application schema/data/role dumps before artifact upload. Keep the key in the protected Environment, not in the repository.

The protected workflow runs only from main after the staging PR has been reviewed and merged. When apply is selected, it runs the same two-user pgTAP file against the staging URL after the migrations. The pgTAP transaction rolls back its synthetic rows. The CLI release script does not need a production credential or production database URL. Do not add production credentials to the staging Environment.

## 2. Local and CI preflight

Before any hosted migration:

1. Confirm the PR head and source branch.
2. Confirm the frontend production build and backend dependency/syntax checks pass.
3. Run `npm run test:imports` to validate the synthetic legacy profile/ticket fixtures.
4. Run `supabase db start` and `supabase test db`; all two-user RLS assertions must pass.
5. Review the pending migration diff and confirm it contains additive `CREATE`/policy/function operations only. Do not run `supabase db reset --remote`.

The routine CI RLS run is **not** a hosted staging test. It uses an ephemeral database created for the workflow and discarded afterwards.

## 3. Pre-migration backup

The staging deployment script requires all of the following to match:

- `SUPABASE_ENVIRONMENT=staging`
- command-line project ref equals `SUPABASE_STAGING_PROJECT_REF`
- staging ref differs from `SUPABASE_PRODUCTION_PROJECT_REF`
- the PostgreSQL connection URL uses either the direct host `db.<staging-ref>.supabase.co` or an official `*.pooler.supabase.com` host with username `postgres.<staging-ref>`; the script parses the URL rather than trusting a ref substring
- a service-role key scoped to staging is present for post-migration table checks

It creates roles, schema and data dumps in a private local backup directory or a short-lived CI workspace, plus a SHA-256 manifest, before running a dry-run. The application dumps are encrypted with AES-256-CBC using PBKDF2 (250,000 iterations) before upload, checksummed, and stored only as a short-lived GitHub Actions artifact (three-day retention) from the protected staging Environment. The encryption key remains in the protected Environment. Backups must not be committed to Git or uploaded to an uncontrolled public location.

### Restoring the application dump (staging only)

Download the short-lived artifact to a protected machine, export the exact same staging backup encryption key as `SUPABASE_STAGING_BACKUP_ENCRYPTION_KEY`, and verify its contents before decryption:

```bash
sha256sum -c SHA256SUMS
for file in roles schema data; do
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 250000 \
    -in "${file}.sql.enc" \
    -out "${file}.sql" \
    -pass env:SUPABASE_STAGING_BACKUP_ENCRYPTION_KEY
done
```

Do not restore over production. Restore into a clean staging recovery project or follow Supabase's documented restore procedure with the platform-managed Auth/Storage backup as well. Application dumps alone are not a complete project restore.

Supabase CLI dumps exclude Supabase-managed schemas such as Auth and Storage. For a full project recovery plan, also confirm the Supabase-managed backup/PITR configuration and a tested restore procedure in the dashboard. A schema/data dump alone is not a full Auth/Storage disaster-recovery backup.

## 4. Preview-only first

Run without the apply confirmation:

```bash
SUPABASE_ENVIRONMENT=staging \
SUPABASE_STAGING_PROJECT_REF='<verified-staging-ref>' \
SUPABASE_PRODUCTION_PROJECT_REF='<verified-production-ref>' \
SUPABASE_STAGING_DB_URL='<staging-session-pooler-url>' \
SUPABASE_STAGING_SERVICE_ROLE_KEY='<staging-service-role-key>' \
SUPABASE_STAGING_BACKUP_ENCRYPTION_KEY='<32+-character-random-passphrase>' \
./scripts/deploy-supabase.sh '<verified-staging-ref>'
```

Inspect the backup manifest, checksum and `supabase db push --dry-run` output. A preview run does not apply migrations.

Only after a reviewer approves the exact target and dry-run, trigger the workflow again with `apply_migrations=true`, `confirm_managed_backup=true` and `confirm_staging_scope=true`. The required GitHub Environment reviewer must approve. The workflow refuses a missing environment label, missing production deny-list, mismatched project ref, missing backup connection URL, missing staging service-role/anon key or missing encryption key. It also requires an explicit attestation that Supabase-managed backup/PITR covers Auth and Storage and that a restore path is known.

## 5. Representative import validation

Use only synthetic data in staging:

- Profile A: name, province, city, neighborhood, household size, children and several financial fields (salary, rent, utilities, groceries).
- Profile B: a separate profile with unrelated location and amounts.
- Transactions: one income and multiple expenses with stable legacy IDs, plus a duplicate legacy ID and invalid-date record.
- Tickets: Spanish legacy field names (`comercio`, `fecha`, `tipoComercio`, `cantidad`, `precioUnitario`) and current English keys, including one invalid calendar date and one invalid quantity.

Expected results:

1. Valid profile fields map to their typed columns or profile_data; Auth email is never imported as editable profile data.
2. A populated cloud profile is not overwritten.
3. Concurrent profile edits cause the legacy import to stop rather than overwrite the newer cloud version.
4. Valid transactions/tickets import once per user. A retry skips already-imported legacy IDs.
5. Invalid records are counted/reported and do not stop valid rows from being previewed.
6. Original localStorage values remain unchanged.
7. User A cannot read or alter User B records, and vice versa.

The Node fixture tests cover deterministic profile, transaction and ticket normalization and rejection rules. The pgTAP tests cover database-side two-user RLS and ownership boundaries. The protected staging workflow then creates two disposable Auth users with unique run-specific email identities, signs in as each via separate JWT sessions, checks PostgREST RLS visibility and writes, and deletes only those two temporary accounts in a `finally` cleanup block. These are real authenticated staging sessions, but not existing human-owned accounts.

## 6. Staging smoke-test checklist

- [ ] The automated run creates and then successfully deletes its two disposable Auth accounts.
- [ ] Login works for two separate staging accounts.
- [ ] Each account can create/read/update/delete its own profile and transactions.
- [ ] A cannot select, update, delete or attach ticket items to B's rows; B cannot do the reverse.
- [ ] Budget and goal operations are isolated by user.
- [ ] Profile import preview uses a synthetic browser profile and does not overwrite a populated remote profile.
- [ ] Ticket and transaction import previews reject malformed dates, totals and quantities.
- [ ] Import retries do not duplicate records.
- [ ] Browser localStorage remains intact after successful import and after a failed/partial import.
- [ ] A rollback/restore rehearsal has been completed using the saved backup and Supabase-managed backup/PITR where applicable.
- [ ] OCR uses the staging API key and an explicitly consented synthetic receipt; no real card/bank details are used.

## 7. Controlled release gates

Do not mark the PR ready or deploy production until all gates are satisfied:

- CI is green on the exact current PR head, including import-fixture, frontend, backend and database tests.
- Staging migration and preview reviewed by a second person.
- Two-account staging smoke test signed off.
- Backup/restore rehearsal successful.
- OCR staging request, rate limits, privacy notice and error paths verified.
- Monitoring, incident response, data export/deletion and privacy documentation reviewed.
- Production migration has its own separate backup, approver and workflow. Never reuse the staging workflow or staging credentials for production.

## 8. Current execution boundary

The repository integration can commit these scripts and checks but does not have a Supabase project-management/database connection. The staging project identity, database URL and staging service-role credential must be provided through the protected GitHub Environment before the hosted workflow can run. This does not authorize any production operation.
