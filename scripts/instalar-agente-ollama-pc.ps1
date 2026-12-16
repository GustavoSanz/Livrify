param(
  [string]$PastaOllama = 'E:\Ollama',
  [string]$PastaAgente = (Join-Path $env:LOCALAPPDATA 'LivrifyOllamaAgente'),
  [string]$ServerTailscaleIp = '100.101.74.106',
  [int]$Porta = 11436,
  [int]$IdleMinutos = 5
)

$ErrorActionPreference = 'Stop'

New-Item -ItemType Directory -Path $PastaAgente -Force | Out-Null

$nodePath = (Get-Command node.exe -ErrorAction Stop).Source
$origemAgente = Join-Path $PSScriptRoot 'ollama-agente-pc.mjs'
$destinoAgente = Join-Path $PastaAgente 'ollama-agente-pc.mjs'
$caminhoConfig = Join-Path $PastaAgente '.bina-agente.json'
$caminhoConfigLegacy = Join-Path $PastaOllama '.bina-agente.json'
$caminhoVbs = Join-Path $PastaAgente 'iniciar-agente-silencioso.vbs'
$nomeTarefa = 'Livrify-Ollama-Agente'

Copy-Item -LiteralPath $origemAgente -Destination $destinoAgente -Force

# Reutiliza token existente (no AppData ou no E:\Ollama anterior) ou gera um novo
$token = ''
foreach ($candCfg in @($caminhoConfig, $caminhoConfigLegacy)) {
  if (Test-Path $candCfg) {
    try {
      $existente = Get-Content -LiteralPath $candCfg -Raw | ConvertFrom-Json
      if ($existente.token) {
        $token = [string]$existente.token
        break
      }
    } catch {}
  }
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

$ProgressPreference = 'SilentlyContinue'
try {
  $resp = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Porta/health" -Headers @{ 'X-Ollama-Token' = $token } -TimeoutSec 5
  Write-Output ("AGENT_HTTP=" + $resp.StatusCode + " " + $resp.Content)
} catch {
  $errResp = $_.Exception.Response
  if ($errResp) {
    $sr = New-Object System.IO.StreamReader($errResp.GetResponseStream())
    Write-Output ("AGENT_HTTP=" + [int]$errResp.StatusCode + " " + $sr.ReadToEnd())
  } else {
    throw
  }
}
$tamanhoBytes = (Get-ChildItem -LiteralPath $PastaAgente -File | Measure-Object -Property Length -Sum).Sum
Write-Output ("AGENT_DIR=" + $PastaAgente + " (" + $tamanhoBytes + " bytes)")
Write-Output ("OLLAMA_MODELS_DIR=" + (Join-Path $PastaOllama 'models'))
