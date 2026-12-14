import { DurableObject } from "cloudflare:workers";

const QUOTAS = {
  agrarias: 10,
  industriales: 5,
  urbanas: 5,
  tecnologicas: 3,
  petroleras: 2,
};

const TOTAL_CITIES = 25;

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
      this.stateData = stored;
    } else {
      this.stateData = {
        matchCode: "",
        phase: "setup", // setup | waiting | question
        countries: {},
        countdown60End: null,
        countdown60Triggered: false,
        currentQuestion: null,
        questionHistory: [],
      };
    }
    return this.stateData;
  }

  async saveState() {
    await this.ctx.storage.put("matchState", this.stateData);
  }

  broadcast(payload) {
    const msg = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(msg);
      } catch {
        // Ignore closed sockets
      }
    }
  }

  async broadcastState(extra = {}) {
    const state = await this.loadState();
    this.broadcast({ type: "state", state, ...extra });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const state = await this.loadState();

    if (url.pathname.endsWith("/init") && request.method === "POST") {
      const body = await request.json();
      if (!state.matchCode) {
        state.matchCode = body.matchCode;
        await this.saveState();
      }
      return Response.json({ ok: true, state });
    }

    if (url.pathname.endsWith("/state") && request.method === "GET") {
      return Response.json({ ok: true, state });
    }

    if (request.headers.get("Upgrade") === "websocket") {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify({ type: "state", state }));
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

    switch (data.action) {
      case "create_country": {
        const name = (data.countryName || "").trim();
        const username = (data.username || "Comandante").trim();
        if (!name) return sendError("El nombre del país es obligatorio.");

        const dup = Object.values(state.countries).some(
          (c) => c.name.toLowerCase() === name.toLowerCase()
        );
        if (dup) return sendError("Ya existe un país con ese nombre en esta partida.");

        const id = generateCode(6);
        state.countries[id] = {
          id,
          name,
          members: [username],
          cities: [],
          ready: false,
          spokesperson: username,
          score: 0,
        };
        await this.saveState();
        ws.send(JSON.stringify({ type: "country_joined", countryId: id }));
        await this.broadcastState();
        break;
      }

      case "join_country": {
        const { countryId } = data;
        const username = (data.username || "Comandante").trim();
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");

        if (!country.members.includes(username)) {
          country.members.push(username);
        }
        if (!country.spokesperson) {
          country.spokesperson = username;
        }
        await this.saveState();
        ws.send(JSON.stringify({ type: "country_joined", countryId }));
        await this.broadcastState();
        break;
      }

      case "add_city": {
        const { countryId, type, zoneIndex } = data;
        const name = (data.name || "").trim();
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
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

        country.cities.push({
          id: generateCode(8),
          name,
          type,
          zoneIndex: assignedZone,
        });
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "delete_city": {
        const { countryId, cityId } = data;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        if (country.ready) return sendError("Desmarca 'Listo' para editar ciudades.");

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

        this.fillCountryRandomly(country);
        await this.saveState();
        await this.broadcastState();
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

        country.ready = Boolean(ready);

        // Regla del 60%: arranca timer de 1 minuto
        const allCountries = Object.values(state.countries);
        const readyCount = allCountries.filter((c) => c.ready).length;
        const ratio = allCountries.length > 0 ? readyCount / allCountries.length : 0;

        let triggerPopup = false;
        if (ratio >= 0.6 && !state.countdown60Triggered && readyCount < allCountries.length) {
          state.countdown60Triggered = true;
          state.countdown60End = Date.now() + 60_000;
          await this.ctx.storage.setAlarm(state.countdown60End);
          triggerPopup = true;
        }

        await this.saveState();
        await this.broadcastState(triggerPopup ? { event: "countdown_60_started" } : {});
        break;
      }

      case "gm_start_questions": {
        state.phase = "question";
        await this.saveState();
        await this.broadcastState();
        break;
      }

      case "gm_ask_question": {
        const text = (data.text || "").trim();
        if (!text) return sendError("Escribe una pregunta antes de enviarla.");
        const now = Date.now();
        state.phase = "question";
        state.currentQuestion = {
          id: generateCode(6),
          text,
          startedAt: now,
          endsAt: now + 45_000,
          answers: {},
        };
        await this.saveState();
        await this.broadcastState({ event: "question_started" });
        break;
      }

      case "submit_answer": {
        const { countryId, username, answer } = data;
        const country = state.countries[countryId];
        if (!country) return sendError("País no encontrado.");
        if (!state.currentQuestion) return sendError("No hay ninguna pregunta activa.");
        if (Date.now() > state.currentQuestion.endsAt) {
          return sendError("El tiempo de 45 segundos ha finalizado.");
        }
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
        if (!state.currentQuestion || !state.currentQuestion.answers[countryId]) {
          return sendError("Respuesta no encontrada.");
        }
        const prev = state.currentQuestion.answers[countryId].status;
        state.currentQuestion.answers[countryId].status = status;

        const country = state.countries[countryId];
        if (country) {
          if (prev !== "correct" && status === "correct") country.score += 1;
          if (prev === "correct" && status !== "correct") country.score = Math.max(0, country.score - 1);
        }

        await this.saveState();
        await this.broadcastState();
        break;
      }
    }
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
      country.cities.push({
        id: generateCode(8),
        name: nextUniqueName(),
        type,
        zoneIndex: freeZones.length ? freeZones.pop() : 0,
      });
    }
  }

  async alarm() {
    const state = await this.loadState();
    let changed = false;

    for (const country of Object.values(state.countries)) {
      if (country.ready) continue;
      this.fillCountryRandomly(country);
      country.ready = true;
      changed = true;
    }

    state.countdown60End = null;
    if (changed) {
      await this.saveState();
      await this.broadcastState({ event: "auto_completed" });
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // API: Crear partida
    if (url.pathname === "/api/matches" && request.method === "POST") {
      const matchCode = generateCode(6);
      const id = env.GAME_ROOM.idFromName(matchCode);
      const stub = env.GAME_ROOM.get(id);
      await stub.fetch("https://do/init", {
        method: "POST",
        body: JSON.stringify({ matchCode }),
      });

      return Response.json({
        matchCode,
        joinUrl: `${url.origin}/?match=${matchCode}`,
        gmUrl: `${url.origin}/?match=${matchCode}&role=gm`,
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
