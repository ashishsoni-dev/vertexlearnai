[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [ValidateSet('db:migrate', 'db:seed', 'db:seed:load-fixture', 'db:seed:p4-e2e', 'test:db')]
    [string]$Command,

    [switch]$ValidateOnly
)

$ErrorActionPreference = 'Stop'

if ($env:P4_TEST_MODE -ne 'true' -or $env:NODE_ENV -ne 'test') {
    throw 'P4 test mode is not loaded. Run: . .\scripts\Set-P4TestEnvironment.ps1'
}

if ([string]::IsNullOrWhiteSpace($env:DATABASE_URL)) {
    throw 'DATABASE_URL is missing. No database command was run.'
}

try {
    $databaseUri = [System.Uri]$env:DATABASE_URL
}
catch {
    throw 'DATABASE_URL is invalid. No database command was run.'
}

$databaseName = $databaseUri.AbsolutePath.TrimStart('/')
$databaseUser = $databaseUri.UserInfo.Split(':')[0]
if (
    $databaseUri.Scheme -notin @('postgres', 'postgresql') -or
    $databaseUri.Host -ne '127.0.0.1' -or
    $databaseUri.Port -ne 5434 -or
    $databaseName -ne 'vertexlearn_phase4_test' -or
    $databaseUser -ne 'vertexlearn_phase4_test'
) {
    throw 'Database target is not the dedicated P4 test database on 127.0.0.1:5434. No database command was run.'
}

if ([string]::IsNullOrWhiteSpace($env:REDIS_URL)) {
    throw 'REDIS_URL is missing. No command was run.'
}

try {
    $redisUri = [System.Uri]$env:REDIS_URL
}
catch {
    throw 'REDIS_URL is invalid. No command was run.'
}

if ($redisUri.Scheme -ne 'redis' -or $redisUri.Host -ne '127.0.0.1' -or $redisUri.Port -ne 6380) {
    throw 'Redis target is not the dedicated P4 test Redis on 127.0.0.1:6380. No command was run.'
}

$backendDirectory = Join-Path $PSScriptRoot '..\backend'
$backendPackage = Join-Path $backendDirectory 'package.json'
if (!(Test-Path -LiteralPath $backendPackage -PathType Leaf)) {
    throw 'backend/package.json was not found relative to this script. No command was run.'
}

Write-Host "P4 target verified: database vertexlearn_phase4_test on 127.0.0.1:5434; Redis on 127.0.0.1:6380."
if ($ValidateOnly) {
    Write-Host 'Validation-only mode: no npm, database or Redis command was run.'
    return
}

Write-Host "Running backend command: npm run $Command"

Push-Location $backendDirectory
try {
    & npm.cmd run $Command
    if ($LASTEXITCODE -ne 0) {
        throw "npm run $Command failed with exit code $LASTEXITCODE."
    }
}
finally {
    Pop-Location
}
