param(
  [string]$PastaOllama = 'E:\Ollama',
  [string]$ServerTailscaleIp = '100.101.74.106',
  [int]$Porta = 11436,
  [int]$IdleMinutos = 5
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $PastaOllama)) {
  throw "Pasta Ollama não encontrada: $PastaOllama"
}

$nodePath = (Get-Command node.exe -ErrorAction Stop).Source
$origemAgente = Join-Path $PSScriptRoot 'ollama-agente-pc.mjs'
$destinoAgente = Join-Path $PastaOllama 'ollama-agente-pc.mjs'
$caminhoConfig = Join-Path $PastaOllama '.bina-agente.json'
$caminhoVbs = Join-Path $PastaOllama 'iniciar-agente-silencioso.vbs'
$nomeTarefa = 'Livrify-Ollama-Agente'

Copy-Item -LiteralPath $origemAgente -Destination $destinoAgente -Force

# Reutiliza token existente ou gera um novo (32 bytes hex)
$token = ''
if (Test-Path $caminhoConfig) {
  try {
    $existente = Get-Content -LiteralPath $caminhoConfig -Raw | ConvertFrom-Json
    if ($existente.token) { $token = [string]$existente.token }
  } catch {}
}
if (-not $token) {
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $token = ($bytes | ForEach-Object { $_.ToString('x2') }) -join ''
}

$cfgObj = [ordered]@{
  port           = $Porta
  host           = '0.0.0.0'
  ollamaExe      = (Join-Path $PastaOllama 'ollama.exe')
  ollamaModels   = (Join-Path $PastaOllama 'models')
  ollamaPort     = 11434
  idleShutdownMs = $IdleMinutos * 60 * 1000
  keepAlive      = '3m'
  token          = $token
  allowedIps     = @('127.0.0.1', '::1', $ServerTailscaleIp)
}
$utf8SemBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($caminhoConfig, ($cfgObj | ConvertTo-Json -Depth 3), $utf8SemBom)

# Wrapper VBScript para correr o agente Node completamente sem janela CMD/Terminal
$vbs = @"
Set shell = CreateObject("WScript.Shell")
shell.Run """$nodePath"" ""$destinoAgente""", 0, False
"@
Set-Content -LiteralPath $caminhoVbs -Value $vbs -Encoding ASCII

# Encerra instância anterior do agente se estiver a correr
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -like '*ollama-agente-pc.mjs*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

# Regista tarefa no Task Scheduler ao iniciar sessão do utilizador atual
$acao = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "//B //Nologo `"$caminhoVbs`""
$gatilho = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$definicoes = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -MultipleInstances IgnoreNew

Register-ScheduledTask `
  -TaskName $nomeTarefa `
  -Action $acao `
  -Trigger $gatilho `
  -Settings $definicoes `
  -Description 'Inicia silenciosamente o agente sob demanda do Ollama para o servidor bina-server.' `
  -Force | Out-Null

# Inicia já através do Task Scheduler sem esperar por novo login
Start-ScheduledTask -TaskName $nomeTarefa
Start-Sleep -Seconds 2

$health = Invoke-RestMethod -Uri "http://127.0.0.1:$Porta/health" -Headers @{ 'X-Ollama-Token' = $token } -TimeoutSec 5
Write-Output ("AGENT_OK=" + ($health | ConvertTo-Json -Compress))
Write-Output ("CONFIG_PATH=" + $caminhoConfig)
