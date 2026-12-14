---
name: wargame-project
description: >-
  Guía de arquitectura, convenciones y flujo de trabajo del proyecto WarGame.
  Léela siempre antes de editar o añadir funcionalidades a cualquier archivo de este proyecto.
---

# WarGame — Guía del Proyecto

Aplicación web estática (sin servidor ni bundler) para gestionar partidas de **WarGame**, compuesta por un marcador principal para el director de partida, un registro sincronizado de ciudades y un panel independiente para comandantes/jugadores.

---

## 1. Stack y Principios Técnicos

- **Tecnologías:** HTML5, CSS3 y JavaScript vanilla (ES6+). Sin dependencias de Node/npm ni pasos de compilación.
- **Ejecución:** Se abre directamente en el navegador mediante los lanzadores `.bat` o abriendo los `.html` localmente.
- **Idioma de la interfaz:** Español.
- **Persistencia:** `localStorage` del navegador + exportación/importación manual en formato `.json`.
- **Estilo visual:** Tema oscuro con *glassmorphism* (`.glass-card`, `.glass-panel`, fondos animados `.bg-shape-*`), tipografía `Outfit` (Google Fonts) y variables CSS definidas en `style.css`.

---

## 2. Mapa de Archivos

| Archivo | Rol |
| :--- | :--- |
| `docs/VIEWS_Y_ROADMAP.md` | Definición de todas las views de la nueva versión web (Cloudflare) y lista de pendientes para futuras sesiones. **Leer siempre al planificar nuevas pantallas.** |
| `Lanzar_WarGame.bat` | Lanzador de Windows que abre `pages/index.html`. |
| `Lanzar_Jugador.bat` | Lanzador de Windows que abre `pages/jugador.html`. |
| `pages/index.html` | Marcador principal (*WarGame Scoreboard*): configuración de jugadores, contador de rondas, 3 temporizadores de fase (`00:30`, `02:00`, `05:00`) y cuadrícula de juego. |
| `pages/ciudades.html` | Registro individual de ciudades por jugador con pestañas, sincronizado automáticamente con `localStorage`. Incluye estilos y lógica embebidos. |
| `pages/jugador.html` | Panel de Comandante con dos vistas: **Fase 1 (Registro de Nación)** con nombre y estandarte/bandera, y **Fase 2 (Gestión de Ciudades)** hasta 25 ciudades. |
| `js/script.js` | Lógica del marcador principal: estado global en `localStorage` (`wargame_save`), clase `GameTimer`, renderizado del tablero e importación/exportación `.json`. |
| `js/jugador.js` | Lógica del panel de jugador: estado (`countryName`, `countryFlag` en Base64, `cities`), validación, contadores de balance, notificaciones toast y exportación de perfil. |
| `css/style.css` | Estilos base compartidos, variables CSS (`--primary`, `--glass-bg`, `--glass-border`, `--text-main`, `--text-muted`, etc.) y layout del marcador. |
| `css/jugador.css` | Estilos específicos del panel de comandante (complementa a `css/style.css`). |

---

## 3. Reglas de Dominio (Tipos de Ciudad)

Cada nación puede registrar hasta **25 ciudades** (`MAX_CITIES = 25`), clasificadas en 5 tipos fijos:

| ID interno | Nombre | Icono | Atributos en UI |
| :--- | :--- | :---: | :--- |
| `agrarias` | Agraria | 🌾 | `10 def · +1 pt` |
| `industriales` | Industrial | 🏭 | `5 def · Misiles` |
| `urbanas` | Urbana | 🏙️ | `5 def · +5 pts` |
| `tecnologicas` | Tecnológica | ⚡ | `3 def · +4 pts · Ruleta` |
| `petroleras` | Petrolera | 🛢️ | `2 def · +4 pts` |

> Si se modifica algún tipo, icono o regla de puntuación, mantener la coherencia entre `pages/jugador.html`, `js/jugador.js`, `pages/ciudades.html` y `js/script.js`.

---

## 4. Checklist Antes y Después de Editar

1. **Sin dependencias externas innecesarias:** Mantener todo funcional abriendo los archivos `.html` directamente con `file://`.
2. **Compatibilidad de guardado:** No romper la estructura de `localStorage` (`wargame_save` y claves del jugador) ni el formato `.json` exportado sin ofrecer migración o valores por defecto seguros.
3. **Coherencia visual:** Reutilizar las variables CSS de `css/style.css` y la estética táctica/glassmorphism existente.
4. **Sincronización entre vistas:** Si cambias datos de jugadores o ciudades en `js/script.js` o `pages/ciudades.html`, verifica que ambas vistas sigan leyendo y escribiendo el mismo esquema.
5. **Verificación:** Comprobar los cambios abriendo la vista afectada (`pages/index.html`, `pages/jugador.html` o `pages/ciudades.html`) y revisando que no haya errores en consola.
