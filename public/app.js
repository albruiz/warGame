const QUOTAS = {
  agrarias: { label: "Agraria", icon: "🌾", max: 10, color: "#15803d" },
  industriales: { label: "Industrial", icon: "🏭", max: 5, color: "#b45309" },
  urbanas: { label: "Urbana", icon: "🏙️", max: 5, color: "#2563eb" },
  tecnologicas: { label: "Tecnológica", icon: "⚡", max: 3, color: "#7c3aed" },
  petroleras: { label: "Petrolera", icon: "🛢️", max: 2, color: "#475569" },
};

// Probabilidad de defensa según las ciudades tecnológicas vivas (igual que en el servidor)
const DEFENSE_CHANCE = [25, 50, 70, 80];

// Fases que controla el servidor. `view` es la pantalla de los jugadores y `advance`, el texto
// del botón con el que el Game Master la da por terminada.
const PHASES = {
  teams: { title: "Formación de equipos", view: "view-waiting", player: "Esperando a que el Game Master empiece la partida.", gm: "Empieza cuando estén todos los equipos.", advance: "▶ Empezar partida" },
  cities: { title: "Edición de ciudades", view: "view-country", player: "Pon nombre y tipo a tus 25 ciudades.", gm: "Los países están creando sus ciudades." },
  initial_missiles: { title: "Misiles iniciales", view: "view-missiles", player: "Reparte tus 25 misiles entre defensa y ataque. Lo que sobre irá a defensa.", gm: "Los países reparten sus misiles iniciales." },
  question: { title: "Pregunta", view: "view-waiting", player: "El Game Master está preparando la pregunta.", gm: "Escribe la pregunta y lánzala." },
  answer: { title: "Respuesta", view: "view-player-question", player: "El portavoz debe enviar la respuesta.", gm: "Los países están respondiendo." },
  grading: { title: "Validación", view: "view-player-question", player: "El Game Master está validando las respuestas.", gm: "Marca quién ha acertado y cierra la validación.", advance: "✔ Cerrar validación" },
  spying: { title: "Espionaje", view: "view-intel", player: "Elige una ciudad de cada rival y pulsa Listo para descubrir su tipo.", gm: "Los países que han acertado eligen qué ciudades espiar." },
  debate: { title: "Debate", view: "view-intel", player: "Negociad y pactad con los demás países. Apuntad aquí lo que os cuenten.", gm: "Los países negocian entre ellos.", advance: "⏹ Terminar debate" },
  decision: { title: "Decisión y asignación", view: "view-missiles", player: "Elige objetivos y recoloca tus defensas. Lo que sobre irá a defensa.", gm: "Los países reparten sus misiles." },
draw: { title: "Sorteo", view: "view-combat", player: "Las ruedas deciden quién ataca primero.", gm: "Las ruedas deciden quién ataca primero." },
  attack: { title: "Ataques", view: "view-combat", player: "", gm: "", advance: "⏭ Siguiente ronda" },
  finished: { title: "Fin de la partida", view: "view-waiting", player: "", gm: "" },
};

const app = {
  ws: null,
  matchCode: null,
  role: null, // 'gm' | 'player'
  username: "",
  countryId: null,
  selectedZone: null,
  state: null,
  timerInterval: null,
  popupShown: false,
  missileMode: "defend", // defend | attack
  attackTarget: null, // país enemigo seleccionado
  gmKey: null, // clave que identifica al Game Master ante el servidor
  session: null, // { code, role, username, key } para volver a entrar
  markCity: null, // ciudad rival a la que se le está apuntando el tipo
  reassignTarget: null, // país elegido al reasignar misiles
  stageKey: null, // paso del combate ya dibujado, para no reiniciar su animación
  intelTarget: null, // país rival abierto en Inteligencia
  moveFrom: null, // ciudad propia desde la que se mueven defensas
  phaseKey: null, // última fase mostrada, para cambiar de pantalla solo cuando cambia
  lastPhase: null,
  clockOffset: 0, // diferencia entre el reloj del servidor y el de este dispositivo
};

const $ = (id) => document.getElementById(id);

const esc = (text) =>
  String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const aliveCount = (country, type) =>
  country.cities.filter((ct) => ct.alive && ct.type === type).length;

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add("hidden"), 3200);
}

function showView(viewId) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  $(viewId).classList.add("active");
}

function sendWS(payload) {
  if (!app.ws || app.ws.readyState !== WebSocket.OPEN) {
    showToast("Reconectando con la partida...");
    return;
  }
  app.ws.send(JSON.stringify(payload));
}

// --- Sesión: permite volver a entrar tras recargar o cerrar la página ---
// sessionStorage recupera sola la sesión de esta pestaña; localStorage guarda las últimas para
// ofrecerlas en la pantalla principal. Dentro de la partida simulada no se guarda nada, porque
// todos sus jugadores comparten el mismo almacenamiento.
const EMBEDDED = window.top !== window;
const SESSION_KEY = "wargame_session";
const SESSIONS_KEY = "wargame_sessions";
const SESSION_MAX_AGE = 24 * 60 * 60 * 1000;

