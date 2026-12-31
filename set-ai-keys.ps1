$Host.UI.RawUI.WindowTitle = "DocuChat AI - Groq + OpenRouter key"
Write-Host ""
Write-Host "===============================================" -ForegroundColor Cyan
Write-Host "  DocuChat AI - AI fallback key lagani hain" -ForegroundColor Cyan
Write-Host "  Pehle Groq, phir OpenRouter" -ForegroundColor Cyan
Write-Host "===============================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Key screen par NAHI dikhegi. Chat mein bhi mat bhejna."
Write-Host ""

function Set-AiKey($label, $secretName, $prefix) {
  Write-Host "-----------------------------------------------"
  Write-Host "  $label ki key"
  Write-Host "-----------------------------------------------"
  Write-Host "1. $label ki API key COPY karo (Ctrl+C)"
  Write-Host "2. Phir is window mein aakar sirf ENTER dabao"
  Write-Host ""
  Read-Host "Key copy kar li? Enter dabao"
  $key = (Get-Clipboard -Raw).Trim()
  if (-not $key -or $key.Length -lt 20 -or $key -match "\s" -or -not $key.StartsWith($prefix)) {
    Set-Clipboard -Value " "
    Write-Host ""
    Write-Host "$label ki key sahi nahi mili (shuruaat $prefix se honi chahiye)." -ForegroundColor Red
    Write-Host "Sahi key copy karke script dobara chalao."
    Read-Host "Enter dabakar band karo"
    exit 1
  }
  Write-Host ""
  Write-Host "Key mil gayi, Cloudflare preview secret mein daal raha hoon..."
  $key | npx wrangler pages secret put $secretName --project-name=docuchat-ai-junaid --env preview
  $code = $LASTEXITCODE
  Set-Clipboard -Value " "
  $key = $null
  Write-Host ""
  if ($code -ne 0) {
    Write-Host "$label ki key nahi lagi. Friday ko batao." -ForegroundColor Red
    Read-Host "Enter dabakar band karo"
    exit 1
  }
  Write-Host "$label ki key lag gayi." -ForegroundColor Green
  Write-Host ""
}

Set-AiKey "Groq" "GROQ_API_KEY" "gsk_"
Set-AiKey "OpenRouter" "OPENROUTER_API_KEY" "sk-or-"

Write-Host "===============================================" -ForegroundColor Green
Write-Host "  HO GAYA! Dono key surakshit lag gayi." -ForegroundColor Green
Write-Host "  Ab Friday ko batao, woh redeploy karke" -ForegroundColor Green
Write-Host "  test karke batayegi ki dono chal rahi hain." -ForegroundColor Green
Write-Host "===============================================" -ForegroundColor Green
Read-Host "Enter dabakar band karo"
