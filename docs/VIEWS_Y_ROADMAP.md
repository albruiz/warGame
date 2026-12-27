# WarGame Web (Cloudflare) — Definición de Views y Roadmap

> Las fases y reglas del juego están en [FLUJO_DE_JUEGO.md](FLUJO_DE_JUEGO.md). Si algo de aquí lo contradice, manda aquel.

Documento vivo con la arquitectura de vistas para la versión web multijugador en tiempo real (desplegada en **Cloudflare**).

---

## 1. Arquitectura Web Recomendada (Cloudflare)

Para soportar salas por código, edición simultánea de ciudades en tiempo real, timers sincronizados (1 min y 45 s) y envío de respuestas al Game Master:

- **Frontend:** Cloudflare Pages (HTML/CSS/JS o SPA ligera).
- **Backend + Tiempo Real:** Cloudflare Workers + **Durable Objects** (WebSockets) — un Durable Object por partida (`matchCode`) que mantiene el estado autoritativo de países, ciudades, estados `Ready`, timers y respuestas.

---

## 2. Views Definidas (Bloque Actual)

### View 1: Creación y Unión a Partida (Lobby Inicial)
- **Crear partida:** Genera un **código único de partida** y un **link de unión** compartible.
- **Acceso por link / pantalla de entrada:** Pregunta al usuario si desea:
  1. **Crear un nuevo país:** Pide el nombre del país y genera un **link de invitación de país** para que el resto de miembros de su equipo se unan directamente.
  2. **Unirse a un país existente:** Pide el **código de partida** (o entra directo mediante el link de país) y permite elegir/unirse al equipo.

### View 2: Panel de País — Asignación de Ciudades (Tiempo Real)
- Listado único de **25 ciudades** compartido en tiempo real por todos los jugadores del mismo país.
- **Cupos estrictos (obligatorios al completar):**
  - 🌾 **10** Agrarias
  - 🏭 **5** Industriales
  - 🏙️ **5** Urbanas
  - ⚡ **3** Tecnológicas
  - 🛢️ **2** Petroleras
- **Reglas de validación:**
  - Ningún nombre de ciudad puede repetirse dentro del mismo país (independientemente del tipo).
  - No se permite superar el límite de ningún tipo (p. ej., máximo 10 agrarias, 5 industriales, etc.).
  - Cualquier miembro del país puede crear/nombrar ciudades y asignarles tipo; todos ven los cambios en tiempo real.

### View 2B: Mapa Aleatorio de 25 Zonas (Isla de País)
- Generación aleatoria de un mapa tipo isla/península (aislado visualmente de otros países) dividido en **25 regiones/ciudades**.
- Permite asignar los nombres y tipos de las 25 ciudades a las zonas del mapa.
- **Opciones técnicas recomendadas para el mapa:**
  - *Opción 1 (Más ágil y 100% web):* **SVG interactivo procedural con Voronoi** (p. ej. `d3-delaunay` + ruido Simplex para silueta de isla). Permite clics por región, colores por tipo y carga instantánea en Cloudflare.
  - *Opción 2 (Estilo visual / 3D):* **Blender** para renderizar modelos/escenas o exportar `.glb` y cargarlos con **Three.js** (o renders isométricos 2D con overlays clicables en SVG).

### View 3: Pantalla de Espera (Ready + Designación de Portavoz)
- Al completar las 25 ciudades el país pasa a **Listo** automáticamente y todo el equipo salta a esta pantalla. Al pulsar **Listo / Ready** manualmente, se valida que las 25 ciudades estén completas y con los cupos exactos (10/5/5/3/2).
- Muestra la lista de todos los países de la partida y su estado (`Listo` / `Pendiente`).
- **Regla del 60%:** Cuando al menos el **60% de los países** están listos:
  - Arranca un **temporizador de 1 minuto (60s)**.
  - Aparece un **pop-up de aviso** a todos los equipos pendientes.
  - Si al llegar a `00:00` algún país no ha terminado, se ejecuta una función que **completa aleatoriamente** los nombres y asignaciones restantes.
- **Designación de Portavoz:** Cada equipo elige en esta pantalla a **un usuario (por nombre de usuario)** como responsable de responder a las preguntas.

### View 4: Panel del Game Master y Fase de Preguntas
- **View del Game Master (GM):**
  - Panel de estado global de todos los países (listos, pendientes, progreso de ciudades, portavoz asignado).
  - Control para iniciar la partida y **lanzar cada pregunta**.
  - Recepción en vivo de las respuestas de cada equipo y botones para **marcar quién ha acertado y quién ha fallado**.
- **View de Respuesta (Jugadores):**
  - Al lanzar la pregunta el GM, arranca una **cuenta atrás de 45 segundos**.
  - El **portavoz designado** de cada equipo envía la respuesta antes de que termine el tiempo (el resto del equipo puede ver la pregunta/estado).

