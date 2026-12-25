# TETRIS 3D · Paper Quest

Tetris 3D jugable en el navegador con **TypeScript + three.js**: bloques voxel con aspecto de
papel recortado, diorama de cartón y papel, partículas de confeti, cámara con deriva sutil, HUD
como fichas de papel y efectos de sonido sintetizados con WebAudio.

![Partida en escritorio: tablero translúcido con el diorama detrás y sombras marcadas](docs/screenshots/desktop.jpg)

| Móvil vertical | Móvil horizontal |
|---|---|
| ![Controles táctiles en móvil vertical](docs/screenshots/mobile-portrait.jpg) | ![Controles táctiles en móvil horizontal](docs/screenshots/mobile-landscape.jpg) |

> Con los **efectos activados** el panel del tablero es translúcido y el escenario se ve a
> través de él (las sombras de los bloques se recortan contra el fondo); al apagarlos el
> panel vuelve a ser sólido, más barato de renderizar. Capturas generadas con
> `npm run shots` (`tools/screenshots.mjs`).

## Requisitos

- Node.js 22.12+ y npm (Vite 8 y Vitest 5 exigen Node moderno).

## Instalación y ejecución

```bash
npm install
npm run dev      # local: http://localhost:5173 · LAN: http://<tu-IP>:5173
```

La clasificación necesita el API (Vercel Function) y una base Upstash: en local se
levantan en dos terminales y Vite hace proxy de `/api` al puerto 3000.

```bash
npx vercel link          # una sola vez, para leer el proyecto y las env vars
cp .env.example .env.local   # o `npx vercel env pull .env.local`
npm run dev:api          # API en http://localhost:3000
npm run dev              # juego en http://localhost:5173 (proxy /api)
```

Sin el API levantado el juego funciona igual: en la pantalla de inicio y en pausa
aparece un aviso de clasificación no disponible (el botón nunca se oculta) y el
envío de puntaje se puede reintentar.

```bash
npm test         # tests de lógica (vitest 5, 378 tests)
npm run build    # type-check (tsc 7 nativo) + type-check del API + bundle Rolldown/Oxc
npm run preview  # sirve dist/ (también en LAN: http://<tu-IP>:4173)
npm run test:e2e       # tests de navegador: e2e, responsive (6 tamaños) y consola limpia
npm run test:e2e:perf  # presupuesto de frame time p95, aislado (1 worker)
npm run curate   # (opcional) regenera las semillas curadas de la música
npm run shots    # (opcional) regenera las capturas del README (ver tools/screenshots.mjs)
```

Los tests de navegador usan **Playwright** (devDependency) y el bundle de producción:
`npm run test:e2e` construye y sirve `dist/` por su cuenta. La primera vez hay que
descargar el navegador: `npx playwright install chromium`. La API de clasificación,
la analítica de Vercel y las fuentes externas se simulan en los tests, así que no
hace falta red ni `vercel dev` (y la consola del navegador debe quedar vacía).

## Controles

La **ayuda inicial** (la que se abre al arrancar) y el panel lateral están centrados en **móvil**; el teclado sigue funcionando igual y sus atajos viven en un apartado plegable de la propia ayuda.

### Controles táctiles (móvil / tableta)

En modo táctil los botones se agrupan en dos clusters a los lados del tablero
(con multitáctil real: varios botones a la vez), más una **columna vertical de
utilidades** (❓ ⏸ ✨ 🎵 ⚙️) pegada al borde derecho:

| Control táctil | Acción |
|---|---|
| ↺ / ↻ (grandes, sobre ◀/▶) | Rotar antihorario / horario |
| ◀ / ▶ | Mover pieza (con auto-repetición DAS/ARR) |
| ⇊ (grande, abajo-derecha) | Caída instantánea |
| HOLD (aislada, arriba) | Reserva |
| ❓ · ⏸ · ✨ · 🎵 · ⚙️ (columna derecha) | Ayuda · Pausa · Efectos · Música · Controles |

La rotación vive encima de ◀/▶ y lejos de ⇊ para no tirar la pieza al rotar;
la HOLD va aislada arriba (lejos del ⇊) para no soltarla por accidente.

**Arrastrar y tocar la pieza** (siempre disponible junto a los botones):

| Gesto | Acción |
|---|---|
| Arrastrar en horizontal | Mover la pieza celda a celda (sigue al dedo) |
| Arrastrar hacia abajo | Caída suave celda a celda (subir no la retrocede) |
| Tocar el tablero | Rotar en sentido horario |

El gesto nunca dispara caída instantánea: eso solo vive en ⇊.

### Teclado (escritorio)

| Tecla | Acción |
|---|---|
| ← / → | Mover pieza (con auto-repetición DAS/ARR) |
| ↓ | Caída suave (+1 pto/fila) |
| ↑ / X | Rotar horario (SRS con wall-kicks) |
| Z | Rotar antihorario |
| Espacio | Caída instantánea (+2 ptos/fila, con fantasma) |
| C | Reserva (hold, un uso por pieza) |
| E | Efectos del fondo on/off (clima, personajes, escenarios) |
| M | Música procedural on/off |
| H | Ayuda (bloques y ayudas del juego) |
| P / Esc | Pausa |
| R | Reinicio |
| Enter | Confirmar (jugar / continuar / reintentar) |

El modo se elige automáticamente por detección de dispositivo; si la detección
es ambigua aparece una pantalla de selección al arrancar y la elección persiste
en `localStorage` (se puede cambiar con **⚙️ Controles**).

**Sensibilidad DAS/ARR** (Ajustes avanzados del inicio): presets Lenta (200/60 ms),
Normal (150/45 ms) y Rápida (100/25 ms), o personalizada con dos deslizadores.
Se aplica igual a teclado, botones táctiles y mando, y se recuerda en `localStorage`.

