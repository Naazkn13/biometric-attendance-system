@echo off
REM ========================================
REM   AttendPay - Remove Auto-Start
REM   Run as Administrator to disable
REM ========================================

net session >nul 2>&1
if %errorLevel% neq 0 (
    echo ERROR: This script must be run as Administrator!
    echo Right-click this file and select "Run as administrator"
    pause
    exit /b 1
)

schtasks /delete /tn "AttendPay-AutoStart" /f >nul 2>&1
schtasks /delete /tn "AttendPay-DeviceAgent" /f >nul 2>&1
schtasks /delete /tn "AttendPay-AndheriRelay" /f >nul 2>&1

taskkill /im pythonw.exe /f >nul 2>&1

echo Auto-start scheduled tasks have been removed.
echo Background agents have been stopped.
echo AttendPay will no longer run automatically on boot.

pause
