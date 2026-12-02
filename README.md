# PinbAI 🤖🎯

Bot que juega y **aprende** a jugar a *3D Pinball Space Cadet* en
[online-pinball.com](https://online-pinball.com/play/space-cadet-pinball/), directamente en el navegador.

- **Ve la bola**: lee los píxeles del juego en cada fotograma y calcula su posición y velocidad.
- **Golpea a tiempo**: predice cuándo llegará al flipper y dispara con el anticipo aprendido.
- **Atrapa y apunta**: para la bola con el flipper levantado y la suelta con un retraso que decide el ángulo del tiro.
- **Sigue las misiones**: lee de la memoria del juego el mensaje de la misión activa («Launches Left», «Re-Entries Left»…) y prioriza el tiro que la hace avanzar.
- **Aprende**: cada decisión es un *bandido multibrazo* (UCB1) recompensado con los puntos ganados, la zona alcanzada y las bolas perdidas.
- **Encadena partidas**: localiza la ventana de récords leyendo su estructura de ImGui en la memoria del juego (posición y tamaño reales, sea cual sea la resolución), pulsa «Ok» para que la puntuación quede guardada, empieza otra y comprueba que el marcador vuelve a 0.
- **Bot ON/OFF**: desactívalo para jugar tú; esas partidas no cuentan en estadísticas ni aprendizaje.
- **Estilo de juego**: 🛡️ Supervivencia, ⚖️ Equilibrado o ⚡ Eficiencia (más puntos por tiro).
- **Panel con 4 pestañas** debajo del juego: partida, puntuaciones, datos técnicos del bot y ayuda.
- **Exportar / importar** lo aprendido en un `.json` (combinar o reemplazar) para llevarlo a otro PC.
- **Velocidad 1× / 1,5× / 2×** para entrenar más rápido (2× es el máximo útil; ver [REPORTE.md](REPORTE.md)).

¿Aprende de verdad? ¿Puede no perder nunca? → [REPORTE.md](REPORTE.md).

## Cómo ejecutarlo

Funciona en cualquier PC con un navegador de escritorio (Chrome, Edge, Firefox, Brave u Opera). Hay tres formas:

| | Sin instalar nada | Arranca solo al abrir el juego | Necesita |
|---|---|---|---|
| **A. Consola del navegador** | ✅ | ❌ (pegarlo cada vez) | Nada |
| **B. Marcador (bookmarklet)** | ✅ | ❌ (un clic cada vez) | Repositorio público |
| **C. Tampermonkey** | ❌ (una extensión) | ✅ | La extensión |

### A. Sin instalar nada: pegar en la consola

1. Abre https://online-pinball.com/play/space-cadet-pinball/
2. Pulsa **F12** (o `Ctrl+Mayús+J` en Chrome/Edge, `Ctrl+Mayús+K` en Firefox) y ve a la pestaña **Consola**.
3. Abre [`pinbai-consola.js`](pinbai-consola.js), pulsa **Raw**, selecciona todo (`Ctrl+A`), copia (`Ctrl+C`),
   pégalo en la consola y pulsa **Enter**.
   - La primera vez Chrome/Edge avisan de pegar código: escribe `allow pasting` (o `permitir pegar`), pulsa Enter
     y vuelve a pegar. Firefox pide escribir `allow pasting` / `permitir pegar` igual.
4. El juego se recarga dentro de la página, el panel aparece debajo y el bot empieza a jugar.
   En la consola verás **«PinbAI: ¡listo! El bot está jugando…»** en verde. Si sale un mensaje en rojo de PinbAI,
   recarga la página y vuelve a pegarlo.

Los avisos de la consola que no empiezan por «PinbAI» (`Permissions-Policy`, `emscripten_set_main_loop_timing`,
`requestAnimationFrame`, `ScriptProcessorNode`) son de la propia web y del juego, salen también sin PinbAI y no
afectan.

Si recargas la página hay que repetir el paso 3. Lo aprendido **no** se pierde: se guarda en el navegador.

### B. Sin instalar nada: marcador de un clic

> Requiere que el repositorio sea **público** (el script se descarga de jsDelivr, que sirve los ficheros de GitHub).

1. Crea un marcador nuevo (`Ctrl+D` → *Más…* / *Editar*), llámalo **PinbAI** y en la URL pega:
   ```
   javascript:(()=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/claudia-exposito/PinbAI@main/pinbai-consola.js';document.body.appendChild(s);})()
   ```
2. Abre https://online-pinball.com/play/space-cadet-pinball/ y pulsa el marcador.

jsDelivr guarda en caché la rama `main` unas horas: tras publicar una versión nueva puede tardar en llegar.

### C. Con Tampermonkey: automático

1. Instala la extensión **[Tampermonkey](https://www.tampermonkey.net/)**.
   En Chrome/Edge activa el *Modo de desarrollador* en la página de extensiones.
2. Abre [`pinbai.user.js`](pinbai.user.js) → **Raw**; Tampermonkey ofrecerá instalarlo
   (o crea un script nuevo en Tampermonkey y pega el contenido).
3. Abre https://online-pinball.com/play/space-cadet-pinball/ — el bot arranca solo cada vez.

No uses dos métodos a la vez en la misma página. Lo aprendido se comparte entre los tres métodos en el mismo
navegador, porque se guarda en el almacenamiento de online-pinball.com. Para llevarlo a otro PC usa **Exportar/Importar**.

## Pestañas del panel

| Pestaña | Contenido |
|---|---|
| **🎮 Partida** | Puntos, bola, velocidad, rango, mensaje del juego, objetivo prioritario, top 3 y estilo de juego |
| **🏆 Puntuaciones** | Gráfica con media móvil, partidas, media, mediana, récord, pts/min, tendencia, tiempo jugado, top 10 y últimas partidas |
| **🧠 Bot** | Tiros izquierda/derecha, bolas atrapadas, experiencias y exploración, zonas alcanzadas, precisión por objetivo, eventos del juego, ajustes aprendidos, reinicios, exportar/importar |
| **❓ Ayuda** | Glosario del panel, de las zonas, de los eventos y del aprendizaje; créditos |

El interruptor **Bot ON/OFF** está siempre arriba a la derecha.

## Llevar el aprendizaje a otro PC

En **🧠 Bot → Exportar** se descarga `pinbai-NNNN-aprendizaje-AAAA-MM-DD.json` (NNNN = partidas jugadas). En el otro navegador:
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
- Solo navegadores de escritorio: en el móvil no hay consola ni extensiones de scripts.

## Créditos

Creado por **claudia-exposito** con **Claude** (Anthropic).
*3D Pinball «Space Cadet»* © Cinematronics / Maxis / Microsoft. Versión web servida por online-pinball.com.
Proyecto educativo sin afiliación con ninguno de ellos.
