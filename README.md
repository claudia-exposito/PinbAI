# PinbAI 🤖🎯

Bot que juega y **aprende** a jugar a *3D Pinball Space Cadet* en
[online-pinball.com](https://online-pinball.com/play/space-cadet-pinball/). Versión **5.9.34**.

En Windows se lanza con un doble clic y entrena con varias ventanas a la vez, en **simulación rápida** (el juego avanza
sin dibujar casi ningún fotograma). Lo que aprende una ventana lo aprenden todas. También puede cargarse en cualquier
navegador de escritorio sin instalar nada (marcador o consola).

- **Lee el juego por dentro**: puntos, bola, mensajes de misión y posición exacta de la bola, desde la memoria del juego.
- **Física real**: paredes, flippers y piezas de la mesa sacados de los datos del juego; simula cada golpe antes de darlo.
- **Juega a las misiones**: sabe qué pieza hace avanzar cada paso (de la lógica del propio juego) y apunta ahí;
  aprende además dónde avanzan de verdad.
- **Apuntado en 3 puntos**: objetivo → cruce con una línea fija → punto del flipper. Elige el golpe cuyo trazado
  simulado pasa por ahí, y corrige su modelo con lo que pasa de verdad.
- **Aprende con pesos**: cada golpe recibe una puntuación (misión aceptada, paso, misión completada, bola perdida…)
  que tú ajustas en la pestaña Pesos; los estilos de juego son juegos de pesos con nombre.
- **Botes**: cuenta los botes de cada golpe; en modo automático aprende cuántos necesita cada paso de misión y premia
  el tiro más directo.
- **Vigilante**: si una ventana se cuelga o se queda bloqueada (mismos puntos de una revisión a otra) la relanza sola.

## Requisitos

- **Windows 10/11** con **Google Chrome** o **Microsoft Edge** (para el lanzador).
- Para el marcador o la consola: cualquier navegador de escritorio (Chrome, Edge, Opera, Brave, Firefox).

## Instalación (Windows)

1. Descarga el repositorio: botón verde **Code → Download ZIP** y descomprímelo.
2. Copia al escritorio la carpeta **`PinbAI`** y los tres **`.bat`** (tienen que quedar juntos: los `.bat` buscan
   `PinbAI\PinbAI.ps1` a su lado).
3. Si Windows avisa al abrir un `.bat` descargado (SmartScreen), pulsa *Más información → Ejecutar de todas formas*,
   o en *Propiedades* del archivo marca *Desbloquear*.

| Botón | Qué hace |
|---|---|
| **`PinbAI - Jugar.bat`** | Una ventana; el bot juega a 2×, con sonido. |
| **`PinbAI - Entrenar.bat`** | 11 ventanas en simulación rápida, **sin sonido**: 9 en cuadrícula 3×3 y, a la derecha, 2 que también juegan y muestran el panel (arriba la gráfica y las misiones, abajo el Top 50). Cambia el `11` del `.bat` para usar otro número (una por procesador libre, como mucho). |
| **`PinbAI - Entrenar de cero.bat`** | Empieza sin aprendizaje (una ventana). El anterior va a la papelera de reciclaje. Conserva estilos y pesos. |

La ventana negra del lanzador guarda lo aprendido **cada minuto** en `PinbAI\aprendizaje\aprendizaje.json` (y una
copia cada 15 minutos en `aprendizaje\copias`). Déjala abierta (puedes minimizarla); se cierra sola al cerrar el juego.
Los detalles están en [`PinbAI/LEEME.txt`](PinbAI/LEEME.txt).

## Sin instalar nada: marcador o consola

**Marcador**: crea un marcador llamado *PinbAI* con esta URL, abre
https://online-pinball.com/play/space-cadet-pinball/ y púlsalo:

```
javascript:(()=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/claudia-exposito/PinbAI@v5.9.34/PinbAI/pinbai-consola.js';document.body.appendChild(s);})()
```

El marcador apunta a una versión fija (`@v5.9.34`): para actualizar, cambia el número por el de la versión nueva.

**Consola**: en la página del juego pulsa **F12 → Consola**, pega todo
[`PinbAI/pinbai-consola.js`](PinbAI/pinbai-consola.js) (botón *Raw*, `Ctrl+A`, `Ctrl+C`) y pulsa Enter. La primera vez
el navegador pide escribir `allow pasting`.

En la consola verás **«PinbAI: ¡listo!»** en verde. Si la ventana es muy estrecha y la web muestra «Best on Desktop»,
pulsa *Try Anyway*. Al recargar la página hay que volver a cargarlo; lo aprendido no se pierde (se guarda en el
navegador).

## El panel (debajo del juego)

| Pestaña | Contenido |
|---|---|
| **🎮 Partida** | Marcador, velocidad (cámara lenta, 1×–2× o ⚡ simulación rápida), mensaje y objetivo, top 3, estilo. Gráfica de puntuación por partida y **Misiones — la medida que importa**, sobre las últimas 50 … 1000, 5000, 10k, 50k, 100k, 500k, 1M partidas o todas. |
| **🗺️ Capas** | Lo que se dibuja sobre la mesa: bola y trayectoria, apuntado en 3 puntos, mapas de calor por paso de misión; pintar zonas de peligro / premio o una X a la que apuntar. |
| **🏆 Puntuaciones** | Mejores configuraciones (por estilo), todas las partidas (por páginas) y Top 50, con su propio filtro de partidas. |
| **🧠 Bot** | Precisión del apuntado, misiones por paso (golpes, avances, botes), piezas aprendidas, eventos, reinicios; exportar / importar. |
| **⚖️ Pesos** | Los pesos de la puntuación de cada golpe (de −1000 a 1000), tiempos, botes y exploración; estilos de juego (crear, renombrar, borrar, exportar). |
| **❓ Ayuda** | Glosario de todo lo anterior. |

## Lo aprendido

- Se guarda en el navegador de la web (`localStorage` y una base de datos con **todas** las partidas) y, con el
  lanzador, en `PinbAI\aprendizaje\` (`aprendizaje.json` + `historial-partidas.jsonl`, que nunca se borra).
- **Antes de «Entrenar de cero»**, si quieres conservar el entrenamiento, copia `aprendizaje\aprendizaje.json`. Para
  volver a él: **🧠 Bot → Importar y reemplazar**.
- **Llevarlo a otro PC**: copia la carpeta `PinbAI` entera, o usa 🧠 Bot → Exportar / Importar (combinar suma la
  experiencia de los dos).

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `PinbAI - Jugar.bat`, `PinbAI - Entrenar.bat`, `PinbAI - Entrenar de cero.bat` | Los botones del escritorio. |
| [`PinbAI/PinbAI.ps1`](PinbAI/PinbAI.ps1) | El lanzador: abre el navegador con un perfil propio, coloca las ventanas, carga el bot, guarda lo aprendido y vigila las ventanas. |
| [`PinbAI/pinbai-consola.js`](PinbAI/pinbai-consola.js) | El bot listo para cargar (lo usan el lanzador, el marcador y la consola). |
| [`PinbAI/LEEME.txt`](PinbAI/LEEME.txt) | Instrucciones detalladas. |
| [`PinbAI/mejoras/mejoras.txt`](PinbAI/mejoras/mejoras.txt) | Historial de cambios con el porqué de cada uno. |
| [`src/pinbai.user.js`](src/pinbai.user.js) | Código fuente del bot. |
| [`src/generar-consola.ps1`](src/generar-consola.ps1) | Genera `pinbai-consola.js` a partir del código fuente. |
| [`SECURITY.md`](SECURITY.md) | Revisión de seguridad y cómo avisar de un problema. |

## Limitaciones

- Las posiciones de memoria son las de la versión del juego que sirve online-pinball.com; si la web la cambia, la
  lectura de puntos y misiones puede dejar de funcionar.
- El lanzador es solo para Windows. En el móvil no funciona (no hay consola ni marcadores con código).
- Cada ventana en simulación rápida usa ~75 % de un procesador.

## Seguridad

Antes de publicar esta versión se revisó como código que se ejecuta en una web pública: datos importados (XSS y
contaminación del prototipo, corregidos), peticiones, mensajes entre ventanas, rendimiento con muchos datos y el
puerto de control del lanzador. Detalles en [SECURITY.md](SECURITY.md).

## Créditos

Creado por **claudia-exposito** con **Claude** (Anthropic).
*3D Pinball «Space Cadet»* © Cinematronics / Maxis / Microsoft. Versión web servida por online-pinball.com.
Proyecto educativo sin afiliación con ninguno de ellos.

### Versión anterior: PinbAI 5.5

La primera versión publicada sigue disponible en la rama
[`v5.5-anterior`](https://github.com/claudia-exposito/PinbAI/tree/v5.5-anterior) (etiqueta
[`v5.5`](https://github.com/claudia-exposito/PinbAI/tree/v5.5)). Qué cambió y por qué:

| | 5.5 (anterior) | 5.9.34 (actual) | Por qué se cambió |
|---|---|---|---|
| **Ver la bola** | Píxeles de la pantalla en cada fotograma | Posición exacta desde la memoria del juego | Los píxeles fallaban con brillos, rampas y tamaños de ventana; la memoria es exacta. |
| **Física** | Predicción aproximada | Paredes, flippers y piezas reales del juego; golpe simulado | Para apuntar a una pieza concreta hace falta saber dónde rebota la bola. |
| **Apuntado** | Retraso aprendido al soltar la bola atrapada | Apuntado en 3 puntos al objetivo real de la misión | El retraso solo elegía «más a la izquierda o a la derecha»; ahora apunta a la pieza que hace avanzar la misión. |
| **Aprendizaje** | Bandidos UCB1 premiados con puntos, zona y bolas perdidas | Puntuación por golpe con pesos ajustables, mapas de misión, piezas aprendidas, botes | Los puntos dependen sobre todo de completar misiones; premiar puntos sueltos no enseñaba a completarlas. |
| **Medida del progreso** | Puntos por partida | Misiones superadas por partida y conversión, sobre hasta 1M partidas | Con 50 partidas los puntos varían ±170k por azar; las misiones miden lo que importa. |
| **Entrenar** | Una ventana, como máximo a 2× | Varias ventanas en simulación rápida que aprenden juntas, con vigilante | Para aprender hacen falta miles de partidas; a 2× eran demasiado lentas. |
| **Cómo se ejecuta** | Marcador, consola o Tampermonkey (sin probar) | Lanzador de Windows (`.bat`) además de marcador y consola | El lanzador guarda lo aprendido en archivos, coloca las ventanas y las relanza si se cuelgan. |
| **Seguridad** | Sin revisión; marcador a la rama `main` | Datos de fuera filtrados, marcador a una versión fija, [revisión](SECURITY.md) | Ver [SECURITY.md](SECURITY.md). |

El marcador de la 5.5 cargaba `pinbai-consola.js` desde la raíz de `main`, que ya no existe: usa el marcador nuevo.

☕ ¿Te gusta PinbAI? Puedes apoyar su desarrollo en [PayPal](https://www.paypal.com/paypalme/ClaudiaExpositoCorp).