**Mando (Gamepad API, layout estándar)**: cruceta o stick para mover (con DAS/ARR),
↓/stick abajo caída suave, ↑ o A rotar horario (A también confirma en menús),
B rotar antihorario, X/LB reserva, RB/RT caída instantánea, Start pausa y
Back/Select ayuda. Se sondea cada frame; si no hay mando conectado no hace nada.

**Buffer de entrada (120 ms)**: una pulsación de mover/rotar/reservar rechazada
justo antes de que la pieza se fije se recuerda y se aplica una sola vez a la
pieza nueva (nunca se duplica una acción ya aplicada; la caída instantánea no se
bufferea y el buffer se limpia al pausar, reiniciar o abrir ayuda/ranking).

## Reglas

- Tablero 10×20, 7 piezas clásicas con aleatorio 7-bag.
- Gravedad progresiva por nivel: 100/300/500/800 × nivel, bonus de combo
  +50×combo×nivel, Tetris destacado.
- **Maestría (reglas v2)**: **T-spin** (mini/full) cuando la última acción es
  una rotación y 3 de las 4 esquinas de la T están ocupadas (paredes y suelo
  cuentan; el último kick SRS asciende a completo): full 800/1200/1600 y mini
  200/400 × nivel, y un T-spin sin líneas da 400/100 × nivel. **Back-to-Back**:
  encadenar Tetris/T-spins multiplica la base por **×1.5**; un clear normal lo
  rompe. **Perfect Clear**: vaciar el tablero suma +800/1200/1800/2000 × nivel.
  El resto de la fórmula clásica (líneas + bonus de tipo + combo, todo × nivel)
  se conserva intacta cuando no aplica ninguna de estas reglas.
- **Subida de nivel híbrida**: 10 líneas **o 45 s** de juego (lo que llegue
  antes), con tope en el nivel 20. Al subir por líneas el reloj del nivel se
  reinicia y viceversa.
- **Top-out formal**: la partida termina por **block-out** (la pieza nueva no
  cabe al aparecer) o por **lock-out** (una pieza se fija con todas sus celdas
  en las 2 filas ocultas de margen que hay sobre el campo visible). El evento
  `gameover` indica el motivo.
- **Reinicio protegido**: si la partida en curso lleva más de 20 s y tiene
  puntos, el primer `R` solo avisa («pulsa R otra vez») y el segundo reinicia;
  al empezar, en pausa corta o en fin de partida el reinicio es inmediato.
- **Gauge de dificultad** en el HUD: se llena hacia el siguiente nivel y su
  color/leyenda indican la regla que va ganando (líneas en verde, reloj en azul).
- **Selector de nivel inicial (1–20)** en la pantalla de inicio; el nivel
  elegido también fija el escenario de arranque.
- **Modo Caos** (se elige en la pantalla de inicio, junto al nivel): el juego
  clásico con **powerups literales**. Cada cierto tiempo cae un objeto 💣 ⚡ 🔩 🧱
  en vez de una pieza (se anuncia con badge en el preview y con un chip
  coloreado por tipo en el HUD). Al bloquearse aplica su efecto: los powerups
  ventajosos desaparecen sin dejar bloques y la chatarra deja basura:
  - 💣 **Bomba**: revienta 2 filas (la de aterrizaje y la contigua). Las filas
    reventadas **cuentan como líneas limpiadas y puntúan** igual que un clear
    normal (doble, combo, B2B, nivel e hitos incluidos): es un powerup, no un
    atajo para quitar basura gratis.
  - ⚡ **Rayo**: rompe los 4 bloques más altos bajo su base.
  - 🔩 **Taladro**: se hunde 2 filas destruyendo lo que tiene debajo (una sola
    vez por pieza; viaja con la reserva).
  - 🧱 **Chatarra** (desventaja): no da ventaja; al bloquearse deja sus 4 celdas
    convertidas en **bloques de basura gris** que ocupan tablero hasta que se
    limpie su línea. También viaja con la reserva y tiene su propia guía de
    impacto y badge en el preview.
  La secuencia es **determinista por semilla** (misma semilla ⇒ mismos
  powerups). Al sostener un powerup el tablero muestra su **zona de impacto**
  (las 2 filas de la bomba, los bloques del rayo, las celdas del taladro o la
  huella de la chatarra) con una guía pulsante, y el objeto flota y gira sobre
  la pieza fantasma.
  Si un powerup **no encuentra objetivo** (bomba sobre el vacío, rayo sin bloques
  debajo o taladro que no puede hundirse), el objeto se consume y el HUD lo avisa
  (💨) en vez de desaparecer en silencio.
  **Tradicional es siempre el modo por defecto al arrancar**: elegir Caos vale
  solo para la partida que se empieza y no se recuerda entre sesiones.
- **Tormentas del Caos** (solo en Caos): a los 18 s llega la primera, avisada
  1,6 s antes; luego hay 12 s de calma. Solo hay una a la vez y no se repite la
  misma dos veces seguidas. El chip del HUD se colorea según la tormenta.
  **Ventana de gracia**: tras cada aparición hay 0,6 s en los que el viento, el
  rayo y el granizo no tocan la pieza nueva; además el rayo y el granizo nunca
  eligen las columnas de la pieza activa (el viento sigue empujando 1 celda).
  - 🌬️ **Viento**: sopla cada 6 s durante 18 s. Una flecha marca la dirección
    **1,2 s antes** de cada empuje; la pieza activa se mueve 1 celda si cabe
    (contra la pared el golpe se pierde). Los personajes se inclinan y vuelan
    papeles de fondo.
  - 🌧️ **Lluvia**: durante 18 s el suelo resbala. Cada pulsación lateral
    (tecla, botón táctil o arrastre) mueve exactamente **1 celda**; mantener
    pulsado acelera la repetición DAS/ARR sin saltos dobles. El ambiente se
    oscurece y los personajes se cubren con paraguas.
  - ⚡ **Relámpago**: cada 5 s un rayo rompe el bloque más alto de 3 columnas
    ocupadas. El tablero dibuja el rayo dentado y el cielo destella aunque el
    escenario no sea tormentoso.
  - 🌨️ **Granizo**: cada 2,2 s deja hielo en 2 columnas al azar (se ve caer y
    brilla); a los 7 s se derrite con chispas. El chip indica las columnas
    golpeadas.
  - 🔩 **Taladro**: 1,2 s antes de perforar, un haz pulsante con flecha marca
    la columna objetivo; la perforación baja hasta el fondo y convierte la
    columna en roca roja (`R`), que se limpia con las líneas como el resto.
  Qué tormenta toca y hacia dónde sopla sale del **RNG con semilla del motor**
  (reproducible); las guías, partículas y el resto de la puesta en escena usan
  el RNG cosmético.
