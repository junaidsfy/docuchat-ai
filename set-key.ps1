$Host.UI.RawUI.WindowTitle = "DocuChat AI - Gemini key"
Set-Location "D:\Projects\docuchat-ai"
Write-Host ""
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  DocuChat AI - Gemini API key lagani hai" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "1. Pehle apni Gemini API key COPY karo (Ctrl+C)"
Write-Host "2. Phir is window mein aakar sirf ENTER dabao"
Write-Host ""
Write-Host "Key yahan paste MAT karna, screen par nahi dikhegi."
Write-Host ""
Read-Host "Key copy kar li? Enter dabao"
$key = (Get-Clipboard -Raw).Trim()
if (-not $key -or $key.Length -lt 20 -or $key -match "\s") {
  Write-Host ""
  Write-Host "Key sahi nahi mili. Key dobara copy karke ye window band karke batao." -ForegroundColor Red
  Read-Host "Enter dabakar band karo"
  exit 1
}
Write-Host ""
Write-Host "Key mil gayi, Cloudflare secret mein daal raha hoon..."
$key | npx wrangler pages secret put GEMINI_API_KEY --project-name=docuchat-ai-junaid
$code = $LASTEXITCODE
Set-Clipboard -Value " "
$key = $null
Write-Host ""
if ($code -eq 0) {
  Write-Host "HO GAYA! Key surakshit lag gayi." -ForegroundColor Green
} else {
  Write-Host "Kuch gadbad hui, Friday ko batao." -ForegroundColor Red
}
Read-Host "Enter dabakar band karo"
