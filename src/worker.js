import { DurableObject } from "cloudflare:workers";

const QUOTAS = {
  agrarias: 10,
  industriales: 5,
  urbanas: 5,
  tecnologicas: 3,
  petroleras: 2,
};

const TOTAL_CITIES = 25;
const INITIAL_MISSILES = 25;

// Probabilidad de interceptar un misil según las ciudades tecnológicas vivas (0, 1, 2, 3)
const DEFENSE_CHANCE = [0.25, 0.5, 0.7, 0.8];

// Puntos que gana el atacante y pierde el atacado al caer una ciudad
const CITY_POINTS = { agrarias: 1, industriales: 3, urbanas: 5, tecnologicas: 4, petroleras: 4 };

const BALLOTS_PER_TEAM = 5;

// Segundos de cada fase con temporizador. En "grading" solo avisa: siempre se espera al GM.
const PHASE_SECONDS = {
  initial_missiles: 120,
  answer: 45,
  grading: 15,
  spying: 45,
  debate: 300,
  decision: 60,
  draw: 8,
};

// Segundos de cada paso del combate (ver stepCombat)
const COMBAT_SECONDS = {
  turn: 2.5,
  launch: 1.2,
  roll: 2,
  intercepted: 1.5,
  destroyed: 2.5,
  reassign: 15,
  done: 15,
};

// Fases que el GM puede dar por terminadas con su botón
const GM_ADVANCE_PHASES = ["teams", "grading", "debate", "attack"];

function aliveCount(country, type) {
  return country.cities.filter((c) => c.alive && c.type === type).length;
}

function newCity(name, type, zoneIndex) {
  return {
    id: generateCode(8),
    name,
    type,
    zoneIndex,
    alive: true,
    defense: 0, // misiles de defensa almacenados
    defenseNew: 0, // de ellos, los colocados desde el último lanzamiento (aún retirables)
  };
}

