# PinbAI 🤖🎯

Bot que juega y **aprende** a jugar a *3D Pinball Space Cadet* en
[online-pinball.com](https://online-pinball.com/play/space-cadet-pinball/), directamente en el navegador.

- **Ve la bola**: lee los píxeles del juego en cada fotograma y calcula su posición y velocidad.
- **Golpea a tiempo**: predice cuándo llegará al flipper y dispara con el anticipo aprendido.
- **Atrapa y apunta**: para la bola con el flipper levantado y la suelta con un retraso que decide el ángulo del tiro.
- **Sigue las misiones**: lee de la memoria del juego el mensaje de la misión activa («Launches Left», «Re-Entries Left»…) y prioriza el tiro que la hace avanzar.
- **Aprende**: cada decisión es un *bandido multibrazo* (UCB1) recompensado con los puntos ganados, la zona alcanzada y las bolas perdidas.
- **Encadena partidas**: cierra la ventana de récords, empieza otra y comprueba que el marcador vuelve a 0.
- **Panel con 4 pestañas** debajo del juego: partida en vivo, estadísticas, marcador/entrenamiento y ayuda.
- **Exportar / importar** lo aprendido en un `.json` (combinar o reemplazar) para llevarlo a otro PC.
- **Velocidad 1× / 1,5× / 2×** para entrenar más rápido.

## Instalación

1. Instala la extensión **[Tampermonkey](https://www.tampermonkey.net/)** (Chrome, Edge, Firefox, Brave, Opera).
   En Chrome/Edge activa el *Modo de desarrollador* en la página de extensiones.
2. Abre [`pinbai.user.js`](pinbai.user.js) → botón **Raw**; Tampermonkey ofrecerá instalarlo.
   (O crea un script nuevo en Tampermonkey y pega el contenido.)
3. Abre https://online-pinball.com/play/space-cadet-pinball/

El panel aparece debajo del juego y el bot empieza a jugar solo.

## Pestañas del panel

| Pestaña | Contenido |
|---|---|
| **🎮 Partida** | Estado (jugando/en pausa), puntos, bola, velocidad, rango, mensaje del juego, objetivo prioritario y top 3 |
| **📊 Estadísticas** | Partidas, media, récord, tiempo jugado, tiros izquierda/derecha, zonas alcanzadas, precisión por objetivo, eventos del juego |
| **🏆 Marcador** | Gráfica de puntuaciones con media móvil, tendencia, experiencias, exploración, últimas partidas, ajustes aprendidos y exportar/importar |
| **❓ Ayuda** | Glosario de conceptos y créditos |

## Llevar el aprendizaje a otro PC

En **🏆 Marcador → Exportar** se descarga `pinbai-aprendizaje-AAAA-MM-DD.json`. En el otro navegador:
- **Importar y combinar** suma esa experiencia a la que ya tenga (entrenar en varios PC a la vez).
- **Importar y reemplazar** sustituye todo por el contenido del archivo.

## Cómo funciona

- Se ejecuta en `document-start` para capturar la instancia WebAssembly del juego y leer puntuación,
  número de bola y la cola de mensajes.
- La detección trabaja en un espacio de referencia de 900×605 escalado al tamaño real del lienzo.
- Lo aprendido se guarda en el `localStorage` del navegador: cada navegador entrena por su cuenta.

## Limitaciones

- Las posiciones de memoria corresponden a la versión del juego publicada en online-pinball.com;
  si la web la actualiza, la lectura de puntuación y misiones puede dejar de funcionar.
- La física del juego avanza como máximo ~30 ms por fotograma, así que 2× es la velocidad útil máxima.
- Solo escritorio (necesita una extensión de scripts).

## Créditos

Creado por **claudia-exposito** con **Claude** (Anthropic).
*3D Pinball «Space Cadet»* © Cinematronics / Maxis / Microsoft. Versión web servida por online-pinball.com.
Proyecto educativo sin afiliación con ninguno de ellos.
