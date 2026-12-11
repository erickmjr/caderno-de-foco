# Inicia o OpenCode como IA do Caderno de foco (Windows / PowerShell).
# Uso:  .\iniciar-ia.ps1 -Senha "sua-senha" -Site "https://seu-projeto.web.app"
param(
  [Parameter(Mandatory = $true)][string]$Senha,
  [string]$Site = "",
  [int]$Porta = 4096
)
$ErrorActionPreference = "Stop"

# Roda nesta pasta, que tem o opencode.json negando todas as ferramentas.
Set-Location -Path $PSScriptRoot
$env:OPENCODE_SERVER_PASSWORD = $Senha

# Aceita o comando global (1.x/2.x) ou o binário que vem com o app desktop.
$exe = $null
foreach ($name in @("opencode", "opencode-cli")) {
  $cmd = Get-Command $name -ErrorAction SilentlyContinue
  if ($cmd) { $exe = $cmd.Source; break }
}
if (-not $exe) {
  $cli = Join-Path $env:APPDATA "ai.opencode.desktop\cli"
  if (Test-Path $cli) {
    $exe = Get-ChildItem $cli -Directory -ErrorAction SilentlyContinue |
      Sort-Object Name -Descending |
      ForEach-Object { Join-Path $_.FullName "opencode-cli.exe" } |
      Where-Object { Test-Path $_ } |
      Select-Object -First 1
  }
}
if (-not $exe) {
  throw "OpenCode não encontrado. Instale com: npm install -g opencode-ai"
}

$cors = @("--cors", "http://localhost:5173", "--cors", "http://127.0.0.1:5173")
if ($Site -ne "") { $cors += @("--cors", $Site) }
Write-Host "IA do Caderno de foco em http://127.0.0.1:$Porta (Ctrl+C para parar)"
& $exe serve --hostname 127.0.0.1 --port $Porta @cors
