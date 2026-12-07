# Exports source files from the working tree, including new, non-ignored source.
# Path filtering cannot detect secrets embedded in allowed source files. Inspect archive content before sharing.
param(
    [string]$ProjectPath = (Get-Location).Path,
    [string]$OutputPath = ""
)

$ErrorActionPreference = "Stop"
$ProjectPath = (Resolve-Path -LiteralPath $ProjectPath).Path
if ((Get-Item -LiteralPath $ProjectPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Choose a checkout root without a reparse point." }
$projectName = Split-Path $ProjectPath -Leaf
if ([string]::IsNullOrWhiteSpace($OutputPath)) {
    $timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $OutputPath = Join-Path (Split-Path $ProjectPath -Parent) "$projectName-source-$timestamp.zip"
}
$OutputPath = [IO.Path]::GetFullPath($OutputPath)
if ([IO.Path]::GetExtension($OutputPath) -ne ".zip" -or (Test-Path -LiteralPath $OutputPath)) {
    throw "Choose a new .zip output path."
}

$rootFiles = @(
    ".gitignore", "AGENTS.md", "CLAUDE.md", "README.md",
    "eslint.config.mjs", "next-env.d.ts", "next.config.ts", "package-lock.json",
    "package.json", "postcss.config.mjs", "proxy.ts", "tsconfig.json",
    "vercel.json", "zip-source.ps1", "supabase_commentcraft.sql"
)
$codeExtensions = "ts|tsx|js|jsx|mjs|cjs|mts|cts|css|md|ps1"
$assetExtensions = "svg|png|jpg|jpeg|webp|gif|ico|woff|woff2"

$repoPrefix = & git -C $ProjectPath rev-parse --show-prefix
if ($LASTEXITCODE -ne 0 -or $repoPrefix) { throw "ProjectPath must be the Git checkout root." }
$paths = & git --no-optional-locks -c core.quotepath=false -C $ProjectPath ls-files --cached --others --exclude-standard
if ($LASTEXITCODE -ne 0) { throw "Unable to enumerate the project source files." }
$tempRoot = Join-Path ([IO.Path]::GetTempPath()) ("source-zip-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tempRoot | Out-Null

try {
    foreach ($path in $paths | Sort-Object -Unique) {
        if ($path -match '(^|/)(\.[^/]+/|node_modules/|coverage/|dist/|build/|out/|tmp/|temp/|logs?/|backup[^/]*/)' -and
            $path -notmatch '^\.github/workflows/[^/]+\.ya?ml$') { continue }
        if ($path -match '(^|/)(\.env[^/]*|[^/]*(?:credential|secret|dump|backup)[^/]*|id_(?:rsa|ed25519)[^/]*)($|/)' -or
            $path -match '(?i)(?:\.(?:log|zip|tar|tgz|gz|7z|rar|bak|key|pem|pfx|p12|sqlite3?|db))(?:\.|$)') { continue }

        $permitted = $path -in $rootFiles -or
            $path -match "^(app|lib|scripts|supabase/functions)/.+\.($codeExtensions)$" -or
            $path -match "^public/.+\.($assetExtensions)$" -or
            $path -match '^\.github/workflows/[^/]+\.ya?ml$' -or
            $path -match '^supabase/migrations/\d+_[a-z0-9_]+\.sql$'
        if (!$permitted) { continue }

        # Check ancestors as well as the file so junctions cannot escape the checkout.
        $source = Join-Path $ProjectPath $path
        if (!(Test-Path -LiteralPath $source -PathType Leaf)) { continue }
        $current = $ProjectPath
        $linked = $false
        foreach ($part in $path.Split('/')) {
            $current = Join-Path $current $part
            if ((Get-Item -LiteralPath $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
                $linked = $true
                break
            }
        }
        if ($linked) { continue }

        $destination = Join-Path $tempRoot ($projectName + '/' + $path)
        New-Item -ItemType Directory -Path (Split-Path $destination -Parent) -Force | Out-Null
        Copy-Item -LiteralPath $source -Destination $destination
    }

    $staged = Join-Path $tempRoot $projectName
    if (!(Test-Path -LiteralPath $staged -PathType Container)) { throw "No source files matched the allowlist." }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory(
        $staged, $OutputPath, [IO.Compression.CompressionLevel]::Optimal, $true)
    Write-Warning "Archive contents have not been scanned for embedded credentials. Inspect before sharing."
    Write-Output $OutputPath
} finally {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force
}
