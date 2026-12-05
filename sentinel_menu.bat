@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
title CarbonChain Sentinel Backend Control Panel

set "SCRIPT_DIR=%~dp0"
set "ENV_FILE=%SCRIPT_DIR%.sentinel.env"

if not exist "%ENV_FILE%" (
    echo.
    echo [!] Khong tim thay file cau hinh local: %ENV_FILE%
    echo     File nay nam trong .gitignore de khong bao gio lo token SSH len GitHub.
    echo.
    set /p "INPUT_HOST=Nhap SSH Host (vd: ibssh_xxx@ssh.instabox.sh): "
    set /p "INPUT_PORT=Nhap SSH Port [2222]: "
    if "!INPUT_PORT!"=="" set "INPUT_PORT=2222"
    (
        echo SENTINEL_SSH_HOST=!INPUT_HOST!
        echo SENTINEL_SSH_PORT=!INPUT_PORT!
        echo SENTINEL_PUBLIC_URL=https://8000-agrbg2me6behypqf2c7rohbvee.instabox.tech
        echo SENTINEL_REPO_DIR=/data/home/decentralized-carbon-trading
    ) > "%ENV_FILE%"
    echo [OK] Da luu cau hinh vao .sentinel.env
    timeout /t 2 >nul
)

for /f "usebackq tokens=1,* delims==" %%A in ("%ENV_FILE%") do (
    set "KEY=%%A"
    if not "!KEY!"=="" if not "!KEY:~0,1!"=="#" (
        set "%%A=%%B"
    )
)

if "%SENTINEL_SSH_PORT%"=="" set "SENTINEL_SSH_PORT=2222"
if "%SENTINEL_REPO_DIR%"=="" set "SENTINEL_REPO_DIR=/data/home/decentralized-carbon-trading"

set "SSH_OPTS=-o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -p %SENTINEL_SSH_PORT%"
set "SSH_INTERACTIVE=-o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -p %SENTINEL_SSH_PORT%"

:: Ho tro goi nhanh tu command line: sentinel_menu.bat status|start|restart|stop|update
if /i "%~1"=="status"  goto :CLI_STATUS
if /i "%~1"=="start"   goto :CLI_START
if /i "%~1"=="restart" goto :CLI_RESTART
if /i "%~1"=="stop"    goto :CLI_STOP
if /i "%~1"=="update"  goto :CLI_UPDATE

