# WarGame — Flujo de Juego (fuente de verdad)

Reglas y fases definidas por el autor del juego el 2026-12-27. **Si el código u otro documento contradice este, manda este.**

- Lo que el autor aún no ha definido está en la [sección 6](#6-sin-definir). No lo des por decidido: pregúntale antes de implementarlo.
- Lo que ya existe en el código y lo que falta está en la [sección 7](#7-estado-del-código).

---

## 1. Resumen

Varios países compiten durante una serie de rondas. En cada ronda responden una pregunta, consiguen misiles e información secreta sobre las ciudades rivales, negocian, reparten sus misiles y atacan por turnos.

- **Preparación (una vez):** fases 1 a 3, más el reparto de papeletas.
- **Ronda (se repite):** fases 4 a 13. Al terminar los ataques de todos los equipos, vuelve a empezar en la fase 4.
- **Número de rondas** = papeletas por equipo × número de equipos (5 × 4 = 20).

---

## 2. Fases

| # | Fase | Quién actúa | Tiempo | Termina cuando |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Formación de equipos | Todos | — | Los equipos están formados |
| 2 | Edición de ciudades | Todos los países | 60 s desde que el 60 % está listo | Todos los países tienen sus 25 ciudades |
| 3 | Misiles iniciales | Todos los países | **2 min** | Los 25 misiles están repartidos o se agota el tiempo |
| 4 | Lanzar pregunta | Game Master | — | El GM lanza la pregunta |
| 5 | Respuesta | Portavoz de cada país | **45 s** | Se agota el tiempo |
| 6 | Validación | Game Master | **15 s** (orientativos) | El GM valida las respuestas |
| 7 | Entrega de misiles | Automática | — | Inmediata |
| 8 | Espionaje | Países que han acertado | **45 s** | Pulsan Listo o se agota el tiempo |
| 9 | Debate | Todos | **5 min** como máximo | Todos pulsan Listo, lo corta el GM o se agota el tiempo |
| 10 | Decisión y asignación | Todos los países | **1 min** | Se agota el tiempo |
| 11 | Sorteo del orden | Automática (slots) | — | Sale un número |
| 12 | Ataques | Un país cada vez | 15 s por reasignación | Han atacado todos |
| 13 | Fin de ronda | Automática | — | Vuelve a la fase 4 o termina la partida |

### Fase 1 — Formación de equipos
- Los jugadores inician sesión, crean un país o se unen a uno.
- Cada equipo recibe un **número de orden según su llegada a la partida** (1, 2, 3, 4…). Se usa en la fase 11.
- Una vez empezada la partida no se crean países. Quien quiera **unirse a uno existente** necesita que lo acepte el **portavoz** de ese país. El GM también puede aceptarlo, por si el portavoz se queda sin conexión.
- No puede haber dos jugadores con el mismo nombre en un país.

### Fase 2 — Edición de ciudades
- Cada país pone nombre y tipo a sus 25 ciudades, con cupos exactos: 10 agrarias, 5 industriales, 5 urbanas, 3 tecnológicas y 2 petroleras.
- El tipo de cada ciudad es **secreto** para los demás países.

### Fase 3 — Misiles iniciales
- Cada país tiene **25 misiles** y los reparte entre defensa y ataque como quiera.
- Los de **defensa** se guardan en ciudades concretas.
- Los de **ataque** quedan reservados en la **cámara de ataque**, sin objetivo. No se les asigna ciudad hasta la fase 10.
- Al acabar los 2 minutos, lo que no se haya repartido pasa a **defensa**, en las ciudades propias con menos misiles.

### Fases 4 a 6 — Pregunta, respuesta y validación
- El GM lanza la pregunta; los equipos tienen 45 s para responder y el GM 15 s para validar.
- Si el GM no valida en 15 s, **se le espera**: el contador solo avisa.
- Acertar **no da puntos**: da misiles (fase 7) y espionaje (fase 8).

### Fase 7 — Entrega de misiles
- Cada equipo que ha acertado recibe tantos misiles como **ciudades industriales vivas** tenga.

### Fase 8 — Espionaje
- Cada equipo que ha acertado elige **una ciudad de cada uno de los países rivales** y descubre su tipo. Con 4 equipos, son 3 ciudades.
- Un botón **Listo** revela las ciudades elegidas.
- Solo se pueden elegir ciudades vivas que el equipo no conozca ya.
- Si se agotan los 45 s, el equipo pierde las ciudades que no haya elegido.
- Los equipos que han fallado esperan.

### Fase 9 — Debate
- Los jugadores hablan y pactan alianzas **fuera del ordenador**.
- La app les permite:
  - Tomar **notas** sobre los países rivales y sobre el suyo. Las comparte todo el equipo y cualquiera de sus miembros puede escribirlas y borrarlas.
  - Abrir las ciudades de cada país y ver los tipos que su equipo tiene guardados.
  - **Apuntar a mano** el tipo de una ciudad con la información que les cuente otro equipo.
- Lo apuntado a mano puede ser falso, porque otro equipo puede mentir. No debe confundirse con lo descubierto en el espionaje, y la app no debe avisar de si es correcto.
- Las notas y los tipos apuntados también se pueden usar en las demás fases, desde la pantalla de Inteligencia.

### Fase 10 — Decisión y asignación
- **Aviso de espionaje:** cada país ve en sus propias ciudades un símbolo que indica qué rival conoce su tipo. El símbolo es un ojo con el color o número del rival (diseño provisional). Ejemplo: si País 1 ha descubierto la Ciudad X de País 2, los jugadores de País 2 ven en Ciudad X la marca de País 1.
- Cada país decide qué hacer con los misiles de su cámara de ataque y con los recién recibidos si ha acertado:
  - **Defensa:** se asignan a las ciudades propias que quiera.
  - **Ataque:** se elige país y ciudad objetivo.
- El país rival se ve **oculto**, salvo la información que el equipo tenga de él.
- También se pueden **mover misiles de defensa** de una ciudad propia a otra.
- Al acabar el minuto, los misiles de ataque **sin objetivo pasan a defensa**, en las ciudades propias con menos misiles.

### Fase 11 — Sorteo del orden
- **Papeletas:** cada equipo recibe 5 (el GM puede cambiar la cantidad, de 1 a 10, antes de empezar la partida). Son números únicos del 1 al total de rondas: con 4 equipos, del 1 al 20. Las ve todo el mundo.
- Unas **ruedas tipo slots** muestran un número. El equipo que tiene esa papeleta ataca primero.
- Cada papeleta sale **una sola vez**: al salir, el número desaparece de la ruleta y se tacha en las papeletas del equipo.
- Después siguen los demás por **número de orden de llegada**, dando la vuelta: si empieza el 2, siguen 3, 4 y 1.

### Fase 12 — Ataques
- Los equipos atacan **de uno en uno**, en el orden del sorteo.
- Cada misil de ataque se resuelve por separado:
  1. Si la ciudad tiene misiles de defensa, sale uno y gira una **ruleta** con el % de acertar y de fallar.
  2. Si acierta, el misil de ataque queda destruido.
  3. Si falla, sale el siguiente misil de defensa y se repite la ruleta, hasta que uno acierte o no queden más.
  4. Si ninguno lo para, o la ciudad no tenía defensa, la ciudad queda **destruida**.
- Los misiles de defensa que salen **se gastan siempre**, acierten o fallen. El de ataque también se gasta.
- Por tanto, una ciudad solo cae cuando se ha quedado sin misiles de defensa.
- El % de acertar es la **probabilidad de defensa** del país atacado en ese momento:

  | Ciudades tecnológicas vivas | 3 | 2 | 1 | 0 |
  | :--- | :-: | :-: | :-: | :-: |
  | Probabilidad de parar el misil | 80 % | 70 % | 50 % | 25 % |

- **Puntos:** al destruir una ciudad, el atacante gana los puntos de su tipo y el país atacado los pierde. La puntuación **nunca baja de 0**.

  | Agraria | Industrial | Urbana | Tecnológica | Petrolera |
  | :-: | :-: | :-: | :-: | :-: |
  | 1 | 3 | 5 | 4 | 4 |

- **Reasignación:** si la ciudad objetivo cae antes de gastar todos los misiles asignados (por ejemplo, 15), los sobrantes van a otra ciudad de **cualquier país rival**. El atacante tiene **15 s** para elegirla; si se agotan, se reparten al azar entre las ciudades vivas del mismo país atacado, o entre las de los demás rivales si a ese ya no le quedan. Los misiles de ataque **no pueden volver a defensa**.
- También se reasignan los misiles cuyo objetivo ya había destruido otro equipo antes de su turno.
- **Notificación:** por cada ciudad destruida, el resto de equipos y el GM ven un aviso emergente al estilo de las notificaciones de Steam.

### Fase 13 — Fin de ronda
- Cuando han atacado todos los equipos, se muestra el informe 15 s (el GM puede acortarlo) y empieza otra ronda con una nueva pregunta.
- Un país sin ciudades sigue respondiendo preguntas y atacando.
- La partida acaba al agotarse las papeletas. **Gana el país con más puntos**; si hay empate, el que tenga más ciudades vivas.

---

## 3. Animaciones de combate (diseño por determinar)

1. Lanzamiento.
2. Defensa, con la ruleta de acierto o fallo por cada misil que sale. Dura unos 2 s, y menos si hay muchas seguidas.
3. Destrucción, una distinta por tipo: petrolera, industrial, urbana, agraria y tecnológica.
4. Descenso de la probabilidad de defensa (al perder una tecnológica).
5. Reasignación de misiles.
6. **+X puntos** para el equipo que ha destruido la ciudad.
7. **−X puntos** para el país que la ha perdido.

---

## 4. Vida de los misiles

```
25 iniciales / premio por acierto
   ├─► Defensa: guardado en una ciudad propia
   │      ├─ se puede mover a otra ciudad en la fase 10
   │      └─ se gasta al salir contra un misil enemigo
   └─► Cámara de ataque: sin objetivo
          ├─ fase 10 con objetivo → se lanza en la fase 12
          ├─ fase 10 sin objetivo → pasa a defensa
          └─ su objetivo cae antes → se reasigna a otra ciudad (15 s), nunca a defensa
```

---

## 5. Información secreta

| Dato | Quién lo ve |
| :--- | :--- |
| Tipo de una ciudad viva | Su país, el GM y los equipos que la han descubierto |
| Tipo de una ciudad destruida | Todos (los puntos ya lo delatan) |
| Misiles, defensas y objetivos | Su país y el GM |
| Respuesta de un país a la pregunta | Su país y el GM. Los demás solo ven si acertó, tras la validación |
| Tipos apuntados a mano y notas | Solo el equipo que los escribe (tampoco el GM) |
| Qué rival conoce una ciudad | El país dueño de la ciudad, desde la fase 10 |
| Nombre de las ciudades y si están destruidas | Todos |

El servidor debe enviar a cada jugador **solo lo que puede ver**. Ocultarlo únicamente en la pantalla permite hacer trampas desde el navegador. De eso se encarga `viewFor` en `src/worker.js`.

---

## 6. Sin definir

Ahora mismo no queda ninguna duda abierta. Si aparece alguna, anótala aquí y pregúntale al autor antes de implementar la fase afectada.

**Duración:** los tiempos fijos de una ronda suman 7 min 45 s sin contar los ataques. Con 20 rondas son más de 2 h 35 min.

---

## 7. Estado del código

Actualizar esta tabla al terminar cada fase.

| Fase | Estado | Qué falta o hay que cambiar |
| :-: | :-: | :--- |
| 1–9 | ✅ | — |
| 10 | ✅ | Diseño del aviso de espionaje provisional |
| 11 | ✅ | Diseño de las ruedas provisional |
| 12 | ✅ | Mecánica completa. Faltan las animaciones de la sección 3; lo que hay es provisional |
| 13 | ✅ | — |
| Secretos | ✅ | — |

### Máquina de estados

- `state.phase` en `src/worker.js`: `teams` → `cities` → `initial_missiles` → (`question` → `answer` → `grading` → `spying` → `debate` → `decision` → `draw` → `attack`) por cada ronda → `finished`.
- `advancePhase` es el **único sitio** que decide qué fase sigue y qué ocurre al cerrar cada una. `PHASE_SECONDS` tiene los tiempos.
- `state.phaseEndsAt` marca el final de la fase; la `alarm` del servidor la cierra. En `grading` no hay alarma: se espera al GM.
- Si nadie acierta, la fase `spying` se salta.
- **Combate** (`attack`): avanza por pasos en `state.combat.step`, y `stepCombat` decide el siguiente: `turn` → `launch` → `roll` (uno por defensa) → `intercepted` o `destroyed` → … → `done`, con `reassign` si el objetivo ya ha caído. `COMBAT_SECONDS` tiene los tiempos, que se acortan cuando hay muchos misiles seguidos. `combat.seq` cambia en cada paso y sirve para lanzar cada animación una sola vez.
- En `public/app.js`, `PHASES` define la pantalla y los textos de cada fase, y `followPhase` cambia de pantalla.
