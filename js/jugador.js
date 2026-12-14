// WarGame - Lógica del Panel de Jugador

document.addEventListener('DOMContentLoaded', () => {
    // Configuración y Tipos de Ciudad soportados
    const MAX_CITIES = 25;
    const CITY_TYPES = {
        agrarias: { id: 'agrarias', label: 'Agraria', icon: '🌾', class: 'type-agrarias' },
        industriales: { id: 'industriales', label: 'Industrial', icon: '🏭', class: 'type-industriales' },
        urbanas: { id: 'urbanas', label: 'Urbana', icon: '🏙️', class: 'type-urbanas' },
        tecnologicas: { id: 'tecnologicas', label: 'Tecnológica', icon: '⚡', class: 'type-tecnologicas' },
        petroleras: { id: 'petroleras', label: 'Petrolera', icon: '🛢️', class: 'type-petroleras' }
    };

    // Estado del Jugador
    const playerState = {
        countryName: '',
        countryFlag: '', // Data URL en Base64
        cities: [],      // Array de { id, name, type }
        editingIndex: -1 // -1 significa nueva ciudad
    };

    // Elementos DOM - Pantallas
    const viewCountry = document.getElementById('view-country');
    const viewCities = document.getElementById('view-cities');

    // Elementos DOM - Vista 1 (País)
    const countryNameInput = document.getElementById('country-name');
    const flagInput = document.getElementById('country-flag-input');
    const dropZone = document.getElementById('drop-zone');
    const dropPlaceholder = document.getElementById('drop-placeholder');
    const flagPreviewWrapper = document.getElementById('flag-preview-wrapper');
    const flagPreviewImg = document.getElementById('flag-preview-img');
    const previewFilename = document.getElementById('preview-filename');
    const btnRemoveFlag = document.getElementById('btn-remove-flag');
    const btnToCities = document.getElementById('btn-to-cities');

    // Elementos DOM - Vista 2 (Ciudades)
    const headerCountryName = document.getElementById('header-country-name');
    const headerFlagImg = document.getElementById('header-flag-img');
    const headerFlagFallback = document.getElementById('header-flag-fallback');
    const btnEditCountry = document.getElementById('btn-edit-country');
    const btnExportProfile = document.getElementById('btn-export-profile');

    const formAddCity = document.getElementById('form-add-city');
    const cityInputName = document.getElementById('city-input-name');
    const cityStepLabel = document.getElementById('city-step-label');
    const btnAddCityText = document.getElementById('btn-add-city-text');
    const cityTypesSelector = document.getElementById('city-types-selector');
    const typePills = cityTypesSelector.querySelectorAll('.type-pill');

    const progressText = document.getElementById('progress-text');
    const progressFill = document.getElementById('progress-fill');
    const citiesContainer = document.getElementById('cities-container');
    const emptyCitiesState = document.getElementById('empty-cities-state');

    // Contadores de balance
    const countAgrarias = document.getElementById('count-agrarias');
    const countIndustriales = document.getElementById('count-industriales');
    const countUrbanas = document.getElementById('count-urbanas');
    const countTecnologicas = document.getElementById('count-tecnologicas');
    const countPetroleras = document.getElementById('count-petroleras');

    // Notificaciones Toast
    const toast = document.getElementById('tactical-toast');
    const toastMessage = document.getElementById('toast-message');
    let toastTimeout = null;

    function showToast(message, icon = 'ℹ️') {
        if (toastTimeout) clearTimeout(toastTimeout);
        toastMessage.textContent = message;
        toast.querySelector('.toast-icon').textContent = icon;
        toast.classList.remove('hidden');
        toastTimeout = setTimeout(() => {
            toast.classList.add('hidden');
        }, 3200);
    }

    // ==========================================
    // PERSISTENCIA LOCAL (Local Storage)
    // ==========================================
    function saveProfile() {
        try {
            localStorage.setItem('wargame_player_profile', JSON.stringify({
                countryName: playerState.countryName,
                countryFlag: playerState.countryFlag,
                cities: playerState.cities
            }));
        } catch (e) {
            console.warn('Almacenamiento local lleno o restringido:', e);
        }
    }

    function loadProfile() {
        try {
            const saved = localStorage.getItem('wargame_player_profile');
            if (saved) {
                const data = JSON.parse(saved);
                if (data.countryName) playerState.countryName = data.countryName;
                if (data.countryFlag) playerState.countryFlag = data.countryFlag;
                if (Array.isArray(data.cities)) playerState.cities = data.cities;
            }
        } catch (e) {
            console.error('Error al cargar perfil guardado:', e);
        }
    }

    // ==========================================
    // MANEJO DE IMÁGENES / DRAG & DROP
    // ==========================================
    function setupImageUpload() {
        dropZone.addEventListener('click', (e) => {
            if (e.target.closest('#btn-remove-flag')) return;
            flagInput.click();
        });

        flagInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) handleImageFile(file);
        });

        // Drag & Drop
        ['dragenter', 'dragover'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault();
                dropZone.classList.add('dragover');
            });
        });

        ['dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault();
                dropZone.classList.remove('dragover');
            });
        });

        dropZone.addEventListener('drop', (e) => {
            const dt = e.dataTransfer;
            const file = dt.files[0];
            if (file && file.type.startsWith('image/')) {
                handleImageFile(file);
            } else {
                showToast('Por favor sube un archivo de imagen válido', '⚠️');
            }
        });

        btnRemoveFlag.addEventListener('click', (e) => {
            e.stopPropagation();
            playerState.countryFlag = '';
            flagInput.value = '';
            renderFlagPreview();
            saveProfile();
            showToast('Estandarte eliminado', '🗑️');
        });
    }

    // Comprime y procesa la imagen para no saturar memoria
    function handleImageFile(file) {
        if (file.size > 5 * 1024 * 1024) {
            showToast('La imagen es demasiado grande (máx 5MB)', '⚠️');
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                // Redimensionar si es muy grande manteniendo proporción (ancho máx 720px)
                const maxWidth = 720;
                let width = img.width;
                let height = img.height;

                if (width > maxWidth) {
                    height = Math.round((height * maxWidth) / width);
                    width = maxWidth;
                }

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);

                const optimizedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
                playerState.countryFlag = optimizedDataUrl;
                renderFlagPreview(file.name);
                saveProfile();
                showToast('Estandarte cargado con éxito', '🛡️');
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }

    function renderFlagPreview(filename = 'estandarte.jpg') {
        if (playerState.countryFlag) {
            flagPreviewImg.src = playerState.countryFlag;
            previewFilename.textContent = filename;
            dropPlaceholder.classList.add('hidden');
            flagPreviewWrapper.classList.remove('hidden');

            // Header en vista 2
            headerFlagImg.src = playerState.countryFlag;
            headerFlagImg.classList.add('show');
            headerFlagFallback.classList.add('hidden');
        } else {
            flagPreviewImg.src = '';
            dropPlaceholder.classList.remove('hidden');
            flagPreviewWrapper.classList.add('hidden');

            // Header en vista 2
            headerFlagImg.src = '';
            headerFlagImg.classList.remove('show');
            headerFlagFallback.classList.remove('hidden');
        }
    }

    // ==========================================
    // CAMBIO DE PANTALLAS
    // ==========================================
    function switchScreen(targetScreen) {
        if (targetScreen === 'cities') {
            const name = countryNameInput.value.trim();
            if (!name) {
                showToast('Introduce un nombre para tu país o potencia', '⚠️');
                countryNameInput.focus();
                return;
            }

            playerState.countryName = name;
            headerCountryName.textContent = name;
            saveProfile();

            viewCountry.classList.remove('screen-active');
            viewCities.classList.add('screen-active');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            cityInputName.focus();
        } else {
            viewCities.classList.remove('screen-active');
            viewCountry.classList.add('screen-active');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            countryNameInput.focus();
        }
    }

    btnToCities.addEventListener('click', () => switchScreen('cities'));
    btnEditCountry.addEventListener('click', () => switchScreen('country'));

    // ==========================================
    // SELECTOR DE TIPO DE CIUDAD
    // ==========================================
    function getSelectedCityType() {
        const checked = cityTypesSelector.querySelector('input[name="city-type"]:checked');
        return checked ? checked.value : null;
    }

    function setSelectedCityType(typeId) {
        typePills.forEach(pill => {
            const radio = pill.querySelector('input');
            if (pill.dataset.type === typeId) {
                radio.checked = true;
                pill.classList.add('selected');
            } else {
                radio.checked = false;
                pill.classList.remove('selected');
            }
        });
    }

    typePills.forEach(pill => {
        pill.addEventListener('click', () => {
            setSelectedCityType(pill.dataset.type);
        });
    });

    // ==========================================
    // FORMULARIO: AÑADIR / EDITAR CIUDAD
    // ==========================================
    function resetCityForm() {
        playerState.editingIndex = -1;
        cityInputName.value = '';
        setSelectedCityType(null);
        btnAddCityText.textContent = 'Añadir Ciudad';
        updateStepLabel();
    }

    function updateStepLabel() {
        if (playerState.editingIndex >= 0) {
            cityStepLabel.textContent = `Editando Ciudad #${playerState.editingIndex + 1}`;
            cityStepLabel.style.color = '#f59e0b';
            cityStepLabel.style.borderColor = 'rgba(245, 158, 11, 0.4)';
        } else {
            const nextIndex = playerState.cities.length + 1;
            cityStepLabel.textContent = nextIndex <= MAX_CITIES ? `Ciudad #${nextIndex}` : 'Límite alcanzado';
            cityStepLabel.style.color = '#a5b4fc';
            cityStepLabel.style.borderColor = 'rgba(99, 102, 241, 0.4)';
        }
    }

    formAddCity.addEventListener('submit', (e) => {
        e.preventDefault();
        const cityName = cityInputName.value.trim();
        const cityType = getSelectedCityType();

        if (!cityName) {
            showToast('Escribe el nombre de la ciudad', '⚠️');
            cityInputName.focus();
            return;
        }

        if (!cityType) {
            showToast('Selecciona el tipo de ciudad', '⚠️');
            return;
        }

        if (playerState.editingIndex >= 0) {
            // Actualizar ciudad existente
            playerState.cities[playerState.editingIndex] = {
                id: playerState.cities[playerState.editingIndex].id || Date.now(),
                name: cityName,
                type: cityType
            };
            showToast(`Ciudad "${cityName}" actualizada`, '✏️');
            resetCityForm();
        } else {
            // Añadir nueva ciudad
            if (playerState.cities.length >= MAX_CITIES) {
                showToast(`Has alcanzado el límite máximo de ${MAX_CITIES} ciudades`, '🛑');
                return;
            }

            playerState.cities.push({
                id: Date.now(),
                name: cityName,
                type: cityType
            });
            showToast(`Ciudad #${playerState.cities.length} agregada`, '🏙️');
            resetCityForm();
        }

        saveProfile();
        renderCitiesList();
        cityInputName.focus();
    });

    // ==========================================
    // RENDERIZADO DE LISTA Y BALANCE DE CIUDADES
    // ==========================================
    function renderCitiesList() {
        const total = playerState.cities.length;
        progressText.textContent = `${total} / ${MAX_CITIES}`;
        const pct = Math.min(100, Math.round((total / MAX_CITIES) * 100));
        progressFill.style.width = `${pct}%`;

        // Contadores por tipo
        const counts = { agrarias: 0, industriales: 0, urbanas: 0, tecnologicas: 0, petroleras: 0 };
        playerState.cities.forEach(c => {
            if (counts[c.type] !== undefined) counts[c.type]++;
        });

        countAgrarias.textContent = counts.agrarias;
        countIndustriales.textContent = counts.industriales;
        countUrbanas.textContent = counts.urbanas;
        countTecnologicas.textContent = counts.tecnologicas;
        countPetroleras.textContent = counts.petroleras;

        // Limpiar contenedor
        citiesContainer.innerHTML = '';

        if (total === 0) {
            emptyCitiesState.classList.remove('hidden');
        } else {
            emptyCitiesState.classList.add('hidden');

            playerState.cities.forEach((city, index) => {
                const typeInfo = CITY_TYPES[city.type] || { label: city.type, icon: '🏙️', class: '' };
                const card = document.createElement('div');
                card.className = 'city-card-item';
                card.dataset.index = index;

                card.innerHTML = `
                    <div class="city-card-left">
                        <span class="city-num-badge">${index + 1}</span>
                        <div class="city-card-details">
                            <span class="city-card-name" title="${escapeHtml(city.name)}">${escapeHtml(city.name)}</span>
                            <span class="city-type-badge ${typeInfo.class}">
                                <span>${typeInfo.icon}</span>
                                <span>${typeInfo.label}</span>
                            </span>
                        </div>
                    </div>
                    <div class="city-card-actions">
                        <button type="button" class="btn-icon-action edit" title="Editar ciudad" data-action="edit">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                            </svg>
                        </button>
                        <button type="button" class="btn-icon-action delete" title="Eliminar ciudad" data-action="delete">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                        </button>
                    </div>
                `;

                citiesContainer.appendChild(card);
            });
        }

        updateStepLabel();
    }

    // Delegación de eventos para editar/eliminar ciudades
    citiesContainer.addEventListener('click', (e) => {
        const actionBtn = e.target.closest('button[data-action]');
        if (!actionBtn) return;

        const card = actionBtn.closest('.city-card-item');
        const index = parseInt(card.dataset.index);
        const action = actionBtn.dataset.action;

        if (action === 'edit') {
            const city = playerState.cities[index];
            playerState.editingIndex = index;
            cityInputName.value = city.name;
            setSelectedCityType(city.type);
            btnAddCityText.textContent = 'Guardar Cambios';
            updateStepLabel();
            cityInputName.focus();
            showToast(`Editando ciudad #${index + 1}: ${city.name}`, '✏️');
        } else if (action === 'delete') {
            const deleted = playerState.cities.splice(index, 1);
            if (playerState.editingIndex === index) {
                resetCityForm();
            } else if (playerState.editingIndex > index) {
                playerState.editingIndex--;
            }
            saveProfile();
            renderCitiesList();
            showToast(`Ciudad eliminada: ${deleted[0]?.name}`, '🗑️');
        }
    });

    // ==========================================
    // EXPORTAR PERFIL A ARCHIVO JSON
    // ==========================================
    btnExportProfile.addEventListener('click', () => {
        if (!playerState.countryName) {
            showToast('No hay datos suficientes para exportar', '⚠️');
            return;
        }

        const exportData = {
            countryName: playerState.countryName,
            countryFlag: playerState.countryFlag,
            cities: playerState.cities,
            exportedAt: new Date().toISOString()
        };

        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportData, null, 2));
        const dl = document.createElement('a');
        dl.setAttribute("href", dataStr);
        const safeName = playerState.countryName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
        dl.setAttribute("download", `WarGame_${safeName}_perfil.json`);
        dl.click();
        showToast('Perfil de nación exportado correctamente', '💾');
    });

    function escapeHtml(str) {
        if (!str) return '';
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    // ==========================================
    // INICIALIZACIÓN
    // ==========================================
    loadProfile();
    setupImageUpload();

    if (playerState.countryName) {
        countryNameInput.value = playerState.countryName;
        headerCountryName.textContent = playerState.countryName;
    }
    renderFlagPreview();
    renderCitiesList();
});
