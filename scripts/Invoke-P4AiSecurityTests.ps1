[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$expectedDatabaseUrl = 'postgresql+asyncpg://vertexlearn_phase4_test:vertexlearn_p4_test_only@127.0.0.1:5434/vertexlearn_phase4_test'

if ($env:P4_TEST_MODE -ne 'true') {
    throw 'Safety stop: load the isolated P4 environment first: . .\scripts\Set-P4TestEnvironment.ps1'
}
if ($env:P4_TEST_DATABASE_NAME -ne 'vertexlearn_phase4_test') {
    throw 'Safety stop: P4 test database name does not match the approved isolated target.'
}
if ($env:AI_DATABASE_URL -ne $expectedDatabaseUrl -or $env:P4_AI_TEST_DATABASE_URL -ne $expectedDatabaseUrl) {
    throw 'Safety stop: AI database variables do not match the approved P4 localhost test database.'
}
if (-not [string]::IsNullOrEmpty($env:AI_TEST_DATABASE_URL)) {
    throw 'Safety stop: legacy Phase 3 AI_TEST_DATABASE_URL must be unset for P4 tests.'
}

foreach ($flag in @(
    'AI_GEMINI_ENABLED',
    'AI_GEMINI_TUTOR_ENABLED',
    'AI_GEMINI_LEARNING_TOOLS_ENABLED',
    'AI_GEMINI_TRANSCRIPTION_ENABLED'
)) {
    if ((Get-Item "Env:$flag" -ErrorAction SilentlyContinue).Value -ne 'false') {
        throw "Safety stop: $flag must be explicitly set to false."
    }
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$python = Join-Path $repoRoot 'ai-service\.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    throw "Python virtual environment not found at '$python'. Create/activate the ai-service .venv and install requirements before running this test."
}

Push-Location (Join-Path $repoRoot 'ai-service')
try {
    Write-Host 'Running only local AI-service security tests against the isolated P4 PostgreSQL database.'
    Write-Host 'Selected tests: internal service-token checks, retrieval authorization/SQL filters, real PostgreSQL tenant/course isolation.'
    & $python -m pytest -q tests/test_security.py tests/test_retrieval_security.py tests/test_retrieval_postgres.py
    $testExitCode = $LASTEXITCODE
    if ($testExitCode -ne 0) {
        throw "P4 AI security tests failed (pytest exit code $testExitCode)."
    }
    Write-Host 'P4 AI security test command completed successfully.'
}
finally {
    Pop-Location
}
