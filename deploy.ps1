#Requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateNotNullOrEmpty()]
    [string] $RouterIP,
    [switch] $Experimental
)

$ErrorActionPreference = 'Stop'
$installer = Join-Path $PSScriptRoot 'tools/deploy_windows.py'
$installerArgs = @($installer, $RouterIP)
if ($Experimental) { $installerArgs += '--experimental' }

foreach ($tool in 'git', 'ssh') {
    if (-not (Get-Command $tool -CommandType Application -ErrorAction SilentlyContinue)) {
        throw "Cannot find $tool on PATH. Install Git for Windows and the OpenSSH Client, then reopen PowerShell."
    }
}

# Keep the binary tar stream out of the Windows PowerShell text pipeline.
if (Get-Command py -CommandType Application -ErrorAction SilentlyContinue) {
    & py -3 @installerArgs
} elseif (Get-Command python -CommandType Application -ErrorAction SilentlyContinue) {
    & python @installerArgs
} elseif (Get-Command python3 -CommandType Application -ErrorAction SilentlyContinue) {
    & python3 @installerArgs
} else {
    throw 'Install Python 3 and reopen PowerShell.'
}
exit $LASTEXITCODE