function readStore(store, key, fallback) {
  try {
    return JSON.parse(store.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

const savedSessions = () =>
  readStore(localStorage, SESSIONS_KEY, []).filter((s) => Date.now() - s.at < SESSION_MAX_AGE);

function saveSession(session) {
  app.session = session;
  if (EMBEDDED) return;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  const others = savedSessions().filter((s) => s.key !== session.key);
  localStorage.setItem(SESSIONS_KEY, JSON.stringify([{ ...session, at: Date.now() }, ...others].slice(0, 6)));
}

function forgetSession() {
  const key = app.session?.key;
  app.session = null;
  if (EMBEDDED) return;
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(savedSessions().filter((s) => s.key !== key)));
}

function resumeSession(session) {
  app.session = session;
  app.role = session.role;
  app.username = session.username;
  connectWS(session.code, () => sendWS({ action: "resume_session", key: session.key }));
}

function renderSavedSessions() {
  const sessions = savedSessions();
  $("saved-sessions").classList.toggle("hidden", !sessions.length);
  $("saved-sessions-list").innerHTML = sessions
    .map(
      (s, i) => `
      <div class="list-item">
        <div><strong>${esc(s.code)}</strong> <span class="muted">${s.role === "gm" ? "👑 Game Master" : esc(s.username)}</span></div>
        <button class="btn btn-outline" onclick="openSavedSession(${i})">Volver a entrar</button>
      </div>`
    )
    .join("");
}

window.openSavedSession = (index) => resumeSession(savedSessions()[index]);

function connectWS(matchCode, onOpenCallback) {
  app.matchCode = matchCode.toUpperCase();
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws/${app.matchCode}`);
  const previous = app.ws;
  app.ws = ws;
  previous?.close();

  ws.addEventListener("open", () => {
    updateTopbar();
    if (onOpenCallback) onOpenCallback();
  });

  ws.addEventListener("message", (evt) => {
    if (app.ws !== ws) return;
    const data = JSON.parse(evt.data);
    switch (data.type) {
      case "error":
        showToast(`⚠️ ${data.message}`);
        break;
      case "gm_joined":
        saveSession({ code: app.matchCode, role: "gm", username: app.username, key: app.session.key });
        app.phaseKey = null; // followPhase elige la pantalla al llegar el estado
        break;
      case "country_joined": // el servidor envía el estado a continuación
        if (app.countryId !== data.countryId) app.phaseKey = null;
        app.countryId = data.countryId;
        app.username = data.username;
        $("join-pending").classList.add("hidden");
        saveSession({ code: app.matchCode, role: "player", username: data.username, key: data.key });
        updateTopbar();
        break;
      case "join_pending":
        $("join-pending").textContent = `⏳ Solicitud enviada. El portavoz de ${data.countryName} tiene que aceptarte. No cierres esta página.`;
        $("join-pending").classList.remove("hidden");
        break;
      case "join_rejected":
        $("join-pending").classList.add("hidden");
        showToast(`❌ ${data.countryName} ha rechazado tu solicitud.`);
        break;
      case "resume_failed":
        forgetSession();
        renderSavedSessions();
        showView("view-lobby");
        showToast("⚠️ No se ha podido recuperar la sesión de esa partida.");
        break;
      case "state":
        // Al reconectar llega primero el estado público, antes de que el servidor nos reconozca
        if (!data.state.viewer && (app.role === "gm" || app.countryId)) break;
        app.state = data.state;
        app.clockOffset = data.now - Date.now();
        if (data.event === "countdown_60_started" && app.role === "player") {
          const myCountry = app.state.countries[app.countryId];
          if (myCountry && !myCountry.ready && !app.popupShown) {
            app.popupShown = true;
            $("popup-60").classList.remove("hidden");
          }
        }
        if (data.event === "city_destroyed") notifyDestroyed(data.destroyed);
        followPhase();
        render();
    }
  });

  // Si se cae la conexión, se reintenta con la misma sesión
  ws.addEventListener("close", () => {
    if (app.ws !== ws) return;
    $("join-pending").classList.add("hidden");
    if (!app.session) return showToast("Conexión cerrada. Vuelve a conectarte.");
    showToast("Conexión perdida. Reconectando...");
    setTimeout(() => app.ws === ws && app.session && resumeSession(app.session), 2000);
  });
}

// Solicitudes para entrar en un país con la partida empezada. Las ve el portavoz y, por si este
// se queda sin conexión, el Game Master.
function renderJoinRequests() {
  const countries = Object.values(app.state.countries).filter(
    (c) => app.role === "gm" || (c.id === app.countryId && c.spokesperson === app.username)
  );
  const requests = countries.flatMap((c) => (c.joinRequests || []).map((r) => ({ ...r, country: c })));
  $("join-requests").classList.toggle("hidden", !requests.length);
  $("join-requests").innerHTML = requests
    .map(
      (r) => `
      <div class="join-request">
        <div>🙋 <strong>${esc(r.username)}</strong> quiere unirse a <strong>${esc(r.country.name)}</strong></div>
        <div class="header-actions">
          <button class="btn btn-success" onclick="answerJoin('${r.country.id}','${r.id}',true)">Aceptar</button>
          <button class="btn btn-outline" onclick="answerJoin('${r.country.id}','${r.id}',false)">Rechazar</button>
        </div>
      </div>`
    )
    .join("");
}

window.answerJoin = (countryId, requestId, accept) =>
  sendWS({ action: "answer_join_request", countryId, requestId, accept });

// Lleva a la pantalla de la fase actual. Solo actúa cuando la fase cambia (o cuando mi país
// termina sus ciudades), para que se pueda consultar otra pantalla sin ser expulsado.
function followPhase() {
  if (app.role === "gm") {
    const key = `${app.state.phase}-${app.state.round}`;
    if (key === app.phaseKey) return;
    app.phaseKey = key;
    return showView(PHASES[app.state.phase].view === "view-combat" ? "view-combat" : "view-gm");
  }
  const country = app.role === "player" && app.state.countries[app.countryId];
  if (!country) return;
  const { phase, round } = app.state;
  const waiting = phase === "cities" && country.ready;
  const key = `${phase}-${round}-${waiting}`;
  if (key === app.phaseKey) return;

  app.phaseKey = key;
  app.moveFrom = null;
  app.missileMode = "defend";
  $("popup-60").classList.add("hidden");
  showView(waiting ? "view-waiting" : PHASES[phase].view);

  if (app.lastPhase === "grading") {
    const answer = app.state.currentQuestion?.answers[country.id];
    showToast(
      answer?.status === "correct"
        ? `✅ ¡Respuesta acertada! +${answer.award} misiles para tu país.`
        : "❌ Esta vez tu país no ha acertado."
    );
  }
  if (app.lastPhase === "spying") {
    const found = Object.values(country.intel).filter((r) => r === round).length;
    if (found) showToast(`🔍 Tu país ha descubierto ${found} ${found === 1 ? "ciudad" : "ciudades"}.`);
  }
  app.lastPhase = phase;
}

// Barra superior con la fase, el tiempo y los botones para terminarla
function renderPhaseBar() {
  const { phase, round, ballots, countries } = app.state;
  const info = PHASES[phase];
  const isGM = app.role === "gm";
  const country = countries[app.countryId];
  $("phase-bar").classList.toggle("hidden", !isGM && !country);
  if (!isGM && !country) return;

  const total = ballots * Object.keys(countries).length;
  const inRound = !["teams", "cities", "initial_missiles", "finished"].includes(phase);
  $("phase-round").textContent = inRound ? `Ronda ${round}/${total}` : "Preparación";
  $("phase-round").classList.toggle("hidden", phase === "finished");
  $("phase-title").textContent = info.title;

  let hint = isGM ? info.gm : info.player;
  if (phase === "cities" && !isGM && country.ready) hint = "País listo. Esperando al resto de países.";
  if (phase === "cities" && app.state.phaseEndsAt) hint = "¡El 60% está listo! Al acabar el tiempo, las ciudades que falten se rellenan al azar.";
  if (phase === "attack") {
    const { step, order, turn } = app.state.combat;
    hint = step === "done" ? "Han atacado todos los países." : `Turno de ${countries[order[turn]].name}.`;
  }
  if (phase === "finished") {
    const [first, second] = ranking();
    const tie = second && first.score === second.score && livingCities(first) === livingCities(second);
    hint = tie ? "🏆 Empate en puntos y ciudades vivas." : `🏆 Gana ${first.name} con ${first.score} puntos.`;
  }
  const guessed = app.state.currentQuestion?.answers[app.countryId]?.status === "correct";
  if (phase === "spying" && !isGM && !guessed) hint = "Tu país no ha acertado. Espera a que los demás terminen de espiar.";
  $("phase-hint").textContent = hint;

  const canReady = !isGM && (["initial_missiles", "debate"].includes(phase) || (phase === "spying" && guessed));
  $("btn-phase-ready").classList.toggle("hidden", !canReady);
  if (canReady) {
    const revealed = phase === "spying" && country.phaseReady;
    $("btn-phase-ready").disabled = revealed;
    $("btn-phase-ready").textContent = revealed ? "✅ Reveladas" : country.phaseReady ? "✅ Listo (cancelar)" : "Listo";
  }

  const fighting = phase === "attack" && app.state.combat.step !== "done";
  $("btn-gm-advance").classList.toggle("hidden", !isGM || !info.advance || fighting);
  $("btn-gm-advance").textContent = info.advance || "";
}

const livingCities = (country) => country.cities.filter((ct) => ct.alive).length;

// Por puntos y, si empatan, por ciudades vivas
const ranking = () =>
  Object.values(app.state.countries).sort((a, b) => b.score - a.score || livingCities(b) - livingCities(a));

function updateTopbar() {
  $("topbar-meta").classList.remove("hidden");
  $("meta-match").textContent = `Partida: ${app.matchCode || "—"}`;
  $("meta-role").textContent = `Rol: ${app.role === "gm" ? "Game Master" : "Jugador"}`;
  $("meta-user").textContent = app.username || "GM";
  $("btn-combat-panel").classList.toggle("hidden", app.role !== "gm");
  $("btn-combat-missiles").classList.toggle("hidden", app.role === "gm");
}

function formatSecs(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

// Las ciudades rivales sin espiar llegan sin `type`. options.selected(city) la resalta; options.onCityClick sustituye al clic por defecto;
// options.mark(city) devuelve el tipo apuntado a mano, que se pinta más tenue y con ✏️;
// options.badge(city) devuelve una segunda línea de texto para la zona
function renderIslandMap(country, svgId = "island-map", options = {}) {
  const svg = $(svgId);
  svg.innerHTML = "";
  // 25 zonas dispuestas en una isla orgánica (5x5 con desplazamiento determinístico)
  const cols = 5, rows = 5;
  const cx = 300, cy = 230;
  const seed = (country.id || "A").split("").reduce((a, c) => a + c.charCodeAt(0), 0);

  for (let i = 0; i < 25; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const angleOffset = ((seed + i * 17) % 11) - 5;
    const x = 95 + c * 98 + (r % 2 ? 18 : -10) + angleOffset;
    const y = 65 + r * 78 + (((seed + i * 13) % 9) - 4);
    const rad = 42;

    // Hexágono ligeramente irregular para aspecto de territorio/isla
    const pts = [];
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 3) * k + Math.PI / 6;
      const jitter = (((seed + i * 7 + k * 5) % 9) - 4) * 0.9;
      pts.push(`${(x + (rad + jitter) * Math.cos(a)).toFixed(1)},${(y + (rad + jitter) * Math.sin(a)).toFixed(1)}`);
    }

    const city = country.cities.find((ct) => ct.zoneIndex === i);
    let fill = "rgba(51, 65, 85, 0.7)";
    const mark = city && !city.type && options.mark ? options.mark(city) : null;
    if (mark) fill = QUOTAS[mark].color;
    else if (city) fill = !city.alive ? "#1c1917" : city.type ? QUOTAS[city.type].color : "#334155";

    const selected =
      (svgId === "island-map" && app.selectedZone === i) || (city && options.selected && options.selected(city));
    const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    poly.setAttribute("points", pts.join(" "));
    poly.setAttribute("fill", fill);
    poly.setAttribute("class", `zone-poly ${selected ? "selected" : ""} ${mark ? "marked" : ""}`);
    poly.addEventListener("click", () => {
      if (options.onCityClick) {
        if (city) options.onCityClick(city);
        return;
      }
      if (city) {
        showToast(`${QUOTAS[city.type].icon} ${city.name} (${QUOTAS[city.type].label})`);
        return;
      }
      app.selectedZone = i;
      $("selected-zone-badge").textContent = `Zona #${i + 1}`;
      renderIslandMap(country);
    });
    svg.appendChild(poly);

    const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("x", x);
    text.setAttribute("y", y + 3);
    text.setAttribute("class", "zone-label");
    const icon = city && (!city.alive ? "💥" : city.type ? QUOTAS[city.type].icon : mark ? `✏️${QUOTAS[mark].icon}` : "❔");
    text.textContent = city ? `${icon} ${city.name.slice(0, 10)}` : `#${i + 1}`;
    svg.appendChild(text);

    const badge = city && options.badge ? options.badge(city) : "";
    if (badge) {
      const sub = text.cloneNode();
      sub.setAttribute("y", y + 19);
      sub.setAttribute("class", "zone-label zone-badge");
      sub.textContent = badge;
      svg.appendChild(sub);
    }
  }
}