:MENU
cls
echo ============================================================================
echo          CARBONCHAIN - BANG DIEU KHIEN BACKEND (INSTABOX SENTINEL)
echo ============================================================================
echo   May chu  : %SENTINEL_SSH_HOST%:%SENTINEL_SSH_PORT%
echo   Endpoint : %SENTINEL_PUBLIC_URL%
echo ============================================================================
echo.
echo   [1] Xem trang thai dich vu + Health Check (API / Oracle / SQLite)
echo   [2] KHOI DONG (Start) Backend (Engine + Bot neu da nap khoa)
echo   [3] KHOI DONG LAI (Restart) Backend (Engine + Bot neu da nap khoa)
echo   [4] TAT (Stop) toan bo Backend (Engine + Settlement Bot)
echo   [5] Dieu khien rieng tung dich vu (Engine / Settlement Bot)
echo   [6] Cap nhat code moi nhat (git pull origin main + pip install + Restart)
echo   [7] Xem Log truc tiep Matching Engine (Ctrl+C de quay lai menu)
echo   [8] Xem Log truc tiep Settlement Bot (Ctrl+C de quay lai menu)
echo   [9] Nap / Doi SETTLEMENT_OPERATOR_PRIVATE_KEY tren server va bat Bot
echo   [10] Chay khop phien thu cong ngay (token #101)
echo   [11] Mo terminal SSH truc tiep vao sentinel
echo   [0] Thoat
echo.
echo ============================================================================
set "CHOICE="
set /p "CHOICE=Nhap lua chon cua ban [0-11]: "

if "%CHOICE%"=="1"  goto :DO_STATUS
if "%CHOICE%"=="2"  goto :DO_START
if "%CHOICE%"=="3"  goto :DO_RESTART
if "%CHOICE%"=="4"  goto :DO_STOP
if "%CHOICE%"=="5"  goto :SUBMENU_SINGLE
if "%CHOICE%"=="6"  goto :DO_UPDATE
if "%CHOICE%"=="7"  goto :DO_LOG_ENGINE
if "%CHOICE%"=="8"  goto :DO_LOG_BOT
if "%CHOICE%"=="9"  goto :DO_SET_KEY
if "%CHOICE%"=="10" goto :DO_RUN_SESSION
if "%CHOICE%"=="11" goto :DO_SSH_SHELL
if "%CHOICE%"=="0"  goto :END

echo.
echo [!] Lua chon khong hop le. Vui long chon tu 0 den 11.
timeout /t 2 >nul
goto :MENU

:: ----------------------------------------------------------------------------
:DO_STATUS
call :RUN_STATUS
pause
goto :MENU

:CLI_STATUS
call :RUN_STATUS
exit /b %ERRORLEVEL%

:RUN_STATUS
echo.
echo [*] Dang kiem tra trang thai tren instabox-sentinel...
echo ----------------------------------------------------------------------------
ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "echo 'Commit hien tai:' && cd %SENTINEL_REPO_DIR% && git log -n 1 --oneline && echo '' && echo -n 'carbonchain-engine     : ' && (systemctl is-active carbonchain-engine || true) && echo -n 'carbonchain-settlement : ' && (systemctl is-active carbonchain-settlement || true) && echo -n 'Operator key da nap    : ' && (grep -qE '^SETTLEMENT_OPERATOR_PRIVATE_KEY=0x[0-9a-fA-F]{64}' /etc/carbonchain/secrets.env 2>/dev/null && echo 'CO (san sang)' || echo 'CHUA NAP (chon muc [9])') && echo '' && echo '--- /api/v1/sessions/current?token_id=101 ---' && (curl -sS --max-time 5 'http://127.0.0.1:8000/api/v1/sessions/current?token_id=101' || echo 'KHONG KET NOI DUOC ENGINE') && echo '' && echo '--- /api/v1/oracle/corridor/101 ---' && (curl -sS --max-time 5 'http://127.0.0.1:8000/api/v1/oracle/corridor/101' || echo 'KHONG KET NOI DUOC ENGINE') && echo '' && echo '--- SQLite WAL ---' && (ls -lh /var/lib/carbonchain/ 2>/dev/null || echo 'Chua co DB')"
echo ----------------------------------------------------------------------------
exit /b %ERRORLEVEL%

:: ----------------------------------------------------------------------------
:DO_START
call :RUN_START
pause
goto :MENU

:CLI_START
call :RUN_START
exit /b %ERRORLEVEL%

:RUN_START
echo.
echo [*] Dang KHOI DONG Backend tren instabox-sentinel...
ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "sudo systemctl start carbonchain-engine && if grep -qE '^SETTLEMENT_OPERATOR_PRIVATE_KEY=0x[0-9a-fA-F]{64}' /etc/carbonchain/secrets.env 2>/dev/null; then sudo systemctl start carbonchain-settlement && echo '[OK] Da bat Engine + Settlement Bot'; else echo '[OK] Da bat Engine (Bot chua bat vi chua nap SETTLEMENT_OPERATOR_PRIVATE_KEY)'; fi && sleep 1 && echo -n 'Engine     : ' && (systemctl is-active carbonchain-engine || true) && echo -n 'Settlement : ' && (systemctl is-active carbonchain-settlement || true)"
exit /b %ERRORLEVEL%

:: ----------------------------------------------------------------------------
:DO_RESTART
call :RUN_RESTART
pause
goto :MENU

:CLI_RESTART
call :RUN_RESTART
exit /b %ERRORLEVEL%

:RUN_RESTART
echo.
echo [*] Dang KHOI DONG LAI Backend tren instabox-sentinel...
ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "sudo systemctl daemon-reload && sudo systemctl restart carbonchain-engine && if grep -qE '^SETTLEMENT_OPERATOR_PRIVATE_KEY=0x[0-9a-fA-F]{64}' /etc/carbonchain/secrets.env 2>/dev/null; then sudo systemctl restart carbonchain-settlement && echo '[OK] Da restart Engine + Settlement Bot'; else echo '[OK] Da restart Engine (Bot chua bat vi chua nap SETTLEMENT_OPERATOR_PRIVATE_KEY)'; fi && sleep 2 && echo -n 'Engine     : ' && (systemctl is-active carbonchain-engine || true) && echo -n 'Settlement : ' && (systemctl is-active carbonchain-settlement || true)"
exit /b %ERRORLEVEL%

:: ----------------------------------------------------------------------------
:DO_STOP
call :RUN_STOP
pause
goto :MENU

:CLI_STOP
call :RUN_STOP
exit /b %ERRORLEVEL%

:RUN_STOP
echo.
echo [*] Dang TAT toan bo Backend (Engine + Settlement Bot)...
ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "sudo systemctl stop carbonchain-settlement 2>/dev/null || true; sudo systemctl stop carbonchain-engine && echo '[OK] Da tat toan bo Backend' && echo -n 'Engine     : ' && (systemctl is-active carbonchain-engine || true) && echo -n 'Settlement : ' && (systemctl is-active carbonchain-settlement || true)"
exit /b %ERRORLEVEL%

:: ----------------------------------------------------------------------------
:SUBMENU_SINGLE
cls
echo ============================================================================
echo                DIEU KHIEN RIENG LE TUNG DICH VU (SENTINEL)
echo ============================================================================
echo   [1] Start   carbonchain-engine
echo   [2] Restart carbonchain-engine
echo   [3] Stop    carbonchain-engine
echo   --------------------------------------------------------------------------
echo   [4] Start   carbonchain-settlement (--watch)
echo   [5] Restart carbonchain-settlement (--watch)
echo   [6] Stop    carbonchain-settlement (--watch)
echo   --------------------------------------------------------------------------
echo   [0] Quay lai menu chinh
echo ============================================================================
set "SUB="
set /p "SUB=Chon [0-6]: "

if "%SUB%"=="1" ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "sudo systemctl start carbonchain-engine && systemctl status carbonchain-engine --no-pager | head -n 12" & pause & goto :SUBMENU_SINGLE
if "%SUB%"=="2" ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "sudo systemctl restart carbonchain-engine && systemctl status carbonchain-engine --no-pager | head -n 12" & pause & goto :SUBMENU_SINGLE
if "%SUB%"=="3" ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "sudo systemctl stop carbonchain-engine && (systemctl is-active carbonchain-engine || true)" & pause & goto :SUBMENU_SINGLE
if "%SUB%"=="4" ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "sudo systemctl enable --now carbonchain-settlement && systemctl status carbonchain-settlement --no-pager | head -n 12" & pause & goto :SUBMENU_SINGLE
if "%SUB%"=="5" ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "sudo systemctl restart carbonchain-settlement && systemctl status carbonchain-settlement --no-pager | head -n 12" & pause & goto :SUBMENU_SINGLE
if "%SUB%"=="6" ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "sudo systemctl stop carbonchain-settlement && (systemctl is-active carbonchain-settlement || true)" & pause & goto :SUBMENU_SINGLE
if "%SUB%"=="0" goto :MENU
goto :SUBMENU_SINGLE

:: ----------------------------------------------------------------------------
:DO_UPDATE
call :RUN_UPDATE
pause
goto :MENU

:CLI_UPDATE
call :RUN_UPDATE
exit /b %ERRORLEVEL%

:RUN_UPDATE
echo.
echo [*] Dang cap nhat code moi nhat tu origin/main va cai dependencies...
ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "set -e; cd %SENTINEL_REPO_DIR% && git pull origin main && .venv/bin/pip install -q -r system_agents/matching_engine/requirements.txt && sudo systemctl daemon-reload && sudo systemctl restart carbonchain-engine && if grep -qE '^SETTLEMENT_OPERATOR_PRIVATE_KEY=0x[0-9a-fA-F]{64}' /etc/carbonchain/secrets.env 2>/dev/null; then sudo systemctl restart carbonchain-settlement; fi && sleep 2 && git log -n 1 --oneline && echo -n 'Engine     : ' && (systemctl is-active carbonchain-engine || true) && echo -n 'Settlement : ' && (systemctl is-active carbonchain-settlement || true)"
exit /b %ERRORLEVEL%

:: ----------------------------------------------------------------------------
:DO_LOG_ENGINE
echo.
echo [*] Dang xem log truc tiep carbonchain-engine (bam Ctrl+C de dung)...
ssh %SSH_INTERACTIVE% -t %SENTINEL_SSH_HOST% "sudo journalctl -u carbonchain-engine -n 40 -f"
goto :MENU

:: ----------------------------------------------------------------------------
:DO_LOG_BOT
echo.
echo [*] Dang xem log truc tiep carbonchain-settlement (bam Ctrl+C de dung)...
ssh %SSH_INTERACTIVE% -t %SENTINEL_SSH_HOST% "sudo journalctl -u carbonchain-settlement -n 40 -f"
goto :MENU

:: ----------------------------------------------------------------------------
:DO_SET_KEY
echo.
echo ============================================================================
echo   NAP SETTLEMENT_OPERATOR_PRIVATE_KEY LEN /etc/carbonchain/secrets.env
echo ============================================================================
echo   * Khoa chi duoc gui truc tiep qua SSH vao file chmod 600 tren server.
echo   * KHONG luu khoa xuong may local hay Git.
echo   * Nhan Enter de trong de huy.
echo.
powershell -NoProfile -Command "$s = Read-Host 'Dan SETTLEMENT_OPERATOR_PRIVATE_KEY (0x + 64 hex, an khi nhap)' -AsSecureString; $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try { $p = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }; if ([string]::IsNullOrWhiteSpace($p)) { Write-Host '[Da huy]'; exit 1 }; if ($p -notmatch '^0x[0-9a-fA-F]{64}$') { Write-Host '[LOI] Khoa phai co dang 0x + 64 ky tu hex.' -ForegroundColor Red; exit 2 }; $cmd = 'set -e; read -r KEY; TMP=$(mktemp); grep -vE ''^(# *)?SETTLEMENT_OPERATOR_PRIVATE_KEY='' /etc/carbonchain/secrets.env > \"$TMP\" || true; printf ''SETTLEMENT_OPERATOR_PRIVATE_KEY=%s\n'' \"$KEY\" >> \"$TMP\"; mv \"$TMP\" /etc/carbonchain/secrets.env; chmod 600 /etc/carbonchain/secrets.env; sudo systemctl enable --now carbonchain-settlement; sudo systemctl restart carbonchain-settlement; sleep 2; echo -n ''carbonchain-settlement: ''; systemctl is-active carbonchain-settlement; sudo journalctl -u carbonchain-settlement -n 8 --no-pager'; $p | ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -p %SENTINEL_SSH_PORT% %SENTINEL_SSH_HOST% $cmd"
echo.
pause
goto :MENU

:: ----------------------------------------------------------------------------
:DO_RUN_SESSION
echo.
set "TOKEN_ID=101"
set /p "TOKEN_ID=Nhap Token ID can khop phien [101]: "
if "%TOKEN_ID%"=="" set "TOKEN_ID=101"
echo [*] Dang kich hoat POST /api/v1/sessions/run cho token #%TOKEN_ID%...
ssh %SSH_OPTS% %SENTINEL_SSH_HOST% "set -a && source /etc/carbonchain/secrets.env && set +a && curl -sS -X POST 'http://127.0.0.1:8000/api/v1/sessions/run' -H 'Content-Type: application/json' -H \"X-API-Key: $MATCHING_API_KEY\" -d '{\"tokenId\":%TOKEN_ID%}' && echo ''"
echo.
pause
goto :MENU

:: ----------------------------------------------------------------------------
:DO_SSH_SHELL
echo.
echo [*] Dang mo SSH shell vao %SENTINEL_SSH_HOST%... (go 'exit' de quay lai menu)
ssh %SSH_INTERACTIVE% -t %SENTINEL_SSH_HOST%
goto :MENU

:: ----------------------------------------------------------------------------
:END
echo.
echo Tam biet!
exit /b 0