// Partidas guardadas antes de existir los misiles: completa los campos que faltan
function normalizeState(state) {
  state.salvos ??= [];
  state.round ??= 1;
  state.sessions ??= {};
  state.drawn ??= [];
  state.draw ??= null;
  if (state.phase === "attack" && !state.combat) state.combat = { order: [], turn: 0, seq: 0, step: "done" };
  state.combat ??= null;
  state.ballots ??= BALLOTS_PER_TEAM;
  state.phaseEndsAt ??= null;
  if (state.phase === "setup") state.phase = "cities";
  for (const country of Object.values(state.countries)) {
    country.missiles ??= INITIAL_MISSILES;
    country.attacks ??= [];
    country.chamber ??= 0;
    country.phaseReady ??= false;
    country.intel ??= {};
    country.spyPicks ??= {};
    country.notes ??= [];
    country.marks ??= {};
    country.joinRequests ??= [];
    country.tickets ??= [];
    country.order ??= Object.keys(state.countries).indexOf(country.id) + 1;
    for (const city of country.cities) {
      city.alive ??= true;
      city.defense ??= 0;
      city.defenseNew ??= 0;
    }
  }
  if (state.phase !== "teams" && Object.values(state.countries).every((c) => !c.tickets.length)) dealTickets(state);
  return state;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Reparte entre los países los números del 1 al total de rondas
function dealTickets(state) {
  const countries = Object.values(state.countries);
  const numbers = shuffle(Array.from({ length: state.ballots * countries.length }, (_, i) => i + 1));
  countries.forEach((c, i) => {
    c.tickets = numbers.slice(i * state.ballots, (i + 1) * state.ballots).sort((a, b) => a - b);
  });
}

const RANDOM_CITY_POOL = [
  "Alejandría", "Babilonia", "Cartago", "Delfos", "Esparta",
  "Fénix", "Génova", "Heliópolis", "Ítaca", "Jericó",
  "Kiev", "Lión", "Menfis", "Nínive", "Olimpia",
  "Palmira", "Quito", "Rodas", "Siracusa", "Tebas",
  "Ur", "Valhalla", "Wessex", "Xanadú", "York",
  "Zama", "Aethelgard", "Borealis", "Caledonia", "Drakoria",
  "Eldoria", "Fortaleza Norte", "Galaad", "Hesperia", "Iliria",
  "Kaldor", "Lumen", "Mirador", "Nova Terra", "Orbis",
  "Puerto Sol", "Roca Negra", "Solaria", "Trident", "Vanguardia"
];

function generateCode(length = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

// Estado tal y como lo puede ver una conexión: el GM lo ve todo, un jugador ve su país completo
// y de los rivales solo lo público más lo que su país ha espiado. Todo dato nuevo que deba ser
// secreto se tiene que filtrar aquí.
function viewFor(state, who) {
  const { gmKey, sessions, questionHistory, ...visible } = state;
  if (who.role === "gm") {
    // Las notas y los tipos apuntados son privados de cada equipo
    const countries = {};
    for (const { notes, marks, ...c } of Object.values(state.countries)) countries[c.id] = c;
    return { ...visible, viewer: "gm", countries, questionHistory };
  }

  const mine = state.countries[who.countryId];
  const noticePhase = ["decision", "draw", "attack", "finished"].includes(state.phase);

  const countries = {};
  for (const c of Object.values(state.countries)) {
    if (c === mine) {
      // Aviso de espionaje: qué rivales conocen cada ciudad. Se muestra a partir de la decisión
      const cities = c.cities.map((city) => ({
        ...city,
        knownBy: Object.values(state.countries)
          .filter((r) => {
            const round = r.intel[city.id];
            return round && (round < state.round || noticePhase);
          })
          .map((r) => r.id),
      }));
      countries[c.id] = { ...c, cities };
      continue;
    }
    countries[c.id] = {
      id: c.id,
      name: c.name,
      order: c.order,
      members: c.members,
      spokesperson: c.spokesperson,
      score: c.score,
      ready: c.ready,
      phaseReady: c.phaseReady,
      tickets: c.tickets,
      cities: c.cities.map((city) => {
        const seen = { id: city.id, name: city.name, zoneIndex: city.zoneIndex, alive: city.alive };
        // Al caer una ciudad, sus puntos ya delatan el tipo a todo el mundo
        if (!city.alive || mine?.intel[city.id]) seen.type = city.type;
        return seen;
      }),
    };
  }

  let currentQuestion = state.currentQuestion;
  if (currentQuestion) {
    // De los rivales solo se sabe si han acertado, y nunca antes de cerrar la validación
    const closed = !["answer", "grading"].includes(state.phase);
    const answers = {};
    for (const [id, answer] of Object.entries(currentQuestion.answers)) {
      if (id === who.countryId) answers[id] = answer;
      else if (closed) answers[id] = { status: answer.status };
    }
    currentQuestion = { ...currentQuestion, answers };
  }

  return { ...visible, viewer: mine ? "player" : null, countries, currentQuestion };
}

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.stateData = null;
  }

  async loadState() {
    if (this.stateData) return this.stateData;
    const stored = await this.ctx.storage.get("matchState");
    if (stored) {
      this.stateData = normalizeState(stored);
    } else {
      this.stateData = {
        matchCode: "",
        // teams → cities → initial_missiles → (question → answer → grading → spying →
        // debate → decision → draw → attack), que se repite cada ronda → finished
        phase: "teams",
        phaseEndsAt: null,
        sessions: {}, // claves para recuperar la sesión: { key: { countryId, username } }
        round: 1,
        ballots: BALLOTS_PER_TEAM, // papeletas por equipo
        drawn: [], // números que ya han salido
        draw: null, // sorteo de esta ronda: { number, countryId }
        combat: null, // combate en curso, ver startCombat
        dev: false, // partida creada en local: permite saltar fases
        countries: {},
        countdown60Triggered: false,
        currentQuestion: null,
        questionHistory: [],
        salvos: [], // resultados de los lanzamientos ya ejecutados
      };
    }
    return this.stateData;
  }

  async saveState() {
    await this.ctx.storage.put("matchState", this.stateData);
  }

  // Cada conexión recibe solo lo que puede ver
  async broadcastState(extra = {}) {
    const state = await this.loadState();
    const now = Date.now();
    const cache = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      const who = ws.deserializeAttachment() || {};
      const key = who.role === "gm" ? "gm" : who.countryId || "";
      if (!cache.has(key)) {
        cache.set(key, JSON.stringify({ type: "state", state: viewFor(state, who), now, ...extra }));
      }
      try {
        ws.send(cache.get(key));
      } catch {
        // Ignore closed sockets
      }
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const state = await this.loadState();

    if (url.pathname.endsWith("/init") && request.method === "POST") {
      const body = await request.json();
      if (!state.matchCode) {
        state.matchCode = body.matchCode;
        state.dev = Boolean(body.dev);
        state.gmKey = body.gmKey;
        await this.saveState();
      }
      return Response.json({ ok: true });
    }

    if (url.pathname.endsWith("/state") && request.method === "GET") {
      return Response.json({ ok: true, state: viewFor(state, {}) });
    }

    if (request.headers.get("Upgrade") === "websocket") {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify({ type: "state", state: viewFor(state, {}), now: Date.now() }));
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response("Not found", { status: 404 });
  }

  async webSocketMessage(ws, message) {
    const state = await this.loadState();
    let data;
    try {
      data = JSON.parse(message);
    } catch {
      ws.send(JSON.stringify({ type: "error", message: "JSON inválido" }));
      return;
    }

    const sendError = (msg) => ws.send(JSON.stringify({ type: "error", message: msg }));

    // Quién es esta conexión: { role: "gm" } o { role: "player", countryId, username }
    const who = ws.deserializeAttachment() || {};
    const action = String(data.action || "");
    if (action.startsWith("gm_")) {
      if (who.role !== "gm") return sendError("Solo el Game Master puede hacer eso.");
    } else if (["resume_session", "create_country", "join_country"].includes(action)) {
      if (who.pending) return sendError("Ya has pedido unirte. Espera a que te acepten.");
      if (who.role) return sendError("Ya estás dentro de la partida.");
    } else if (action === "answer_join_request" && who.role === "gm") {
      // El GM también puede aceptar, por si el portavoz se ha quedado sin conexión
    } else if (action !== "dev_skip_phase") {
      if (!who.countryId || data.countryId !== who.countryId) {
        return sendError("Solo puedes actuar en nombre de tu país.");
      }
    }

    switch (action) {
      // Vuelve a entrar tras recargar o perder la conexión, con la clave que recibió al unirse
      case "resume_session": {
        const key = String(data.key || "");
        const session = Object.hasOwn(state.sessions, key) ? state.sessions[key] : null;
        if (state.gmKey && key === state.gmKey) {
          ws.serializeAttachment({ role: "gm" });
          ws.send(JSON.stringify({ type: "gm_joined" }));
        } else if (session) {
          ws.serializeAttachment({ role: "player", ...session });
          ws.send(JSON.stringify({ type: "country_joined", ...session, key }));
        } else {
          ws.send(JSON.stringify({ type: "resume_failed" }));
          break;
        }
        await this.broadcastState();
        break;
      }

      case "create_country": {
        const name = (data.countryName || "").trim();
        const username = (data.username || "Comandante").trim();
        if (state.phase !== "teams") return sendError("La partida ya ha empezado: únete a un país existente.");
        if (!name) return sendError("El nombre del país es obligatorio.");

        const dup = Object.values(state.countries).some(
          (c) => c.name.toLowerCase() === name.toLowerCase()
        );
        if (dup) return sendError("Ya existe un país con ese nombre en esta partida.");

        const id = generateCode(6);
        state.countries[id] = {
          id,
          name,
          order: Object.keys(state.countries).length + 1, // orden de llegada
          members: [username],
          cities: [],
          ready: false,
          spokesperson: username,
          score: 0,
          missiles: INITIAL_MISSILES, // sin asignar
          chamber: 0, // cámara de ataque: reservados sin objetivo
          phaseReady: false, // ha pulsado Listo en la fase actual
          intel: {}, // ciudades rivales espiadas: { cityId: ronda }
          spyPicks: {}, // elección de esta ronda: { countryId: cityId }
          notes: [], // { id, countryId, author, text, round }
          marks: {}, // tipos apuntados a mano, pueden ser falsos: { cityId: tipo }
          tickets: [], // papeletas: números del sorteo
          joinRequests: [], // esperan al portavoz: { id, username }
          attacks: [], // banca de ataque: { countryId, cityId, count }
        };
        await this.enterCountry(ws, state, id, username);
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "join_country": {
        const { countryId } = data;
        const username = (data.username || "Comandante").trim();
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");

        const taken = [...country.members, ...country.joinRequests.map((r) => r.username)];
        if (taken.some((name) => name.toLowerCase() === username.toLowerCase())) {
          return sendError(`Ya hay alguien llamado "${username}" en ese país. Usa otro nombre.`);
        }

        // Con la partida empezada, el portavoz tiene que dar el visto bueno
        if (state.phase !== "teams") {
          const request = { id: generateCode(8), username };
          country.joinRequests.push(request);
          ws.serializeAttachment({ pending: { ...request, countryId } });
          await this.saveState();
          ws.send(JSON.stringify({ type: "join_pending", countryName: country.name }));
          await this.broadcastState();
          break;
        }

        country.members.push(username);
        await this.enterCountry(ws, state, countryId, username);
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "answer_join_request": {
        const { countryId, requestId, accept } = data;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        if (who.role !== "gm" && who.username !== country.spokesperson) {
          return sendError(`Solo el portavoz (${country.spokesperson}) puede aceptar nuevos miembros.`);
        }
        const request = country.joinRequests.find((r) => r.id === requestId);
        if (!request) return sendError("Esa solicitud ya no existe.");
        country.joinRequests = country.joinRequests.filter((r) => r !== request);

        const guest = this.ctx
          .getWebSockets()
          .find((s) => s.deserializeAttachment()?.pending?.id === requestId);
        if (guest && accept) {
          country.members.push(request.username);
          await this.enterCountry(guest, state, countryId, request.username);
        } else if (guest) {
          guest.serializeAttachment(null);
          guest.send(JSON.stringify({ type: "join_rejected", countryName: country.name }));
        }
        await this.saveState();
        await this.broadcastState();
        break;
      }

      // Notas compartidas por el equipo sobre cualquier país, incluido el suyo
      case "add_note": {
        const { countryId, targetCountryId } = data;
        const country = state.countries[countryId];
        const text = String(data.text || "").trim().slice(0, 300);
        if (!country || !state.countries[targetCountryId]) return sendError("País no encontrado.");
        if (!text) return sendError("Escribe algo en la nota.");
        if (country.notes.length >= 200) return sendError("Tu equipo ha llegado al máximo de 200 notas. Borra alguna.");
        country.notes.push({
          id: generateCode(8),
          countryId: targetCountryId,
          author: who.username,
          text,
          round: state.round,
        });
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "delete_note": {
        const country = state.countries[data.countryId];
        if (!country) return sendError("País no encontrado.");
        country.notes = country.notes.filter((n) => n.id !== data.noteId);
        await this.saveState();
        await this.broadcastState();
        break;
      }

      // Apunta a mano el tipo de una ciudad rival (type null lo borra). No se comprueba si es
      // cierto ni se avisa: otro equipo puede haber mentido.
      case "mark_city": {
        const { countryId, targetCountryId, cityId, type } = data;
        const country = state.countries[countryId];
        const target = state.countries[targetCountryId];
        if (!country || !target || country === target) return sendError("País no encontrado.");
        const city = target.cities.find((c) => c.id === cityId);
        if (!city) return sendError("Ciudad no encontrada.");
        if (!city.alive || country.intel[cityId]) return sendError("Ya conoces el tipo de esa ciudad.");
        if (type === null) delete country.marks[cityId];
        else if (Object.hasOwn(QUOTAS, type)) country.marks[cityId] = type;
        else return sendError("Tipo de ciudad no válido.");
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "add_city": {
        const { countryId, type, zoneIndex } = data;
        const name = (data.name || "").trim();
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        if (state.phase !== "cities") return sendError("Ahora no se pueden editar las ciudades.");
        if (country.ready) return sendError("El país ya está marcado como Listo.");
        if (!name) return sendError("El nombre de la ciudad es obligatorio.");
        if (!QUOTAS[type]) return sendError("Tipo de ciudad no válido.");
        if (country.cities.length >= TOTAL_CITIES) {
          return sendError("Ya has completado las 25 ciudades.");
        }

        const nameExists = country.cities.some(
          (c) => c.name.toLowerCase() === name.toLowerCase()
        );
        if (nameExists) {
          return sendError(`Ya existe una ciudad llamada "${name}" en tu país.`);
        }

        const typeCount = country.cities.filter((c) => c.type === type).length;
        if (typeCount >= QUOTAS[type]) {
          return sendError(`Límite alcanzado para ciudades de tipo ${type} (${QUOTAS[type]}).`);
        }

        let assignedZone = Number.isInteger(zoneIndex) ? zoneIndex : null;
        if (assignedZone !== null) {
          const zoneUsed = country.cities.some((c) => c.zoneIndex === assignedZone);
          if (zoneUsed) assignedZone = null;
        }
        if (assignedZone === null) {
          const usedZones = new Set(country.cities.map((c) => c.zoneIndex));
          for (let i = 0; i < TOTAL_CITIES; i++) {
            if (!usedZones.has(i)) {
              assignedZone = i;
              break;
            }
          }
        }

        country.cities.push(newCity(name, type, assignedZone));
        await this.commitCityChange(country);
        break;
      }

      case "delete_city": {
        const { countryId, cityId } = data;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        if (country.ready) return sendError("Desmarca 'Listo' para editar ciudades.");

        if (state.phase !== "cities") return sendError("Ahora no se pueden editar las ciudades.");
        country.cities = country.cities.filter((c) => c.id !== cityId);
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "auto_fill_cities": {
        const { countryId } = data;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        if (country.ready) return sendError("Desmarca 'Listo' para editar ciudades.");

        if (state.phase !== "cities") return sendError("Ahora no se pueden editar las ciudades.");
        this.fillCountryRandomly(country);
        await this.commitCityChange(country);
        break;
      }

      case "set_spokesperson": {
        const { countryId, username } = data;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        country.spokesperson = username;
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "toggle_ready": {
        const { countryId, ready } = data;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");

        if (ready) {
          if (country.cities.length !== TOTAL_CITIES) {
            return sendError(`Debes completar las ${TOTAL_CITIES} ciudades antes de marcar Listo.`);
          }
          for (const [t, limit] of Object.entries(QUOTAS)) {
            const count = country.cities.filter((c) => c.type === t).length;
            if (count !== limit) {
              return sendError(`Faltan ciudades de tipo ${t} (${count}/${limit}).`);
            }
          }
        }

        if (state.phase !== "cities") return sendError("Ahora no se pueden editar las ciudades.");

        country.ready = Boolean(ready);

        await this.commitReadyChange();
        break;
      }

      // Listo de un país para acabar antes la fase actual
      case "phase_ready": {
        const country = state.countries[data.countryId];
        if (!country) return sendError("País no encontrado.");
        const voters = this.phaseVoters(state);
        if (!voters.includes(country)) return sendError("Tu país no tiene que marcar Listo en esta fase.");
        if (state.phase === "spying") {
          // Listo revela las ciudades elegidas: ya no se puede deshacer
          if (country.phaseReady) return sendError("Ya has revelado tus ciudades.");
          const missing = Object.values(state.countries).filter(
            (c) => c !== country && !country.spyPicks[c.id] && this.spyTargets(country, c).length
          );
          if (missing.length) {
            return sendError(`Te falta elegir una ciudad de: ${missing.map((c) => c.name).join(", ")}.`);
          }
          this.revealSpyPicks(state, country);
          country.phaseReady = true;
        } else {
          country.phaseReady = Boolean(data.ready);
        }
        if (voters.every((c) => c.phaseReady)) await this.advancePhase(state);
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "gm_advance": {
        if (!GM_ADVANCE_PHASES.includes(state.phase)) return sendError("Esta fase no se puede terminar a mano.");
        if (state.phase === "attack" && state.combat.step !== "done") {
          return sendError("El combate no ha terminado.");
        }
        if (state.phase === "teams" && Object.keys(state.countries).length < 2) {
          return sendError("Hacen falta al menos 2 países para empezar.");
        }
        if (
          state.phase === "grading" &&
          Object.values(state.currentQuestion.answers).some((a) => a.status === "pending")
        ) {
          return sendError("Valida todas las respuestas antes de continuar.");
        }
        await this.advancePhase(state);
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "gm_set_ballots": {
        const { count } = data;
        if (state.phase !== "teams") return sendError("Las papeletas ya se han repartido.");
        if (!Number.isInteger(count) || count < 1 || count > 10) return sendError("Elige entre 1 y 10 papeletas.");
        state.ballots = count;
        await this.saveState();
        await this.broadcastState();
        break;
      }

      // El atacante elige a dónde van los misiles que se han quedado sin objetivo
      case "reassign_attack": {
        const { countryId, targetCountryId, cityId } = data;
        const { combat } = state;
        if (state.phase !== "attack" || combat.step !== "reassign" || combat.order[combat.turn] !== countryId) {
          return sendError("Ahora no tienes misiles que reasignar.");
        }
        const target = state.countries[targetCountryId];
        if (!target || targetCountryId === countryId) return sendError("Elige una ciudad de otro país.");
        const city = target.cities.find((c) => c.id === cityId);
        if (!city?.alive) return sendError("Esa ciudad ya está destruida.");
        const attacker = state.countries[countryId];
        const { count } = attacker.attacks.shift();
        this.addAttack(attacker, targetCountryId, cityId, count, true);
        await this.nextShot(state);
        await this.saveState();
        await this.broadcastState();
        break;
      }

      // Solo en partidas creadas en local
      case "dev_skip_phase": {
        if (!state.dev) return sendError("Acción no disponible.");
        if (state.phase === "attack" && state.combat.step !== "done") {
          while (state.combat.step !== "done") await this.stepCombat(state);
        } else {
          await this.advancePhase(state);
        }
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "gm_ask_question": {
        const text = (data.text || "").trim();
        if (state.phase !== "question") return sendError("Ahora no se puede lanzar una pregunta.");
        if (!text) return sendError("Escribe una pregunta antes de enviarla.");
        await this.startQuestion(state, text);
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "submit_answer": {
        const { countryId, answer } = data;
        const { username } = who;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        if (state.phase !== "answer") return sendError("Ahora no se puede responder.");
        if (!(answer || "").trim()) return sendError("Escribe una respuesta.");
        if (country.spokesperson && country.spokesperson !== username) {
          return sendError(`Solo el portavoz (${country.spokesperson}) puede responder.`);
        }

        state.currentQuestion.answers[countryId] = {
          countryName: country.name,
          username,
          answer: (answer || "").trim(),
          submittedAt: Date.now(),
          status: "pending",
        };
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "gm_grade_answer": {
        const { countryId, status } = data;
        if (state.phase !== "grading") return sendError("Ahora no se pueden validar respuestas.");
        if (!state.currentQuestion.answers[countryId]) {
          return sendError("Respuesta no encontrada.");
        }
        if (status !== "correct" && status !== "incorrect") return sendError("Validación no válida.");
        state.currentQuestion.answers[countryId].status = status;
        await this.saveState();
        await this.broadcastState();
        break;
      }

      // count > 0 reserva misiles en la cámara de ataque; count < 0 los devuelve
      case "assign_chamber": {
        const { countryId, count } = data;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        if (state.phase !== "initial_missiles") return sendError("Ahora no se puede usar la cámara de ataque.");
        if (!Number.isInteger(count) || count === 0) return sendError("Cantidad de misiles no válida.");
        if (count > country.missiles) return sendError(`Solo te quedan ${country.missiles} misiles sin asignar.`);
        if (-count > country.chamber) return sendError("No tienes tantos misiles en la cámara de ataque.");
        country.missiles -= count;
        country.chamber += count;
        await this.saveState();
        await this.broadcastState();
        break;
      }

      // Elige (o cambia) la ciudad de un rival que se quiere descubrir
      case "spy_pick": {
        const { countryId, targetCountryId, cityId } = data;
        const country = state.countries[countryId];
        const target = state.countries[targetCountryId];
        if (!country || !target || country === target) return sendError("País no encontrado.");
        if (state.phase !== "spying") return sendError("Ahora no se puede espiar.");
        if (!this.answeredCorrectly(state, country)) return sendError("Solo espían los países que han acertado.");
        if (country.phaseReady) return sendError("Ya has revelado tus ciudades.");
        if (!this.spyTargets(country, target).some((c) => c.id === cityId)) {
          return sendError("Esa ciudad está destruida o ya la conoces.");
        }
        country.spyPicks[targetCountryId] = cityId;
        await this.saveState();
        await this.broadcastState();
        break;
      }

      // Pasa defensas de una ciudad propia a otra
      case "move_defense": {
        const { countryId, fromCityId, toCityId, count } = data;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        if (!this.canAssign(state)) return sendError("Ahora no se pueden mover misiles.");
        const from = country.cities.find((c) => c.id === fromCityId);
        const to = country.cities.find((c) => c.id === toCityId);
        if (!from || !to || from === to) return sendError("Elige otra ciudad de destino.");
        if (!to.alive) return sendError("Esa ciudad está destruida.");
        if (!Number.isInteger(count) || count < 1 || count > from.defense) {
          return sendError("Cantidad de misiles no válida.");
        }
        // Se mueven primero los antiguos; los recién colocados siguen siendo retirables
        const movedNew = Math.max(0, count - (from.defense - from.defenseNew));
        from.defense -= count;
        from.defenseNew -= movedNew;
        to.defense += count;
        to.defenseNew += movedNew;
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "assign_defense": {
        // count > 0 coloca misiles en la ciudad; count < 0 los devuelve a la reserva
        const { countryId, cityId, count } = data;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        if (!this.canAssign(state)) return sendError("Ahora no se pueden mover misiles.");
        if (!Number.isInteger(count) || count === 0) return sendError("Cantidad de misiles no válida.");
        const city = country.cities.find((c) => c.id === cityId);
        if (!city) return sendError("Ciudad no encontrada.");
        if (!city.alive) return sendError("Esa ciudad está destruida.");
        if (count > country.missiles) return sendError(`Solo te quedan ${country.missiles} misiles sin asignar.`);
        if (-count > city.defenseNew) {
          return sendError("Solo puedes retirar defensas colocadas en esta fase. Las anteriores se pueden mover a otra ciudad.");
        }

        country.missiles -= count;
        city.defense += count;
        city.defenseNew += count;
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "assign_attack": {
        // count > 0 añade misiles contra la ciudad; count < 0 los devuelve a la reserva
        const { countryId, targetCountryId, cityId, count } = data;
        const country = state.countries[countryId];
        const target = state.countries[targetCountryId];
        if (!country || !target) return sendError("País no encontrado.");
        if (countryId === targetCountryId) return sendError("No puedes atacar a tu propio país.");
        if (state.phase !== "decision") return sendError("Ahora no se pueden elegir objetivos.");
        if (!Number.isInteger(count) || count === 0) return sendError("Cantidad de misiles no válida.");
        const city = target.cities.find((c) => c.id === cityId);
        if (!city) return sendError("Ciudad no encontrada.");
        if (!city.alive) return sendError("Esa ciudad ya está destruida.");
        if (count > country.missiles) return sendError(`Solo te quedan ${country.missiles} misiles sin asignar.`);

        let order = country.attacks.find((a) => a.cityId === cityId);
        if (-count > (order?.count || 0)) return sendError("No tienes tantos misiles apuntando a esa ciudad.");
        if (!order) {
          order = { countryId: targetCountryId, cityId, count: 0 };
          country.attacks.push(order);
        }
        order.count += count;
        country.missiles -= count;
        country.attacks = country.attacks.filter((a) => a.count > 0);
        await this.saveState();
        await this.broadcastState();
        break;
      }
    }
  }

  // Asocia la conexión a un país y le da una clave para volver a entrar. Quien llama guarda el estado.
  async enterCountry(ws, state, countryId, username) {
    const key = crypto.randomUUID();
    state.sessions[key] = { countryId, username };
    ws.serializeAttachment({ role: "player", countryId, username });
    ws.send(JSON.stringify({ type: "country_joined", countryId, username, key }));
  }

  // Si quien esperaba respuesta se va, su solicitud desaparece
  async webSocketClose(ws) {
    const pending = ws.deserializeAttachment()?.pending;
    try {
      ws.close(); // completa el cierre para que el cliente pueda reconectar enseguida
    } catch {
      // Ya estaba cerrada
    }
    if (!pending) return;
    const state = await this.loadState();
    const country = state.countries[pending.countryId];
    if (!country) return;
    country.joinRequests = country.joinRequests.filter((r) => r.id !== pending.id);
    await this.saveState();
    await this.broadcastState();
  }

  canAssign(state) {
    return state.phase === "initial_missiles" || state.phase === "decision";
  }

  answeredCorrectly(state, country) {
    return state.currentQuestion?.answers[country.id]?.status === "correct";
  }

  // Ciudades de un rival que todavía tiene sentido espiar
  spyTargets(country, target) {
    return target.cities.filter((c) => c.alive && !country.intel[c.id]);
  }

  revealSpyPicks(state, country) {
    for (const cityId of Object.values(country.spyPicks)) country.intel[cityId] ??= state.round;
  }

  // Países que pueden acabar antes la fase si todos marcan Listo
  phaseVoters(state) {
    const countries = Object.values(state.countries);
    if (state.phase === "initial_missiles" || state.phase === "debate") return countries;
    if (state.phase === "spying") return countries.filter((c) => this.answeredCorrectly(state, c));
    return [];
  }

  async setPhase(state, phase) {
    state.phase = phase;
    for (const c of Object.values(state.countries)) c.phaseReady = false;
    await this.setTimer(state, PHASE_SECONDS[phase]);
  }

  async setTimer(state, seconds) {
    state.phaseEndsAt = seconds ? Date.now() + seconds * 1000 : null;
    // En "grading" el contador solo avisa: no hay alarma que cambie de fase
    if (seconds && state.phase !== "grading") await this.ctx.storage.setAlarm(state.phaseEndsAt);
    else await this.ctx.storage.deleteAlarm();
  }

  async startQuestion(state, text) {
    if (state.currentQuestion) state.questionHistory.push(state.currentQuestion);
    state.currentQuestion = { id: generateCode(6), text, round: state.round, answers: {} };
    await this.setPhase(state, "answer");
  }

  // Cierra la fase actual y abre la siguiente. Único sitio donde se decide el orden de las fases.
  // Quien llama guarda y difunde el estado.
  async advancePhase(state) {
    const countries = Object.values(state.countries);

    switch (state.phase) {
      case "teams":
        dealTickets(state);
        return this.setPhase(state, "cities");

      case "cities":
        for (const c of countries) {
          if (c.ready) continue;
          this.fillCountryRandomly(c);
          c.ready = true;
        }
        return this.startAssignment(state, "initial_missiles");

      case "initial_missiles":
        for (const c of countries) this.spreadToDefense(c);
        return this.setPhase(state, "question");

      case "question": // solo se llega aquí al saltar la fase en desarrollo
        return this.startQuestion(state, "Pregunta de prueba");

      case "answer":
        return this.setPhase(state, "grading");

      case "grading": {
        const winners = countries.filter((c) => this.answeredCorrectly(state, c));
        for (const c of winners) {
          const amount = aliveCount(c, "industriales");
          c.missiles += amount;
          state.currentQuestion.answers[c.id].award = amount;
        }
        for (const c of countries) c.spyPicks = {};
        return this.setPhase(state, winners.length ? "spying" : "debate");
      }

      case "spying":
        // Al agotarse el tiempo se revela lo elegido; lo no elegido se pierde
        for (const c of countries) this.revealSpyPicks(state, c);
        return this.setPhase(state, "debate");

      case "debate":
        // Los misiles de la cámara y los recién ganados se reparten juntos
        for (const c of countries) {
          c.missiles += c.chamber;
          c.chamber = 0;
        }
        return this.startAssignment(state, "decision");

      case "decision":
        for (const c of countries) this.spreadToDefense(c);
        this.drawTicket(state);
        return this.setPhase(state, "draw");

      case "draw":
        await this.setPhase(state, "attack");
        return this.startCombat(state);

      case "attack":
        if (state.round >= state.ballots * countries.length) return this.setPhase(state, "finished");
        state.round++;
        state.combat = null;
        state.draw = null;
        return this.setPhase(state, "question");
    }
  }

  async startAssignment(state, phase) {
    for (const c of Object.values(state.countries)) {
      for (const city of c.cities) city.defenseNew = 0;
    }
    await this.setPhase(state, phase);
  }

  // Los misiles sin asignar pasan, de uno en uno, a la ciudad viva con menos defensas
  spreadToDefense(country) {
    const alive = country.cities.filter((c) => c.alive);
    if (!alive.length) return;
    for (; country.missiles > 0; country.missiles--) {
      alive.reduce((min, c) => (c.defense < min.defense ? c : min)).defense++;
    }
  }

  // Saca una papeleta que no haya salido antes
  drawTicket(state) {
    const pending = Object.values(state.countries).flatMap((c) =>
      c.tickets.filter((n) => !state.drawn.includes(n)).map((number) => ({ number, countryId: c.id }))
    );
    state.draw = pending[Math.floor(Math.random() * pending.length)];
    state.drawn.push(state.draw.number);
  }

  // --- Combate ---
  // Los países atacan de uno en uno: primero el del sorteo y después por orden de llegada, dando
  // la vuelta. El combate avanza por pasos, cada uno con su tiempo (COMBAT_SECONDS):
  //   turn → launch → (roll…) → intercepted | destroyed → launch … → turn … → done
  // y "reassign" cuando el objetivo de los misiles que quedan ya está destruido.
  async startCombat(state) {
    const byOrder = Object.values(state.countries).sort((a, b) => a.order - b.order);
    const first = byOrder.findIndex((c) => c.id === state.draw.countryId);
    state.combat = {
      order: [...byOrder.slice(first), ...byOrder.slice(0, first)].map((c) => c.id),
      turn: -1,
      seq: 0, // cambia en cada paso, para que el cliente sepa cuándo animar
      step: null,
      stepMs: 0,
      pace: 0, // pasos seguidos en este turno: cuantos más, más rápido
      shot: null, // misil en vuelo: { targetId, cityId, cityName, chance, hit, spin }
    };
    state.salvos.push({ round: state.round, results: [] });
    await this.nextTurn(state);
  }

  async setStep(state, step) {
    const { combat } = state;
    let seconds = COMBAT_SECONDS[step];
    if (["launch", "roll", "intercepted"].includes(step)) {
      combat.pace++;
      seconds *= combat.pace <= 9 ? 1 : combat.pace <= 30 ? 0.6 : 0.35;
    }
    combat.step = step;
    combat.stepMs = seconds * 1000;
    combat.seq++;
    await this.setTimer(state, seconds);
  }

  async nextTurn(state) {
    const { combat } = state;
    combat.turn++;
    combat.pace = 0;
    combat.shot = null;
    await this.setStep(state, combat.turn < combat.order.length ? "turn" : "done");
  }

  // Lanza el siguiente misil del país que ataca, o pasa el turno si no le quedan
  async nextShot(state) {
    const { combat } = state;
    const attacker = state.countries[combat.order[combat.turn]];
    const order = attacker.attacks[0];
    if (!order) return this.nextTurn(state);

    const target = state.countries[order.countryId];
    const city = target.cities.find((c) => c.id === order.cityId);
    if (!city.alive) {
      const anyLeft = Object.values(state.countries).some((c) => c !== attacker && c.cities.some((ct) => ct.alive));
      if (anyLeft) {
        combat.shot = { targetId: target.id, cityId: city.id, cityName: city.name, count: order.count };
        return this.setStep(state, "reassign");
      }
      attacker.attacks = []; // no queda nadie a quien atacar
      return this.nextTurn(state);
    }

    order.count--;
    if (order.count === 0) attacker.attacks.shift();
    combat.shot = { targetId: target.id, cityId: city.id, cityName: city.name, chance: null, hit: null, spin: 0 };
    this.shotReport(state).count++;
    return this.setStep(state, "launch");
  }

  // Línea del informe de combate para el atacante y la ciudad del misil actual
  shotReport(state) {
    const { combat } = state;
    const { results } = state.salvos.at(-1);
    const attacker = state.countries[combat.order[combat.turn]];
    const { targetId, cityId, cityName } = combat.shot;
    let line = results.find((r) => r.attackerId === attacker.id && r.cityId === cityId);
    if (!line) {
      line = {
        attackerId: attacker.id,
        attackerName: attacker.name,
        targetId,
        targetName: state.countries[targetId].name,
        cityId,
        cityName,
        count: 0,
        intercepted: 0,
        defensesUsed: 0,
        destroyed: false,
      };
      results.push(line);
    }
    return line;
  }

  // Cierra el paso actual y abre el siguiente. Devuelve la ciudad destruida, si la hay.
  async stepCombat(state) {
    const { combat } = state;
    const { shot } = combat;

    switch (combat.step) {
      case "turn":
      case "intercepted":
      case "destroyed":
        await this.nextShot(state);
        return null;

      case "launch":
      case "roll": {
        const target = state.countries[shot.targetId];
        const city = target.cities.find((c) => c.id === shot.cityId);
        if (combat.step === "roll" && shot.hit) {
          this.shotReport(state).intercepted++;
          await this.setStep(state, "intercepted");
          return null;
        }
        // Sale el siguiente misil de defensa. Se gasta acierte o falle
        if (city.defense > 0) {
          city.defense--;
          this.shotReport(state).defensesUsed++;
          shot.chance = DEFENSE_CHANCE[aliveCount(target, "tecnologicas")];
          shot.spin = Math.random(); // dónde se para la ruleta: acierta si cae por debajo de chance
          shot.hit = shot.spin < shot.chance;
          await this.setStep(state, "roll");
          return null;
        }
        return this.destroyCity(state, target, city);
      }

      case "reassign":
        this.reassignRandomly(state);
        await this.nextShot(state);
        return null;

      default:
        return null;
    }
  }

  async destroyCity(state, target, city) {
    const attacker = state.countries[state.combat.order[state.combat.turn]];
    const points = CITY_POINTS[city.type];
    const lost = Math.min(points, target.score); // la puntuación no baja de 0
    city.alive = false;
    attacker.score += points;
    target.score -= lost;
    this.shotReport(state).destroyed = true;
    Object.assign(state.combat.shot, { type: city.type, points, lost });
    await this.setStep(state, "destroyed");
    return {
      attackerId: attacker.id,
      attackerName: attacker.name,
      targetId: target.id,
      targetName: target.name,
      cityName: city.name,
      type: city.type,
      points,
    };
  }

  addAttack(attacker, countryId, cityId, count, first = false) {
    const order = attacker.attacks.find((a) => a.cityId === cityId);
    if (order) order.count += count;
    else if (first) attacker.attacks.unshift({ countryId, cityId, count });
    else attacker.attacks.push({ countryId, cityId, count });
  }

  // Se agotan los 15 s: cada misil va a una ciudad viva al azar del mismo país o, si no le
  // quedan, de los demás rivales
  reassignRandomly(state) {
    const attacker = state.countries[state.combat.order[state.combat.turn]];
    const { countryId, count } = attacker.attacks.shift();
    const alive = (c) => c.cities.filter((ct) => ct.alive).map((ct) => ({ countryId: c.id, cityId: ct.id }));
    let options = alive(state.countries[countryId]);
    if (!options.length) options = Object.values(state.countries).filter((c) => c !== attacker).flatMap(alive);
    for (let i = 0; i < count; i++) {
      const pick = options[Math.floor(Math.random() * options.length)];
      this.addAttack(attacker, pick.countryId, pick.cityId, 1);
    }
  }

  // Al completar las 25 ciudades el país queda  // Al completar las 25 ciudades el país queda Listo sin pulsar el botón.
  // Los cupos por tipo ya se validan al añadir, así que 25 ciudades implica cupos exactos.
  async commitCityChange(country) {
    if (country.cities.length === TOTAL_CITIES) {
      country.ready = true;
      await this.commitReadyChange();
      return;
    }
    await this.saveState();
    await this.broadcastState();
  }

  // Guarda y difunde un cambio de Listo en la edición de ciudades. Si están todos, cambia de fase;
  // si están al menos el 60%, arranca el minuto final.
  async commitReadyChange() {
    const state = await this.loadState();
    const allCountries = Object.values(state.countries);
    const readyCount = allCountries.filter((c) => c.ready).length;

    let extra = {};
    if (readyCount === allCountries.length) {
      await this.advancePhase(state);
    } else if (readyCount / allCountries.length >= 0.6 && !state.countdown60Triggered) {
      state.countdown60Triggered = true;
      await this.setTimer(state, 60);
      extra = { event: "countdown_60_started" };
    }

    await this.saveState();
    await this.broadcastState(extra);
  }

  fillCountryRandomly(country) {
    const usedNames = new Set(country.cities.map((c) => c.name.toLowerCase()));
    const usedZones = new Set(country.cities.map((c) => c.zoneIndex));

    const freeZones = [];
    for (let i = 0; i < TOTAL_CITIES; i++) {
      if (!usedZones.has(i)) freeZones.push(i);
    }
    freeZones.sort(() => Math.random() - 0.5);

    const pool = [...RANDOM_CITY_POOL].sort(() => Math.random() - 0.5);
    let fallbackIdx = 1;
    const nextUniqueName = () => {
      while (pool.length) {
        const candidate = pool.pop();
        if (!usedNames.has(candidate.toLowerCase())) {
          usedNames.add(candidate.toLowerCase());
          return candidate;
        }
      }
      while (usedNames.has(`ciudad ${fallbackIdx}`)) fallbackIdx++;
      const fallback = `Ciudad ${fallbackIdx}`;
      usedNames.add(fallback.toLowerCase());
      return fallback;
    };

    const missingTypes = [];
    for (const [type, limit] of Object.entries(QUOTAS)) {
      const count = country.cities.filter((c) => c.type === type).length;
      for (let i = count; i < limit; i++) missingTypes.push(type);
    }
    missingTypes.sort(() => Math.random() - 0.5);

    for (const type of missingTypes) {
      if (country.cities.length >= TOTAL_CITIES) break;
      country.cities.push(newCity(nextUniqueName(), type, freeZones.length ? freeZones.pop() : 0));
    }
  }

  // Se ha agotado el tiempo de la fase
  async alarm() {
    const state = await this.loadState();
    // Una alarma retrasada de una fase anterior no debe adelantar la actual
    if (!state.phaseEndsAt || state.phase === "grading" || Date.now() < state.phaseEndsAt - 100) return;
    let extra = {};
    if (state.phase === "attack" && state.combat.step !== "done") {
      const destroyed = await this.stepCombat(state);
      if (destroyed) extra = { event: "city_destroyed", destroyed };
    } else {
      await this.advancePhase(state);
    }
    await this.saveState();
    await this.broadcastState(extra);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // API: Crear partida
    if (url.pathname === "/api/matches" && request.method === "POST") {
      const matchCode = generateCode(6);
      const gmKey = crypto.randomUUID(); // solo la recibe quien crea la partida
      const id = env.GAME_ROOM.idFromName(matchCode);
      const stub = env.GAME_ROOM.get(id);
      await stub.fetch("https://do/init", {
        method: "POST",
        body: JSON.stringify({
          matchCode,
          gmKey,
          dev: ["localhost", "127.0.0.1"].includes(url.hostname),
        }),
      });

      return Response.json({
        matchCode,
        joinUrl: `${url.origin}/?match=${matchCode}`,
        gmKey,
      });
    }

    // API: Obtener estado de partida
    const matchStateMatch = url.pathname.match(/^\/api\/matches\/([A-Z0-9]+)$/i);
    if (matchStateMatch && request.method === "GET") {
      const matchCode = matchStateMatch[1].toUpperCase();
      const id = env.GAME_ROOM.idFromName(matchCode);
      const stub = env.GAME_ROOM.get(id);
      return stub.fetch("https://do/state");
    }

    // WebSocket por partida
    const wsMatch = url.pathname.match(/^\/ws\/([A-Z0-9]+)$/i);
    if (wsMatch) {
      const matchCode = wsMatch[1].toUpperCase();
      const id = env.GAME_ROOM.idFromName(matchCode);
      const stub = env.GAME_ROOM.get(id);
      return stub.fetch(request);
    }

    // Archivos estáticos (public/)
    return env.ASSETS.fetch(request);
  },
};
