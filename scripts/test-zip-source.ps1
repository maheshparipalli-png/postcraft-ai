$ErrorActionPreference = "Stop"
$root = Join-Path ([IO.Path]::GetTempPath()) ("postcraft-archive-test-" + [guid]::NewGuid().ToString("N"))
$fixture = Join-Path $root "project"
$archive = Join-Path $root "source.zip"
New-Item -ItemType Directory -Path $fixture | Out-Null
try {
    & git -C $fixture init --quiet
    if ($LASTEXITCODE -ne 0) { throw "Unable to initialize the fixture checkout." }
    $allowed = @("app/page.tsx", "lib/sample.test.mjs", "README.md", ".gitignore", ".github/workflows/ci.yml", "supabase/migrations/20261202150000_temporal.sql")
    $excluded = @(".env", ".env.example", ".env.local.backup", "lib/.env.preview", "lib/credentials.ts",
        "app/secret.ts", "app/debug.log", "public/private.pem", "public/backup.zip",
        "supabase/dump.sql", "supabase/config.toml", "supabase/migrations/20261202150001_database_dump.sql", "app/private.key",
        "app/cache.sqlite", "app/nested.tar.gz", "lib/.cache/private.ts", "backup-source/app/page.tsx")
    foreach ($path in $allowed + $excluded) {
        $file = Join-Path $fixture $path
        New-Item -ItemType Directory -Force -Path (Split-Path $file -Parent) | Out-Null
        Set-Content -LiteralPath $file -Value "harmless fixture"
    }
    & (Join-Path $PSScriptRoot "../zip-source.ps1") -ProjectPath $fixture -OutputPath $archive | Out-Null
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
        $entries = @($zip.Entries | ForEach-Object { $_.FullName.Replace('\','/') } | Where-Object { $_ -notlike "*/" } | Sort-Object)
        $expected = @($allowed | ForEach-Object { "project/$_" } | Sort-Object)
        if (Compare-Object $expected $entries) { throw "Archive contents differ from the expected allowlist." }
    } finally { $zip.Dispose() }
    "Archive allowlist fixture passed."
} finally { Remove-Item -LiteralPath $root -Recurse -Force }
