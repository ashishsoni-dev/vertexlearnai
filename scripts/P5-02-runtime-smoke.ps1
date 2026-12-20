$ErrorActionPreference = 'Stop'

# Local-only, disposable ARM64 runtime smoke test for P5-02.
# Uses ephemeral Postgres (tmpfs) and Redis containers; no provider calls,
# migrations, persistent volumes, registry pushes, or published service ports.

$ImageApi = 'vertexlearn-ai-api:p5-02-arm64'
$ImageWorker = 'vertexlearn-ai-worker:p5-02-arm64'
$ImageAi = 'vertexlearn-ai-ai-service:p5-02-arm64'
$ImagePostgres = 'pgvector/pgvector:0.8.7-pg17-bookworm'
$ImageRedis = 'redis:7.4.12-alpine3.22'

function Invoke-Docker {
    param([Parameter(Mandatory = $true)][string[]]$DockerArgs)
    $Output = & docker @DockerArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Docker command failed: docker $($DockerArgs -join ' ')"
    }
    return $Output
}

function New-SmokeSecret {
    $Buffer = New-Object byte[] 48
    $Generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $Generator.GetBytes($Buffer) } finally { $Generator.Dispose() }
    return [Convert]::ToBase64String($Buffer)
}

function Wait-ContainerHealthy {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [int]$TimeoutSeconds = 120
    )
    $Deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    do {
        $State = (& docker inspect $Name --format '{{.State.Status}}' 2>$null | Out-String).Trim()
        if ($LASTEXITCODE -ne 0) { throw "Container disappeared during health check: $Name" }
        if ($State -eq 'exited' -or $State -eq 'dead') {
            throw "Container exited before becoming healthy: $Name (state=$State)"
        }
        $Health = (& docker inspect $Name --format '{{.State.Health.Status}}' 2>$null | Out-String).Trim()
        if ($LASTEXITCODE -ne 0) { throw "Could not read health state for: $Name" }
        if ($Health -eq 'healthy') { return }
        Start-Sleep -Seconds 3
    } while ((Get-Date) -lt $Deadline)
    throw "Timed out waiting for healthy container: $Name"
}

function Wait-Postgres {
    param([string]$Name, [string]$User, [string]$Database)
    for ($Attempt = 0; $Attempt -lt 45; $Attempt++) {
        & docker exec $Name pg_isready -q -U $User -d $Database *> $null
        if ($LASTEXITCODE -eq 0) { return }
        Start-Sleep -Seconds 2
    }
    throw 'Disposable PostgreSQL did not become ready.'
}

function Wait-Redis {
    param([string]$Name)
    for ($Attempt = 0; $Attempt -lt 45; $Attempt++) {
        $Reply = (& docker exec $Name redis-cli ping 2>$null | Out-String).Trim()
        if ($LASTEXITCODE -eq 0 -and $Reply -eq 'PONG') { return }
        Start-Sleep -Seconds 2
    }
    throw 'Disposable Redis did not become ready.'
}

$Suffix = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$Network = "vertexlearn-p5-smoke-$Suffix"
$DbName = 'p5_smoke'
$DbUser = 'p5_smoke'
$DbPassword = "temporary-smoke-$Suffix"
$PostgresName = "p5-smoke-postgres-$Suffix"
$RedisName = "p5-smoke-redis-$Suffix"
$AiName = "p5-smoke-ai-$Suffix"
$ApiName = "p5-smoke-api-$Suffix"
$WorkerName = "p5-smoke-worker-$Suffix"
$Containers = @()
$NetworkCreated = $false
$AiToken = New-SmokeSecret
$JwtSecret = New-SmokeSecret
$Passed = $false

