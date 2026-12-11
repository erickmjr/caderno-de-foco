# Inicia o OpenCode como IA do Caderno de foco (Windows / PowerShell).
# Uso:  .\iniciar-ia.ps1 -Senha "sua-senha" -Site "https://seu-projeto.web.app"
param(
  [Parameter(Mandatory = $true)][string]$Senha,
  [string]$Site = "",
  [int]$Porta = 4096
)
# Roda nesta pasta, que tem o opencode.json negando todas as ferramentas.
Set-Location -Path $PSScriptRoot
$env:OPENCODE_SERVER_PASSWORD = $Senha
$cors = @("--cors", "http://localhost:5173")
if ($Site -ne "") { $cors += @("--cors", $Site) }
Write-Host "IA do Caderno de foco em http://127.0.0.1:$Porta (Ctrl+C para parar)"
opencode serve --hostname 127.0.0.1 --port $Porta @cors
