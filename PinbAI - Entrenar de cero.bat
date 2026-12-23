@echo off
rem PinbAI: empezar un entrenamiento DESDE CERO (varias ventanas en simulacion rapida).
rem Cierra el navegador de PinbAI y mueve el aprendizaje actual a PinbAI\copias (no se borra nada).
rem Cambia el 4 por otro numero de ventanas si quieres.
choice /C SN /M "Empezar el entrenamiento de cero? El aprendizaje actual se guarda en PinbAI\copias"
if errorlevel 2 exit /b
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0PinbAI\PinbAI.ps1" -Ventanas 1 -Rapido -Reiniciar