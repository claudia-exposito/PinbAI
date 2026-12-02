# PinbAI — reporte del modelo

*Datos de este navegador a 1 de diciembre de 2026: 47 partidas, 1 h 54 min de juego, 597 tiros y 439 bolas atrapadas.*

## Resumen

PinbAI **sí aprende**, pero aprende poco y de forma acotada. No es una red neuronal que entiende la mesa: es un
conjunto de reglas fijas escritas a mano (ver la bola, predecir cuándo llega al flipper, atrapar y soltar) con unos
pocos **parámetros que ajusta por prueba y error**. Las puntuaciones han mejorado, pero con tan pocas partidas y
tanta variación no se puede afirmar con seguridad que la mejora se deba al aprendizaje.

## ¿Realmente aprende?

Cada decisión ajustable es un *bandido multibrazo* (UCB1): unas pocas opciones discretas, cada una con su media de
recompensa. El bot prueba, puntúa el resultado (puntos ganados en 2,5 s, zona alcanzada, bola perdida) y va
eligiendo más la que mejor sale.

| Decisión | Opciones | Lo que ha aprendido |
|---|---|---|
| Anticipo flipper izquierdo | 0–5 fotogramas | **5** (93 de 110 pruebas) |
| Anticipo flipper derecho | 0–5 fotogramas | **3** (91 de 113 pruebas) |
| Retraso al apuntar (izq.) | 0–260 ms | **150 ms** |
| Fuerza del lanzador | 350–1400 ms | **1100 ms** (411 de 498 lanzamientos) |
| Atrapar la bola (dcha.) | si va a menos de 0 / 2,2 / 4 / 6 | **4** |

Ya se ha decidido por una opción en casi todos los parámetros. Solo un **16 %** de las decisiones siguen siendo de exploración.

**Resultados por partida**

| | Media |
|---|---|
| Primera mitad (23 partidas) | 224.120 |
| Segunda mitad (23 partidas) | 314.315 (**+40 %**) |
| Primer cuarto | 242.705 |
| Último cuarto | 385.523 |

La mediana es 207.250 y el récord 878.000. Las puntuaciones varían mucho de una partida a otra (de 104.500 a
878.000), así que con 47 partidas la mejora es **probable pero no demostrada**. Además, en ese tiempo también
corregí fallos del propio bot (por ejemplo, el del flipper izquierdo), y eso influye en los resultados.

## ¿Reconoce los objetivos? ¿Sabe dónde están? ¿Sabe apuntar?

- **Reconoce el objetivo: sí.** Lee el texto de la misión activa directamente de la memoria del juego
  («Launches Left», «Re-Entries Left»…) y lo traduce a una zona. Es fiable.
- **Sabe dónde están: solo porque se lo dije yo.** Las 6 zonas son rectángulos fijos que dibujé a partir de las
  trayectorias observadas. El bot no las descubre ni las corrige. Algunas son aproximadas: la de reentrada, por
  ejemplo, casi nunca se detecta bien.
- **Sabe apuntar: muy poco.** El único control que tiene es *cuándo* golpea (anticipo) o *cuánto espera* tras
  atrapar la bola. No calcula ángulos ni trayectorias. Aprende qué retraso suele mandar la bola a cada zona.
  - Precisión hacia la rampa cuando la misión la pide: **15 de 283 tiros (5 %)**.
  - Precisión hacia los bumpers: **11 de 26 (42 %)**, pero están en medio de la mesa y es fácil darles.

## ¿Podría lograr un bucle perfecto y no perder nunca?

En la práctica, **no**:

- **Retraso de percepción.** Ve la bola con 1–2 fotogramas de retraso y solo cuando se mueve. Sus estimaciones de
  velocidad tienen ruido. Las bolas rápidas por el centro, o las que caen por los carriles exteriores, son
  imposibles de salvar con flippers.
- **Mesa caótica.** Bumpers y rebotes amplifican pequeñas diferencias. Un mismo tiro no siempre da el mismo resultado.
- **Lo más parecido a un bucle** es atrapar la bola y repetir siempre el mismo tiro hacia una zona segura. El bot
  ya atrapa mucho (439 veces), pero el tiro de vuelta no es lo bastante preciso como para repetirse indefinidamente.
