# WarGame Web (Cloudflare) — Definición de Views y Roadmap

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
- Al pulsar **Listo / Ready**, se valida que las 25 ciudades estén completas y con los cupos exactos (10/5/5/3/2).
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

---

## 3. Lista de Pendientes

### 📅 Para Mañana
- [ ] **Transición automática a Pantalla de Espera:** Al completar el nombre y tipo de las 25 ciudades (o marcar Listo), salir automáticamente de la zona de edición y pasar a la pantalla de espera.
- [ ] **Interfaz de Preguntas** (mejoras/flujo completo de preguntas y respuestas).
- [ ] **Anotaciones en otros países** (notas privadas del equipo sobre otros países y sus ciudades).
- [ ] **Interfaz de Misiles:**
  - Defensa y Ataque.
  - Asignación de misiles.
  - Eliminación de misiles.
  - Interfaz de lanzamiento.

### 🗓️ Para Otro Día (Lógica y Resolución de Combate)
- [ ] **Lanzamiento de misiles** (ejecución y resolución de impactos).
- [ ] **Lanzamiento de defensas** (activación y cobertura).
- [ ] **Porcentaje de defensa del país** (cálculo y visualización en tiempo real).
- [ ] **Resolución de daños** (ciudades destruidas/afectadas en mapa y panel del Game Master).
- [ ] **Definición final del motor gráfico del mapa** (Voronoi SVG vs. Blender/Three.js).
- [ ] **Blender 3D — Ciudades Petroleras:** Probar a modelar en Blender el diseño detallado de las ciudades petroleras (`🛢️`).