try {
    $ExpectedUsers = @{
        $ImageApi = 'node'
        $ImageWorker = 'node'
        $ImageAi = '10001:10001'
    }
    foreach ($Image in @($ImageApi, $ImageWorker, $ImageAi)) {
        $Details = (& docker image inspect $Image --format '{{.Os}}/{{.Architecture}} user={{.Config.User}}' 2>$null | Out-String).Trim()
        if ($LASTEXITCODE -ne 0) { throw "Required local image is missing: $Image" }
        $ExpectedDetails = "linux/arm64 user=$($ExpectedUsers[$Image])"
        if ($Details -ne $ExpectedDetails) { throw "Image architecture/runtime user mismatch: $Image ($Details); expected $ExpectedDetails" }
        Write-Output "$Image => $Details"
    }

    $null = Invoke-Docker -DockerArgs @('network', 'create', '--internal', $Network)
    $NetworkCreated = $true

    $null = Invoke-Docker -DockerArgs @(
        'run', '-d', '--name', $PostgresName, '--network', $Network,
        '--tmpfs', '/var/lib/postgresql/data:rw,size=512m',
        '-e', "POSTGRES_DB=$DbName", '-e', "POSTGRES_USER=$DbUser",
        '-e', "POSTGRES_PASSWORD=$DbPassword", $ImagePostgres
    )
    $Containers += $PostgresName

    $null = Invoke-Docker -DockerArgs @(
        'run', '-d', '--name', $RedisName, '--network', $Network,
        $ImageRedis, 'redis-server', '--appendonly', 'no', '--maxmemory-policy', 'noeviction'
    )
    $Containers += $RedisName

    Wait-Postgres -Name $PostgresName -User $DbUser -Database $DbName
    Wait-Redis -Name $RedisName
    Write-Output 'Disposable PostgreSQL: ready (tmpfs only; no migrations).'
    Write-Output 'Disposable Redis: ready (empty queue; persistence disabled).'

    $null = Invoke-Docker -DockerArgs @(
        'run', '-d', '--name', $AiName, '--platform', 'linux/arm64',
        '--network', $Network, '--network-alias', 'ai-service',
        '-e', "AI_INTERNAL_SERVICE_TOKEN=$AiToken", $ImageAi
    )
    $Containers += $AiName
    Wait-ContainerHealthy -Name $AiName -TimeoutSeconds 150
    Write-Output 'FastAPI ARM64 container: healthy.'

    $DatabaseUrl = "postgresql://$DbUser`:$DbPassword@$PostgresName`:5432/$DbName"
    $RedisUrl = "redis://$RedisName`:6379"
    $CommonEnv = @(
        '-e', 'NODE_ENV=production',
        '-e', 'HOST=0.0.0.0',
        '-e', 'PORT=4000',
        '-e', 'CORS_ORIGINS=https://p5-smoke.invalid',
        '-e', "DATABASE_URL=$DatabaseUrl",
        '-e', "REDIS_URL=$RedisUrl",
        '-e', 'AI_SERVICE_URL=http://ai-service:8100',
        '-e', "AI_INTERNAL_SERVICE_TOKEN=$AiToken",
        '-e', "JWT_ACCESS_SECRET=$JwtSecret",
        '-e', 'MAIL_SMTP_ENABLED=false',
        '-e', 'MAIL_SMTP_HOST=smtp.gmail.com',
        '-e', 'MAIL_SMTP_PORT=587'
    )

    $ApiArgs = @('run', '-d', '--name', $ApiName, '--platform', 'linux/arm64', '--network', $Network)
    $ApiArgs += $CommonEnv
    $ApiArgs += $ImageApi
    $null = Invoke-Docker -DockerArgs $ApiArgs
    $Containers += $ApiName
    Wait-ContainerHealthy -Name $ApiName -TimeoutSeconds 150
    Write-Output 'Express API ARM64 container: healthy (/api/v1/ready checked DB + Redis).'

    $WorkerArgs = @('run', '-d', '--name', $WorkerName, '--platform', 'linux/arm64', '--network', $Network)
    $WorkerArgs += $CommonEnv
    $WorkerArgs += $ImageWorker
    $null = Invoke-Docker -DockerArgs $WorkerArgs
    $Containers += $WorkerName
    Wait-ContainerHealthy -Name $WorkerName -TimeoutSeconds 150
    Write-Output 'BullMQ worker ARM64 container: healthy (process + Redis PING).'

    $null = Invoke-Docker -DockerArgs @(
        'exec', $ApiName, 'node', '-e',
        "fetch('http://ai-service:8100/ready').then(r=>{if(!r.ok)process.exit(1);console.log('API-to-private-AI DNS/HTTP: passed')}).catch(()=>process.exit(1))"
    )

    $Passed = $true
    Write-Output 'P5-02 ARM64 runtime smoke: PASSED.'
    Write-Output 'All test services were on a private, disposable Docker network; no host ports were published.'
    Write-Output 'No migrations, cloud resources, registry pushes, provider calls or persistent test volumes were used.'
}
catch {
    Write-Output "P5-02 runtime smoke failed: $($_.Exception.Message)"
    foreach ($Name in $Containers) {
        & docker inspect $Name *> $null
        if ($LASTEXITCODE -eq 0) {
            Write-Output "--- Sanitized application log tail: $Name ---"
            & docker logs --tail 60 $Name
        }
    }
    throw
}
finally {
    foreach ($Name in $Containers) {
        & docker rm -f $Name *> $null
    }
    if ($NetworkCreated) { & docker network rm $Network *> $null }
    Remove-Variable AiToken, JwtSecret, DbPassword, DatabaseUrl, RedisUrl, CommonEnv, ApiArgs, WorkerArgs -ErrorAction SilentlyContinue
}

if (-not $Passed) { throw 'P5-02 ARM64 runtime smoke did not pass.' }