- **Puntos infinitos** solo serían posibles con trucos del juego, como el código de bolas extra. Eso no es
  aprender, y el propio juego desactiva el registro de récords cuando se usa.

Media actual: **1,9 bolas perdidas por partida**. El juego da 3 bolas más las que se ganan o se salvan.

## ¿Se puede influir en cómo juega?

Sí, y la v5.2 lo pone en el panel:

1. **Estilo de juego** (pestaña 🎮). Cambia qué premia la recompensa:
   - 🛡️ **Supervivencia**: perder la bola penaliza ×2; los puntos cuentan poco.
   - ⚖️ **Equilibrado**: misiones, puntos y supervivencia (el comportamiento anterior).
   - ⚡ **Eficiencia**: los puntos de cada tiro pesan el doble y perder la bola penaliza menos. Busca más puntos
     por tiro, que es lo que pedías: ganar puntos rápido en lugar de alargar la partida.
2. **Pts/min** (pestaña 🏆) mide la eficiencia de cada partida en puntos por minuto de juego. Sirve para comparar estilos.
3. **Exportar e importar** permite entrenar en varios PC y combinar la experiencia.
4. **Modificar el código.** Las zonas, las recompensas y las opciones de cada parámetro están al principio de
   `startBot` en `pinbai.user.js`.

## Velocidad: ¿cuánto se puede acelerar?

Medido sobre el reloj interno del juego, en milisegundos de juego por segundo real:

| Botón | Velocidad real |
|---|---|
| 1× | 1,0× |
| 2× | 1,96× |
| 3× | 2,1× |
| 4× | 2,2× |
| 6× | 2,7× |

El juego avanza su física como máximo unos 30 ms por fotograma. A partir de 2× ya no gana velocidad de forma
proporcional: lo que se acelera es el paso de la física, no el número de fotogramas. Eso agranda los saltos de la
bola (puede atravesar obstáculos) y deja al bot menos tiempo real para reaccionar. **2× es el máximo útil**. Por
encima apenas se gana tiempo y el juego se vuelve menos fiable.

## Cambios de la v5.5 tras revisar un archivo exportado (91 partidas)

El archivo era válido, pero tenía limitaciones que la v5.5 corrige:

| Problema | Cambio |
|---|---|
| Las cuentas crecían sin límite (el lanzador llevaba 1.124 pruebas) y el bot dejaba de adaptarse; al combinar archivos se bloqueaba más | Máximo de **200 pruebas por opción**: a partir de ahí es una media deslizante y lo antiguo pesa cada vez menos. También al combinar |
| Los estilos compartían tablas aunque premian cosas distintas | **Un aprendizaje por estilo**. Un estilo nuevo empieza con una copia débil (2 pruebas por opción) del Equilibrado |
| El aprendizaje antiguo incluía partidas jugadas con fallos ya corregidos | Al migrar o importar datos de la v5.4 se limitan a **50 pruebas por opción** |
| El anticipo, en fotogramas, dependía de los fps de cada PC | Anticipo en **milisegundos de juego** (mismos pasos: 0–83 ms) más la **latencia extra medida** si el PC va por debajo de 60 fps |
| No se sabía con qué versión se jugó cada partida | Cada partida guarda la versión (`v`) |
| Algunas partidas contaban tiempo con la pestaña oculta o en la pantalla de récords | El tiempo solo cuenta mientras se juega, como mucho 1 s por comprobación |

## Qué haría falta para aprender de verdad

- **Ángulo de salida medido en vez de zonas fijas.** Registrar la dirección real de cada tiro según el punto de
  impacto en el flipper y elegir el momento que produce el ángulo deseado. Sería un modelo continuo, no 6 opciones.
- **Mapa de la mesa aprendido.** Agrupar automáticamente las trayectorias para descubrir rampas y carriles.
- **Recompensa por partida completa**, no solo por tiro, con muchas más partidas: cientos o miles, a 2× y en varios PC.
