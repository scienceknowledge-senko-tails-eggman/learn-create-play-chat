# Installs the playground CLI for the current user and opens it.
$ErrorActionPreference = 'Stop'
$site = 'https://learn-create-play-chat.vercel.app'
$version = 'v24.24.0'
$installDir = Join-Path $HOME '.learn-create-play-chat\cli'
$temporary = Join-Path $installDir ('.setup-' + [guid]::NewGuid())
$previousTls = [Net.ServicePointManager]::SecurityProtocol

function Test-Node([string]$Path) {
    if (-not $Path -or -not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
    try {
        $reported = & $Path --version 2>$null
        return $LASTEXITCODE -eq 0 -and $reported -match '^v([0-9]+)\.' -and [int]$Matches[1] -ge 20
    } catch {
        return $false
    }
}

try {
    [Net.ServicePointManager]::SecurityProtocol = $previousTls -bor [Net.SecurityProtocolType]::Tls12
    New-Item -ItemType Directory -Path $temporary -Force | Out-Null
    $nodeBin = (Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
    if (-not (Test-Node $nodeBin)) {
        $architecture = [Environment]::GetEnvironmentVariable('PROCESSOR_ARCHITEW6432')
        if (-not $architecture) { $architecture = $env:PROCESSOR_ARCHITECTURE }
        switch ($architecture) {
            'ARM64' { $platform = 'win-arm64'; $checksum = 'd195496fd982b3eb399836039a4e94a110c887aa500d33ac3e4c0a4f347de096' }
            'AMD64' { $platform = 'win-x64'; $checksum = '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e' }
            default { throw 'Automatic Node.js setup supports 64-bit Intel and ARM Windows computers.' }
        }
        $nodeBin = Join-Path $installDir "node-$version-$platform.exe"
        if (-not (Test-Node $nodeBin)) {
            Write-Host 'Getting Node.js for your user folder...'
            $nodeDownload = Join-Path $temporary 'node.exe'
            Invoke-WebRequest -UseBasicParsing -MaximumRedirection 0 -Uri "https://nodejs.org/dist/$version/$platform/node.exe" -OutFile $nodeDownload
            if ((Get-FileHash -LiteralPath $nodeDownload -Algorithm SHA256).Hash -ne $checksum) {
                throw 'Node.js download did not match the expected checksum.'
            }
            if (-not (Test-Node $nodeDownload)) {
                throw 'This Node.js release could not start. You can use the terminal on the playground site.'
            }
            Move-Item -LiteralPath $nodeDownload -Destination $nodeBin -Force
        }
    }

    Write-Host 'Getting the playground CLI...'
    $cliDownload = Join-Path $temporary 'cli.mjs'
    $cli = Join-Path $installDir 'cli.mjs'
    Invoke-WebRequest -UseBasicParsing -MaximumRedirection 0 -Uri "$site/cli.mjs" -OutFile $cliDownload
    & $nodeBin --check $cliDownload
    if ($LASTEXITCODE -ne 0) { throw 'The downloaded CLI could not be read.' }
    Move-Item -LiteralPath $cliDownload -Destination $cli -Force
    [string[]]$commands = if ($args.Count) { $args } else { 'shell' }
    & $nodeBin $cli @commands
    if ($LASTEXITCODE -ne 0) { throw 'The playground CLI closed with an error.' }
} finally {
    [Net.ServicePointManager]::SecurityProtocol = $previousTls
    Remove-Item -LiteralPath $temporary -Recurse -Force -ErrorAction SilentlyContinue
}