### View 5: Centro de Misiles (Defensa y Ataque)
- **Estado de las ciudades:** cada ciudad está **viva** o **destruida**. Una ciudad destruida pierde sus defensas y deja de contar para los bonus de su tipo.
- **Misiles:** cada país empieza con **25**. Por cada respuesta que el GM marca como acertada recibe tantos como **ciudades industriales vivas** tenga.
- **Reparto:** cada misil sin asignar se guarda como defensa en una ciudad propia o se apunta a una ciudad enemiga (banca de ataque).
- **Probabilidad de defensa** según las ciudades tecnológicas vivas: 3 → **80%**, 2 → **70%**, 1 → **50%**, 0 → **25%**. Contra cada misil salen defensas hasta que una acierte o se acaben.

### View 6: Inteligencia
- Muestra lo que el país sabe de cada rival: mapa con los tipos conocidos y lista de ciudades descubiertas.
- En la fase de espionaje, los países que han acertado eligen aquí una ciudad de cada rival.
- Tiene las notas del equipo sobre cada país y permite apuntar a mano el tipo de una ciudad (✏️), sin confundirlo con lo espiado.
- Es la pantalla del debate y se puede consultar en cualquier momento desde Misiles.

### View 7: Sala de Guerra (Sorteo y Combate)
- La ven los jugadores y el GM, que puede volver a su panel.
- **Escenario:** ruedas del sorteo y cada paso del combate (lanzamiento, ruleta de defensa, resultado y puntos).
- **Orden de ataque:** países con sus papeletas; las que ya han salido, tachadas.
- **Mapa** del país atacado. Al reasignar, el atacante elige aquí el nuevo objetivo.
- **Informe de combate** de la ronda.

### Herramienta de Desarrollo: Partida Simulada (no va en el producto final)
- Botón **"Lanzar partida simulada"** en la pantalla principal: crea una partida con 4 equipos de 2 o 3 jugadores y una barra superior para cambiar entre las pantallas del GM y de cada jugador, y para saltar fases.
- Solo aparece al abrir la app en local (`localhost` / `127.0.0.1`).
- Para retirarla: borrar `public/dev.js` y el bloque "Herramientas de desarrollo" al final de `public/app.js`.

---

## 3. Lista de Pendientes

### 🎨 Parte Visual (en curso)
El autor dio por buena la funcionalidad el 2026-12-27. Lo siguiente es el diseño.
- [ ] **Animaciones de combate** (sección 3 del [flujo de juego](FLUJO_DE_JUEGO.md)). Decidir antes el motor del mapa.
- [ ] **Diseño de las ruedas del sorteo y de la ruleta de defensa.**
- [ ] **Símbolo del aviso de espionaje.**
- [ ] **Pantalla de victoria:** ahora el ganador solo sale en una línea arriba.
- [ ] **Puntos perdidos:** no mostrar «−0» cuando el país atacado no tenía puntos.

### 🗺️ Mapa
- [ ] **Definición final del motor gráfico del mapa** (Voronoi SVG vs. Blender/Three.js).
- [ ] **Blender 3D — Ciudades Petroleras:** Probar a modelar en Blender el diseño detallado de las ciudades petroleras (`🛢️`).

### ✅ Hecho
- [x] Paso automático a la pantalla de espera al completar las 25 ciudades.
- [x] Pregunta con 45 s, respuesta del portavoz y validación del GM.
- [x] Misiles: 25 iniciales, premio por acierto, defensas, objetivos, probabilidad de defensa y puntos por ciudad destruida.
- [x] Ciudades vivas o destruidas e informe de combate.
- [x] Máquina de estados: fases, temporizadores, rondas y final de partida controlados por el servidor.
- [x] Misiles iniciales con cámara de ataque, mover defensas y paso automático a defensa.
- [x] Estado secreto: cada jugador recibe solo lo que puede ver, y solo actúa en nombre de su país.
- [x] Espionaje, pantalla de Inteligencia y aviso de ciudades espiadas.
- [x] Debate: notas del equipo y tipos apuntados a mano.
- [x] El portavoz valida a quien se une con la partida empezada.
- [x] Recuperación de la sesión al recargar o perder la conexión.
- [x] Validación con contador de 15 s.
- [x] Papeletas y sorteo del orden de ataque.
- [x] Ataques por turnos con ruleta de defensa, reasignación en 15 s y avisos de ciudades destruidas.
- [x] Partida simulada para desarrollo, con botón para saltar fases.

### 🧹 Antes de Publicar el Producto Final
- [ ] **Probar con gente real** y varios dispositivos.
- [ ] **Revisar el juego en móvil.**
- [ ] **Desplegar en Cloudflare.**
- [ ] **Retirar la partida simulada** (`public/dev.js` y su bloque en `public/app.js`).
