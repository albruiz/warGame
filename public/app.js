const QUOTAS = {
  agrarias: { label: "Agraria", icon: "🌾", max: 10, color: "#15803d" },
  industriales: { label: "Industrial", icon: "🏭", max: 5, color: "#b45309" },
  urbanas: { label: "Urbana", icon: "🏙️", max: 5, color: "#2563eb" },
  tecnologicas: { label: "Tecnológica", icon: "⚡", max: 3, color: "#7c3aed" },
  petroleras: { label: "Petrolera", icon: "🛢️", max: 2, color: "#475569" },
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
};

const $ = (id) => document.getElementById(id);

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

function connectWS(matchCode, onOpenCallback) {
  app.matchCode = matchCode.toUpperCase();
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  app.ws = new WebSocket(`${proto}//${location.host}/ws/${app.matchCode}`);

  app.ws.addEventListener("open", () => {
    updateTopbar();
    if (onOpenCallback) onOpenCallback();
  });

  app.ws.addEventListener("message", (evt) => {
    const data = JSON.parse(evt.data);
    if (data.type === "error") {
      showToast(`⚠️ ${data.message}`);
      return;
    }
    if (data.type === "country_joined") {
      app.countryId = data.countryId;
      showView("view-country");
      render();
      return;
    }
    if (data.type === "state") {
      app.state = data.state;
      if (data.event === "countdown_60_started" && app.role === "player") {
        const myCountry = app.state.countries[app.countryId];
        if (myCountry && !myCountry.ready && !app.popupShown) {
          app.popupShown = true;
          $("popup-60").classList.remove("hidden");
        }
      }
      if (data.event === "auto_completed") {
        showToast("⏱️ Tiempo agotado: las ciudades pendientes se han completado automáticamente.");
      }
      if (data.event === "question_started" && app.role === "player" && app.countryId) {
        showView("view-player-question");
      }
      render();
    }
  });

  app.ws.addEventListener("close", () => {
    showToast("Conexión cerrada. Recarga para reconectar.");
  });
}

function updateTopbar() {
  $("topbar-meta").classList.remove("hidden");
  $("meta-match").textContent = `Partida: ${app.matchCode || "—"}`;
  $("meta-role").textContent = `Rol: ${app.role === "gm" ? "Game Master" : "Jugador"}`;
  $("meta-user").textContent = app.username || "GM";
}

function formatSecs(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function renderIslandMap(country) {
  const svg = $("island-map");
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
    const fill = city ? QUOTAS[city.type].color : "rgba(51, 65, 85, 0.7)";

    const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    poly.setAttribute("points", pts.join(" "));
    poly.setAttribute("fill", fill);
    poly.setAttribute("class", `zone-poly ${app.selectedZone === i ? "selected" : ""}`);
    poly.addEventListener("click", () => {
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
    text.textContent = city ? `${QUOTAS[city.type].icon} ${city.name.slice(0, 10)}` : `#${i + 1}`;
    svg.appendChild(text);
  }
}

function render() {
  if (!app.state) return;
  const countries = Object.values(app.state.countries || {});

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
      $("input-answer").disabled = !isSpokes;
      $("btn-submit-answer").disabled = !isSpokes;

      const myAns = q.answers[c.id];
      const statusEl = $("player-answer-status");
      if (myAns) {
        statusEl.classList.remove("hidden");
        const badge =
          myAns.status === "correct"
            ? "✅ ACERTADA (+1 pt)"
            : myAns.status === "incorrect"
            ? "❌ FALLADA"
            : "⏳ Enviada — esperando validación del Game Master";
        statusEl.innerHTML = `<strong>Tu respuesta:</strong> ${myAns.answer}<br/><span>${badge}</span>`;
      } else {
        statusEl.classList.add("hidden");
      }
    }
  }

  // Lista de estatus en View 3 y View GM
  const buildStatusHTML = (highlightMine) =>
    countries.length
      ? countries
          .map((c) => {
            const isMine = highlightMine && c.id === app.countryId;
            return `
        <div class="list-item ${isMine ? "my-country" : ""}">
          <div>
            <strong>${c.name}</strong>${isMine ? '<span class="my-country-tag">TU PAÍS</span>' : ""}
            <div class="muted">Ciudades: ${c.cities.length}/25 · Portavoz: ${c.spokesperson || "—"} · Puntos: ${c.score || 0}</div>
          </div>
          <span class="pill ${c.ready ? "pill-accent" : ""}">${c.ready ? "✅ LISTO" : "⏳ Pendiente"}</span>
        </div>`;
          })
          .join("")
      : `<p class="muted">Esperando a que los jugadores creen sus países...</p>`;

  $("waiting-countries-list").innerHTML = buildStatusHTML(true);
  $("gm-countries-list").innerHTML = buildStatusHTML(false);

  // Panel GM: respuestas recibidas
  if (app.role === "gm") {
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
                <button class="btn ${a.status === "correct" ? "btn-success" : "btn-outline"}" onclick="gradeAnswer('${cid}','correct')">✅</button>
                <button class="btn ${a.status === "incorrect" ? "btn-danger" : "btn-outline"}" onclick="gradeAnswer('${cid}','incorrect')">❌</button>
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

// Loop de timers (60s del 60% y 45s de pregunta)
setInterval(() => {
  if (!app.state) return;
  const now = Date.now();

  if (app.state.countdown60End && app.state.countdown60End > now) {
    const txt = formatSecs(app.state.countdown60End - now);
    $("country-countdown60-banner").classList.remove("hidden");
    $("country-countdown60-time").textContent = txt;
    $("countdown60-banner").classList.remove("hidden");
    $("countdown60-time").textContent = txt;
    $("gm-countdown60-banner").classList.remove("hidden");
    $("gm-countdown60-time").textContent = txt;
  } else {
    $("country-countdown60-banner").classList.add("hidden");
    $("countdown60-banner").classList.add("hidden");
    $("gm-countdown60-banner").classList.add("hidden");
  }

  if (app.state.currentQuestion) {
    const rem = app.state.currentQuestion.endsAt - now;
    const txt = formatSecs(rem);
    $("player-q-timer").textContent = txt;
    $("gm-q-timer").textContent = txt;
  }
}, 250);

// Event Listeners
$("btn-create-match").addEventListener("click", async () => {
  const res = await fetch("/api/matches", { method: "POST" });
  const data = await res.json();
  app.matchCode = data.matchCode;
  $("created-code").textContent = data.matchCode;
  $("created-join-url").value = data.joinUrl;
  $("created-match-box").classList.remove("hidden");
});

$("btn-copy-join").addEventListener("click", () => {
  navigator.clipboard.writeText($("created-join-url").value);
  showToast("🔗 Link de partida copiado");
});

$("btn-enter-gm").addEventListener("click", () => {
  app.role = "gm";
  app.username = "Game Master";
  connectWS(app.matchCode, () => showView("view-gm"));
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
    username: app.username,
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
})();
