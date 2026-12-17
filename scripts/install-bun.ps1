# Installs the Bun canary pinned in package.json ("packageManager": "bun@<version>").
#
# Usage: powershell -ExecutionPolicy Bypass -File .\scripts\install-bun.ps1 [-InstallDir <dir>]
#
# Canary builds can only be pinned through npm's immutable daily versions, so this
# downloads the @oven/bun-windows-x64 tarball at that version, checks its sha512
# against the registry's integrity value and extracts bun.exe into a folder of its
# own (not ~\.bun\bin, which Bun's install.ps1 overwrites). It needs no Node or Bun.

param(
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA "bun-canary")
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$pkg = Get-Content (Join-Path $root "package.json") -Raw | ConvertFrom-Json
if ($pkg.packageManager -notmatch '^bun@(.+)$') {
    throw "package.json packageManager is '$($pkg.packageManager)', expected 'bun@<version>'."
}
$version = $Matches[1]
$package = "@oven/bun-windows-x64"

Write-Host "Installing Bun $version into $InstallDir"

$meta = Invoke-RestMethod "https://registry.npmjs.org/$($package -replace '/', '%2f')/$version"
$tarballUrl = $meta.dist.tarball
$integrity = $meta.dist.integrity
if ($integrity -notmatch '^sha512-(.+)$') {
    throw "Unexpected integrity value from the registry: $integrity"
}
$expected = $Matches[1]

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) "bun-$version-$([guid]::NewGuid())"
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $tgz = Join-Path $tmp "bun.tgz"
    & curl.exe --fail --silent --show-error --location --output $tgz $tarballUrl
    if ($LASTEXITCODE -ne 0) { throw "Download failed: $tarballUrl" }

    $sha = [System.Security.Cryptography.SHA512]::Create()
    $stream = [System.IO.File]::OpenRead($tgz)
    try { $actual = [Convert]::ToBase64String($sha.ComputeHash($stream)) }
    finally { $stream.Dispose(); $sha.Dispose() }
    if ($actual -ne $expected) {
        throw "sha512 mismatch for $tarballUrl`n  expected $expected`n  actual   $actual"
    }

    # System32 tar (bsdtar); a Git-for-Windows tar earlier on PATH misreads C:\ paths.
    & (Join-Path $env:SystemRoot "System32\tar.exe") -xzf $tgz -C $tmp
    if ($LASTEXITCODE -ne 0) { throw "Extracting $tgz failed" }

    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
    Copy-Item (Join-Path $tmp "package\bin\bun.exe") (Join-Path $InstallDir "bun.exe") -Force
}
finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

$bun = Join-Path $InstallDir "bun.exe"
Write-Host "Installed $(& $bun --revision) at $bun"

$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if (($userPath -split ';') -notcontains $InstallDir) {
    Write-Host "Add $InstallDir to your PATH ahead of any other Bun, e.g.:"
    Write-Host "  [Environment]::SetEnvironmentVariable('Path', '$InstallDir;' + [Environment]::GetEnvironmentVariable('Path', 'User'), 'User')"
}