- **Escenarios y clima**: los niveles 1–2 usan el tema clásico en papel (☀️
  Pradera) con su clima y personajes de fondo (globo, pájaros, conejo, pingüino
  y OVNI); al apagar los efectos, ese mismo diorama queda congelado como fondo
  clásico. Desde el nivel 3 el fondo lo toman **escenarios 3D modulares** que
  rotan cada 5 niveles con un fundido de ~2 s: 🌲 **Bosque** (3–5), 🌃 **Ciudad
  nocturna** (6–10), 🚀 **Espacio** (11–15) y 🌊 **Fondo del mar** (16–20). Cada
  uno aporta su escenografía, paleta, luces y suelo propios, los personajes se
  tiñen a juego, el chip del HUD muestra el escenario actual y al cambiar se
  libera su memoria de GPU. El clima procedural (hojas, lluvia, nieve,
  estrellas, luciérnagas, fugaces) y las tormentas del Caos se dibujan por
  encima. Cada subida de nivel muestra un **cartel temático** con animación
  propia del escenario que llega (sol de pradera, hojas de bosque, luces de
  ciudad, órbita espacial o burbujas marinas).
- **Toggle de efectos** (botón o tecla E): apaga clima, personajes, confeti y
  cambios de tema, dejando el fondo clásico congelado. Con efectos el panel del
  tablero es **translúcido** (el escenario se ve detrás de las piezas y las
  sombras se recortan contra él); sin ellos vuelve a ser sólido para ahorrar
  render. La preferencia se guarda en `localStorage` y arranca apagada si el
  sistema pide movimiento reducido.
- **Escombros cosméticos con terremoto** (exclusivos del modo Caos): cada celda
  eliminada se convierte en un cubo de papel más grande, con más impulso, giro y
  dispersión, que cae, rebota y se desvanece. Al limpiar líneas la cámara hace un
  **terremoto** corto, el suelo levanta polvo y cada impacto de un cubo añade una
  micro-sacudida, polvo y sonido. El sistema tiene pool fijo, recicla los cuerpos
  más antiguos, usa un RNG de efectos independiente del motor y respeta la calidad
  baja/media/alta y `prefers-reduced-motion`. No altera el tablero ni las reglas.
- **Música procedural adaptativa** (botón o tecla M): generada en vivo con la
  Web Audio API, sin ficheros. Escala dórica de La; cada semilla fija una
  canción con variación (3 progresiones × 6 grooves × 4 rotaciones = 72
  combinaciones, con swing opcional) y el arpegio se mueve en pentatónica. Un
  único parámetro `intensity` (0–1) controla capas (pad siempre, bajo ≥ 0.2,
  arpegio ≥ 0.4, percusión ≥ 0.6), tempo (70→100 BPM) y brillo. Las partidas
  usan semillas de una **lista curada** (`npm run curate`, 50 semillas con
  cobertura de los 18 estilos); la semilla de cada partida se loguea en
  consola para reproducirla. Scheduler lookahead determinista (misma semilla ⇒
  misma canción). Pausa con el juego y con la pestaña oculta; preferencia
  guardada en `localStorage`.
- Lock delay de 0.5 s con hasta 15 reseteos al mover/rotar.
- Pieza fantasma **hueca y con contorno discontinuo**, vista previa de las 3
  piezas siguientes (2 en la tira compacta móvil para que sigan legibles) y reserva.
- **Motivos por pieza** (ajuste opcional, apagado por defecto): I verticales,
  O lunares, T, S/Z diagonales opuestas y J/L chevrones. El mismo trazo se aplica
  a los bloques 3D, al preview, a la reserva y a los iconos de la ayuda, para
  distinguir piezas sin depender del color (daltonismo, pantallas lavadas).
- **Alto contraste** (ajuste opcional): refuerza texto y bordes del HUD, quita
  sombras de texto y deja la hoja del tablero **opaca** para leer mejor piezas y
  huecos. Se guarda en `localStorage` (`tetris-3d:high-contrast`).
- **Tamaño de la interfaz** (100 / 110 / 125 %): escala el HUD y la barra
  inferior (variable CSS `--ui-scale`) sin tocar el lienzo ni el encuadre.
- **Diálogos modales**: ayuda, Top, selector de controles y envío de puntaje
  bloquean el fondo con `inert` (además de la trampa de foco), para que ni Tab
  ni los lectores de pantalla salgan del diálogo.
- La pieza activa lleva **contorno de papel iluminado** y algo más de brillo
  propio: se distingue de las ya fijadas incluso con el tablero lleno.
- **Zona de peligro** en las 4 filas superiores y chip de aviso cuando la pila
  llega arriba; sigue visible con efectos OFF y sin pulso con movimiento reducido.
- **Sacudida de cámara y destellos de línea se ajustan por separado** en la
  pantalla de inicio, se guardan en `localStorage` y arrancan desactivados si el
  sistema pide movimiento reducido.
- **Hoja del tablero por escenario**: con efectos es translúcida y su opacidad
  sube en los escenarios oscuros (pradera 0.46 · bosque 0.52 · ciudad y mar 0.60 ·
  espacio 0.64) para que piezas y huecos sigan leyéndose; sin efectos vuelve a ser
  sólida y más barata de renderizar.
