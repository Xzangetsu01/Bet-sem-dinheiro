@echo off
chcp 65001 >nul
title Teyvat Cassino
cd /d "%~dp0"
echo ==========================================
echo   Teyvat Cassino - iniciando...
echo ==========================================
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js nao foi encontrado neste computador.
  echo Baixe a versao LTS em https://nodejs.org , instale, FECHE esta janela e abra este arquivo de novo.
  echo.
  pause
  exit /b 1
)
if not exist node_modules (
  echo.
  echo Instalando pela primeira vez. Isso pode levar 1 ou 2 minutos...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo DEU ERRO na instalacao. Tire uma foto ou copie o texto acima e envie para o Claude.
    pause
    exit /b 1
  )
)
echo.
echo Abrindo o site em http://localhost:3000  (deixe esta janela aberta enquanto joga)
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000"
call npm start
echo.
echo O servidor parou. Se apareceu um erro acima, envie o texto para o Claude.
pause
