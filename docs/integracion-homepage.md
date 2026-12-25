# PinbAI en la Suite Adanoter (Entorno HomePage): panel en vivo

- Fecha: 2026-12-24
- Decisión del usuario (2026-12-24): "Panel en vivo (maqueta)". El bot sigue jugando en el PC de cada usuario; la web
  muestra su panel en directo y deja encenderlo, apagarlo, cambiar el estilo y la velocidad.
- Maqueta: Proyectos/Entorno HomePage/main entorno/ejemplo 2.png (pestaña PinbAI de la barra lateral).
- Estado: lado del bot HECHO Y PROBADO (5.9.35). Lado del lanzador: HECHO Y PROBADO en una copia. Web: recibe y guarda; falta el panel. La suite se está
  construyendo (Proyectos/Entorno HomePage/PLAN-ESQUELETO.md, fases E0 a E5, aprobado el 2026-12-24); PinbAI entra
  cuando E5 esté cerrada, siguiendo la guía de E4 (docs/como-anadir-una-app.md de la suite). No espera a A-bot-v6.
- Piezas técnicas del lado PC: ADR-0012 (aprobado el 2026-12-24).

## Cómo encaja (de un vistazo)

```
PC del usuario                                              Servidor de la suite
┌───────────────────────────────┐                           ┌──────────────────────────────┐
│ Navegador (online-pinball.com)│                           │ Web Django, app "pinbai"     │
│   bot PinbAI                  │                           │   /pinbai/      panel (HTMX) │
│   __api.remote(desde) ────┐   │                           │   /pinbai/api/estado/  POST  │
│   __api.command(orden) <┐ │   │                           │ PostgreSQL: equipos, estado, │
└─────────────────────────┼─┼───┘                           │   partidas, órdenes          │
                          │ │  DevTools (solo este PC)      └──────────────▲───────────────┘
┌─────────────────────────┴─▼───┐   HTTPS cada 3 s: estado ──────────────┘
│ Lanzador PinbAI.ps1           │   respuesta: órdenes pendientes
│   clave de conexión del equipo│
└───────────────────────────────┘
```

- El bot NO habla con la web: no hace peticiones a ningún sitio (se mantiene lo que dice SECURITY.md). Quien habla con la
  web es el lanzador, que ya controla el navegador por el protocolo DevTools en 127.0.0.1.
- Solo el lanzador sale a internet, y solo hacia la dirección de la suite, con HTTPS y una clave por equipo.
- El usuario del marcador (sin lanzador) no tiene panel en la web. Es aceptable: el panel en vivo es para quien entrena.

## Lado del bot (hecho, 5.9.35)

Dos funciones nuevas en `__api` (src/pinbai.user.js, junto a `setOn`):

### `remote(desde)` → estado, versión 1
`desde`: fecha ISO de la última partida que ya tiene la web ('' = desde la primera). Devuelve un objeto solo con datos
simples (números, textos cortos, listas):

| Campo | Qué es |
|---|---|
| `v` | versión del contrato (1) |
| `ver` | versión del bot, p. ej. `5.9.35-sim` |
| `now` | fecha ISO del PC |
| `on` | bot encendido |
| `fast`, `fastX` | simulación rápida y su multiplicador (×2.9) o null |
| `speed` | velocidad del juego (0.25 … 2) |
| `score`, `ball`, `rank` | marcador, bola (1–3), rango (Cadet…) |
| `msg` | mensaje del juego ("Hit Mission Targets To Select Mission") |
| `goal` | objetivo prioritario, con nombre ("Flecha 319", "Bumpers"); vacío = libre |
| `style`, `styles` | estilo en uso y lista de estilos |
| `total`, `trainMs` | partidas en total (contador) y tiempo de entrenamiento en ms |
| `games` | partidas posteriores a `desde`, máximo 5000: `t, s, dur, ppm, drains, style, mAcc, mComp, evV, mDone`, y desde 5.9.36 `mDoneS` (segundos de cada misión hecha, mismo orden) y `tAdv` (media de segundos entre avances; null en partidas anteriores) |
| `more` | true = quedan más: volver a pedir con la fecha de la última recibida |

Con `games` la web guarda el historial entero y calcula ella las gráficas, el Top 50, "Todas las partidas" y las
misiones con los mismos filtros (50 … 1M). Las partidas con `evV` 1 cuentan cada misión dos veces: dividir entre 2,
como hace el panel.

### `command(orden)` → `{ok: true}` o `{ok: false, error}`
Solo acepta estas claves; cualquier otra cosa se rechaza entera y no cambia nada:

| Clave | Valores |
|---|---|
| `on` | true / false |
| `style` | el nombre exacto de un estilo existente |
| `speed` | 0.25, 0.5, 0.7071, 1, 1.5, 2 (apaga la simulación rápida, como el panel) |
| `fast` | true / false |

### Pruebas hechas (2026-12-24, navegador de Claude, online-pinball.com, bot servido desde pruebas/servidor-local.ps1)
- `remote('')`: devuelve los 18 campos; 293 bytes sin partidas, 498 con una.
- Tras una partida jugada por el bot: `remote('')` → 1 partida; `remote(<su fecha>)` → 0 (solo llega lo nuevo).
- `command`: vacía, lista, clave desconocida, `on:'si'`, estilo `constructor`, estilo inexistente, velocidad 3 y '1'
  → todas rechazadas. Una orden con estilo bueno y velocidad mala no cambia el estilo. Estilo, velocidad, apagar,
  encender y rápido funcionan. Sin contaminación de prototipos. Sin errores en la consola.
- NO probado: con miles de partidas (el bucle busca desde el final, así que pedir "lo nuevo" es rápido; la primera
  sincronización completa va en tandas de 5000).