- **Hit-stop de 45 ms** solo en Tetris y con movimiento permitido: congela la
  animación de la limpieza como golpe visual, nunca el motor, los controles ni el
  temporizador.
- **Pantalla de ayuda** (se abre sola al arrancar; también con `H` o el botón
  ❓): explica los 7 bloques y todas las ayudas del juego con enfoque móvil y un
  desplegable opcional de teclado. Abrirla durante la partida pausa el juego.
- **Cartel de nivel compacto en móvil/tableta**: en pantallas compactas o
  táctiles el cartel de subida de nivel pasa a una píldora de una línea anclada
  en la franja superior del HUD (el encuadre ya reserva 104 px arriba), en vez
  del cartel grande al 17 % que tapaba la pieza al aparecer; en escritorio se
  mantiene el cartel temático.
- **Resumen final de partida** en el fin de juego: duración, piezas/s, líneas/min,
  combo máximo, limpiezas por tipo, T-spins, Back-to-Back máximo, Perfect Clears
  y comparación con tu **récord local** de ese tablero (modo + plataforma,
  guardado en `localStorage`).
- Pausa, reinicio y pantalla de fin de juego con puntuación.

## Arquitectura

```
src/
  game/       Lógica pura sin DOM (testeable con vitest)
    types.ts      Tipos, constantes (líneas/segundos/nivel, tope, powerups caos, T-spin/B2B/PC), colores, puntos, RunStats
    pieces.ts     Formas, rotación, kicks SRS, 7-bag
    board.ts      Grid, colisiones, fusión, limpieza
    rng.ts        mulberry32 + semilla (determinismo del modo caos)
    tspin.ts      Clasificación pura de T-spin (esquinas, beso de pared, último kick)
    scoring.ts    Puntuación pura de clears (fórmula clásica + T-spin + B2B + Perfect Clear)
    inputBuffer.ts Buffer de entrada (120 ms): recuerda la acción rechazada y la aplica una vez al spawn
    engine.ts     Estado, gravedad, lock delay, niveles híbridos, gauge, hold, T-spin/B2B/PC, powerups y tormentas caos
    mutators/     Tormentas del Caos (lógica pura, testeable)
      config.ts     Cadencia, avisos, duración y pool de mutadores
      director.ts   Ciclo aviso→activo→fin + subciclo de viento (RNG con semilla)
      types.ts      MutatorId, eventos y host que implementa el motor
  render/     Three.js (sin reglas de juego)
    scene.ts        Diorama base: cielo repintable, colinas, nubes, sol/luna, luces, confeti
    themes.ts       Temas clásicos: paletas, luces, clima y viento (niveles 1–2 y fondo congelado)
    sceneLighting.ts Gradación de la luz de cada fondo (puro, testeado): el diorama no se apaga
    stage.ts        Controlador: delega en ScenarioManager o transiciona temas, rayos, toggle y tormentas
    weather.ts      Clima procedural (lluvia, tormenta, nieve, hojas, estrellas, aurora, fugaces)
    characters.ts   Personajes de papel (globo, pájaros, conejo, pingüino, OVNI) que se inclinan y cubren
    boardRenderer.ts Cubos con pool, fantasma, guía de impacto, chatarra, granizo animado y marco de cartón
    particles.ts    Confeti de papel (ráfagas + ambiente) con shader propio y alpha global
    effects.ts      Vibración de cámara, terremoto (`quake`), destello de línea
    fx/             Efectos cosméticos reutilizables
      debrisConfig.ts   Valores ajustables: física, duraciones, capacidad y presets de calidad
      debrisSimulation.ts Física pura de escombros: gravedad, rebote, giro, fade, impactos y pool FIFO
      debrisSystem.ts   InstancedMesh con color/alfa por instancia; API spawnBurst/spawnCells
      debrisMode.ts     Activación por modo (solo Caos), efectos y movimiento reducido (pura)
      windSystem.ts     Partículas de viento con RNG cosmético y fundido propio
      chaosFx.ts        Ondas, rayos dentados y haz de aviso del taladro (pools fijos)
      boltPath.ts       Trazado dentado del rayo (puro, testeado, RNG inyectable)
      fxRandom.ts       RNG exclusivo de efectos, independiente de la semilla del juego
      fxQuality.ts      Tipo y validación de la calidad de efectos
      adaptiveQuality.ts Calidad adaptativa por p95 de frame, con histéresis (puro, testeado)
    scenarios/      Escenarios 3D modulares (uno cada 5 niveles desde el 3)
      scenario.ts        Interfaz Scenario/ScenarioLook + disposeResources (liberación de GPU)
      scenarioRegistry.ts Registro único de escenarios (rechaza ids duplicados)
      scenarioManager.ts  Selección por nivel, fundido de ~2 s y liberación al cambiar
      levelMapping.ts     scenarioForLevel (puro, testeado)
      scenarioCatalog.ts  Metadatos puros compartidos (id/nombre/icono/minLevel y periodo)
      forest.ts · cityNight.ts · space.ts · deepSea.ts  Escenografías y looks de cada escenario
    materials.ts    Texturas procedurales (papel, cartón, cuadrícula, cinta) + toon + tinta
    pieceMotifs.ts  Motivos por pieza (datos 0..1 + dibujo) compartidos por 3D y previews
    boardBackdrop.ts Opacidad de la hoja del tablero por escenario (puro, testeado)
  ui/         Entrada con DAS/ARR, gestos de arrastre de la pieza, HUD, previews 2D, preferencias
    feedbackDirector.ts Prioridad de avisos + presupuesto de cámara/fogonazos (puro, testeado)
    clearSummary.ts    Título y desglose del aviso de clear, T-spin, B2B y Perfect Clear (puro, testeado)
    levelBannerLayout.ts Colocación del cartel de nivel: centro (escritorio) o píldora superior (móvil/tableta) (puro)
    dasSettings.ts     Presets y límites de sensibilidad DAS/ARR (puro, testeado)
    gamepadMap.ts      Mapeo puro del mando (layout estándar) a acciones (testeado)
    gamepad.ts         Sondeo del mando con Gamepad API (mismas InputActions, DAS/ARR compartido)
    runSummary.ts      Resumen final de partida: PPS, líneas/min, logros y récord local (puro, testeado)
    localBest.ts       Récord local por tablero (modo + plataforma) en localStorage
    scoreboard.ts      Overlay del Top con pestañas Tradicional/Caos y plataforma PC/Móvil, estados de carga/error/vacío
    leaderboardStatus.ts Aviso de API caída en inicio/pausa (nunca oculta el botón)
    levelBannerTheme.ts Fondo/animación del cartel para cada nivel (puro)
    restartGuard.ts    Cuándo un R pide confirmación (puro, testeado)
    modalLock.ts       Fondo `inert` mientras hay un diálogo modal abierto (pila de diálogos)
  leaderboard/ Compartido cliente/servidor (sin DOM ni Node):
    types.ts      DTOs, cotas y LEADERBOARD_MODES (classic/chaos)
    rules.ts      Sanitizado y validación del envío (solo nivel 1)
    client.ts     fetch con timeout, errores tipados y validación de respuesta
    availability.ts Sonda de disponibilidad y mensajes de caída
    player.ts     playerId/apodo en localStorage y UUID con fallback
  platform/   Detección de dispositivo (escritorio/móvil/tableta) y ViewportManager
              (resize/orientation/visualViewport, pixel ratio limitado)
    platform.ts   GamePlatform (pc/mobile) y su relación con el modo de controles (puro)
  audio/      Efectos sintetizados WebAudio (sin assets), incluido el trueno
    audioContext.ts    AudioContext único compartido por SFX y música (no se cierra al liberar un motor)
    musicConstants.ts  Tonalidad, BPM, umbrales de capas, semillas curadas
    musicRng.ts        RNG determinista (mulberry32) + RNG por compás
    musicPatterns.ts   Progresiones/grooves, arpegio pentatónico, mapeo intensity (puro)
    musicEngine.ts     Grafo WebAudio + scheduler lookahead + voces
    musicDirector.ts   Fachada: start/stop/setIntensity + toggle on/off
    intensityTracker.ts Señales del juego → intensity suavizada (puro)
  tools/     fuera del bundle: curate-seeds.ts (npm run curate) puntúa semillas;
             screenshots.mjs (npm run shots) genera las capturas del README;
             touch-layout-check.mjs valida la ergonomía del layout táctil (node)
  tests/e2e/ tests de navegador (Playwright, fuera de vitest):
             smoke.e2e.ts      inicio → jugar → pausa → ayuda → Top → fin de partida → envío → reinicio
             touch.e2e.ts      controles táctiles jugables, sin solapes y dentro del viewport
             responsive.e2e.ts seis tamaños (390×844 … 1280×800) con capturas adjuntas
             perf.e2e.ts       presupuesto de frame time p95 (@perf, se corre aislado)
             accessibility.e2e.ts inert en diálogos, alto contraste/escala y reinicio protegido (R)
             support.ts        almacenamiento sembrado, API/analítica/fuentes simuladas y vigilante de consola
  app.ts      GameApp: composition root (estado, bucle de render con render condicional
              por frame sucio, música, efectos y entrada unificada)
  app/        Controladores extraídos de GameApp:
    gameFeedback.ts   eventos del motor → sonido, partículas, HUD y avisos
    stormPresenter.ts puesta en escena de las tormentas del Caos
    scoreSubmit.ts    formulario de envío del puntaje al terminar
    runController.ts  identidad y cronómetro de la partida (id, nivel, plataforma, duración) (puro, testeado)
    gameLoop.ts       bucle rAF: reloj, entrada por frame, tope de FPS con acumulador (testeado)
    dom.ts            acceso por id con error claro si falta un elemento
  main.ts     Punto de entrada delgado: solo importa y arranca GameApp
```