// Misiles que se asignan en cada clic
function missileQty(available) {
  const value = $("missile-qty").value;
  return value === "all" ? available : Number(value);
}

const canAssign = () => ["initial_missiles", "decision"].includes(app.state.phase);

function assignDefense(city) {
  const c = app.state.countries[app.countryId];
  if (!canAssign()) return showToast("Ahora no se pueden mover misiles.");
  if (!city.alive) return showToast(`💥 ${city.name} está destruida.`);
  if (app.moveFrom) {
    const from = c.cities.find((ct) => ct.id === app.moveFrom);
    app.moveFrom = null;
    if (from.id === city.id || !from.defense) return render();
    return sendWS({
      action: "move_defense",
      countryId: c.id,
      fromCityId: from.id,
      toCityId: city.id,
      count: Math.min(missileQty(from.defense), from.defense),
    });
  }
  if (!c.missiles) return showToast("No te quedan misiles sin asignar.");
  sendWS({ action: "assign_defense", countryId: c.id, cityId: city.id, count: missileQty(c.missiles) });
}

function assignAttack(city) {
  const c = app.state.countries[app.countryId];
  if (app.state.phase !== "decision") return showToast("Ahora no se pueden elegir objetivos.");
  if (!city.alive) return showToast(`💥 ${city.name} ya está destruida.`);
  if (!c.missiles) return showToast("No te quedan misiles sin asignar.");
  sendWS({
    action: "assign_attack",
    countryId: c.id,
    targetCountryId: app.attackTarget,
    cityId: city.id,
    count: missileQty(c.missiles),
  });
}

window.startMove = (cityId) => {
  app.moveFrom = app.moveFrom === cityId ? null : cityId;
  render();
};

window.assignChamber = (sign) => {
  const c = app.state.countries[app.countryId];
  const available = sign > 0 ? c.missiles : c.chamber;
  if (!available) return showToast(sign > 0 ? "No te quedan misiles sin asignar." : "La cámara de ataque está vacía.");
  sendWS({ action: "assign_chamber", countryId: c.id, count: sign * Math.min(missileQty(available), available) });
};

window.removeDefense = (cityId) => {
  const city = app.state.countries[app.countryId].cities.find((ct) => ct.id === cityId);
  const count = Math.min(missileQty(city.defenseNew), city.defenseNew);
  sendWS({ action: "assign_defense", countryId: app.countryId, cityId, count: -count });
};

window.removeAttack = (targetCountryId, cityId) => {
  const order = app.state.countries[app.countryId].attacks.find((a) => a.cityId === cityId);
  const count = Math.min(missileQty(order.count), order.count);
  sendWS({ action: "assign_attack", countryId: app.countryId, targetCountryId, cityId, count: -count });
};

// Números de los países que conocen el tipo de una ciudad propia
const spiedBy = (city) => (city.knownBy || []).map((id) => app.state.countries[id].order).join(",");

function pickSpyTarget(city) {
  const { phase, countries, currentQuestion } = app.state;
  const c = countries[app.countryId];
  if (city.type) return showToast(`${city.alive ? QUOTAS[city.type].icon : "💥"} ${city.name}: ${QUOTAS[city.type].label}`);
  const picking = phase === "spying" && currentQuestion?.answers[c.id]?.status === "correct" && !c.phaseReady;
  if (!picking) {
    app.markCity = app.markCity === city.id ? null : city.id;
    return render();
  }
  sendWS({ action: "spy_pick", countryId: c.id, targetCountryId: app.intelTarget, cityId: city.id });
}

window.markCity = (type) => {
  sendWS({
    action: "mark_city",
    countryId: app.countryId,
    targetCountryId: app.intelTarget,
    cityId: app.markCity,
    type,
  });
  app.markCity = null;
};

window.deleteNote = (noteId) => sendWS({ action: "delete_note", countryId: app.countryId, noteId });

window.openIntel = (countryId) => {
  app.intelTarget = countryId;
  app.markCity = null;
  render();
};

