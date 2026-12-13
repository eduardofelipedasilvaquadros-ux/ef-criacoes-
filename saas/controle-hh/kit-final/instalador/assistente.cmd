@echo off
rem Abre a tela do assistente de instalação do Controle de HH (só neste computador).
cd /d "%~dp0"
if not exist assistente.json (
  echo Falta o arquivo assistente.json. Copie assistente.exemplo.json, renomeie e preencha com a TI.
  pause
  exit /b 1
)
where node >nul 2>nul || (echo Falta o Node.js 18 ou mais novo neste computador. A TI instala o oficial ^(nodejs.org^) e roda de novo. & pause & exit /b 1)
rem primeira vez: baixa as bibliotecas do assistente e do guardiao (precisa de internet ou do proxy da fabrica)
if not exist node_modules (
  echo Preparando o assistente ^(so na primeira vez^)...
  call npm ci --omit=dev --no-audit --no-fund || (echo Nao consegui baixar as bibliotecas. Sem internet: copie a pasta node_modules de um computador com internet. & pause & exit /b 1)
)
if not exist ..\guardiao\node_modules (
  pushd ..\guardiao
  call npm ci --omit=dev --no-audit --no-fund || (echo Nao consegui baixar as bibliotecas do guardiao. Sem internet: copie a pasta node_modules de um computador com internet. & popd & pause & exit /b 1)
  popd
)
node assistente.js tela
pause