La lógica (`src/game`) no importa three.js ni el DOM: se prueba sin navegador.

## Decisiones técnicas

- **Stack**: Vite 8 con **Rolldown + Oxc** (ya sin esbuild/Rollup), **TypeScript 7** nativo (tsc en Go,
  ~10× más rápido que el compilador JS), three.js **r186** y Vitest **5**. Target ES2023.
- **CI con guardas**: `.github/workflows/ci.yml` ejecuta en cada push a `main` y en cada PR
  los tests, el build (que incluye ambos type-check), dos guardas —sin `any` en `src`/`api`/`server`
  y sin `console` en `src`— y los tests de navegador con **Playwright** sobre el bundle de producción:
  flujo completo (inicio → juego → pausa → ayuda → Top → fin de partida → envío → reinicio),
  controles táctiles, seis tamaños responsive con capturas adjuntas, consola del navegador
  limpia (sin errores ni avisos) y presupuesto de **frame time p95** (trabajo de CPU por
  frame ≤ 10 ms, medido aislado; la cadencia real se informa pero solo se presupuesta con
  `PERF_FRAME_P95_MS`, porque en CI el render es por software).
- **TS estricto y borrable**: `strict` + `noUncheckedIndexedAccess` + `noUnusedLocals/Parameters`,
  `verbatimModuleSyntax` y `erasableSyntaxOnly` (sin enums ni *parameter properties*): el código
  también es válido para el *type stripping* nativo de Node. Tipado sin `any`.
- **Un solo `AudioContext`** (`audio/audioContext.ts`): SFX y música cuelgan sus propios
  `GainNode`s del contexto compartido y al liberar un motor se desconectan sus nodos, nunca
  se cierra el contexto. Antes cada `MusicEngine` (uno por género en el crossfade) y `SoundFX`
  creaban el suyo; en Safari/iOS los contextos simultáneos están muy limitados y crear/cerrar
  contextos repetidamente provoca cortes.
