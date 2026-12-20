# Dot-source this file in each PowerShell terminal used for P4-7 local tests:
#   . .\scripts\Set-P4TestEnvironment.ps1
# It sets only the current PowerShell process environment. Close the terminal to clear it.

if ($MyInvocation.InvocationName -ne '.') {
    throw 'Dot-source this script: . .\scripts\Set-P4TestEnvironment.ps1'
}

function New-P4TestSecret {
    $bytes = New-Object byte[] 48
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $generator.GetBytes($bytes)
    }
    finally {
        $generator.Dispose()
    }

    return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

# These endpoints are deliberately isolated from the normal development stack.
$env:P4_TEST_MODE = 'true'
$env:P4_TEST_DATABASE_NAME = 'vertexlearn_phase4_test'
$env:P4_TEST_BASE_URL = 'http://127.0.0.1:4000'

$env:NODE_ENV = 'test'
$env:HOST = '127.0.0.1'
$env:PORT = '4000'
$env:CORS_ORIGINS = 'http://127.0.0.1:5173,http://localhost:5173'
$env:DATABASE_URL = 'postgresql://vertexlearn_phase4_test:vertexlearn_p4_test_only@127.0.0.1:5434/vertexlearn_phase4_test'
$env:REDIS_URL = 'redis://127.0.0.1:6380'
$env:JWT_ACCESS_SECRET = New-P4TestSecret
$env:MEDIA_PLAYBACK_TOKEN_SECRET = New-P4TestSecret

$env:AI_SERVICE_URL = 'http://127.0.0.1:8100'
$env:AI_SERVICE_TIMEOUT_MS = '20000'
$env:AI_INTERNAL_SERVICE_TOKEN = New-P4TestSecret
$env:AI_APP_ENV = 'test'
$env:AI_HOST = '127.0.0.1'
$env:AI_PORT = '8100'
$env:AI_LOG_LEVEL = 'ERROR'
$env:AI_DATABASE_URL = 'postgresql+asyncpg://vertexlearn_phase4_test:vertexlearn_p4_test_only@127.0.0.1:5434/vertexlearn_phase4_test'
$env:P4_AI_TEST_DATABASE_URL = $env:AI_DATABASE_URL
# Do not allow legacy Phase 3-gated tests to inherit a stale database target.
Remove-Item Env:AI_TEST_DATABASE_URL -ErrorAction SilentlyContinue
$env:AI_GEMINI_ENABLED = 'false'
$env:AI_GEMINI_TUTOR_ENABLED = 'false'
$env:AI_GEMINI_LEARNING_TOOLS_ENABLED = 'false'
$env:AI_GEMINI_TRANSCRIPTION_ENABLED = 'false'

$env:MAIL_SMTP_HOST = '127.0.0.1'
$env:MAIL_SMTP_PORT = '1026'
$env:MAIL_FROM = 'no-reply@vertexlearn.local'
$env:MAILPIT_HTTP_URL = 'http://127.0.0.1:8026'

Write-Host 'P4-7 test environment loaded.'
Write-Host 'Database: vertexlearn_phase4_test @ 127.0.0.1:5434'
Write-Host 'AI retrieval isolation test: P4 database selected; legacy P3 test target unset.'
Write-Host 'Redis: 127.0.0.1:6380 | Mailpit: 127.0.0.1:1026 / 8026'
Write-Host 'Backend: http://127.0.0.1:4000 | Frontend: http://localhost:5173'
Write-Host 'Gemini feature flags: disabled. Test secrets generated in memory; values were not displayed.'
