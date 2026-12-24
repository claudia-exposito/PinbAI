@echo off
rem PinbAI: conecta este PC con la web (Suite Adanoter) para ver el panel en vivo. Pide la direccion y la clave.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0PinbAI\PinbAI.ps1" -Conectar
