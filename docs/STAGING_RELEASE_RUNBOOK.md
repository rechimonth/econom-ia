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

The GitHub Actions workflow is the repeatable release path after its workflow definition is available on `main`; it only runs from `main` and checks out reviewed `main` source. **That workflow cannot be used to prove this draft PR against hosted staging before merge.** To keep the PR unmerged until staging validation is complete, use the guarded local pre-merge procedure in section 4 from the reviewed PR branch on a trusted machine. After the PR is merged, the protected workflow can be used for future staging releases. When apply is selected, it runs the same two-user pgTAP file against the staging URL after migrations; pgTAP rolls back its synthetic rows. Neither path needs a production credential or production database URL. Do not add production credentials to the staging Environment.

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
- `SUPABASE_CONFIRM_STAGING_PROJECT_REF` is an exact typed confirmation of that same ref
- staging ref differs from `SUPABASE_PRODUCTION_PROJECT_REF`
- when applying, `CONFIRM_MANAGED_BACKUP=true` and `CONFIRM_STAGING_SCOPE=true` attest the managed Auth/Storage recovery path and synthetic-data-only staging scope
- the PostgreSQL connection URL must use either the direct host `db.<staging-ref>.supabase.co:5432` with username `postgres`, or the official shared **session pooler** host `*.pooler.supabase.com:5432` with username `postgres.<staging-ref>`; copy the exact host from Supabase Connect, and the script validates host, port, username, project ref, and a non-placeholder password
- a service-role key scoped to staging is present for post-migration table checks

It creates roles, schema and data dumps in a private local backup directory or a short-lived CI workspace, plus a SHA-256 manifest, before running a dry-run. Both the preview and the eventual apply use `db push --include-all`, so every pending migration in the reviewed local set is considered; inspect the complete ordered list and stop if it differs from the nine expected files. The application dumps are encrypted with AES-256-CBC using PBKDF2 (250,000 iterations) before upload, checksummed, and stored only as a short-lived GitHub Actions artifact (three-day retention) from the protected staging Environment. The encryption key remains in the protected Environment. Backups must not be committed to Git or uploaded to an uncontrolled public location.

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

First load the staging-only credentials from a local secret manager or protected shell environment; do not paste them into chat, commit them, or save them in shell history. Then set the non-secret confirmations and run a preview:

```bash
export SUPABASE_ENVIRONMENT=staging
export SUPABASE_CONFIRM_STAGING_PROJECT_REF="$SUPABASE_STAGING_PROJECT_REF"
export SUPABASE_STAGING_URL="https://${SUPABASE_STAGING_PROJECT_REF}.supabase.co"
export CONFIRM_STAGING_MIGRATION=no
./scripts/deploy-supabase.sh "$SUPABASE_STAGING_PROJECT_REF"
```

Inspect the backup manifest, checksum and `supabase db push --dry-run` output. A preview run does not apply migrations.

### Pre-merge staging validation from the reviewed PR branch

Because the GitHub Actions workflow is intentionally restricted to `main`, do **not** merge this PR merely to make that workflow dispatchable. To complete the staging gate before merge, run the same guarded script locally from the reviewed PR branch on a trusted machine. The staging-only variables `SUPABASE_STAGING_PROJECT_REF`, `SUPABASE_PRODUCTION_PROJECT_REF`, `SUPABASE_STAGING_DB_URL`, `SUPABASE_STAGING_SERVICE_ROLE_KEY`, `SUPABASE_STAGING_ANON_KEY` and `SUPABASE_STAGING_BACKUP_ENCRYPTION_KEY` must already be loaded into the process environment from a secure store.

After the preview has been reviewed by a second person and the Supabase dashboard confirms a recoverable Auth/Storage backup, explicitly attest to the isolated synthetic-data scope and apply:

```bash
export SUPABASE_ENVIRONMENT=staging
export SUPABASE_CONFIRM_STAGING_PROJECT_REF="$SUPABASE_STAGING_PROJECT_REF"
export SUPABASE_STAGING_URL="https://${SUPABASE_STAGING_PROJECT_REF}.supabase.co"
export CONFIRM_MANAGED_BACKUP=true
export CONFIRM_STAGING_SCOPE=true
export CONFIRM_STAGING_MIGRATION=yes
export ALLOW_NON_MAIN_STAGING_RELEASE=yes
npm ci
./scripts/deploy-supabase.sh "$SUPABASE_STAGING_PROJECT_REF"
supabase test db --db-url "$SUPABASE_STAGING_DB_URL" --yes
node scripts/staging-two-user-smoke.mjs
```

The local non-main override is explicit and does not relax the staging/production ref checks, exact typed-ref check, PostgreSQL host/username validation, encrypted backup, checksum or preview requirement. Stop and investigate on any non-zero exit. The two-user smoke test creates two disposable Auth users with separate sessions and removes only those users in its cleanup block. Do not merge the PR until the local staging pgTAP and authenticated smoke test both pass and a restore rehearsal is signed off.

After the PR is merged, the GitHub workflow can be triggered from `main` with `apply_migrations=true`, `confirm_managed_backup=true` and `confirm_staging_scope=true`. The required GitHub Environment reviewer must approve. The workflow and script both refuse a missing or mismatched project ref, missing production deny-list, missing backup connection URL, missing staging service-role/anon key or missing encryption key. They also require explicit confirmation that Supabase-managed backup/PITR covers Auth and Storage and that the target is an isolated staging project.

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

The Node fixture tests cover deterministic profile, transaction and ticket normalization and rejection rules. The pgTAP tests cover database-side two-user RLS and ownership boundaries. The staging smoke test creates two disposable Auth users with unique run-specific email identities, signs in as each via separate JWT sessions, verifies private profile reads and updates, creates transactions/tickets/items/budgets/goals, checks cross-user read/update/delete isolation, verifies owner updates/deletes and ticket-item cascade deletion, and deletes only those two temporary accounts in a `finally` cleanup block. These are real authenticated staging sessions, but not existing human-owned accounts.

## 6. Staging smoke-test checklist

- [ ] The automated run creates and then successfully deletes its two disposable Auth accounts.
- [ ] Login works for two separate staging accounts.
- [ ] Each account can read only its own profile; User A can update its own profile.
- [ ] Each account can create/read its own transaction; each can update and delete its own test transaction.
- [ ] A cannot select, update or delete B's transaction/ticket; B cannot do the reverse.
- [ ] User A can update its own ticket and line item, delete its ticket, and confirm only its own line items cascade.
- [ ] Budget and goal creation/reads are isolated by user; full owner CRUD is covered by pgTAP.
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
