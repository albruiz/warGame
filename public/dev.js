// SOLO DESARROLLO: simula una partida con 4 equipos en una única pestaña.
// app.js carga este archivo únicamente en local. Para retirarlo del todo, borra
// este archivo y el bloque "Herramientas de desarrollo" al final de app.js.
//
// Cada participante es un iframe con la app real y su propia conexión, así que
// lo que se ve es exactamente lo que vería ese jugador en su pantalla.
(() => {
  const TEAMS = [
    { name: "Alfa", players: ["Ana", "Adrián", "Alba"] },
    { name: "Bravo", players: ["Bea", "Bruno"] },
    { name: "Charlie", players: ["Carla", "César", "Clara"] },
    { name: "Delta", players: ["Diana", "David"] },
  ];

  const style = document.createElement("style");
  style.textContent = `
    .dev-card { margin-top: 1.25rem; border: 1px dashed var(--warning); }
    .dev-sim { position: fixed; inset: 0; z-index: 100; display: flex; flex-direction: column; background: var(--bg); }
    .dev-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; padding: 0.5rem 0.75rem; background: #1c1917; border-bottom: 2px solid var(--warning); }
    .dev-team { display: flex; align-items: center; gap: 0.25rem; padding: 0.2rem 0.4rem; border: 1px solid var(--border); border-radius: 10px; font-size: 0.8rem; }
    .dev-bar button { padding: 0.35rem 0.6rem; border-radius: 7px; border: 1px solid var(--border); background: transparent; color: var(--text); font: 600 0.8rem 'Outfit', sans-serif; cursor: pointer; }
    .dev-bar button:hover { background: rgba(255, 255, 255, 0.1); }
    .dev-bar button.active { background: var(--warning); border-color: var(--warning); color: #1c1917; }
    .dev-bar button:disabled { opacity: 0.45; cursor: not-allowed; }
    .dev-spacer { flex: 1; }
    html:has(.dev-sim) { overflow: hidden; }
    .dev-stage { flex: 1; position: relative; }
    .dev-stage iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; visibility: hidden; }
    .dev-stage iframe.active { visibility: visible; }
  `;
  document.head.appendChild(style);

  const card = document.createElement("div");
  card.className = "card dev-card";
  card.innerHTML = `
    <div class="badge">🧪 SOLO DESARROLLO</div>
    <h2>Simular Partida</h2>
    <p class="muted">Lanza una partida con 4 equipos de 2 o 3 jugadores y cambia entre sus pantallas sin abrir más pestañas.</p>
    <button type="button" id="btn-dev-sim" class="btn btn-outline btn-full" style="margin-top:0.85rem;">🧪 Lanzar partida simulada</button>`;
  document.getElementById("view-lobby").appendChild(card);

  async function until(check, what) {
    const limit = Date.now() + 10_000;
    while (Date.now() < limit) {
      const value = check();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`Tiempo agotado: ${what}`);
  }

  function button(label, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }

  async function launch() {
    const root = document.createElement("div");
    root.className = "dev-sim";
    root.innerHTML = `<div class="dev-bar"></div><div class="dev-stage"></div>`;
    document.body.appendChild(root);
    const bar = root.querySelector(".dev-bar");
    const stage = root.querySelector(".dev-stage");
    const seats = []; // { btn, frame, username, team }
    let observer = null; // conexión propia para leer el estado de la partida
    let state = null;
    let joined = false; // ya han entrado todos los jugadores

    const close = () => {
      observer?.close();
      root.remove();
    };

    const select = (seat) => {
      for (const s of seats) {
        s.btn.classList.toggle("active", s === seat);
        s.frame.classList.toggle("active", s === seat);
      }
    };

    const addSeat = async (container, label, url, extra = {}) => {
      const frame = document.createElement("iframe");
      frame.src = url;
      const seat = { frame, label, ...extra };
      seat.btn = button(label, () => select(seat));
      container.appendChild(seat.btn);
      const loaded = new Promise((r) => frame.addEventListener("load", r, { once: true }));
      stage.appendChild(frame);
      seats.push(seat);
      if (seats.length === 1) select(seat);
      await loaded;
      seat.el = (id) => frame.contentDocument.getElementById(id);
      return seat;
    };

    const connect = async (container, username, team, code, countryId) => {
      const url = `/?match=${code}${countryId ? `&country=${countryId}` : ""}`;
      const seat = await addSeat(container, username, url, { username, team });
      seat.el("input-username").value = username;
      seat.el("btn-connect-match").click();
      if (!countryId) {
        await until(() => !seat.el("country-choice-box").classList.contains("hidden"), `conectar a ${username}`);
        seat.el("input-country-name").value = team;
        seat.el("btn-create-country").click();
      }
      await until(() => seat.el("view-waiting").classList.contains("active"), `unir a ${username} a ${team}`);
    };

    const countryOf = (team) => Object.values(state?.countries || {}).find((c) => c.name === team);

    // ⭐ portavoz, ✅ país listo
    const refreshBar = () => {
      for (const seat of seats) {
        if (!seat.team) continue;
        const spokesperson = countryOf(seat.team)?.spokesperson === seat.username;
        seat.btn.textContent = `${seat.username}${spokesperson ? " ⭐" : ""}`;
      }
      for (const el of bar.querySelectorAll(".dev-team strong")) {
        el.textContent = `${countryOf(el.dataset.team)?.phaseReady || (state.phase === "cities" && countryOf(el.dataset.team)?.ready) ? "✅ " : ""}${el.dataset.team}`;
      }
      skipBtn.disabled = !joined || state.phase === "finished";
    };

    // Termina la fase actual como si se agotara el tiempo (rellena ciudades, reparte misiles...)
    const skipBtn = button("⏭ Saltar fase", () => observer.send(JSON.stringify({ action: "dev_skip_phase" })));
    skipBtn.disabled = true;

    try {
      // El Game Master crea la partida desde su propia pantalla
      const gm = await addSeat(bar, "👑 Game Master", "/");
      gm.el("btn-create-match").click();
      const box = gm.el("created-match-box");
      await until(() => !box.classList.contains("hidden"), "crear la partida");
      const code = gm.el("created-code").textContent;
      gm.el("btn-enter-gm").click();

      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      observer = new WebSocket(`${proto}//${location.host}/ws/${code}`);
      observer.addEventListener("message", (evt) => {
        const data = JSON.parse(evt.data);
        if (data.type !== "state") return;
        state = data.state;
        refreshBar();
      });

      const groups = TEAMS.map((team) => {
        const group = document.createElement("div");
        group.className = "dev-team";
        const title = document.createElement("strong");
        title.dataset.team = team.name;
        title.textContent = team.name;
        group.appendChild(title);
        bar.appendChild(group);
        return group;
      });
      const spacer = document.createElement("div");
      spacer.className = "dev-spacer";
      bar.append(spacer, skipBtn, button("✕ Salir", close));

      // Los países se crean en orden para que su número coincida con la lista
      const countries = [];
      for (const [i, team] of TEAMS.entries()) {
        await connect(groups[i], team.players[0], team.name, code);
        countries.push(await until(() => countryOf(team.name), `crear ${team.name}`));
      }
      await Promise.all(
        TEAMS.map(async (team, i) => {
          for (const player of team.players.slice(1)) {
            await connect(groups[i], player, team.name, code, countries[i].id);
          }
        })
      );
      joined = true;
      refreshBar();
    } catch (err) {
      console.error(err);
      if (!root.isConnected) return; // se pulsó Salir durante la carga
      close();
      showToast(`⚠️ No se pudo simular la partida. ${err.message}`);
    }
  }

  document.getElementById("btn-dev-sim").addEventListener("click", launch);
})();
