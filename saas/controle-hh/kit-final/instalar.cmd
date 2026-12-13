@echo off
rem Instalação do Controle de HH no Windows (com Docker Desktop).
rem Uso: dê dois cliques neste arquivo (dentro da pasta controle-hh).
setlocal EnableExtensions
cd /d "%~dp0"
echo == Controle de HH: instalacao ==

where docker >nul 2>nul || (echo Falta o Docker Desktop. Instale, abra e espere ficar pronto, depois rode de novo. & goto :fim_erro)
docker info >nul 2>nul || (echo O Docker Desktop nao esta rodando. Abra o Docker Desktop, espere ficar pronto e rode de novo. & goto :fim_erro)
docker compose version >nul 2>nul || (echo Falta o plugin "docker compose" (vem com o Docker Desktop atualizado). & goto :fim_erro)

if exist .env (
  echo Ja existe o arquivo .env nesta pasta, entao o Controle de HH parece instalado aqui. Nada foi alterado. Fale com a TI antes de reinstalar.
  goto :fim_erro
)

rem Única pergunta: onde o extrator do SIL salva os relatórios (fica só de leitura).
:pedir_pasta
set "PASTA_SIL_LEITURA="
set /p PASTA_SIL_LEITURA=Pasta onde o extrator do SIL salva os relatorios (ex.: D:\SIL\relatorios):
if "%PASTA_SIL_LEITURA%"=="" (
  echo   Digite o caminho da pasta.
  goto :pedir_pasta
)
if not exist "%PASTA_SIL_LEITURA%\" (
  echo   Nao encontrei essa pasta. Confira o caminho e digite de novo. Pasta de rede: use uma unidade mapeada ^(ex.: Z:^).
  goto :pedir_pasta
)

echo Gerando as senhas e o arquivo de configuracao...
set "SENHAS=powershell -NoProfile -Command "$c='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'.ToCharArray(); -join (1..24 ^| ForEach-Object { $c ^| Get-Random })""
for /f "delims=" %%S in ('%SENHAS%') do set "S1=%%S"
for /f "delims=" %%S in ('%SENHAS%') do set "S2=%%S"
for /f "delims=" %%S in ('%SENHAS%') do set "S3=%%S"
for /f "delims=" %%S in ('%SENHAS%') do set "S4=%%S"
for /f "delims=" %%S in ('%SENHAS%') do set "S5=%%S"
set "HOST=%COMPUTERNAME%"
> .env (
  echo # Gerado pelo instalar.cmd do Controle de HH. Contem senhas: nao envie este arquivo.
  echo BANCO_SENHA=%S1%
  echo GRAFANA_DB_SENHA=%S2%
  echo GRAFANA_ADMIN_SENHA=%S3%
  echo CONFIG_SENHA=%S4%
  echo EDITOR_SENHA=%S5%
  echo PASTA_SIL=./dados
  echo PASTA_SIL_LEITURA=%PASTA_SIL_LEITURA%
  echo PORTA_PAINEIS=3000
  echo PORTA_CONFIG=1880
  echo PORTA_DEMO=8080
  echo URL_PAINEIS=http://%HOST%:3000
  echo URL_CONFIG=http://%HOST%:1880
  echo URL_DIAGNOSTICO=http://%HOST%:1990
  echo SIL_BANCO_SENHA=
  echo SIL_BANCO_TLS=sim
  echo SIL_BANCO_CONFIAR_CERTIFICADO=nao
  echo OPC_SENHA=
)
if not exist dados\entrada mkdir dados\entrada
if not exist dados\processados mkdir dados\processados
if not exist dados\erros mkdir dados\erros
if not exist dados\config mkdir dados\config

echo Subindo os servicos. A primeira vez baixa as imagens e pode levar de 5 a 15 minutos...
docker compose up -d --build
if errorlevel 1 (echo Nao foi possivel subir os servicos. Veja a mensagem acima. & goto :fim_erro)

echo Conferindo se os servicos respondem...
set /a TENTATIVAS=0
:espera_coleta
curl.exe -fsS -o nul http://127.0.0.1:1880/api/status >nul 2>nul && goto :espera_paineis
set /a TENTATIVAS+=1
if %TENTATIVAS% GEQ 90 (echo A coleta nao respondeu a tempo. Rode "docker compose logs" e mande a saida para a TI. & goto :fim_erro)
timeout /t 2 /nobreak >nul
goto :espera_coleta
:espera_paineis
set /a TENTATIVAS=0
:loop_paineis
curl.exe -fsS -o nul http://127.0.0.1:3000/api/health >nul 2>nul && goto :config
set /a TENTATIVAS+=1
if %TENTATIVAS% GEQ 90 (echo Os paineis nao responderam a tempo. Rode "docker compose logs" e mande a saida para a TI. & goto :fim_erro)
timeout /t 2 /nobreak >nul
goto :loop_paineis

:config
rem Coleta: le a pasta do SIL (mesma configuracao que o assistente grava)
for /f "tokens=2 delims==" %%K in ('findstr /b "CONFIG_SENHA=" .env') do set "SENHA_CONFIG=%%K"
curl.exe -fsS -X POST http://127.0.0.1:1880/api/config -H "content-type: application/json" -H "x-senha: %SENHA_CONFIG%" -d "{\"pasta_vigiar\":\"sim\",\"pasta_intervalo_s\":\"60\",\"metodo\":\"pasta_xlsx\"}" >nul 2>nul
if errorlevel 1 (echo Nao consegui gravar a configuracao da coleta. & goto :fim_erro)

echo.
echo Pronto. O Controle de HH esta instalado e no ar.
echo.
echo Abra no navegador:
echo   Painel de demonstracao ^(dados ficticios^): http://%HOST%:8080
echo   Paineis de HH, MTBF, MTTR e perdas:       http://%HOST%:3000
echo   Configuracao da coleta:                   http://%HOST%:1880
echo.
echo As senhas ficaram no arquivo .env desta pasta. Guarde em local seguro e nao envie o arquivo.
pause
exit /b 0

:fim_erro
echo.
pause
exit /b 1
