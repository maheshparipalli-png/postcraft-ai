# Production backup and recovery runbook

Last reviewed: 2026-12-01

## Project facts

- Supabase project: `postcraft-ai`
- Project reference: `zbrooqkufiaqoqtrdqrz`
- Region: `ap-southeast-2`
- PostgreSQL: `17.11`
- Organization plan at review: Free
- Database size at review: approximately 22 MB
- Storage bucket: `postcraft-images` (public)
- Storage inventory at review: 41 objects, approximately 137,084,848 bytes (130.7 MiB)

These are point-in-time inventory values, not a substitute for a backup.

## Current backup posture

The Free plan does not include automatic daily database backups or Point-in-Time Recovery (PITR). Supabase recommends regular manual CLI exports and off-site storage for Free projects:

- https://supabase.com/kb/faqs/platform/free-plan-backups
- https://supabase.com/docs/guides/platform/backups

A database dump is not a complete Supabase project backup. The Supabase CLI excludes managed schemas such as `auth` and `storage`, as well as extension-managed schemas. Storage file bytes must be copied separately. Authentication users/settings, Edge Functions, project secrets, OAuth provider configuration, and other platform settings need their own recovery plan.

## Database export

Requirements:
- Supabase CLI
- Docker Desktop (the CLI runs pg_dump in a container)
- A database connection string from the Supabase Dashboard's **Connect** panel

Run in PowerShell from a trusted workstation. Keep the resulting backup directory outside the Git repository.

```powershell
$backupRoot = Join-Path $HOME ("Backups\PostCraft\" + (Get-Date -Format "yyyyMMdd-HHmmss"))
New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null

# Mask the connection string as it is entered. It is held only in this shell
# session and is never written into the repository.
$secureConnection = Read-Host "Paste the Supabase database connection string" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureConnection)
try {
    $connection = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)

    supabase db dump "--remote=$connection" -f (Join-Path $backupRoot "roles.sql") --role-only
    if ($LASTEXITCODE -ne 0) { throw "Role export failed." }

    supabase db dump "--remote=$connection" -f (Join-Path $backupRoot "schema.sql")
    if ($LASTEXITCODE -ne 0) { throw "Schema export failed." }

    supabase db dump "--remote=$connection" -f (Join-Path $backupRoot "data.sql") --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"
    if ($LASTEXITCODE -ne 0) { throw "Data export failed." }
}
finally {
    if ($ptr -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
    $connection = $null
    $secureConnection = $null
}

Get-ChildItem $backupRoot | Select-Object Name, Length, LastWriteTime
Get-FileHash (Join-Path $backupRoot "roles.sql") -Algorithm SHA256
Get-FileHash (Join-Path $backupRoot "schema.sql") -Algorithm SHA256
Get-FileHash (Join-Path $backupRoot "data.sql") -Algorithm SHA256
```

Use the current CLI reference if flags change: https://supabase.com/docs/reference/cli/supabase-db-dump

**Important:** this CLI dump excludes `auth` and `storage` managed schemas. Do not treat the three SQL files alone as a full-project backup. Authentication user records and settings require separate handling. Do not put raw Auth exports, passwords, service-role keys, S3 credentials, or database connection strings in GitHub or an unencrypted backup location.

## Storage objects

The database backup does not contain the actual Storage files. Supabase supports downloading objects using the Storage CLI or an S3-compatible client:

- https://supabase.com/docs/guides/storage/management/download-objects
- https://supabase.com/docs/guides/storage/s3/compatibility

For bulk export using AWS CLI:

1. In Supabase Dashboard, open **Storage → Configuration → S3**.
2. Enable S3 access and generate an access-key/secret-key pair. Save them securely; do not commit them.
3. Configure a local AWS CLI profile (for example, `supabase-backup`).
4. Download the bucket (no `--delete` flag):

```powershell
aws s3 sync "s3://postcraft-images" (Join-Path $backupRoot "storage\postcraft-images") `
  --endpoint-url "https://zbrooqkufiaqoqtrdqrz.supabase.co/storage/v1/s3" `
  --region "ap-southeast-2" `
  --profile "supabase-backup"
```

Supabase Storage S3 versioning is not supported. Keep a dated external copy or use an external backup destination with its own versioning/retention.

## Migration source of truth

The live database migration history must be compared with `supabase/migrations` before any `supabase db push`, reset, or restore. The December 1, 2026 maintenance migrations are being restored to Git in this change because they were already recorded as applied in production but were absent from the repository.

The repository also contains `20260930210000_postcard_visual_metadata.sql`, but that migration is not recorded as applied in production, and its `visual_style` / `image_model` columns are absent from the live `postcard_cards` table. Treat it as pending. Do not run `supabase db push` until that migration's intended status has been decided and the local/remote migration lists have been reconciled.

## Restore drill

A backup is not verified until it has been restored successfully.

1. Restore into a separate, non-production Supabase project or a compatible Postgres test environment.
2. Restore schema and data using Supabase's current restore guide:
   https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
3. Re-create platform configuration separately (Auth providers, secrets, Edge Functions, integrations and webhook settings).
4. Upload the Storage objects into the target bucket and verify object counts and representative file downloads.
5. Verify public application tables, row counts, RLS policies, indexes and key app workflows before considering the restore usable.
6. Never test a restore against production.

## Backup cadence

Until automated backups are available, take a backup at least weekly and immediately before any production schema migration, bulk data change, or destructive cleanup. Keep at least one copy outside the workstation and outside the Supabase project.
