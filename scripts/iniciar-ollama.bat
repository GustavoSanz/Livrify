@echo off
echo A iniciar proxy de livros (porta 11435) e Tailscale Funnel...
start "Livrify Proxy Livros" /min node --use-system-ca "%~dp0livros-proxy.mjs"
tailscale funnel --bg 80 >nul 2>&1
tailscale funnel --bg --set-path /livros 11435 >nul 2>&1

echo A iniciar o servidor Ollama local (fallback Windows para https://bina-server.taila8ef3d.ts.net/livros)...
set OLLAMA_MODELS=E:\Ollama\models
set OLLAMA_ORIGINS=*
set OLLAMA_HOST=127.0.0.1:11434
E:\Ollama\ollama.exe serve
pause