## Lado del lanzador (hecho el 2026-12-24: PinbAI/suite.ps1)
1. Opción nueva en PinbAI.ps1: dirección de la suite y "clave de conexión" del equipo. La clave se guarda en
   `PinbAI\aprendizaje\suite.json` (ya excluido de git) y nunca se escribe en el registro.
2. Cada 3 s, por cada ventana: `__api.remote(desde)` por DevTools → POST HTTPS a `/pinbai/api/estado/` con la clave en
   la cabecera `Authorization` y el número de ventana. Si `more`, repetir enseguida.
3. La respuesta trae las órdenes pendientes de esa ventana → `__api.command(orden)` → el resultado va en el siguiente POST.
4. Sin conexión: sigue entrenando igual y reintenta (el historial no se pierde: lo guarda el navegador).
5. Solo `Invoke-RestMethod` de PowerShell 5.1 (viene con Windows): nada que instalar.

## Lado de la web (por hacer, dentro del stack: Django + PostgreSQL + HTMX + Tailwind)
- App de Django `pinbai` en /pinbai/, con su grupo "App: PinbAI" en la lista de apps de settings.py y la puerta de
  entrada de la suite (PLAN-ESQUELETO.md). En local la suite está en http://127.0.0.1:8001/.
- Modelos: Equipo (usuario, nombre, clave guardada como hash, última conexión), Mesa (equipo + ventana, último estado
  en JSON), Partida (mesa, fecha, puntos, misiones…; única por mesa y fecha), Orden (mesa, orden, creada, resultado).
- `/pinbai/` : el panel de la maqueta. Plantillas Django con las mismas pestañas (Partida, Capas, Puntuaciones, Bot,
  Pesos, Ayuda; de inicio: Partida y Puntuaciones). HTMX refresca el marcador cada 2 s (`hx-trigger="every 2s"`);
  sin WebSockets (fuera del stack). Gráficas en SVG generadas en el servidor (sin librerías de gráficas).
- Botones (Bot ON, estilo, velocidad, rápido) → crean una Orden; el lanzador la recoge en ≤ 3 s.
- `/pinbai/api/estado/` : vista Django normal con JsonResponse. Se autentica con la clave del equipo (no con cookie),
  por eso lleva `csrf_exempt` (lo que la documentación de Django indica para clientes que no son navegadores).
  Choca con dos piezas del esqueleto, a resolver al montarla: `LoginRequiredMiddleware` (la vista necesita
  `login_not_required`) y la puerta por grupo (debe dejar pasar esa dirección; la clave ya identifica al usuario y
  la vista comprueba que siga en el grupo).
  Límites: 1 MB por petición, 1 petición por segundo y ventana, solo las claves del contrato; textos limitados y
  escapados por las plantillas de Django.
- Alta de equipo: en el panel, "Conectar mi PC" → la web enseña la clave UNA vez; el usuario la pega en el lanzador.
  Se puede revocar desde el panel y desde el admin.
- Datos personales nuevos para la parte legal (PLAN-SUITE.md): historial de partidas y última conexión del equipo (IP).

## Lo que ya hace la web (paso 1, hecho el 2026-12-24)
Manda sobre lo escrito arriba donde no coincida.
- Envío: `{"ventana": 1–20, "estado": <remote(desde)>, "resultados": [{"id", "ok", "error"}]}`, en UTF-8, con la cabecera
  `Authorization: Bearer <clave>`.
- Respuesta: `{"desde": "<fecha para el siguiente remote()>", "ordenes": [{"id", "orden": {…}}]}`. Una orden se repite hasta
  recibir su resultado y caduca al minuto.
- Errores: 400 mal formado, 401 clave no válida o anulada, 403 cuenta sin PinbAI, 429 antes de 1 segundo.
- Límite 2,5 MB: el lanzador manda como mucho 2000 partidas (las primeras de la lista) y 1 envío por segundo y ventana.
- Alta de equipo, de momento, en Administración > PinbAI > Equipos (la clave se enseña una vez).
- No se guarda la IP.
- Las partidas son del equipo, no de la ventana: las ventanas comparten historial. Las manda solo la primera; las demás
  piden `remote('9999')` (sin partidas).

## Lanzador (paso 2, hecho el 2026-12-24)
- `PinbAI\suite.ps1`, que carga PinbAI.ps1. Se conecta con "PinbAI - Conectar con la web.bat" (`-Conectar`): dirección y clave.
  La clave queda cifrada (DPAPI) en `aprendizaje\suite.json`. Sin ese archivo no hace nada.
- Cada ventana envía cada 4–5 s (3 s de pausa más el tiempo de las llamadas). Con 4500 partidas la primera carga tardó unos 45 s.
- Una ventana cerrada deja su mesa con la última hora: el panel debe darla por desconectada si `recibido` es de hace más
  de unos 30 s (mientras el vigilante trabaja puede haber pausas más largas).
- El encendido se guarda en el navegador y es común: si se apaga una ventana, al abrir PinbAI otra vez todas empiezan
  apagadas (ya pasaba con el botón del panel del bot).

## Orden de trabajo cuando toque (paso 4 de PLAN-SUITE.md, después de E5)
1. (Hecho) App `pinbai` con modelos, admin y la vista de estado; prueba con un estado guardado de ejemplo.
2. (Hecho) Lanzador: envío de estado y órdenes contra la suite en local (docker compose en el PC).
3. Panel: pestaña Partida (marcador, juego, Top 3, estilos) y Puntuaciones (gráfica, filtros, Top 50, todas).
4. Prueba completa: 3 ventanas entrenando, panel en la web, encender/apagar y cambiar estilo desde la web.