// View 6: lo que mi país sabe de los rivales, con notas y tipos apuntados a mano.
// En el espionaje, también se eligen ciudades. La última pestaña es mi propio país.
function renderIntel(country) {
  const { phase, round, countries, currentQuestion } = app.state;
  const rivals = Object.values(countries).filter((c) => c.id !== country.id);
  if (!rivals.length) return;
  if (!countries[app.intelTarget]) app.intelTarget = rivals[0].id;
  const target = countries[app.intelTarget];
  const picking =
    phase === "spying" && currentQuestion?.answers[country.id]?.status === "correct" && !country.phaseReady;

  const own = app.intelTarget === country.id;

  $("intel-rivals").innerHTML = [...rivals, country]
    .map((c) => {
      const pick = picking && c.cities.find((ct) => ct.id === country.spyPicks[c.id]);
      const known = c.cities.filter((ct) => ct.type).length;
      const detail = c === country ? "Tu país" : !picking ? `${known}/25 conocidas` : pick ? `🔍 ${esc(pick.name)}` : "Sin elegir";
      return `
      <button type="button" class="tab-btn ${c.id === target.id ? "active" : ""}" onclick="openIntel('${c.id}')">
        ${esc(c.name)}<br /><small>${detail}</small>
      </button>`;
    })
    .join("");

  $("intel-map-title").textContent = `Ciudades de ${target.name}`;
  $("intel-hint").textContent = own
    ? ""
    : picking
    ? "Pulsa la ciudad que quieras descubrir."
    : "Pulsa una ciudad ❔ para apuntar su tipo. ✏️ = apuntado a mano, puede ser falso.";

  const marking = !own && target.cities.find((ct) => ct.id === app.markCity && ct.alive && !ct.type);
  $("mark-panel").classList.toggle("hidden", !marking);
  if (marking) {
    const current = country.marks[marking.id];
    $("mark-panel").innerHTML = `
      <div>✏️ ¿Qué tipo crees que es <strong>${esc(marking.name)}</strong>?</div>
      <div class="mark-options">
        ${Object.entries(QUOTAS)
          .map(([k, q]) => `<button type="button" class="btn ${current === k ? "btn-primary" : "btn-outline"}" onclick="markCity('${k}')">${q.icon} ${q.label}</button>`)
          .join("")}
        ${current ? `<button type="button" class="btn btn-outline" onclick="markCity(null)">✕ Borrar</button>` : ""}
      </div>`;
  }
  renderIslandMap(target, "intel-map", {
    onCityClick: pickSpyTarget,
    selected: (city) => (picking ? country.spyPicks[target.id] === city.id : app.markCity === city.id),
    mark: (city) => country.marks[city.id],
    badge: (city) => (country.intel[city.id] === round ? "🔍 Nueva" : ""),
  });

  const notes = country.notes.filter((n) => n.countryId === target.id).reverse();
  $("notes-title").textContent = `Notas sobre ${target.name}`;
  $("notes-list").innerHTML = notes.length
    ? notes
        .map(
          (n) => `
        <div class="list-item">
          <div class="note-text">${esc(n.text)}<div class="muted">${esc(n.author)} · Ronda ${n.round}</div></div>
          <button class="btn btn-outline" onclick="deleteNote('${n.id}')" aria-label="Borrar nota">✕</button>
        </div>`
        )
        .join("")
    : `<p class="muted">Tu equipo no ha escrito notas sobre este país.</p>`;

  $("intel-list-title").textContent = own ? "Tus Ciudades" : "Ciudades Conocidas";
  const marked = own
    ? []
    : target.cities.filter((ct) => ct.alive && !ct.type && country.marks[ct.id]);
  const markedHTML = marked
    .map((ct) => {
      const q = QUOTAS[country.marks[ct.id]];
      return `
        <div class="list-item marked">
          <div>✏️${q.icon} <strong>${esc(ct.name)}</strong> <span class="muted">(${q.label})</span></div>
          <span class="pill">Sin confirmar</span>
        </div>`;
    })
    .join("");

  const known = target.cities
    .filter((ct) => ct.type)
    .sort((a, b) => (country.intel[b.id] || 0) - (country.intel[a.id] || 0));
  $("intel-list").innerHTML = known.length
    ? known
        .map(
          (ct) => `
        <div class="list-item ${country.intel[ct.id] === round ? "my-country" : ""}">
          <div>${QUOTAS[ct.type].icon} <strong>${esc(ct.name)}</strong> <span class="muted">(${QUOTAS[ct.type].label})</span></div>
          ${!ct.alive ? `<span class="pill">💥 Destruida</span>` : own ? "" : `<span class="pill">🔍 Ronda ${country.intel[ct.id]}</span>`}
        </div>`
        )
        .join("") + markedHTML
    : markedHTML || `<p class="muted">Todavía no conoces el tipo de ninguna de sus ciudades.</p>`;
}

// View 5: reparto de misiles entre defensa y ataque
function renderMissiles(country) {
  const attacking = app.missileMode === "attack";
  const reserving = attacking && app.state.phase === "initial_missiles";
  const editable = canAssign();
  const inAttack = country.attacks.reduce((sum, a) => sum + a.count, 0);
  const inDefense = country.cities.reduce((sum, ct) => sum + ct.defense, 0);

  $("missile-stats").innerHTML = [
    ["📦 Sin asignar", country.missiles],
    ["🚀 Cámara de ataque", country.chamber + inAttack],
    ["🛡️ En defensa", inDefense],
    ["🎲 Prob. de defensa", `${DEFENSE_CHANCE[aliveCount(country, "tecnologicas")]}%`],
    ["🏭 Misiles por acierto", aliveCount(country, "industriales")],
    ["🏙️ Ciudades vivas", `${country.cities.filter((ct) => ct.alive).length}/25`],
  ]
    .map(([label, value]) => `<div class="quota-chip">${label}: <strong>${value}</strong></div>`)
    .join("");

  const spied = country.cities.filter((ct) => ct.alive && ct.knownBy?.length);
  $("spied-notice").classList.toggle("hidden", !spied.length);
  $("spied-notice").innerHTML = spied.length
    ? `<div>👁 <strong>Te han espiado:</strong> ${spied
        .map((ct) => {
          const names = ct.knownBy.map((id) => `${esc(app.state.countries[id].name)} (nº ${app.state.countries[id].order})`);
          return `${esc(ct.name)} la conoce ${names.join(" y ")}`;
        })
        .join(" · ")}</div>`
    : "";

  $("tab-defend").classList.toggle("active", !attacking);
  $("tab-attack").classList.toggle("active", attacking);
  $("attack-target-field").classList.toggle("hidden", !attacking || reserving);
  $("missile-qty-field").classList.toggle("hidden", !editable);
  $("missile-list-title").textContent = attacking ? "Cámara de ataque" : "Ciudades defendidas";

  const enemies = Object.values(app.state.countries).filter((c) => c.id !== country.id && c.ready);
  if (!enemies.some((c) => c.id === app.attackTarget)) app.attackTarget = enemies[0]?.id || null;
  $("attack-target").innerHTML = enemies.length
    ? enemies
        .map((c) => `<option value="${c.id}" ${c.id === app.attackTarget ? "selected" : ""}>${esc(c.name)}</option>`)
        .join("")
    : `<option value="">No hay países listos</option>`;

  if (reserving) {
    $("missile-map-title").textContent = `Defensas de ${country.name}`;
    $("missile-hint").textContent = "Los misiles de ataque se reservan sin objetivo. Lo elegirás más adelante.";
    renderIslandMap(country, "missile-map", {
      onCityClick: () => showToast("Cambia a Defender para colocar defensas."),
      badge: (city) => (city.defense ? `🛡️ ${city.defense}` : ""),
    });
    $("missile-list").innerHTML = `
      <div class="list-item">
        <div>🚀 <strong>${country.chamber}</strong> reservados para atacar</div>
        <div class="missile-count">
          <button class="btn btn-outline" onclick="assignChamber(-1)">Devolver</button>
          <button class="btn btn-primary" onclick="assignChamber(1)">Reservar</button>
        </div>
      </div>`;
  } else if (attacking) {
    const target = app.state.countries[app.attackTarget];
    $("missile-map-title").textContent = target ? `Objetivo: ${target.name}` : "Sin objetivos";
    $("missile-hint").textContent =
      app.state.phase === "decision"
        ? "Pulsa una ciudad enemiga para apuntarle misiles."
        : "Podrás elegir objetivos en la fase de decisión.";
    if (target) {
      renderIslandMap(target, "missile-map", {
        onCityClick: assignAttack,
        mark: (city) => country.marks[city.id],
        badge: (city) => {
          const order = country.attacks.find((a) => a.cityId === city.id);
          return order ? `🚀 ${order.count}` : "";
        },
      });
    } else {
      $("missile-map").innerHTML = "";
    }

    $("missile-list").innerHTML = country.attacks.length
      ? country.attacks
          .map((a) => {
            const enemy = app.state.countries[a.countryId];
            const city = enemy.cities.find((ct) => ct.id === a.cityId);
            return `
          <div class="list-item">
            <div>🎯 <strong>${esc(city.name)}</strong> <span class="muted">(${esc(enemy.name)})</span></div>
            <div class="missile-count">🚀 ${a.count}
              ${editable ? `<button class="btn btn-outline" onclick="removeAttack('${enemy.id}','${city.id}')">Retirar</button>` : ""}
            </div>
          </div>`;
          })
          .join("")
      : `<p class="muted">Aún no has apuntado ningún misil.</p>`;
  } else {
    $("missile-map-title").textContent = `Defensas de ${country.name}`;
    $("missile-hint").textContent = app.moveFrom
      ? "Pulsa la ciudad a la que quieres mover las defensas."
      : editable
      ? "Pulsa una de tus ciudades para guardar misiles de defensa en ella."
      : "Podrás mover tus misiles en la fase de decisión.";
    renderIslandMap(country, "missile-map", {
      onCityClick: assignDefense,
      badge: (city) =>
        [city.defense && `🛡️ ${city.defense}`, spiedBy(city) && `👁 ${spiedBy(city)}`].filter(Boolean).join(" "),
    });

    const defended = country.cities.filter((ct) => ct.defense > 0);
    $("missile-list").innerHTML = defended.length
      ? defended
          .map(
            (ct) => `
          <div class="list-item">
            <div>${QUOTAS[ct.type].icon} <strong>${esc(ct.name)}</strong> <span class="muted">(${QUOTAS[ct.type].label})</span></div>
            <div class="missile-count">🛡️ ${ct.defense}
              ${editable ? `<button class="btn ${app.moveFrom === ct.id ? "btn-primary" : "btn-outline"}" onclick="startMove('${ct.id}')">Mover</button>` : ""}
              ${editable && ct.defenseNew ? `<button class="btn btn-outline" onclick="removeDefense('${ct.id}')">Retirar</button>` : ""}
            </div>
          </div>`
          )
          .join("")
      : `<p class="muted">Ninguna ciudad tiene misiles de defensa.</p>`;
  }
}

