$ErrorActionPreference = "Stop"

$envFile = Join-Path $PSScriptRoot ".env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $idx = $line.IndexOf("=")
            $k = $line.Substring(0, $idx).Trim()
            $v = $line.Substring($idx + 1).Trim().Trim("'`"")
            if ($k -and -not [Environment]::GetEnvironmentVariable($k, "Process")) {
                [Environment]::SetEnvironmentVariable($k, $v, "Process")
            }
        }
    }
}

if (-not $env:MONGODB_URI -and -not $env:SPRING_DATA_MONGODB_URI) {
    Write-Error "Missing MONGODB_URI. Copy backend\.env.example to backend\.env and set your MongoDB Atlas URI."
    exit 1
}

$inUse = Get-NetTCPConnection -LocalPort 8082 -State Listen -ErrorAction SilentlyContinue
if ($inUse) {
    Write-Error "Port 8082 is already in use (PID: $($inUse.OwningProcess -join ', ')). Stop the existing server first."
    exit 1
}

Push-Location $PSScriptRoot
try {
    mvn spring-boot:run
} finally {
    Pop-Location
}
