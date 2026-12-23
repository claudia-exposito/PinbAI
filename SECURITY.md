# Seguridad

PinbAI no tiene servidor ni recoge datos: todo se ejecuta en tu PC y lo aprendido se guarda en tu navegador y en la
carpeta `PinbAI\aprendizaje`. Aun así, el bot se ejecuta dentro de una web pública (online-pinball.com) y el lanzador
controla un navegador, así que antes de publicar la 5.9.34 se revisó esto:

## Revisión de la 5.9.34 (23 dic 2026)

| Punto revisado | Resultado |
|---|---|
| **Inyección de HTML/JS (XSS) desde datos importados** | **Corregido.** El panel construye sus tablas como HTML. Un `.json` manipulado (aprendizaje o estilos) con un nombre de paso como `<img onerror=…>` ejecutaba código en la página del juego al abrir el panel. Ahora todo lo que entra de fuera (almacenamiento del navegador, archivos importados, historial de partidas, base de datos del navegador) pasa por un filtro que quita `< > " ' \` &` de textos y claves, y los tres sitios afectados se escapan también. Probado con un archivo malicioso: no se ejecuta nada. |
| **Contaminación del prototipo** (`__proto__`, `constructor`) en archivos importados | **Corregido.** Esas claves se descartan al cargar o importar. Probado: `Object.prototype` queda intacto. |
| Datos que no son lo que deben (la X marcada con texto en vez de números) | **Corregido.** Se descartan. |
| `eval`, `new Function`, `document.write` con datos de fuera | No hay. El cargador solo reescribe la página del propio juego (mismo origen) para meter el bot antes que el juego. |
| Peticiones a otros sitios | Ninguna. El bot solo lee la página y los datos del juego de online-pinball.com. |
| Mensajes entre ventanas (`postMessage`) | Solo un `MessageChannel` interno para el bucle rápido; no escucha mensajes de otras páginas. |
| Rendimiento con muchos datos (bloqueo del navegador) | Mejorado: con 50.000 partidas el panel calcula en ~0 ms por refresco; la gráfica dibuja 1 millón de partidas en 17 ms. |
| Secretos o datos personales en el repositorio | Ninguno: sin claves, contraseñas, rutas personales ni datos de entrenamiento (`PinbAI/aprendizaje/` está en `.gitignore`). |

## El lanzador de Windows (`PinbAI.ps1`)

- Abre Chrome/Edge con un **perfil propio** (`%LOCALAPPDATA%\PinbAI\navegador`), separado de tu navegador normal, y con
  el **puerto de depuración 9333 solo en `127.0.0.1`**: desde internet no se puede llegar a él y las páginas web no
  pueden usarlo (no se activa `--remote-allow-origins`). Mientras está abierto, cualquier programa de tu PC podría
  controlar ese navegador: **no inicies sesión en cuentas** en las ventanas de PinbAI.
- Los `.bat` usan `-ExecutionPolicy Bypass` solo para ejecutar `PinbAI.ps1`; no cambian la configuración de Windows.
- Empezar de cero manda el aprendizaje a la **papelera de reciclaje** (se puede recuperar), nunca lo borra.
- Lo aprendido se escribe primero en un archivo temporal y luego se sustituye, para no dejar nunca un archivo a medias.

## Marcador (jsDelivr)

El marcador apunta a una **versión fija** (`@v5.9.34`), no a la rama `main`: lo que ejecutas no cambia aunque el
repositorio cambie. Para actualizar, cambia la versión del marcador por la nueva.

## Avisar de un problema

Abre un [issue](https://github.com/claudia-exposito/PinbAI/issues) (sin publicar detalles que permitan explotarlo:
basta con decir que es de seguridad y se te contestará).