// Aviso emergente de ciudad destruida, para todos menos para quien la ha destruido
function notifyDestroyed(d) {
  if (app.role !== "gm" && !app.countryId) return;
  if (d.attackerId === app.countryId) return;
  const mine = d.targetId === app.countryId;
  const el = document.createElement("div");
  el.className = `notice ${mine ? "notice-mine" : ""}`;
  el.innerHTML = `
    <div class="notice-icon">💥</div>
    <div>
      <strong>${mine ? "¡Habéis perdido una ciudad!" : "Ciudad destruida"}</strong>
      <div>${QUOTAS[d.type].icon} ${esc(d.cityName)} <span class="muted">(${esc(d.targetName)})</span></div>
      <div class="muted">${esc(d.attackerName)} gana ${d.points} ${d.points === 1 ? "punto" : "puntos"}</div>
    </div>`;
  $("notices").appendChild(el);
  setTimeout(() => el.remove(), 6000);
}

// View 7: sorteo y combate. El servidor decide cada paso; aquí solo se dibuja.
function renderCombat() {
  const { phase, countries, draw, drawn, combat, round } = app.state;
  if (phase !== "draw" && phase !== "attack") return;
  const list = Object.values(countries).sort((a, b) => a.order - b.order);

  // Papeletas: tachadas las que ya han salido. La de esta ronda no se descubre hasta que paran las ruedas
  const spinning = phase === "draw" && Date.now() + app.clockOffset < app.state.phaseEndsAt - 3500;
  const attackOrder = phase === "attack" ? combat.order.map((id) => countries[id]) : list;
  $("combat-teams").innerHTML = attackOrder
    .map((c, i) => {
      const current = phase === "attack" && combat.turn === i;
      const done = phase === "attack" && combat.turn > i;
      const tickets = c.tickets
        .map((n) => {
          const now = n === draw.number;
          const cls = now ? (spinning ? "" : "ticket-now") : drawn.includes(n) ? "ticket-used" : "";
          return `<span class="ticket ${cls}">${n}</span>`;
        })
        .join("");
      return `
      <div class="list-item ${current ? "combat-current" : ""} ${done ? "combat-done" : ""}">
        <div>
          <strong>${phase === "attack" ? `${i + 1}.º ` : ""}${esc(c.name)}</strong>${c.id === app.countryId ? '<span class="my-country-tag">TU PAÍS</span>' : ""}
          <div class="tickets">${tickets}</div>
        </div>
        <span class="pill">${current ? "⚔️ Atacando" : done ? "✔ Hecho" : `${c.score} pts`}</span>
      </div>`;
    })
    .join("");
  $("combat-teams-title").textContent = phase === "draw" ? "Papeletas" : "Orden de Ataque";

  const attacker = phase === "attack" && countries[combat.order[combat.turn]];
  const reassigning = attacker && combat.step === "reassign";
  const choosing = reassigning && attacker.id === app.countryId;

  // El escenario solo se redibuja al cambiar de paso, para no cortar las animaciones
  const key = `${round}-${phase}-${combat?.seq}`;
  if (key !== app.stageKey) {
    app.stageKey = key;
    app.reassignTarget = null;
    if (phase === "draw") stageDraw(draw, countries);
    else stageCombat(combat, attacker, countries);
  }

  // Mapa: el país atacado o, si me toca reasignar, el rival que elija
  let target = null;
  if (choosing) {
    const rivals = list.filter((c) => c !== attacker && livingCities(c));
    if (!rivals.some((c) => c.id === app.reassignTarget)) {
      app.reassignTarget = (rivals.find((c) => c.id === combat.shot.targetId) || rivals[0]).id;
    }
    target = countries[app.reassignTarget];
    $("combat-rivals").innerHTML = rivals
      .map((c) => `<button type="button" class="tab-btn ${c === target ? "active" : ""}" onclick="openReassign('${c.id}')">${esc(c.name)}</button>`)
      .join("");
  } else if (attacker && combat.shot) {
    target = countries[combat.shot.targetId];
  }
  $("combat-rivals").classList.toggle("hidden", !choosing);
  $("combat-map-card").classList.toggle("hidden", !target);
  if (target) {
    $("combat-map-title").textContent = choosing ? "Elige el nuevo objetivo" : `Ciudades de ${target.name}`;
    const mine = countries[app.countryId];
    renderIslandMap(target, "combat-map", {
      selected: (city) => !choosing && city.id === combat.shot.cityId,
      mark: (city) => mine?.marks[city.id],
      badge: (city) => (city.defense ? `🛡️ ${city.defense}` : ""),
      onCityClick: (city) => {
        if (!choosing) return;
        if (!city.alive) return showToast(`💥 ${city.name} ya está destruida.`);
        sendWS({ action: "reassign_attack", countryId: app.countryId, targetCountryId: target.id, cityId: city.id });
      },
    });
  }
}

window.openReassign = (countryId) => {
  app.reassignTarget = countryId;
  render();
};

