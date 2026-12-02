param(
    [switch]$IncludeSource
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$repoRoot = Split-Path -Parent $PSScriptRoot
$tag = 'autobuild-2026-11-30-12-45'
$package = 'ffmpeg-n8.1.3-1018-g945159fc5b-win64-lgpl-shared-8.1'
$expectedHash = 'ee25bbe9f737686b2184ff119cada3f3db3371e73d9a5839c63feaee84537d4e'
$releaseUri = "https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/$tag"
$ffmpegRevision = '945159fc5ba05803b630b64bfe62ace6d50b85ad'
$recipeRevision = 'c749f2e6531ef8ff4b83c5babe7af739d5243aa6'
$openH264Revision = '1bca62311e447fd9c39fc93de2c4b96cd5ce971c'
$cache = Join-Path $repoRoot "src-tauri\target\windows-ffmpeg\$tag"
$archive = Join-Path $cache "$package.zip"
$bin = Join-Path $cache "$package\bin"
$notices = Join-Path $cache 'notices'

New-Item -ItemType Directory -Path $cache, $bin, $notices -Force | Out-Null

function Test-PinnedHash([string]$Path, [string]$Expected) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -eq $Expected
}

if (-not (Test-PinnedHash $archive $expectedHash)) {
    $temporary = Join-Path $cache "$package.$([Guid]::NewGuid().ToString('N')).part"
    try {
        Write-Host "Downloading FFmpeg for Windows x64 ($tag)"
        Invoke-WebRequest -UseBasicParsing -Uri "$releaseUri/$package.zip" -OutFile $temporary
        if (-not (Test-PinnedHash $temporary $expectedHash)) {
            throw 'The FFmpeg archive SHA-256 did not match the pinned release.'
        }
        Move-Item -LiteralPath $temporary -Destination $archive -Force
    } finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
    }
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    $escapedPackage = [regex]::Escape($package)
    foreach ($entry in $zip.Entries) {
        $name = $entry.FullName -replace '\\', '/'
        if ($name -match "^$escapedPackage/bin/(ffmpeg\.exe|[a-z]+-[0-9]+\.dll)$") {
            $target = Join-Path $bin $Matches[1]
        } elseif ($name -ceq "$package/LICENSE.txt") {
            $target = Join-Path $notices 'FFmpeg-LGPLv3.txt'
        } else {
            continue
        }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true)
    }
} finally {
    $zip.Dispose()
}

$encoder = Join-Path $bin 'ffmpeg.exe'
$requiredLibraries = @('avcodec', 'avdevice', 'avfilter', 'avformat', 'avutil', 'swresample', 'swscale')
foreach ($library in $requiredLibraries) {
    if (-not (Get-ChildItem -LiteralPath $bin -Filter "$library-*.dll" -File)) {
        throw "The FFmpeg archive is missing $library."
    }
}
if (-not (Test-Path -LiteralPath $encoder -PathType Leaf) -or
    -not (Test-Path -LiteralPath (Join-Path $notices 'FFmpeg-LGPLv3.txt') -PathType Leaf)) {
    throw 'The FFmpeg archive did not provide the required executable and license.'
}

$configuration = & $encoder -hide_banner -version
if ($LASTEXITCODE -ne 0 -or ($configuration -join ' ') -match '--enable-(gpl|nonfree)\b' -or
    ($configuration -join ' ') -notmatch '--enable-version3\b') {
    throw 'The FFmpeg executable did not report the expected LGPLv3 build flags.'
}
$configuration | Set-Content -LiteralPath (Join-Path $notices 'FFmpeg-build.txt') -Encoding UTF8
$encoders = & $encoder -hide_banner -encoders | Out-String
if ($LASTEXITCODE -ne 0) { throw 'Could not list the bundled FFmpeg encoders.' }
foreach ($codec in @('libopenh264', 'aac', 'png', 'pcm_s16le')) {
    if ($encoders -notmatch "(?m)^\s+[A-Z.]+\s+$codec\s") {
        throw "The pinned FFmpeg build cannot encode $codec."
    }
}

$sourceArchive = $null
if ($IncludeSource) {
    $sourceDirectory = Join-Path $cache 'source'
    New-Item -ItemType Directory -Path $sourceDirectory -Force | Out-Null
    $sources = @{
        "FFmpeg-$ffmpegRevision.tar.gz" = @{
            Uri = "https://codeload.github.com/FFmpeg/FFmpeg/tar.gz/$ffmpegRevision"
            Sha256 = '5c7e577c1b820fb0f7f22354878e540cd08a025125b893e55bfc8d4dc200647a'
        }
        "FFmpeg-Builds-$recipeRevision.tar.gz" = @{
            Uri = "https://codeload.github.com/FFmpeg-Builds/FFmpeg-Builds/tar.gz/$recipeRevision"
            Sha256 = 'ab069bc6e1e6929c1693620ce5c1d183994b3695ddfecb2709af214833486f17'
        }
        "OpenH264-$openH264Revision.tar.gz" = @{
            Uri = "https://codeload.github.com/cisco/openh264/tar.gz/$openH264Revision"
            Sha256 = '2238d3e5956ef0d288dd43842a0220015cf72c4327d98684e8bc47ffa7cf5308'
        }
    }
    $sourceFiles = @()
    foreach ($name in $sources.Keys) {
        $target = Join-Path $sourceDirectory $name
        if (-not (Test-PinnedHash $target $sources[$name].Sha256)) {
            $temporary = "$target.$([Guid]::NewGuid().ToString('N')).part"
            try {
                Invoke-WebRequest -UseBasicParsing -Uri $sources[$name].Uri -OutFile $temporary
                if (-not (Test-PinnedHash $temporary $sources[$name].Sha256)) {
                    throw "The source archive SHA-256 did not match for $name."
                }
                Move-Item -LiteralPath $temporary -Destination $target -Force
            } finally {
                if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
            }
        }
        $sourceFiles += $target
    }
    $sourceArchive = Join-Path $cache 'MiroXcut-FFmpeg-Windows-x64-Source.zip'
    $noticeFiles = Get-ChildItem -LiteralPath $notices -Filter 'FFmpeg-*' -File | Select-Object -ExpandProperty FullName
    $files = $sourceFiles + @($noticeFiles)
    foreach ($notice in @('FFmpeg-NOTICE.md', 'FFmpeg-GPLv3.txt', 'OpenH264-BSD-2-Clause.txt')) {
        $files += Join-Path $repoRoot "licenses\$notice"
    }
    Compress-Archive -LiteralPath $files -DestinationPath $sourceArchive -CompressionLevel NoCompression -Force
}

[pscustomobject]@{
    Executable = $encoder
    Bin = $bin
    Notices = $notices
    SourceArchive = $sourceArchive
}
