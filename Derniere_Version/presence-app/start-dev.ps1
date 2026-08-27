# start-dev.ps1 - Lance le backend (port 3001) et le webapp Vite dans deux fenetres PowerShell.
# Usage : clic droit > "Executer avec PowerShell", ou depuis un terminal : .\start-dev.ps1
# Pre-requis (une seule fois) : npm install dans .\server ET dans .\webapp (voir README local).

$root = $PSScriptRoot

Write-Host "Demarrage du backend (http://localhost:3001)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$root\server`"; npm run dev"

Start-Sleep -Seconds 2

Write-Host "Demarrage du webapp Vite (http://localhost:5173)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$root\webapp`"; npm run dev"

Write-Host ""
Write-Host "Deux fenetres ouvertes. Ouvre http://localhost:5173 dans ton navigateur." -ForegroundColor Green
Write-Host "Connexion admin locale : identifiant 'kaelig', mot de passe 'xxxxxx' (compte seede par initDb)." -ForegroundColor Yellow