// Ruedas tipo slots: giran y se paran una a una en el número de la papeleta
function stageDraw(draw, countries) {
  const digits = String(draw.number).padStart(2, "0").split("");
  const key = app.stageKey;
  $("combat-stage").innerHTML = `
    <div class="slots">${digits.map(() => `<div class="slot">0</div>`).join("")}</div>
    <div id="draw-result" class="stage-text">Girando las ruedas...</div>`;
  const slots = [...document.querySelectorAll("#combat-stage .slot")];
  const start = Date.now();
  // Si se entra a mitad del sorteo, las ruedas se paran a la vez que las de los demás
  const elapsed = Math.max(0, 8000 - (app.state.phaseEndsAt - (start + app.clockOffset)));
  const spin = setInterval(() => {
    if (app.stageKey !== key) return clearInterval(spin);
    const t = Date.now() - start + elapsed;
    slots.forEach((slot, i) => {
      const stopped = t > 2500 + i * 1500;
      slot.textContent = stopped ? digits[i] : Math.floor(Math.random() * 10);
      slot.classList.toggle("slot-stopped", stopped);
    });
    if (t > 4500) {
      clearInterval(spin);
      $("draw-result").innerHTML = `🎟️ Sale el <strong>${draw.number}</strong>. Empieza <strong>${esc(countries[draw.countryId].name)}</strong>.`;
      render();
    }
  }, 70);
}

function stageCombat(combat, attacker, countries) {
  const { step, shot, stepMs } = combat;
  const stage = $("combat-stage");
  if (step === "done") {
    stage.innerHTML = `<div class="stage-icon">🏁</div><div class="stage-text">Fin de los ataques de la ronda ${app.state.round}</div>`;
    return;
  }
  const name = `<strong>${esc(attacker.name)}</strong>`;
  if (step === "turn") {
    stage.innerHTML = `<div class="stage-icon">⚔️</div><div class="stage-text">Turno de ${name}</div>`;
    return;
  }

  const target = countries[shot.targetId];
  const city = `<strong>${esc(shot.cityName)}</strong> <span class="muted">(${esc(target.name)})</span>`;
  if (step === "reassign") {
    stage.innerHTML = `
      <div class="stage-icon">🔁</div>
      <div class="stage-text">${city} ya está destruida.<br />${
        attacker.id === app.countryId
          ? `Elige en el mapa otra ciudad para ${shot.count === 1 ? "el misil que queda" : `los ${shot.count} misiles que quedan`}. Si no, irán al azar.`
          : `${name} está eligiendo otro objetivo.`
      }</div>`;
  } else if (step === "launch") {
    stage.innerHTML = `<div class="stage-icon stage-launch">🚀</div><div class="stage-text">${name} ataca ${city}</div>`;
  } else if (step === "intercepted") {
    stage.innerHTML = `<div class="stage-icon">🛡️</div><div class="stage-text">¡Misil interceptado! ${city} resiste.</div>`;
  } else if (step === "destroyed") {
    stage.innerHTML = `
      <div class="stage-icon stage-boom">💥</div>
      <div class="stage-text">${QUOTAS[shot.type].icon} ${city} destruida</div>
      <div class="stage-points">
        <span class="points-up">+${shot.points} ${esc(attacker.name)}</span>
        <span class="points-down">−${shot.lost} ${esc(target.name)}</span>
      </div>`;
  } else if (step === "roll") {
    // shot.spin (0 a 1) es el punto donde se para la ruleta: acierta si cae en la zona verde
    const percent = Math.round(shot.chance * 100);
    stage.innerHTML = `
      <div class="wheel-box">
        <div class="wheel-pointer">▼</div>
        <div class="wheel" style="background:conic-gradient(var(--success) 0 ${percent}%, var(--danger) ${percent}% 100%)"></div>
      </div>
      <div class="stage-text">🛡️ ${city} se defiende<br />
        <span class="points-up">${percent}% acierta</span> · <span class="points-down">${100 - percent}% falla</span>
      </div>
      <div id="roll-result" class="stage-text">&nbsp;</div>`;
    const key = app.stageKey;
    const spinMs = stepMs * 0.7;
    stage.querySelector(".wheel").animate(
      [{ transform: "rotate(0deg)" }, { transform: `rotate(${1440 - shot.spin * 360}deg)` }],
      { duration: spinMs, easing: "cubic-bezier(0.15, 0.7, 0.2, 1)", fill: "forwards" }
    );
    setTimeout(() => {
      if (app.stageKey === key) $("roll-result").innerHTML = shot.hit ? "✅ <strong>¡Acierta!</strong>" : "❌ <strong>Falla</strong>";
    }, spinMs);
  }
}

// Informe del último combate (jugadores y Game Master)
function renderCombatReport() {
  const salvos = app.state.salvos || [];
  const last = salvos.findLast((salvo) => salvo.results.length);
  const html = last
    ? `<p class="muted">Ronda ${last.round}${last.round < app.state.round || app.state.phase !== "attack" ? " (última con ataques)" : ""}</p>` +
      last.results
        .map((r) => {
          const detail = [`${r.count} lanzados`];
          if (r.intercepted) detail.push(`${r.intercepted} interceptados`);
          if (r.defensesUsed) detail.push(`${r.defensesUsed} defensas gastadas`);
          const mine = app.countryId && (r.targetId === app.countryId || r.attackerId === app.countryId);
          return `
        <div class="list-item ${mine ? "my-country" : ""}">
          <div>
            <strong>${esc(r.attackerName)}</strong> → <strong>${esc(r.cityName)}</strong> <span class="muted">(${esc(r.targetName)})</span>
            <div class="muted">${detail.join(" · ")}</div>
          </div>
          <span class="pill">${r.destroyed ? "💥 Destruida" : r.intercepted === r.count ? "🛡️ Resiste" : "Sin efecto"}</span>
        </div>`;
        })
        .join("")
    : `<p class="muted">Todavía no ha habido ataques.</p>`;
  $("player-combat-report").innerHTML = html;
  $("gm-combat-report").innerHTML = html;
  $("combat-report").innerHTML = html;
}

