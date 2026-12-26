---
name: wargame-project
description: >-
  Guía de arquitectura, convenciones y flujo de trabajo del proyecto WarGame.
  Léela siempre antes de editar o añadir funcionalidades a cualquier archivo de este proyecto.
---

# WarGame — Guía del Proyecto

Juego multijugador por equipos en tiempo real. **Antes de tocar cualquier mecánica, lee `docs/FLUJO_DE_JUEGO.md`**: es la fuente de verdad de las fases, reglas y dudas por resolver.

Hay dos versiones en el repositorio:

- **Versión web (activa):** `src/` y `public/`. Todo lo nuevo va aquí.
- **Versión antigua (local):** `pages/`, `js/`, `css/` y los `.bat`. Funciona sin servidor. No tocarla salvo que se pida.

---

## 1. Versión web

- **Servidor:** Cloudflare Workers con un Durable Object (`GameRoom`) por partida, que guarda el estado y decide las reglas. Comunicación por WebSocket.
- **Cliente:** HTML, CSS y JavaScript vanilla, sin framework ni compilación.
- **Arrancar en local:** `npx wrangler dev --port 8787` y abrir `http://localhost:8787`.
- **Desplegar:** `npm run deploy`. Solo si el usuario lo pide.

| Archivo | Rol |
| :--- | :--- |
| `docs/FLUJO_DE_JUEGO.md` | Fases, reglas, dudas sin definir y estado del código. |
| `docs/VIEWS_Y_ROADMAP.md` | Pantallas y lista de tareas. |
| `src/worker.js` | Rutas HTTP y `GameRoom`: acciones de los jugadores, temporizadores (`alarm`) y combate. |
| `public/index.html` | Todas las pantallas, una `<section class="view">` por cada una. |
| `public/app.js` | Conexión, dibujado de pantallas (`render`) y eventos. |
| `public/styles.css` | Estilos y variables CSS. |
| `public/dev.js` | Partida simulada con 4 equipos. **Solo desarrollo**, no va en el producto final. |
| `blender/`, `public/models/` | Pruebas del mapa en 3D. |

### Convenciones

1. **Decide el servidor:** valida cada acción en `src/worker.js`. El cliente solo pide y dibuja; los temporizadores y el azar también van en el servidor.
2. **Información secreta:** cada conexión recibe el estado filtrado por `viewFor`. Si añades un dato que no deban ver los rivales, fíltralo ahí. Las acciones se comprueban contra la identidad de la conexión, no contra lo que diga el cliente.
   Al unirse, cada jugador recibe una clave (`state.sessions`; la del GM es `gmKey`) con la que recupera su sesión al recargar. Nunca debe llegar a otros jugadores.
3. **Partidas guardadas:** al añadir campos al estado, complétalos en `normalizeState` para no romper partidas en curso.
4. **Valores duplicados:** los cupos (`QUOTAS`) y las probabilidades (`DEFENSE_CHANCE`) están en `src/worker.js` y en `public/app.js`. Cámbialos en los dos.
5. **Textos de usuarios:** pásalos por `esc()` antes de insertarlos con `innerHTML`.
6. **Estilo visual:** tema oscuro con *glassmorphism*, tipografía `Outfit` y las variables y clases de `public/styles.css`.
7. **Idioma:** interfaz y documentación en español.

### Verificar un cambio

Con el servidor local en marcha, pulsar **🧪 Lanzar partida simulada** en la pantalla principal y recorrer la fase afectada como Game Master y como varios jugadores. Revisar que no haya errores en la consola.

---

## 2. Tipos de ciudad

25 ciudades por país, con cupos exactos:

| ID interno | Nombre | Icono | Cupo | Puntos | Efecto mientras está viva |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `agrarias` | Agraria | 🌾 | 10 | 1 | — |
| `industriales` | Industrial | 🏭 | 5 | 3 | +1 misil por cada pregunta acertada |
| `urbanas` | Urbana | 🏙️ | 5 | 5 | — |
| `tecnologicas` | Tecnológica | ⚡ | 3 | 4 | Sube la probabilidad de defensa |
| `petroleras` | Petrolera | 🛢️ | 2 | 4 | — |

Al destruir una ciudad, el atacante gana sus puntos y el país atacado los pierde.

---

## 3. Versión antigua

| Archivo | Rol |
| :--- | :--- |
| `Lanzar_WarGame.bat`, `Lanzar_Jugador.bat` | Abren `pages/index.html` y `pages/jugador.html`. |
| `pages/index.html`, `js/script.js` | Marcador del director de partida y temporizadores. |
| `pages/ciudades.html` | Registro de ciudades por jugador. |
| `pages/jugador.html`, `js/jugador.js` | Panel de comandante. |
| `css/style.css`, `css/jugador.css` | Estilos. |

Si se pide tocarla: debe seguir funcionando con `file://`, sin dependencias, y sin romper los datos de `localStorage` (`wargame_save` y las claves del jugador) ni el `.json` exportado.
