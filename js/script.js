document.addEventListener('DOMContentLoaded', () => {
    const playerCountInput = document.getElementById('player-count');
    const namesContainer = document.getElementById('player-names-container');
    const startBtn = document.getElementById('start-btn');
    const backBtn = document.getElementById('back-btn');
    const importBtn = document.getElementById('import-btn');
    const importFile = document.getElementById('import-file');
    const exportBtn = document.getElementById('export-btn');
    
    const setupScreen = document.getElementById('setup-screen');
    const boardScreen = document.getElementById('board-screen');
    const gameGrid = document.getElementById('game-grid');

    // Global State management
    function loadGameState() {
        try { return JSON.parse(localStorage.getItem('wargame_save')); } 
        catch(e) { return null; }
    }
    
    function saveGameState(state) {
        localStorage.setItem('wargame_save', JSON.stringify(state));
    }

    // Import / Export interactions
    if (importBtn && importFile) {
        importBtn.addEventListener('click', () => importFile.click());
        importFile.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const importedState = JSON.parse(evt.target.result);
                    if (importedState && importedState.players) {
                        saveGameState(importedState);
                        playerCountInput.value = importedState.players.length;
                        renderNameInputs();
                        
                        const inputs = namesContainer.querySelectorAll('input');
                        importedState.players.forEach((p, i) => { if (inputs[i]) inputs[i].value = p; });
                        
                        importBtn.innerHTML = '✅ Partida Cargada. Haz clic en Empezar.';
                        importBtn.style.borderColor = '#10b981';
                        importBtn.style.color = '#10b981';
                    }
                } catch(err) {
                    alert("Archivo de guardado no válido.");
                }
            };
            reader.readAsText(file);
        });
    }

    if (exportBtn) {
        exportBtn.addEventListener('click', () => {
            const state = loadGameState();
            if (!state) return;
            const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 2));
            const dlAnchorElem = document.createElement('a');
            dlAnchorElem.setAttribute("href", dataStr);
            dlAnchorElem.setAttribute("download", `WarGame_Save_${new Date().toISOString().slice(0,10)}.json`);
            dlAnchorElem.click();
        });
    }

    // Timers handling
    class GameTimer {
        constructor(durationSecs, displayId, startBtnId, resetBtnId) {
            this.duration = durationSecs;
            this.remaining = durationSecs;
            this.displayEl = document.getElementById(displayId);
            this.startBtn = document.getElementById(startBtnId);
            this.resetBtn = document.getElementById(resetBtnId);
            this.timerId = null;
            this.isRunning = false;

            if(this.startBtn && this.resetBtn) {
                this.startBtn.addEventListener('click', () => this.toggle());
                this.resetBtn.addEventListener('click', () => this.reset());
            }
        }

        updateDisplay() {
            const mins = Math.floor(this.remaining / 60);
            const secs = this.remaining % 60;
            if(this.displayEl) {
                this.displayEl.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
                
                if (this.remaining <= 10 && this.remaining > 0) {
                    this.displayEl.parentElement.classList.add('danger');
                } else {
                    this.displayEl.parentElement.classList.remove('danger');
                }
            }
            // Broadcast state
            localStorage.setItem('wargame_timer_sync', JSON.stringify({
                id: this.displayEl ? this.displayEl.id : null,
                remaining: this.remaining,
                isRunning: this.isRunning,
                _timestamp: Date.now()
            }));
        }

        toggle() {
            if (this.isRunning) {
                clearInterval(this.timerId);
                this.isRunning = false;
                if (this.startBtn) this.startBtn.textContent = 'Comenzar';
                this.updateDisplay();
            } else {
                if (this.remaining === 0) this.remaining = this.duration;
                this.isRunning = true;
                this.timerId = setInterval(() => {
                    if (this.remaining > 0) {
                        this.remaining--;
                        this.updateDisplay();
                    } else {
                        clearInterval(this.timerId);
                        this.isRunning = false;
                        if (this.startBtn) this.startBtn.textContent = 'Comenzar';
                        this.updateDisplay();
                    }
                }, 1000);
                if (this.startBtn) this.startBtn.textContent = 'Pausar';
                this.updateDisplay();
            }
        }

        reset() {
            clearInterval(this.timerId);
            this.isRunning = false;
            this.remaining = this.duration;
            this.startBtn.textContent = 'Comenzar';
            this.updateDisplay();
        }
    }

    const timer30 = new GameTimer(30, 'timer-1-display', 'timer-1-start', 'timer-1-reset');
    const timer120 = new GameTimer(120, 'timer-2-display', 'timer-2-start', 'timer-2-reset');
    const timer300 = new GameTimer(300, 'timer-3-display', 'timer-3-start', 'timer-3-reset');

    // Round counter logic
    const roundMinus = document.getElementById('round-minus');
    const roundPlus = document.getElementById('round-plus');
    const roundDisplay = document.getElementById('round-display');
    
    function updateRoundState(val) {
        if(roundDisplay) roundDisplay.textContent = val;
        const state = loadGameState();
        if (state) {
            state.round = val;
            saveGameState(state);
        }
        
        // Broadcast round explicitly just in case for instant UI refresh across tabs
        localStorage.setItem('wargame_round_sync', JSON.stringify({
            val: val,
            _timestamp: Date.now()
        }));
    }

    if (roundMinus && roundPlus) {
        roundMinus.addEventListener('click', () => {
            let val = parseInt(roundDisplay.textContent) || 1;
            if (val > 1) updateRoundState(val - 1);
        });

        roundPlus.addEventListener('click', () => {
            let val = parseInt(roundDisplay.textContent) || 1;
            updateRoundState(val + 1);
        });
    }

    const colors = [
        '#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', 
        '#3b82f6', '#8b5cf6', '#d946ef', '#f43f5e', '#a8a29e'
    ];

    const cityDefaults = [
        { id: 'agrarias', label: 'Agrarias', pts: 1, def: 10 },
        { id: 'industriales', label: 'Industriales', pts: 0, def: 5 },
        { id: 'urbanas', label: 'Urbanas', pts: 5, def: 5 },
        { id: 'tecnologicas', label: 'Tecnológicas', pts: 4, def: 3 },
        { id: 'petroleras', label: 'Petroleras', pts: 4, def: 2 }
    ];

    function renderNameInputs() {
        const count = parseInt(playerCountInput.value) || 2;
        namesContainer.innerHTML = '';
        
        for (let i = 0; i < count; i++) {
            const input = document.createElement('input');
            input.type = 'text';
            input.placeholder = `Jugador / Ciudad ${i + 1}`;
            input.className = 'name-input';
            namesContainer.appendChild(input);
        }
    }

    function setGridLayout(count) {
        let cols = 1;
        if (count === 2) cols = 2;
        else if (count >= 3 && count <= 4) cols = 2;
        else if (count >= 5 && count <= 6) cols = 3;
        else if (count >= 7) cols = 4;

        gameGrid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    }

    startBtn.addEventListener('click', () => {
        const inputs = namesContainer.querySelectorAll('input');
        const players = Array.from(inputs).map(input => input.value.trim() || input.placeholder);
        
        // Initialize or Verify State
        let currentState = loadGameState();
        
        if (!currentState || currentState.players.join(',') !== players.join(',')) {
            currentState = {
                players: players,
                round: 1,
                bonusPoints: Array(players.length).fill(0),
                missileStock: Array(players.length).fill(0),
                cities: players.map(() => Array.from({length: 25}, () => ({name: '', type: '', missiles: 0, status: 'Ok'})))
            };
            saveGameState(currentState);
        } else {
            // Restore round on UI
            if (roundDisplay) roundDisplay.textContent = currentState.round || 1;
        }

        // Build Grid
        gameGrid.innerHTML = '';
        setGridLayout(players.length);

        players.forEach((player, index) => {
            const square = document.createElement('div');
            square.className = 'player-square';
            square.id = `square-${index}`;
            square.style.borderColor = colors[index % colors.length];
            square.style.boxShadow = `0 4px 20px ${colors[index % colors.length]}20`;

            let cityHtml = '';
            cityDefaults.forEach(city => {
                cityHtml += `
                    <div class="stat-control" data-city-id="${city.id}">
                        <span class="stat-label">${city.label}</span>
                        <div class="stat-actions">
                            <div class="city-circles"></div>
                            <span class="stat-value city-val">0</span>
                        </div>
                    </div>
                `;
            });

            square.innerHTML = `
                <div class="player-name">${player}</div>
                <div class="stats-grid">
                    ${cityHtml}
                    
                    <div class="stat-control highlight">
                        <span class="stat-label">Puntos Actuales</span>
                        <div class="stat-actions">
                            <span class="stat-value total-points">0</span>
                        </div>
                    </div>

                    <div class="extra-points-section">
                        <span class="extra-label">Destruir ciudad rival:</span>
                        <div class="extra-actions">
                            <button class="btn-extra" data-add="5">+5</button>
                            <button class="btn-extra" data-add="4">+4</button>
                            <button class="btn-extra" data-add="1">+1</button>
                            <button class="btn-extra undo" data-add="-1">-1</button>
                        </div>
                    </div>

                    <div class="roulette-section">
                        <div class="roulette-container">
                            <div class="roulette-pointer"></div>
                            <div class="roulette-wheel"></div>
                        </div>
                        <div class="roulette-actions">
                            <button class="btn-spin">Tirar Ruleta</button>
                            <div class="roulette-result">-</div>
                        </div>
                    </div>
                </div>
            `;
            
            // Set dynamic bonus points container locally
            const loadedState = loadGameState();
            square.dataset.bonusPoints = loadedState.bonusPoints[index] || 0;
            
            const pointsEl = square.querySelector('.total-points');
            const cityValues = square.querySelectorAll('.city-val');
            
            function calculatePoints() {
                let basePoints = 0;
                let techCount = 0;
                cityValues.forEach((valEl, i) => {
                    const count = parseInt(valEl.textContent) || 0;
                    basePoints += count * cityDefaults[i].pts;
                    if (cityDefaults[i].id === 'tecnologicas') {
                        techCount = count;
                    }
                });
                
                let bp = parseInt(square.dataset.bonusPoints) || 0;
                pointsEl.textContent = basePoints + bp;

                // Update wheel
                const wheel = square.querySelector('.roulette-wheel');
                if (wheel) {
                    let greenPct = 25;
                    if (techCount >= 3) greenPct = 75;
                    else if (techCount === 2) greenPct = 50;
                    else if (techCount === 1) greenPct = 25;
                    wheel.style.setProperty('--green-pct', greenPct + '%');
                }
            }
            
            square.addEventListener('updatePoints', calculatePoints);
            square.addEventListener('updatePointsSync', calculatePoints);

            // Extra points buttons
            const extraBtns = square.querySelectorAll('.btn-extra');
            extraBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    const add = parseInt(btn.dataset.add) || 0;
                    let bp = parseInt(square.dataset.bonusPoints) || 0;
                    bp += add;
                    square.dataset.bonusPoints = bp;
                    
                    // Persist bonus
                    const state = loadGameState();
                    if (state) {
                        state.bonusPoints[index] = bp;
                        saveGameState(state);
                    }
                    calculatePoints();
                });
            });

            // Roulette logic
            const btnSpin = square.querySelector('.btn-spin');
            const wheel = square.querySelector('.roulette-wheel');
            const resultEl = square.querySelector('.roulette-result');
            let currentRotation = 0;

            function executeSpin(rand) {
                const greenPctStr = wheel.style.getPropertyValue('--green-pct');
                const greenPct = parseInt(greenPctStr) || 25;
                const resultColor = rand <= greenPct ? 'verde' : 'rojo';
                
                const spins = 5;
                const targetRotation = 360 - (rand * 3.6);
                currentRotation += (360 * spins) + (targetRotation - (currentRotation % 360));
                
                wheel.style.transform = `rotate(${currentRotation}deg)`;
                
                resultEl.textContent = 'Girando...';
                resultEl.className = 'roulette-result';
                btnSpin.disabled = true;
                
                setTimeout(() => {
                    resultEl.textContent = `${rand} - ${resultColor.toUpperCase()}`;
                    resultEl.className = `roulette-result ${resultColor === 'verde' ? 'result-green' : 'result-red'}`;
                    btnSpin.disabled = false;
                }, 3000);
            }

            btnSpin.addEventListener('click', () => {
                const rand = Math.floor(Math.random() * 100) + 1;
                executeSpin(rand);
            });

            square.addEventListener('remoteSpin', (e) => {
                executeSpin(e.detail.rand);
            });

            // Initial calc
            calculatePoints();
            
            gameGrid.appendChild(square);
        });

        // Switch screens
        setupScreen.classList.remove('view-active');
        boardScreen.classList.add('view-active');
        
        // Open independent cities registry tab
        window.open('ciudades.html', '_blank');
        
        // Manually trigger a quick update sync from saved state
        const triggerEvt = new StorageEvent('storage', {
            key: 'wargame_save',
            newValue: JSON.stringify(loadGameState())
        });
        window.dispatchEvent(triggerEvt);
    });

    backBtn.addEventListener('click', () => {
        boardScreen.classList.remove('view-active');
        setupScreen.classList.add('view-active');
    });

    // Listen to changes from the cities registry tab using localStorage for robust cross-tab sync
    window.addEventListener('storage', (event) => {
        if (event.key === 'wargame_save' && event.newValue) {
            try {
                const state = JSON.parse(event.newValue);
                if (!state || !state.cities) return;
                
                const squares = document.querySelectorAll('.player-square');
                
                state.cities.forEach((playerCities, pIndex) => {
                    const targetSquare = squares[pIndex];
                    if (!targetSquare) return;

                    // Calculate active and destroyed counts from state
                    const counts = { 
                        agrarias: { ok: 0, nok: 0 }, 
                        industriales: { ok: 0, nok: 0 }, 
                        urbanas: { ok: 0, nok: 0 }, 
                        tecnologicas: { ok: 0, nok: 0 }, 
                        petroleras: { ok: 0, nok: 0 } 
                    };
                    playerCities.forEach(city => {
                        if (city.type) {
                            if (city.status === 'Ok') {
                                counts[city.type].ok++;
                            } else {
                                counts[city.type].nok++;
                            }
                        }
                    });

                    // Update local UI
                    for (const [cityType, stat] of Object.entries(counts)) {
                        const statControl = targetSquare.querySelector(`.stat-control[data-city-id="${cityType}"]`);
                        if (statControl) {
                            const valueEl = statControl.querySelector('.city-val');
                            if (valueEl) valueEl.textContent = stat.ok;
                            
                            const circlesContainer = statControl.querySelector('.city-circles');
                            if (circlesContainer) {
                                let html = '';
                                for (let i = 0; i < stat.nok; i++) {
                                    html += '<div class="city-circle status-nok"></div>';
                                }
                                for (let i = 0; i < stat.ok; i++) {
                                    html += '<div class="city-circle status-ok"></div>';
                                }
                                circlesContainer.innerHTML = html;
                            }
                        }
                    }

                    if (state.bonusPoints && state.bonusPoints[pIndex] !== undefined) {
                        targetSquare.dataset.bonusPoints = state.bonusPoints[pIndex];
                    }
                    if (state.round && document.getElementById('round-display')) {
                        document.getElementById('round-display').textContent = state.round;
                    }

                    targetSquare.dispatchEvent(new Event('updatePointsSync'));
                });
            } catch (e) {
                console.error("Error parsing saved data", e);
            }
        }

        if (event.key === 'wargame_roulette_event' && event.newValue) {
            try {
                const data = JSON.parse(event.newValue);
                const { action, playerIndex, rand } = data;
                
                if (action === 'spin_roulette' && playerIndex !== undefined && rand) {
                    const squares = document.querySelectorAll('.player-square');
                    const targetSquare = squares[playerIndex];
                    if (!targetSquare) return;

                    targetSquare.dispatchEvent(new CustomEvent('remoteSpin', { detail: { rand } }));
                }
            } catch (e) {
                console.error("Error parsing roulette data", e);
            }
        }

        if (event.key === 'wargame_timer_cmd' && event.newValue) {
            try {
                const cmd = JSON.parse(event.newValue);
                const timerMap = { 'timer-1': timer30, 'timer-2': timer120, 'timer-3': timer300 };
                const t = timerMap[cmd.target];
                if (t) {
                    if (cmd.action === 'toggle') t.toggle();
                    else if (cmd.action === 'reset') t.reset();
                }
            } catch(e) {}
        }
        
        if (event.key === 'wargame_round_cmd' && event.newValue) {
            try {
                const cmd = JSON.parse(event.newValue);
                let val = parseInt(roundDisplay.textContent) || 1;
                if (cmd.action === 'minus' && val > 1) updateRoundState(val - 1);
                if (cmd.action === 'plus') updateRoundState(val + 1);
            } catch(e) {}
        }
    });

    // Broadcast initial state of timers for other tabs
    setTimeout(() => {
        timer30.updateDisplay();
        timer120.updateDisplay();
        timer300.updateDisplay();
    }, 1000);

    // Initial render
    playerCountInput.addEventListener('input', renderNameInputs);
    renderNameInputs();
});