function render() {
  if (!app.state) return;
  const countries = Object.values(app.state.countries || {});
  renderPhaseBar();
  renderJoinRequests();

  // Actualizar lista de países en Lobby (Unirse a País)
  const existingList = $("existing-countries-list");
  if (existingList) {
    existingList.innerHTML = countries.length
      ? countries
          .map(
            (c) => `
          <div class="list-item">
            <div><strong>${c.name}</strong> <span class="muted">(${c.members.length} jug.)</span></div>
            <button class="btn btn-primary" onclick="joinCountry('${c.id}')">Unirme</button>
          </div>`
          )
          .join("")
      : `<p class="muted">Aún no hay países creados en esta partida.</p>`;
  }

  // Vista País (View 2)
  if (app.role === "player" && app.countryId && app.state.countries[app.countryId]) {
    const c = app.state.countries[app.countryId];
    $("country-title").textContent = c.name;
    $("country-members-label").textContent = `Equipo: ${c.members.join(", ")} · Portavoz: ${c.spokesperson || "Sin asignar"}`;
    $("cities-count").textContent = c.cities.length;

    $("quotas-bar").innerHTML = Object.entries(QUOTAS)
      .map(([k, q]) => {
        const count = c.cities.filter((ct) => ct.type === k).length;
        return `<div class="quota-chip ${count === q.max ? "done" : ""}">${q.icon} ${q.label}: <strong>${count}/${q.max}</strong></div>`;
      })
      .join("");

    $("cities-list").innerHTML = c.cities.length
      ? c.cities
          .map(
            (ct) => `
          <div class="list-item">
            <div>${QUOTAS[ct.type].icon} <strong>${ct.name}</strong> <span class="muted">(${QUOTAS[ct.type].label} · Zona #${ct.zoneIndex + 1})</span></div>
            ${c.ready ? "" : `<button class="btn btn-outline" onclick="deleteCity('${ct.id}')">✕</button>`}
          </div>`
          )
          .join("")
      : `<p class="muted">Añade tu primera ciudad arriba o haz clic en una zona del mapa.</p>`;

    $("btn-toggle-ready").textContent = c.ready ? "🔓 Desmarcar Listo (Editar)" : "✅ Marcar País como LISTO";
    renderIslandMap(c);
    renderMissiles(c);
    renderIntel(c);

    // Navegación entre pantallas según la fase
    const { phase } = app.state;
    $("btn-back-country").classList.toggle("hidden", phase !== "cities");
    $("btn-go-missiles").classList.toggle("hidden", phase === "teams" || phase === "cities");
    $("btn-missiles-back").classList.toggle("hidden", PHASES[phase].view === "view-missiles");
    $("btn-go-intel").classList.toggle("hidden", phase === "teams" || phase === "cities");
    $("btn-intel-back").classList.toggle("hidden", PHASES[phase].view === "view-intel");
    $("btn-intel-missiles").classList.toggle("hidden", PHASES[phase].view !== "view-intel");

    // Selector de portavoz (View 3)
    const sel = $("spokesperson-select");
    sel.innerHTML = c.members
      .map((m) => `<option value="${m}" ${m === c.spokesperson ? "selected" : ""}>${m}</option>`)
      .join("");

    // Vista Pregunta Jugador (View 4A)
    if (app.state.currentQuestion) {
      const q = app.state.currentQuestion;
      $("player-q-text").textContent = q.text;
      const isSpokes = c.spokesperson === app.username;
      $("player-q-role-hint").textContent = isSpokes
        ? "✅ Eres el portavoz de tu país. Puedes enviar la respuesta oficial."
        : `👀 Solo el portavoz (${c.spokesperson}) puede enviar la respuesta.`;
      const canAnswer = isSpokes && app.state.phase === "answer";
      $("input-answer").disabled = !canAnswer;
      $("btn-submit-answer").disabled = !canAnswer;

      const myAns = q.answers[c.id];
      const statusEl = $("player-answer-status");
      if (myAns) {
        statusEl.classList.remove("hidden");
        const badge =
          myAns.status === "correct"
            ? "✅ ACERTADA"
            : myAns.status === "incorrect"
            ? "❌ FALLADA"
            : "⏳ Enviada — esperando validación del Game Master";
        statusEl.innerHTML = `<strong>Tu respuesta:</strong> ${myAns.answer}<br/><span>${badge}</span>`;
      } else {
        statusEl.classList.add("hidden");
      }
    }
  }

  // Etiqueta de Listo, solo en las fases en las que se marca
  const statusPill = (c) => {
    const { phase, currentQuestion } = app.state;
    const spying = phase === "spying" && currentQuestion?.answers[c.id]?.status === "correct";
    if (phase !== "cities" && phase !== "initial_missiles" && phase !== "debate" && !spying) return "";
    const ready = phase === "cities" ? c.ready : c.phaseReady;
    return `<span class="pill ${ready ? "pill-accent" : ""}">${ready ? "✅ LISTO" : "⏳ Pendiente"}</span>`;
  };

  // Lista de estatus en View 3 y View GM
  const buildStatusHTML = (highlightMine) =>
    countries.length
      ? (app.state.phase === "finished" ? ranking() : countries)
          .map((c) => {
            const isMine = highlightMine && c.id === app.countryId;
            return `
        <div class="list-item ${isMine ? "my-country" : ""}">
          <div>
            <strong>${c.name}</strong>${isMine ? '<span class="my-country-tag">TU PAÍS</span>' : ""}
            <div class="muted">Nº ${c.order} · Ciudades: ${livingCities(c)}/25 · Portavoz: ${c.spokesperson || "—"} · Puntos: ${c.score || 0}</div>
          </div>
          ${statusPill(c)}
        </div>`;
          })
          .join("")
      : `<p class="muted">Esperando a que los jugadores creen sus países...</p>`;

  $("waiting-countries-list").innerHTML = buildStatusHTML(true);
  $("gm-countries-list").innerHTML = buildStatusHTML(false);

  renderCombatReport();
  renderCombat();

  // Panel GM: misiles y respuestas recibidas
  if (app.role === "gm") {
    $("gm-missiles-list").innerHTML = countries.length
      ? countries
          .map((c) => {
            const inAttack = c.attacks.reduce((sum, a) => sum + a.count, 0);
            return `
          <div class="list-item">
            <div>
              <strong>${esc(c.name)}</strong>
              <div class="muted">Sin asignar: ${c.missiles} · Cámara: ${c.chamber} · Defensa: ${c.cities.reduce((sum, ct) => sum + ct.defense, 0)} · Prob. defensa: ${DEFENSE_CHANCE[aliveCount(c, "tecnologicas")]}% · Vivas: ${c.cities.filter((ct) => ct.alive).length}/${c.cities.length}</div>
            </div>
            <span class="pill ${inAttack ? "pill-accent" : ""}">🚀 ${inAttack}</span>
          </div>`;
          })
          .join("")
      : `<p class="muted">Aún no hay países.</p>`;
    const forming = app.state.phase === "teams";
    $("gm-ballots-field").classList.toggle("hidden", !forming);
    if (document.activeElement !== $("gm-ballots")) $("gm-ballots").value = app.state.ballots;
    $("gm-ballots-total").textContent = countries.length
      ? `${app.state.ballots} papeletas × ${countries.length} equipos = ${app.state.ballots * countries.length} rondas`
      : "Las rondas serán las papeletas por el número de equipos.";
    $("btn-gm-combat").classList.toggle("hidden", !["draw", "attack"].includes(app.state.phase));
    const canAsk = app.state.phase === "question";
    $("gm-question-input").disabled = !canAsk;
    $("btn-gm-ask").disabled = !canAsk;
    const canGrade = app.state.phase === "grading" ? "" : "disabled";

    $("gm-match-code").textContent = app.matchCode;
    const q = app.state.currentQuestion;
    const ansList = $("gm-answers-list");
    if (!q) {
      ansList.innerHTML = `<p class="muted">Lanza una pregunta para recibir respuestas.</p>`;
    } else {
      const entries = Object.entries(q.answers);
      ansList.innerHTML = entries.length
        ? entries
            .map(
              ([cid, a]) => `
            <div class="list-item">
              <div>
                <strong>${a.countryName}</strong> <span class="muted">(${a.username})</span>
                <div>${a.answer}</div>
              </div>
              <div style="display:flex;gap:0.4rem;">
                <button class="btn ${a.status === "correct" ? "btn-success" : "btn-outline"}" ${canGrade} onclick="gradeAnswer('${cid}','correct')">✅</button>
                <button class="btn ${a.status === "incorrect" ? "btn-danger" : "btn-outline"}" ${canGrade} onclick="gradeAnswer('${cid}','incorrect')">❌</button>
              </div>
            </div>`
            )
            .join("")
        : `<p class="muted">Esperando respuestas de los portavoces...</p>`;
    }
  }
}

window.joinCountry = (countryId) => {
  sendWS({ action: "join_country", countryId, username: app.username });
};

window.deleteCity = (cityId) => {
  sendWS({ action: "delete_city", countryId: app.countryId, cityId });
};

window.gradeAnswer = (countryId, status) => {
  sendWS({ action: "gm_grade_answer", countryId, status });
};