- **Calidad adaptativa con histéresis**: el bucle pasa el `p95` del intervalo entre frames
  (ventanas de 3 s) a `render/fx/adaptiveQuality.ts`; con dos ventanas lentas seguidas
  (p95 > 28 ms) baja un escalón de calidad de efectos y con cuatro rápidas (p95 < 15 ms)
  lo recupera, siempre por debajo del techo elegido por el jugador. Se degradan partículas y
  efectos, nunca la resolución.
- **Fuente no bloqueante**: la hoja de Google Fonts se carga con `media="print"` +
  `onload` (y `<noscript>` de respaldo); mientras tanto el HUD usa el fallback del sistema.
- **three.js en su propio chunk** con `build.rolldownOptions.output.codeSplitting` (API de Rolldown
  que sustituye a `manualChunks`): la caché del navegador sobrevive a cambios de la app.
- **APIs modernas de three**: `Timer` (core desde r179) + Page Visibility API en lugar de `Clock`
  (deprecado en r183), y `PCF ShadowMap` (ya suave desde r182; `PCFSoftShadowMap` quedó deprecado).
- **SRS estricto con wall-kicks** (tablas JLSTZ e I): si ningún kick de la tabla
  es válido la rotación falla; no hay desplazamientos fuera del estándar.
- **Render con pooling**: una `BoxGeometry` + `EdgesGeometry` compartidas y materiales por
  pieza cacheados; los meshes se reciclan para no generar basura por frame. Los
  textos de bonificación usan texturas inmutables acotadas y un material exclusivo
  por sprite, liberado al terminar.
- **Eventos del motor → efectos**: el engine emite `lock/clear/levelup/harddrop…` y
  `app/gameFeedback.ts` los traduce a partículas, destellos, vibración y sonido. `FeedbackDirector` (puro)
  asigna prioridades a los avisos, limita el trauma acumulado de cámara y descarta
  fogonazos encadenados; un clear y su combo comparten un único anuncio.
- **Progresión híbrida y testeable**: `LINES_PER_LEVEL`/`SECONDS_PER_LEVEL`/`MAX_LEVEL`
  viven en `game/types.ts`. La regla de líneas es **relativa al inicio del nivel**
  (`linesAtLevelStart`): subir por tiempo o por líneas reinicia de verdad el otro
  camino, también al empezar en un nivel alto. `levelProgress()` es puro y devuelve
  ratio + regla líder; el reloj solo acumula en `update()` (nunca en pausa).
- **Escenarios desacoplados**: `themes.ts` es solo datos (paletas, luces, clima,
  viento); `stage.ts` los interpola (~1,6 s) y `weather.ts`/`characters.ts` usan
  pools fijos con `visible = false` cuando están inactivos: coste cero en reposo.
- **La luz del fondo no apaga el diorama**: `render/sceneLighting.ts` (puro) gradúa
  el look de cada tema/escenario antes de aplicarlo — conserva solo una fracción de
  la diferencia de intensidad con la luz de referencia, mezcla los colores de luz
  hacia el tinte base, acerca el suelo al papel y aleja el comienzo de la niebla
  para que nunca empiece delante del tablero. Con un fondo nocturno el diorama baja
  ~20 % de luz (antes ~75 %), y las piezas conservan color y contraste.
- **El tablero no recibe niebla**: sus materiales (bloques, contorno de tinta, marco,
  panel y capas de juego) usan `fog: false`; la niebla es del horizonte y no tiñe el
  plano de juego, ni siquiera cuando la cámara se aleja en pantallas estrechas.
- **Toggle de efectos**: apagarlo congela el diorama en la paleta clásica y corta la
  simulación de clima, personajes, confeti, nubes y cubos flotantes (no solo los
  oculta), dejando el coste por frame como antes de la feature; se recuerda en
  `localStorage` y arranca apagado si el sistema pide movimiento reducido.
- **Entrada por capas**: teclado, botones táctiles y gestos sobre el canvas producen
  las mismas `InputActions` (`inputManager.ts`); la máquina de gestos (`pieceDrag.ts`)
  es pura y testeada: arrastre convertido en pasos de celda con resto conservado,
  caída por profundidad máxima del dedo y tap con slop + temporizador.
- **Panel del tablero por modos y escenario**: translúcido con efectos (el fondo
  se ve detrás de las piezas y las sombras se recortan contra el panel) con
  opacidad creciente en escenarios oscuros, y sólido sin ellos
  (`transparent: false`, sin blending ni ordenación) para ahorrar GPU.
  `render/boardBackdrop.ts` concentra la tabla (pura y testeada).
- **Render condicional**: `renderer.render()` solo se ejecuta cuando hay un frame
  sucio (cambio de grid/pieza, sombra, escombros, clima, shake, HUD o render
  pendiente); pantallas estáticas (menú, pausa, gameover) no re-dibujan.
- **Altura de pila cacheada** en el motor (`stackHeight`): se recalcula solo cuando
  el grid muta (invalidado por `gridVersion`), no cada frame en la señal de música.
- **Salida temprana en clima**: `FallField.update()` retorna sin tocar buffers cuando
  el campo está desvanecido y no hay caída, vagabundeo ni titileo.
- **Constantes con nombre** para números mágicos del loop (intervalo de música 10 Hz,
  refresco HUD 80 ms, delta máximo 100 ms, flecha de viento ≥ 1 s).
- **Audio 100 % sintetizado**: osciladores WebAudio, cero ficheros. La música
  procedural se programa con scheduler lookahead (tipo *tale of two clocks*) y
  cambios de intensidad cuantizados al compás; incluye limitador (compresor) y
  libera nodos/fuentes al terminar cada nota.
- **Analítica en Vercel**: `@vercel/analytics` + `@vercel/speed-insights` inyectados
  desde `src/analytics.ts` (`mode: 'auto'`: solo envía datos en producción; en local
  loguea en consola).
