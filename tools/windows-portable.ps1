param(
    [string]$AppExecutable,
    [string]$OutputDirectory,
    [string]$MakeNsis,
    [switch]$SkipSourceArchive
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not $AppExecutable) {
    $AppExecutable = Join-Path $repoRoot 'src-tauri\target\release\miroxcut.exe'
}
if (-not (Test-Path -LiteralPath $AppExecutable -PathType Leaf)) {
    throw 'Build the Windows x64 application before packaging it (npm run tauri -- build --no-bundle).'
}
$AppExecutable = (Resolve-Path -LiteralPath $AppExecutable).Path

if (-not $OutputDirectory) { $OutputDirectory = Join-Path $repoRoot 'src-tauri\target\windows-portable' }
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$OutputDirectory = (Resolve-Path -LiteralPath $OutputDirectory).Path

if (-not $MakeNsis) {
    $command = Get-Command makensis.exe -ErrorAction SilentlyContinue
    if ($command) {
        $MakeNsis = $command.Source
    } else {
        $tauriCache = Join-Path $env:LOCALAPPDATA 'tauri'
        $existing = Get-ChildItem -LiteralPath $tauriCache -Filter 'NSIS-*' -Directory -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending |
            ForEach-Object { Join-Path $_.FullName 'makensis.exe' } |
            Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
            Select-Object -First 1
        if ($existing) { $MakeNsis = $existing }
    }
}
if (-not $MakeNsis -or -not (Test-Path -LiteralPath $MakeNsis -PathType Leaf)) {
    throw 'Install NSIS or provide -MakeNsis with the path to makensis.exe. Tauri also downloads NSIS when it bundles a Windows installer.'
}
$MakeNsis = (Resolve-Path -LiteralPath $MakeNsis).Path

$manifest = Get-Content -Raw -LiteralPath (Join-Path $repoRoot 'package.json') | ConvertFrom-Json
$version = $manifest.version
if ($version -notmatch '^([0-9]+\.[0-9]+\.[0-9]+)(?:[-][0-9A-Za-z.-]+)?$') {
    throw 'The portable release version must contain major, minor and patch numbers.'
}
$fileVersion = "$($Matches[1]).0"
$releaseFile = Join-Path $OutputDirectory "MiroXcut-$version-Portable-x64.exe"

$ffmpeg = & (Join-Path $PSScriptRoot 'windows-ffmpeg.ps1') -IncludeSource:(-not $SkipSourceArchive)
$defines = @{
    PORTABLE_OUTPUT = $releaseFile
    APP_EXECUTABLE = $AppExecutable
    APP_ICON = Join-Path $repoRoot 'src-tauri\icons\icon.ico'
    APP_LICENSE = Join-Path $repoRoot 'LICENSE'
    APP_NOTICE = Join-Path $repoRoot 'THIRD_PARTY.md'
    APP_LICENSES = Join-Path $repoRoot 'licenses'
    FFMPEG_BIN = $ffmpeg.Bin
    FFMPEG_NOTICES = $ffmpeg.Notices
    PRODUCT_VERSION = $version
    PRODUCT_FILE_VERSION = $fileVersion
}
$definesForNsis = $defines.GetEnumerator() | ForEach-Object { "/D$($_.Key)=$($_.Value)" }
$portableScript = Join-Path $PSScriptRoot 'miroxcut-portable.nsi'
& $MakeNsis /NOCONFIG /INPUTCHARSET UTF8 @definesForNsis $portableScript
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $releaseFile -PathType Leaf)) {
    throw 'NSIS did not produce the portable Windows executable.'
}

if ($ffmpeg.SourceArchive) {
    Copy-Item -LiteralPath $ffmpeg.SourceArchive -Destination $OutputDirectory -Force
}
Write-Host "Portable application: $releaseFile"
if ($ffmpeg.SourceArchive) {
    Write-Host "FFmpeg source archive: $(Join-Path $OutputDirectory (Split-Path -Leaf $ffmpeg.SourceArchive))"
}