// Cuenta atrás de la fase
setInterval(() => {
  // En el sorteo y el combate los pasos son cortos: solo se cuenta lo que hay que esperar o decidir
  const { phase, combat } = app.state || {};
  const silent = phase === "draw" || (phase === "attack" && !["reassign", "done"].includes(combat.step));
  const endsAt = silent ? null : app.state?.phaseEndsAt;
  $("phase-timer").classList.toggle("hidden", !endsAt);
  if (!endsAt) return;
  const remaining = endsAt - (Date.now() + app.clockOffset);
  $("phase-timer").textContent = formatSecs(remaining);
  $("phase-timer").classList.toggle("timer-low", remaining < 10_000);
}, 250);

// Event Listeners
$("btn-create-match").addEventListener("click", async () => {
  const res = await fetch("/api/matches", { method: "POST" });
  const data = await res.json();
  app.matchCode = data.matchCode;
  app.gmKey = data.gmKey;
  $("created-code").textContent = data.matchCode;
  $("created-join-url").value = data.joinUrl;
  $("created-match-box").classList.remove("hidden");
});

$("btn-copy-join").addEventListener("click", () => {
  navigator.clipboard.writeText($("created-join-url").value);
  showToast("🔗 Link de partida copiado");
});

$("btn-enter-gm").addEventListener("click", () => {
  resumeSession({ code: app.matchCode, role: "gm", username: "Game Master", key: app.gmKey });
});

$("btn-gm-copy-link").addEventListener("click", () => {
  navigator.clipboard.writeText(`${location.origin}/?match=${app.matchCode}`);
  showToast("🔗 Link de partida copiado");
});

$("btn-connect-match").addEventListener("click", () => {
  const user = $("input-username").value.trim();
  const code = $("input-match-code").value.trim().toUpperCase();
  if (!user || !code) return showToast("Introduce tu usuario y el código de partida.");
  app.role = "player";
  app.username = user;
  app.session = null;
  connectWS(code, () => {
    $("country-choice-box").classList.remove("hidden");
    const params = new URLSearchParams(location.search);
    const presetCountry = params.get("country");
    if (presetCountry) {
      sendWS({ action: "join_country", countryId: presetCountry, username: app.username });
    }
  });
});

$("tab-new-country").addEventListener("click", () => {
  $("tab-new-country").classList.add("active");
  $("tab-join-country").classList.remove("active");
  $("panel-new-country").classList.remove("hidden");
  $("panel-join-country").classList.add("hidden");
});

$("tab-join-country").addEventListener("click", () => {
  $("tab-join-country").classList.add("active");
  $("tab-new-country").classList.remove("active");
  $("panel-join-country").classList.remove("hidden");
  $("panel-new-country").classList.add("hidden");
});

$("btn-create-country").addEventListener("click", () => {
  const countryName = $("input-country-name").value.trim();
  if (!countryName) return showToast("Escribe un nombre para tu país.");
  sendWS({ action: "create_country", countryName, username: app.username });
});

$("btn-copy-country-link").addEventListener("click", () => {
  const url = `${location.origin}/?match=${app.matchCode}&country=${app.countryId}`;
  navigator.clipboard.writeText(url);
  showToast("🔗 Link de invitación a tu país copiado");
});

$("form-city").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("city-name").value.trim();
  const type = $("city-type").value;
  sendWS({
    action: "add_city",
    countryId: app.countryId,
    name,
    type,
    zoneIndex: app.selectedZone,
  });
  $("city-name").value = "";
  app.selectedZone = null;
  $("selected-zone-badge").textContent = "Zona: Automática";
});

$("btn-random-fill").addEventListener("click", () => {
  sendWS({ action: "auto_fill_cities", countryId: app.countryId });
  showToast("🎲 Ciudades completadas aleatoriamente");
});

$("btn-toggle-ready").addEventListener("click", () => {
  const c = app.state?.countries?.[app.countryId];
  if (!c) return;
  sendWS({ action: "toggle_ready", countryId: app.countryId, ready: !c.ready });
});

$("btn-go-waiting").addEventListener("click", () => showView("view-waiting"));
$("btn-back-country").addEventListener("click", () => showView("view-country"));

$("btn-go-missiles").addEventListener("click", () => showView("view-missiles"));
$("form-note").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("note-input").value.trim();
  if (!text) return;
  sendWS({ action: "add_note", countryId: app.countryId, targetCountryId: app.intelTarget, text });
  $("note-input").value = "";
});

$("btn-leave").addEventListener("click", () => {
  sessionStorage.removeItem(SESSION_KEY);
  location.href = "/";
});

// Aviso estándar del navegador antes de recargar o cerrar. No admite un texto ni un popup propios.
window.addEventListener("beforeunload", (e) => {
  if (app.role === "gm" && !EMBEDDED && app.state && app.state.phase !== "finished") e.preventDefault();
});

$("btn-go-intel").addEventListener("click", () => showView("view-intel"));
$("btn-intel-missiles").addEventListener("click", () => showView("view-missiles"));
$("btn-missiles-intel").addEventListener("click", () => showView("view-intel"));
$("btn-intel-back").addEventListener("click", () => showView(PHASES[app.state.phase].view));
$("btn-missiles-back").addEventListener("click", () => showView(PHASES[app.state.phase].view));

const setMissileMode = (mode) => {
  app.missileMode = mode;
  render();
};
$("tab-defend").addEventListener("click", () => setMissileMode("defend"));
$("tab-attack").addEventListener("click", () => setMissileMode("attack"));
$("attack-target").addEventListener("change", (e) => {
  app.attackTarget = e.target.value;
  render();
});

$("btn-gm-advance").addEventListener("click", () => sendWS({ action: "gm_advance" }));
$("gm-ballots").addEventListener("change", (e) => sendWS({ action: "gm_set_ballots", count: Number(e.target.value) }));
$("btn-gm-combat").addEventListener("click", () => showView("view-combat"));
$("btn-combat-panel").addEventListener("click", () => showView("view-gm"));
$("btn-combat-missiles").addEventListener("click", () => showView("view-missiles"));
$("btn-phase-ready").addEventListener("click", () => {
  const c = app.state.countries[app.countryId];
  sendWS({ action: "phase_ready", countryId: c.id, ready: !c.phaseReady });
});

$("btn-save-spokesperson").addEventListener("click", () => {
  sendWS({
    action: "set_spokesperson",
    countryId: app.countryId,
    username: $("spokesperson-select").value,
  });
  showToast("✅ Portavoz actualizado");
});

$("form-gm-question").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("gm-question-input").value.trim();
  if (!text) return;
  sendWS({ action: "gm_ask_question", text });
  $("gm-question-input").value = "";
});

$("form-answer").addEventListener("submit", (e) => {
  e.preventDefault();
  const answer = $("input-answer").value.trim();
  if (!answer) return;
  sendWS({
    action: "submit_answer",
    countryId: app.countryId,
    answer,
  });
  $("input-answer").value = "";
});

$("btn-close-popup").addEventListener("click", () => $("popup-60").classList.add("hidden"));

// Auto-rellenar código si entra por link ?match=XXXX
(function initFromUrl() {
  const params = new URLSearchParams(location.search);
  const match = params.get("match");
  if (match) {
    $("input-match-code").value = match.toUpperCase();
  }
  if (EMBEDDED) return;
  $("btn-leave").classList.remove("hidden");
  renderSavedSessions();
  // Al recargar se vuelve a entrar solo, salvo que el link sea de otra partida
  const session = readStore(sessionStorage, SESSION_KEY, null);
  if (session && (!match || match.toUpperCase() === session.code)) resumeSession(session);
})();

// Herramientas de desarrollo: solo en local y nunca dentro de la propia simulación
if (["localhost", "127.0.0.1"].includes(location.hostname) && window.top === window) {
  const script = document.createElement("script");
  script.src = "/dev.js";
  document.body.appendChild(script);
}
