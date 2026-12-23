@echo off
rem PinbAI: entrenamiento con varias partidas a la vez en simulacion rapida (aprenden juntas), sin sonido.
rem 11 ventanas: 9 jugando en cuadricula 3x3 y, a la derecha, 2 que tambien juegan y muestran el panel
rem (arriba: puntuacion por partida y misiones; abajo: Top 50). Con 3 o mas ventanas siempre van 2 al panel.
rem Cambia el 11 por otro numero si quieres; cada ventana usa ~75% de un procesador.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0PinbAI\PinbAI.ps1" -Ventanas 11 -Rapido
