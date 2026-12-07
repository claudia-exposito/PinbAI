# PinbAI 🤖🎯

Bot que juega y **aprende** a jugar a *3D Pinball Space Cadet* en
[online-pinball.com](https://online-pinball.com/play/space-cadet-pinball/), directamente en el navegador y sin instalar nada.

- **Ve la bola**: lee los píxeles del juego en cada fotograma y calcula su posición y velocidad.
- **Golpea a tiempo**: predice cuándo llegará al flipper y dispara con el anticipo aprendido.
- **Atrapa y apunta**: para la bola con el flipper levantado y la suelta con un retraso que decide el ángulo del tiro.
- **Sigue las misiones**: lee de la memoria del juego el mensaje de la misión activa («Launches Left», «Re-Entries Left»…) y prioriza el tiro que la hace avanzar.
- **Aprende**: cada decisión es un *bandido multibrazo* (UCB1) recompensado con los puntos ganados, la zona alcanzada y las bolas perdidas.
- **Encadena partidas**: al terminar, pulsa «Ok» en la ventana de récords (la puntuación queda guardada en el juego) y empieza otra.
- **Bot ON/OFF**: desactívalo para jugar tú; esas partidas no cuentan en estadísticas ni aprendizaje.
- **Estilo de juego**: 🛡️ Supervivencia, ⚖️ Equilibrado o ⚡ Eficiencia (más puntos por tiro).
- **Panel con 4 pestañas** debajo del juego: partida, puntuaciones, datos técnicos del bot y ayuda.
- **Exportar / importar** lo aprendido en un `.json` (combinar o reemplazar) para llevarlo a otro PC.
- **Velocidad 1× / 1,5× / 2×** para entrenar más rápido (2× es el máximo útil).

¿Aprende de verdad? ¿Puede no perder nunca? → [REPORTE.md](REPORTE.md).

## Cómo ejecutarlo

Navegador de escritorio (Chrome, Edge, Opera / Opera GX, Brave, Firefox). Tres formas, por orden de preferencia:

| Método | Instalar algo | Cada vez que abres el juego | Estado |
|---|---|---|---|
| **A. Marcador (recomendado)** | No | Un clic en el marcador | ✅ Probado |
| **B. Consola del navegador** | No | Pegar el script en la consola | ✅ Probado |
| **C. Tampermonkey** | Una extensión | Nada (automático) | ⚠️ Sin probar, no funcional por ahora |

### A. Marcador de un clic (recomendado)

1. Crea un marcador nuevo en tu navegador (`Ctrl+D`, y luego *Editar* / *Más…*), llámalo **PinbAI** y, como URL, pega:
   ```
   javascript:(()=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/claudia-exposito/PinbAI@main/pinbai-consola.js';document.body.appendChild(s);})()
   ```
2. Abre https://online-pinball.com/play/space-cadet-pinball/
3. Pulsa el marcador **PinbAI**. El juego se recarga dentro de la página, el panel aparece debajo y el bot empieza a jugar.

El marcador descarga [`pinbai-consola.js`](pinbai-consola.js) desde este repositorio a través de
[jsDelivr](https://www.jsdelivr.com/). jsDelivr guarda en caché la rama `main` durante unas horas, así que una versión
recién publicada puede tardar en llegar.

### B. Pegar en la consola

1. Abre https://online-pinball.com/play/space-cadet-pinball/
2. Pulsa **F12** (o `Ctrl+Mayús+J` en Chrome/Edge/Opera, `Ctrl+Mayús+K` en Firefox) y ve a la pestaña **Consola**.
3. Abre [`pinbai-consola.js`](pinbai-consola.js), pulsa **Raw**, selecciona todo (`Ctrl+A`), copia (`Ctrl+C`),
   pégalo en la consola y pulsa **Enter**.
   - La primera vez el navegador avisa de pegar código: escribe `allow pasting` (o `permitir pegar`), pulsa Enter
     y vuelve a pegar.

### Qué verás en la consola (métodos A y B)

- **«PinbAI: ¡listo! El bot está jugando…»** en verde: todo correcto.
- Un mensaje **en rojo que empieza por «PinbAI»**: recarga la página y vuelve a lanzarlo.
- Los demás avisos (`Permissions-Policy`, `emscripten_set_main_loop_timing`, `requestAnimationFrame`,
  `ScriptProcessorNode`) son de la propia web y del juego: salen también sin PinbAI y no afectan.

Al recargar la página hay que volver a lanzar PinbAI. Lo aprendido **no** se pierde: se guarda en el navegador.

Si la ventana del navegador es muy estrecha, la web oculta el juego y muestra «Best on Desktop — **Try Anyway**».
Pulsa *Try Anyway* (o ensancha la ventana): mientras el juego está oculto el bot no puede verlo.

### C. Tampermonkey (sin probar, no funcional por ahora)

[`pinbai.user.js`](pinbai.user.js) es el mismo bot como script de usuario. La idea es que
[Tampermonkey](https://www.tampermonkey.net/) lo cargue automáticamente al abrir el juego, pero **este método no está
probado y por ahora no funciona de forma fiable**. Usa A o B.

No combines varios métodos en la misma página. Lo aprendido se comparte entre ellos en el mismo navegador, porque
se guarda en el almacenamiento de online-pinball.com. Para llevarlo a otro PC usa **Exportar / Importar**.

## Pestañas del panel

| Pestaña | Contenido |
|---|---|
| **🎮 Partida** | Puntos, bola, velocidad, rango, mensaje del juego, objetivo prioritario, top 3 y estilo de juego |
| **🏆 Puntuaciones** | Gráfica con media móvil, partidas, media, mediana, récord, pts/min, tendencia, tiempo jugado, top 10 y últimas partidas |
| **🧠 Bot** | Tiros izquierda/derecha, bolas atrapadas, experiencias y exploración, zonas alcanzadas, precisión por objetivo, eventos del juego, ajustes aprendidos, reinicios, exportar/importar |
| **❓ Ayuda** | Glosario del panel, de las zonas, de los eventos y del aprendizaje; créditos |

El interruptor **Bot ON/OFF** está siempre arriba a la derecha del panel.

## Llevar el aprendizaje a otro PC

En **🧠 Bot → Exportar** se descarga `pinbai-NNNN-aprendizaje-AAAA-MM-DD.json` (NNNN = partidas jugadas). En el otro navegador:
- **Importar y combinar** suma esa experiencia a la que ya tenga (entrenar en varios PC a la vez).
- **Importar y reemplazar** sustituye todo por el contenido del archivo.

Lo que cambia cómo juega el bot está en `bs` (una serie de tablas por estilo de juego). El resto del archivo son
estadísticas del panel. Los archivos de la v5.4 o anteriores se pueden importar: su aprendizaje pasa al estilo
Equilibrado y se limita a 50 pruebas por opción para que las partidas nuevas lo corrijan rápido.

## Archivos

| Archivo | Para qué sirve |
|---|---|
| [`pinbai-consola.js`](pinbai-consola.js) | Versión para el marcador y la consola: el bot más un cargador que lo mete en el juego antes de que arranque. Se genera a partir de `pinbai.user.js`. |
| [`pinbai.user.js`](pinbai.user.js) | Código fuente del bot (formato de script de usuario). |
| [`REPORTE.md`](REPORTE.md) | Qué aprende el modelo, sus límites y la velocidad máxima. |

## Cómo funciona

- **Cargador**: descarga la página del juego, inserta el bot al principio y la carga en el marco de la web; así el
  bot siempre se ejecuta antes que el juego y puede capturar su instancia WebAssembly.
- **Memoria del juego**: de ahí lee la puntuación, el número de bola, la cola de mensajes (misiones y eventos) y la
  ventana «High Scores» de ImGui (posición, tamaño y si está abierta), para pulsar «Ok» en el sitio real.
- **Visión**: el juego conserva su proporción (600×416) y se centra en el lienzo con barras negras; el bot calcula ese
  rectángulo y trabaja en un espacio de referencia de 900×605, sea cual sea el tamaño de la ventana.
- **Aprendizaje**: bandidos UCB1 por decisión (anticipo, retraso al apuntar, cuándo atrapar, fuerza del lanzador),
  separados por objetivo de misión y por estilo de juego. Cada opción guarda como máximo 200 pruebas, así que lo
  antiguo pesa cada vez menos y el bot sigue adaptándose. El anticipo se mide en milisegundos y se corrige solo
  según los fps de cada PC. Se guarda en el `localStorage` del navegador.

## Limitaciones

- Las posiciones de memoria corresponden a la versión del juego publicada en online-pinball.com;
  si la web la actualiza, la lectura de puntuación y misiones puede dejar de funcionar.
- La física del juego avanza como máximo ~30 ms por fotograma, así que 2× es la velocidad útil máxima.
- Solo navegadores de escritorio: en el móvil no hay consola ni marcadores con código.

## Créditos

Creado por **claudia-exposito** con **Claude** (Anthropic).
*3D Pinball «Space Cadet»* © Cinematronics / Maxis / Microsoft. Versión web servida por online-pinball.com.
Proyecto educativo sin afiliación con ninguno de ellos.

☕ ¿Te gusta PinbAI? Puedes apoyar su desarrollo en [PayPal](https://www.paypal.com/paypalme/ClaudiaExpositoCorp).