- **Aviso de API sin ocultar el acceso**: la sonda `GET limit=1` (timeout 4 s) se
  lanza al arrancar y al abrir el panel; un 200 con HTML de fallback o un 5xx se
  trata como caída. El aviso solo se pinta en inicio/pausa y el botón sigue visible.
- **Cartel y chatarra**: `scenarioCatalog.ts` es la fuente única de metadatos de
  escenario; `HUD.levelBanner` aplica `data-stage`/`data-advance` y CSS pinta la
  animación. La chatarra es un especial más (`SPECIAL_KINDS`) que escribe celdas `'X'`.
- **Clasificación sin dependencias extra**: las reglas de validación viven en
  `src/leaderboard/rules.ts` y son la MISMA función en el navegador y en el servidor;
  el almacén habla con Upstash por su API REST con `fetch` (sin SDK) y un único
  handler `api/scores.ts` atiende `GET` y `POST`. Cada combinación de **modo ×
  plataforma × versión de reglas** tiene su propio ZSET y su propio «mejor por
  jugador» (`tetris:lb:v2:<modo>:<plataforma>`); los tableros v1 se conservan con
  su clave histórica sin mezclarse.
- **Eventos discriminados y lógica de maestría pura**: `GameEvent` es una unión
  discriminada real (sin campos opcionales ambiguos); `game/tspin.ts` y
  `game/scoring.ts` concentran la clasificación de T-spin y la puntuación (con
  regresión exacta de la fórmula clásica), y el motor solo orquesta y emite.
- **Entrada ampliada sin duplicar reglas**: teclado, táctil, arrastre y mando
  (`ui/gamepad.ts`, mapeo puro en `ui/gamepadMap.ts`) convergen en `InputActions`;
  el `BufferedInput` (120 ms) es lógica pura sobre el motor y solo recuerda la
  última acción rechazada. El DAS/ARR se comparte con `AutoShift` y se cambia en
  caliente desde los ajustes (`ui/dasSettings.ts`).
- **Cartel de nivel sin tapar el tablero**: `ui/levelBannerLayout.ts` (puro) decide
  entre el cartel centrado de escritorio y la píldora de la franja superior en
  móvil/tableta; el HUD aplica `data-placement` y el CSS lo pinta, sin duplicar los
  umbrales compactos del encuadre.

## Top de Puntajes (clasificación + API)

El botón **🏆 Top de Puntajes**, destacado justo bajo el título de la pantalla de
inicio, abre la tabla. Tiene **pestañas independientes para Tradicional y Caos** y
un **selector de plataforma 💻 PC / 📱 Móvil**: cada combinación de modo y
plataforma guarda y consulta su propio tablero y nunca se mezclan. La plataforma
se decide por el **modo de controles** con el que empiezas la partida (teclado y
ratón ⇒ PC; controles táctiles ⇒ Móvil; tableta ⇒ Móvil) y queda fija para esa
partida. El panel muestra las 50 primeras de cada tablero (el almacén conserva
200) e incluye tu mejor puesto. El apodo se recuerda en
`localStorage`; no hay cuentas, emails ni cookies. Si el API no responde, en la
pantalla de inicio y en pausa aparece un **aviso** bajo el botón; el botón nunca
se oculta y el juego sigue funcionando igual.

> **Reglas v2 y migración**: T-spin, Back-to-Back y Perfect Clear cambian la
> puntuación, así que los tableros llevan `rulesetVersion` (v2) y **no se mezclan
> con las marcas v1**: la v2 arranca vacía y los tableros v1 quedan archivados en
> Redis sin mostrarse. Un cliente antiguo cacheado (sin `rulesetVersion` en el
> envío) sigue validando y guardando en su tablero v1. Claves: v2 usa
> `tetris:lb:v2:<modo>:<plataforma>`; v1 conserva `tetris:lb:<modo>`.

### Reglas de entrada

- **Partidas empezadas en el nivel 1, en Tradicional o Caos.** El puntaje se multiplica por el nivel
  (`LINE_POINTS[n] * level`), así que mezclar niveles iniciales haría el ranking
  injusto; al terminar se explica y se ofrece reiniciar desde el nivel 1.
- Se envían de forma **explícita** al pulsar `🏆 Guardar puntaje` (nunca solas).
- Duración mínima 5 s y máxima 6 h; el apodo admite 2–16 caracteres (letras,
  números, espacios, `. _ - ·`) y pasa un filtro básico de nombres.
- El servidor valida de nuevo todo (esquema, coherencia puntos/duración, modo,
  nivel) y aplica **rate limit por IP hasheada**: 12 envíos/hora y 60 lecturas/minuto.
  Cada `runId` se acepta una sola vez (idempotencia ante reintentos).

### API

