[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot

function Assert-P4GuardRefuses {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][scriptblock]$Action,
        [Parameter(Mandatory = $true)][string]$ExpectedMessage
    )

    $failure = $null
    try {
        & $Action
    }
    catch {
        $failure = $_
    }

    if ($null -eq $failure) {
        throw "Safety test failed: '$Name' was not rejected."
    }

    $failureMessage = [string]$failure.Exception.Message
    if ($failureMessage -notlike "*$ExpectedMessage*") {
        throw "Safety test failed: '$Name' stopped for an unexpected reason: $failureMessage"
    }

    Write-Host "[PASS] $Name was rejected before any command could run." -ForegroundColor Green
}

try {
    . .\scripts\Set-P4TestEnvironment.ps1

    $databaseRunner = Join-Path $PSScriptRoot 'Invoke-P4TestDbCommand.ps1'
    $safeDatabaseUrl = $env:DATABASE_URL
    $safeRedisUrl = $env:REDIS_URL

    # Establish that the known isolated P4 target passes validation without executing npm.
    & $databaseRunner 'test:db' -ValidateOnly
    Write-Host '[PASS] Dedicated P4 PostgreSQL and Redis targets are accepted in validation-only mode.' -ForegroundColor Green

    try {
        $env:DATABASE_URL = 'postgresql://vertexlearn_phase3_test:local-only@127.0.0.1:5433/vertexlearn_phase3_test'
        Assert-P4GuardRefuses `
            -Name 'Non-P4 PostgreSQL target' `
            -Action { & $databaseRunner 'test:db' -ValidateOnly } `
            -ExpectedMessage 'Database target is not the dedicated P4 test database'

        $env:DATABASE_URL = $safeDatabaseUrl
        $env:REDIS_URL = 'redis://127.0.0.1:6379'
        Assert-P4GuardRefuses `
            -Name 'Non-P4 Redis target' `
            -Action { & $databaseRunner 'test:db' -ValidateOnly } `
            -ExpectedMessage 'Redis target is not the dedicated P4 test Redis'
    }
    finally {
        $env:DATABASE_URL = $safeDatabaseUrl
        $env:REDIS_URL = $safeRedisUrl
    }

    Write-Host 'Passed 3 P4 target checks: one valid target and two deliberate negative cases. No DB/Redis operation was executed.' -ForegroundColor Green
}
finally {
    Pop-Location
}
