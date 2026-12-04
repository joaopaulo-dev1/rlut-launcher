@echo off
setlocal
cd /d "%~dp0"
echo ==============================================================
echo   RLUT LAUNCHER - PIPELINE LOCAL (TESTES + DIST + BUILD)
echo ==============================================================
echo.
node scripts/ci-local.js --build --package --deploy
set EXITCODE=%ERRORLEVEL%
echo.
if %EXITCODE% EQU 0 (
  echo [OK] Pipeline 100%% VERDE!
  echo      - dist\app.asar + dist\app.asar.sha256 + dist\build-manifest.json
  echo      - dist\build\RLUT Launcher.exe (build completo pronto!)
  echo      - runtime e app instalado sincronizados!
) else (
  echo [ERRO] Pipeline falhou! O build NAO foi liberado. Veja o erro acima.
)
echo.
pause
exit /b %EXITCODE%