Base: `/api/scores` (mismo origen que el juego; JSON, `Cache-Control: no-store`).

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/scores?mode=classic\|chaos&platform=pc\|mobile&limit=20&playerId=<uuid>` | Tablero del modo y plataforma + `me` opcional |
| `POST` | `/api/scores` | Guarda una partida terminada |

`mode` selecciona el tablero (Tradicional o Caos) y `platform` la plataforma
(`pc` o `mobile`; si falta se asume `pc`); el juego consulta y envía el modo y
la plataforma que se está jugando. La respuesta incluye `mode`, `platform` y
`rulesetVersion`.

```json
{
  "runId": "uuid-v4",
  "playerId": "uuid-v4",
  "nickname": "David",
  "mode": "classic",
  "score": 152340,
  "level": 12,
  "lines": 84,
  "startLevel": 1,
  "durationMs": 512000,
  "seed": 123456789,
  "rulesetVersion": 2,
  "platform": "pc"
}
```

Respuesta `201`: `{ ranked, rank, entry, personalBest: { score, rank, improved }, total }`.
Errores con código estable: `invalid_field`, `invalid_nickname`, `nickname_blocked`,
`start_level_not_ranked`, `implausible_score`, `duplicate_run` (409),
`rate_limited` (429) y `storage_unavailable` (503).

**Límite honesto**: la puntuación se calcula en el cliente y se puede falsificar con
DevTools. La validación y el rate limit frenan abusos triviales, no a un tramposo
decidido; la verificación real exigiría reejecutar la partida en el servidor (el modo
Tradicional usa `Math.random`, no es reproducible). Si el abuso aparece, el siguiente
paso previsto es un ticket de partida firmado con HMAC al empezar.

- **Envío v2**: `rulesetVersion: 2` y `platform` (`pc` o `mobile`) son obligatorios;
  con `rulesetVersion` la versión debe ser la vigente y la plataforma válida
  (`invalid_field` si no). Sin `rulesetVersion` se valida como cliente v1 (tablero
  archivado). La cota de coherencia puntos/duración sube a 40 000 pts/s para
  admitir T-spin × B2B a niveles altos.

## Decisiones visuales

- Estética **papercraft + voxel** inspirada en *Paper Mario: Color Splash* y los tableros de
  Mario: cubos como fichas de papel con textura procedural (marco claro, trama de semitono,
  fibras), sombreado **toon** de 4 pasos y **contorno de tinta** por inverted hull.
- **Diorama de papel**: fondo con degradado de cielo, colinas y nubes recortadas, sol de cartón
  con rayos, confeti de papel cayendo y cubos "?" voxel flotando (giran y se mecen).
- **Tablero**: marco de cartón con **washi tape** en las esquinas, hoja de papel cuadriculado
  como fondo (recibe sombras) y micro-rotación aleatoria por bloque fijado (colocados a mano).
- **HUD en papel**: fichas crema con borde de tinta, sombras en capas, cinta adhesiva, leves
  rotaciones y tipografía redondeada (Fredoka con fallback del sistema). Gauge de progreso con
  relleno verde (líneas) o azul (reloj) y banner de nivel en papel amarillo. El chip del
  escenario actual y los chips de powerup/tormenta usan color por tipo.
- **Viaje visual por etapas**: los niveles 1–2 lucen el diorama de papel clásico
  (sol de cartón, colinas, nubes) y desde el 3 desfilan los escenarios 3D (bosque,
  ciudad nocturna, espacio y fondo del mar) con fundido de ~2 s, escenografía propia
  y personajes teñidos a juego; el clima (tormenta con rayos y trueno, aurora
  aditiva, estrellas con parpadeo, luciérnagas y estrellas fugaces) y el confeti
  siguen animándose por encima.
- **Legibilidad primero**: fantasma hueco con borde discontinuo, luz más cenital
  para acortar sombras, franja de peligro en la zona alta, contorno iluminado de
  la pieza activa y HUD compacto que conserva Puntos/Nivel/Líneas, gauge,
  Siguiente y Reserva.
- **Motivos de papel por pieza** (`render/pieceMotifs.ts`): trazos normalizados
  0..1 que se dibujan igual en la textura 3D (256 px) y en las previews 2D, con
  un patrón distinto por tetromino. Son datos puros, así que el mismo motivo no
  puede desincronizarse entre el tablero y el HUD.
- Cámara en perspectiva con **deriva sinusoidal sutil** + trauma/shake en drops, clears y niveles.
- Feedback en cada acción: rebote al fijar, fichas que vuelan + destello al limpiar,
  hard drop con estela y onda de impacto, barrido escalonado de filas, textos 3D
  reservados para dobles/triples/Tetris/combos, hit-stop breve en Tetris, aviso
  único con desglose (`¡TETRIS! +1200 · Combo x3`), pulso del marcador y overlay
  de cartón.

## Despliegue (Vercel)

- **Framework preset**: Vite (auto-detectado). Build `npm run build`, output `dist/`.
- **Node 22.x** en el proyecto (ver `engines` en `package.json`).
- **Un solo proyecto**: el juego estático y el API conviven en el mismo deploy. Vercel
  detecta la carpeta `api/` y publica `api/scores.ts` como Vercel Function (Node 22),
  así que el navegador llama a `/api/scores` en el mismo origen (sin CORS).
- **Base de datos**: el API habla con la **API REST de Upstash**, así que la base debe
  ser *Upstash for Redis*. Dos caminos:
  1. **Desde Vercel** (recomendado): *Storage → Marketplace Database Providers →
     **Upstash for Redis*** → plan **Free** → región `us-east-1` → **Connect Project**
     con Production, Preview y Development. Según la integración, inyecta
     `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` o los nombres de Vercel KV
     `KV_REST_API_URL`/`KV_REST_API_TOKEN`; el cliente de `server/redis.ts` acepta
     **ambos** y usa siempre el token de escritura (`KV_REST_API_READ_ONLY_TOKEN`
     no sirve para guardar).
  2. **A mano**: crea la base en [console.upstash.com](https://console.upstash.com)
     (Free: 500.000 comandos/mes, 250 MB, 1 base), copia su *REST URL* y *REST Token*
     y pégalos en Vercel → *Project → Settings → Environment Variables* con los
     nombres `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (o los `KV_REST_API_*`)
     para los tres entornos.
  Después, **redeploy** (las variables solo se aplican a despliegues nuevos).
  ⚠️ La integración **“Redis”** del Marketplace es **Redis Cloud (Redis Inc)**: da una
  cadena TCP `REDIS_URL="rediss://…"`, que este cliente REST **no** puede usar.
- **Coste esperado**: una partida enviada usa ~10 comandos y cada visita al ranking
  ~5; el plan gratuito de Vercel (1M invocaciones/mes) y el de Upstash sobran para un
  proyecto personal.
- No hace falta `vercel.json`; si despliegas por CLI, basta `vercel` desde la raíz.
- **Web Analytics + Speed Insights** se inyectan automáticamente al cargar la app.
  Actívalos en el dashboard del proyecto en Vercel (Analytics → *Enable*) para
  empezar a ver tráfico y Web Vitals; en local solo se loguean en consola.

## Licencia

Distribuido bajo la licencia [MIT](LICENSE). Úsalo, modifícalo y compártelo libremente.
