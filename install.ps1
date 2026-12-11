# Installs the latest release of Recli. In PowerShell:
#
#   irm https://raw.githubusercontent.com/alternat0r/recli/main/install.ps1 | iex
#
# It downloads Recli from the latest release, checks it against the SHA-256 that
# GitHub records for it, and has it install itself. Windows asks before it does.
#
# All of it is inside one block: a download cut short does not parse, so none of
# it runs, and nothing is left behind in the window it was run in. For the same
# reason it never uses "exit", which would close that window.
& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue' # the bar makes Windows PowerShell's downloads very slow

    $repository = 'alternat0r/recli'
    # Releases up to 0.34.0 hold only an installer, under the second name.
    $names = 'recli.exe', 'recli-amd64-installer.exe'
    $latest = "https://api.github.com/repos/$repository/releases/latest"
    $downloads = "https://github.com/$repository/releases/download/"

    if (-not [Environment]::Is64BitOperatingSystem) {
        throw 'Recli needs 64-bit Windows.'
    }
    if (Get-Process -Name recli -ErrorAction SilentlyContinue) {
        throw 'Recli is running. Close it, and run this again from an ordinary PowerShell window.'
    }
    # Older Windows PowerShell does not offer this unless told to.
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    Write-Host 'Looking for the latest Recli...'
    try {
        $release = Invoke-RestMethod -Uri $latest -UseBasicParsing -Headers @{'User-Agent' = 'Recli' }
    }
    catch {
        throw "Could not get the latest release of $repository. $($_.Exception.Message)"
    }
    $file = $null
    foreach ($name in $names) {
        $file = $release.assets | Where-Object { $_.name -eq $name } | Select-Object -First 1
        if ($file) { break }
    }
    if (-not $file) {
        throw "Release $($release.tag_name) has no file named $($names[0])."
    }
    if (-not $file.browser_download_url.StartsWith($downloads, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'The download is not where it should be.'
    }
    if ($file.digest -notmatch '^sha256:[0-9a-fA-F]{64}$') {
        throw 'GitHub gave no fingerprint to check the download against.'
    }

    $folder = Join-Path ([IO.Path]::GetTempPath()) ('recli-install-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $folder | Out-Null
    try {
        $path = Join-Path $folder $file.name
        Write-Host "Downloading Recli $($release.tag_name)..."
        Invoke-WebRequest -Uri $file.browser_download_url -OutFile $path -UseBasicParsing
        if ((Get-FileHash -Path $path -Algorithm SHA256).Hash -ne $file.digest.Substring(7)) {
            throw 'The download does not match its fingerprint, so it was not run.'
        }

        Write-Host 'Installing...'
        $how = @{ FilePath = $path; Wait = $true; PassThru = $true }
        if ($file.name -eq $names[0]) { $how.ArgumentList = '--install' }
        $installing = Start-Process @how
        if ($installing.ExitCode -ne 0) {
            throw "Recli was not installed (code $($installing.ExitCode))."
        }
        Write-Host "Recli $($release.tag_name) is installed. Find it in the Start menu."
    }
    finally {
        Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue
    }
}
