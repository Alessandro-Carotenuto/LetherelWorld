// Main Application
const app = {
    audio: document.getElementById('audioPlayer'),
    library: [],
    serverMusicTracks: [],
    localMusicTracks: [],
    localMusicUrls: new Map(),
    serverAmbienceSounds: [],
    localAmbienceSounds: [],
    localAmbienceUrls: new Map(),
    playlists: [],
    currentPlaylist: null,
    currentTrackIndex: -1,
    isPlaying: false,
    isShuffle: false,
    loopMode: 'off',
    fadeInterval: null,
    collapsedFolders: new Set(),
    ambienceSounds: [],
    activeAmbiences: new Map(), // Map of sound name to {audio, volume}

    // Initialize the app
    init() {
        if (!this.hasLocalServer()) {
            const youtubeTab = document.getElementById('youtubeTabButton');
            youtubeTab.disabled = true;
            youtubeTab.title = 'Il download YouTube richiede il server locale';
        }
        this.loadPlaylists();
        this.setupPlaylistTransfer();
        this.loadLibrary();
        this.loadAmbienceSounds();
        this.setupEventListeners();
        this.renderPlaylists();
        this.updateUI();
        this.loadCompactMode();
        setupPlaylistPanel(this);
        this.setupPlayerDrag();
    },

    escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, character => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[character]);
    },

    ...audioLibrary,

    toggleCompactMode() {
        document.body.classList.toggle('expanded-mode');
        const isExpanded = document.body.classList.contains('expanded-mode');
        localStorage.setItem('dnd_expanded_mode', isExpanded);

        // Update button text
        const btn = document.getElementById('modeToggleBtn');
        btn.textContent = isExpanded ? '📱 Compact Player' : '⬆ Expand Player';
    },

    // Load compact mode preference (default is compact)
    loadCompactMode() {
        const isExpanded = localStorage.getItem('dnd_expanded_mode') === 'true';
        if (isExpanded) {
            document.body.classList.add('expanded-mode');
            document.getElementById('modeToggleBtn').textContent = '📱 Compact Player';
        }

        // Load playlist view preference
        const isCompactView = localStorage.getItem('dnd_playlist_compact_view') === 'true';
        if (isCompactView) {
            document.getElementById('playlistsPanel').classList.add('compact-view');
            document.getElementById('playlistViewToggle').setAttribute('aria-pressed', 'true');
        }
    },

    // Setup player drag
    setupPlayerDrag() {
        const player = document.querySelector('.player');
        let isDragging = false;
        let currentX = 0;
        let currentY = 0;
        let initialX = 0;
        let initialY = 0;

        player.addEventListener('mousedown', (e) => {
            // Only allow dragging when in compact mode and not on buttons/inputs
            if (!document.body.classList.contains('expanded-mode') &&
                e.target.tagName !== 'BUTTON' &&
                e.target.tagName !== 'INPUT' &&
                !e.target.classList.contains('progress-bar') &&
                !e.target.classList.contains('progress-bar-fill')) {
                isDragging = true;
                initialX = e.clientX - currentX;
                initialY = e.clientY - currentY;
            }
        });

        document.addEventListener('mousemove', (e) => {
            if (isDragging) {
                e.preventDefault();
                currentX = e.clientX - initialX;
                currentY = e.clientY - initialY;
                player.style.setProperty('--player-offset', `translate(${currentX}px, ${currentY}px)`);
            }
        });

        document.addEventListener('mouseup', () => {
            isDragging = false;
        });
    },

    // Toggle playlist view
    togglePlaylistView() {
        const panel = document.getElementById('playlistsPanel');
        panel.classList.toggle('compact-view');
        const isCompact = panel.classList.contains('compact-view');
        document.getElementById('playlistViewToggle').setAttribute('aria-pressed', String(isCompact));
        localStorage.setItem('dnd_playlist_compact_view', isCompact);
    },

    // Switch tabs
    switchTab(tabName, clickedTab) {
        // Update tab buttons
        document.querySelectorAll('.tab').forEach(tab => {
            tab.classList.remove('active');
        });
        clickedTab.classList.add('active');

        // Update tab content
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.remove('active');
        });

        if (tabName === 'library') {
            document.getElementById('libraryTab').classList.add('active');
        } else if (tabName === 'youtube') {
            document.getElementById('youtubeTab').classList.add('active');
        } else if (tabName === 'ambience') {
            document.getElementById('ambienceTab').classList.add('active');
            this.loadAmbienceSounds();
        }
    },

    // Load ambience sounds
    async loadAmbienceSounds() {
        if (!this.hasLocalServer()) {
            this.syncAmbience();
            return;
        }
        try {
            const response = await fetch('/api/ambience', { cache: 'no-store' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (data.version !== 8) throw new Error('Server musicale non aggiornato. Chiudilo e riavvia Avvia-LetherelWorld.bat.');
            this.serverAmbienceSounds = data.files || [];
            this.syncAmbience();
        } catch (error) {
            console.error('Error loading ambience sounds:', error);
            this.syncAmbience();
            if (this.ambienceSounds.length === 0) document.getElementById('ambienceGrid').textContent = error.message;
        }
    },

    // Render ambience deck
    renderAmbienceDeck() {
        const grid = document.getElementById('ambienceGrid');

        if (this.ambienceSounds.length === 0) {
            grid.innerHTML = '<div class="empty-state">Nessuna atmosfera. Collega la cartella Ambience oppure la cartella Musica con una sottocartella ambience.</div>';
            return;
        }

        let html = '';
        this.ambienceSounds.forEach((sound, index) => {
            const soundName = this.escapeHtml(sound.name.replace(/\.[^/.]+$/, ""));
            const isActive = this.activeAmbiences.has(sound.path);
            const volume = isActive ? this.activeAmbiences.get(sound.path).volume : 50;

            html += `
                <div class="ambience-button ${isActive ? 'active' : ''}" id="ambience-${index}">
                    <div class="name">${soundName}</div>
                    ${this.hasLocalServer() ? `<button type="button" class="ambience-rename" onclick="event.stopPropagation(); app.renameAmbienceSound(${index})">Rinomina</button>` : ''}
                    <div class="volume-container">
                        <input type="range" class="volume-slider" min="0" max="100" value="${volume}"
                            aria-label="Volume ${soundName}">
                        <div class="volume-value">${volume}%</div>
                    </div>
                </div>
            `;
        });

        grid.innerHTML = html;

        // Add click listeners
        this.ambienceSounds.forEach((sound, index) => {
            const btn = document.getElementById(`ambience-${index}`);
            btn.querySelector('.volume-slider').addEventListener('input', e => this.updateAmbienceVolume(sound.path, e.target.value));
            btn.addEventListener('click', (e) => {
                // Don't toggle if clicking on slider
                if (e.target.classList.contains('volume-slider') || e.target.closest('.ambience-rename')) return;
                this.toggleAmbience(sound.path, sound.name);
            });
        });
    },

    // Toggle ambience sound
    toggleAmbience(path, name) {
        if (this.activeAmbiences.has(path)) {
            this.stopAmbience(path);
        } else {
            const source = this.resolveAudioPath(path);
            if (!source) {
                alert('Collega la cartella che contiene questa atmosfera.');
                return;
            }
            const audio = new Audio(source);
            audio.loop = true;
            audio.volume = 0.5;
            this.activeAmbiences.set(path, { audio, volume: 50 });
            document.getElementById('ambienceStatus').textContent = '';
            const onFailure = error => {
                if (this.activeAmbiences.get(path)?.audio !== audio) return;
                this.stopAmbience(path);
                this.renderAmbienceDeck();
                document.getElementById('ambienceStatus').textContent =
                    `Impossibile avviare ${name}: ${error.message}. Prova a fermare un'altra atmosfera e riprova.`;
            };
            audio.addEventListener('error', () => onFailure(new Error('file audio non leggibile')));
            audio.play().catch(onFailure);
        }

        this.renderAmbienceDeck();
    },

    stopAmbience(path) {
        const ambience = this.activeAmbiences.get(path);
        if (!ambience) return;
        this.activeAmbiences.delete(path);
        ambience.audio.pause();
        ambience.audio.removeAttribute('src');
        ambience.audio.load();
    },

    // Update ambience volume
    updateAmbienceVolume(path, value) {
        if (this.activeAmbiences.has(path)) {
            const ambience = this.activeAmbiences.get(path);
            ambience.audio.volume = value / 100;
            ambience.volume = parseInt(value);

            // Update display
            const index = this.ambienceSounds.findIndex(s => s.path === path);
            const btn = document.getElementById(`ambience-${index}`);
            if (btn) {
                btn.querySelector('.volume-value').textContent = value + '%';
            }
        }
    },

    renameLibraryTrack(index) { this.renameTrack(this.library[index]); },
    renameAmbienceSound(index) { this.renameTrack(this.ambienceSounds[index]); },
    renamePlaylistTrack(index) { this.renameTrack(this.currentPlaylist?.tracks[index]); },

    async renameTrack(track) {
        if (!track) return;
        if (!this.hasLocalServer() || this.localMusicUrls.has(track.path) || this.localAmbienceUrls.has(track.path)) {
            alert('Per rinominare il file sul disco, apri la dashboard con Avvia-LetherelWorld.bat.');
            return;
        }
        const oldPath = track.path;
        const name = prompt('Nuovo nome del file (estensione invariata):', track.name.replace(/\.[^/.]+$/, ''));
        if (name === null) return;
        try {
            const response = await fetch('/api/rename', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: oldPath, name: name.trim() })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Rinomina non riuscita.');
            const update = item => {
                if (item.path === oldPath) { item.path = result.path; item.name = result.name; }
            };
            this.library.forEach(update);
            this.ambienceSounds.forEach(update);
            this.playlists.forEach(playlist => playlist.tracks.forEach(update));
            this.currentPlaylist?.tracks.forEach(update);
            if (this.activeAmbiences.has(oldPath)) {
                const active = this.activeAmbiences.get(oldPath);
                this.activeAmbiences.delete(oldPath);
                this.activeAmbiences.set(result.path, active);
            }
            this.savePlaylists();
            this.renderPlaylists();
            this.renderCurrentPlaylist();
            this.updateUI();
            await Promise.all([this.loadLibrary(), this.loadAmbienceSounds()]);
        } catch (error) {
            alert(`Rinomina non riuscita: ${error.message}`);
        }
    },

    // Download from YouTube
    async downloadYouTube(event) {
        event.preventDefault();

        const url = document.getElementById('youtubeUrl').value;
        const folderOption = document.getElementById('downloadFolder').value;
        const folder = folderOption === '/' ? document.getElementById('downloadNewFolder').value.trim() : folderOption;
        if (folderOption === '/' && !folder) {
            document.getElementById('downloadNewFolder').value = '';
            document.getElementById('downloadNewFolder').reportValidity();
            return;
        }
        const name = document.getElementById('downloadName').value.trim();
        const playlist = document.getElementById('downloadPlaylist').checked;
        const cookieBrowser = document.getElementById('cookieBrowser').value;
        const statusDiv = document.getElementById('downloadStatus');
        const progressContainer = document.getElementById('progressContainer');
        const progressBarFill = document.getElementById('downloadProgressBarFill');
        const progressLabel = document.getElementById('progressLabel');
        const downloadBtn = document.getElementById('downloadBtn');

        // Hide status, show progress
        statusDiv.style.display = 'none';
        progressContainer.style.display = 'block';
        progressBarFill.style.width = '0%';
        progressBarFill.textContent = '0%';
        progressLabel.textContent = 'Starting download...';
        downloadBtn.disabled = true;

        // Generate unique download ID
        const downloadId = Date.now().toString();
        let conversionStartedAt = null;

        try {
            // Start download
            const startResponse = await fetch('/api/download', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ url, folder, name, playlist, cookieBrowser, downloadId })
            });

            const startData = await startResponse.json();
            if (!startResponse.ok) throw new Error(startData.error || 'Download failed');
            if (startData.cookieBrowser !== cookieBrowser) throw new Error('Il server musicale non ha ricevuto la scelta del browser. Riavvialo e ricarica la pagina.');
            if (cookieBrowser) progressLabel.textContent = `Sessione ${cookieBrowser} selezionata. Avvio download...`;

            // Connect to progress stream
            const eventSource = new EventSource(`/api/progress/${downloadId}`);

            eventSource.onmessage = (event) => {
                const data = JSON.parse(event.data);

                if (data.status === 'progress') {
                    conversionStartedAt = null;
                    const percent = data.percent || 0;
                    progressBarFill.style.width = percent + '%';
                    progressBarFill.textContent = percent + '%';
                    progressLabel.textContent = data.message || 'Downloading...';
                } else if (data.status === 'converting') {
                    conversionStartedAt ??= Date.now();
                    const elapsed = Math.floor((Date.now() - conversionStartedAt) / 1000);
                    progressBarFill.style.width = '80%';
                    progressBarFill.textContent = 'MP3…';
                    progressLabel.textContent = `${data.message} ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
                } else if (data.status === 'complete') {
                    eventSource.close();
                    progressContainer.style.display = 'none';
                    statusDiv.className = 'download-status success';
                    statusDiv.style.display = 'block';
                    const count = data.filenames?.length || 1;
                    statusDiv.textContent = count > 1 ? `✓ Scaricati ${count} brani.` : `✓ Scaricato: ${data.filename}`;

                    // Clear form
                    document.getElementById('youtubeForm').reset();
                    downloadBtn.disabled = false;

                    // Reload library
                    setTimeout(() => {
                        this.loadLibrary();
                        this.loadAmbienceSounds();
                    }, 1000);

                    // Hide status after 5 seconds
                    setTimeout(() => {
                        statusDiv.style.display = 'none';
                    }, 5000);
                } else if (data.status === 'error') {
                    eventSource.close();
                    progressContainer.style.display = 'none';
                    statusDiv.className = 'download-status error';
                    statusDiv.style.display = 'block';
                    statusDiv.textContent = `✗ Error: ${data.error}`;
                    downloadBtn.disabled = false;
                }
            };

            eventSource.onerror = (error) => {
                console.error('EventSource error:', error);
                eventSource.close();
                progressContainer.style.display = 'none';
                statusDiv.className = 'download-status error';
                statusDiv.style.display = 'block';
                statusDiv.textContent = '✗ Error: Connection to server lost';
                downloadBtn.disabled = false;
            };

        } catch (error) {
            console.error('Download error:', error);
            progressContainer.style.display = 'none';
            statusDiv.className = 'download-status error';
            statusDiv.style.display = 'block';
            statusDiv.textContent = `✗ Error: ${error.message}`;
            downloadBtn.disabled = false;
        }
    },

    // Setup event listeners
    setupEventListeners() {
        const folderSelect = document.getElementById('downloadFolder');
        const newFolderGroup = document.getElementById('downloadNewFolderGroup');
        const newFolder = document.getElementById('downloadNewFolder');
        const syncNewFolder = () => {
            const creating = folderSelect.value === '/';
            newFolderGroup.hidden = !creating;
            newFolder.disabled = !creating;
            newFolder.required = creating;
        };
        folderSelect.addEventListener('change', syncNewFolder);
        folderSelect.form.addEventListener('reset', () => queueMicrotask(syncNewFolder));

        // Audio events
        this.audio.addEventListener('timeupdate', () => this.updateProgress());
        this.audio.addEventListener('ended', () => this.onTrackEnded());
        this.audio.addEventListener('error', (e) => {
            console.error('Audio error:', e);
            alert('Error playing track. The file may be corrupted or in an unsupported format.');
        });

        // Volume control
        const volumeSlider = document.getElementById('volumeSlider');
        volumeSlider.addEventListener('input', (e) => {
            const volume = e.target.value / 100;
            this.audio.volume = volume;
            document.getElementById('volumeValue').textContent = e.target.value + '%';
        });
        this.audio.volume = 0.7;

        // Progress bar click
        document.getElementById('progressBar').addEventListener('click', (e) => {
            const bar = e.currentTarget;
            const rect = bar.getBoundingClientRect();
            const percent = (e.clientX - rect.left) / rect.width;
            this.audio.currentTime = percent * this.audio.duration;
        });

        // Search
        document.getElementById('searchInput').addEventListener('input', (e) => {
            this.filterLibrary(e.target.value);
        });
        document.getElementById('musicFolderInput').addEventListener('change', e => {
            if (e.target.files.length) this.attachFolder('music', e.target.files);
            e.target.value = '';
        });
        document.getElementById('ambienceFolderInput').addEventListener('change', e => {
            if (e.target.files.length) this.attachFolder('ambience', e.target.files);
            e.target.value = '';
        });
        window.addEventListener('pagehide', () => {
            for (const url of [...this.localMusicUrls.values(), ...this.localAmbienceUrls.values()]) {
                URL.revokeObjectURL(url);
            }
        });
    },

    // Load music library from server
    async loadLibrary() {
        if (!this.hasLocalServer()) {
            this.syncLibrary();
            return;
        }
        try {
            const response = await fetch('/api/music');
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            this.serverMusicTracks = data.files || [];
            this.migratePlaylistPaths();
            this.updateDownloadFolders(data.downloadFolders);
            this.syncLibrary();
        } catch (error) {
            console.error('Error loading library:', error);
            this.syncLibrary();
            if (this.library.length === 0) document.getElementById('libraryContent').innerHTML =
                '<div class="empty-state">Impossibile leggere la libreria dal server locale. Puoi collegare la cartella Musica qui sopra.</div>';
        }
    },

    updateDownloadFolders(directoryNames) {
        const select = document.getElementById('downloadFolder');
        const selected = select.value;
        const folders = Array.isArray(directoryNames) ? directoryNames : this.serverMusicTracks
            .filter(track => track.path.startsWith('/music/') && track.path.slice(7).includes('/'))
            .map(track => track.path.slice(7).split('/')[0]);
        const ambience = folders.find(name => name.toLowerCase() === 'ambience') || 'ambience';
        const others = [...new Set(folders.filter(name => name.toLowerCase() !== 'ambience'))]
            .sort((left, right) => left.localeCompare(right, 'it'));
        select.replaceChildren(
            new Option('Musica', ''),
            new Option('Ambience', ambience),
            ...others.map(name => new Option(name, name)),
            new Option('Nuova cartella…', '/')
        );
        const next = selected.toLowerCase() === 'ambience' ? ambience : selected;
        if (Array.from(select.options).some(option => option.value === next)) select.value = next;
        select.dispatchEvent(new Event('change'));
    },

    // Render music library
    renderLibrary(filteredTracks = null) {
        const tracks = filteredTracks !== null ? filteredTracks : this.library;
        const libraryContent = document.getElementById('libraryContent');

        if (tracks.length === 0) {
            libraryContent.innerHTML = '<div class="empty-state">Nessun brano. Collega la cartella Musica qui sopra.</div>';
            return;
        }

        // Group by folder
        const folders = Object.create(null);
        tracks.forEach(track => {
            const folder = track.folder || 'Root';
            if (!folders[folder]) {
                folders[folder] = [];
            }
            folders[folder].push(track);
        });

        let html = '';
        Object.keys(folders).sort().forEach(folderName => {
            const isCollapsed = this.collapsedFolders.has(folderName);
            html += `
                <div class="folder-group">
                    <div class="folder-header" data-folder="${this.escapeHtml(folderName)}">
                        <span>📁 ${this.escapeHtml(folderName)} (${folders[folderName].length})</span>
                        <span class="folder-toggle">${isCollapsed ? '▶' : '▼'}</span>
                    </div>
                    <div class="track-list" style="display: ${isCollapsed ? 'none' : 'block'}">
            `;

            folders[folderName].forEach((track, index) => {
                const globalIndex = this.library.indexOf(track);
                const trackName = this.escapeHtml(track.name.replace(/\.[^/.]+$/, "")); // Remove extension
                html += `
                    <div class="track-item" ondblclick="app.playTrackFromLibrary(${globalIndex})">
                        <span class="track-name">${trackName}</span>
                        <div class="track-actions">
                            <button onclick="app.addToCurrentPlaylist(${globalIndex}); event.stopPropagation();">+ Add</button>
                            ${this.hasLocalServer() ? `<button onclick="event.stopPropagation(); app.renameLibraryTrack(${globalIndex})">Rinomina</button>` : ''}
                        </div>
                    </div>
                `;
            });

            html += `
                    </div>
                </div>
            `;
        });

        libraryContent.innerHTML = html;
        libraryContent.querySelectorAll('.folder-header').forEach(header => {
            header.addEventListener('click', () => this.toggleFolder(header.dataset.folder));
        });
    },

    // Toggle folder collapse
    toggleFolder(folderName) {
        if (this.collapsedFolders.has(folderName)) {
            this.collapsedFolders.delete(folderName);
        } else {
            this.collapsedFolders.add(folderName);
        }
        this.renderLibrary();
    },

    // Filter library based on search
    filterLibrary(query) {
        if (!query.trim()) {
            this.renderLibrary();
            return;
        }

        const filtered = this.library.filter(track =>
            track.name.toLowerCase().includes(query.toLowerCase()) ||
            track.folder.toLowerCase().includes(query.toLowerCase())
        );
        this.renderLibrary(filtered);
    },

    // Load playlists from localStorage
    loadPlaylists() {
        try {
            this.playlists = playlistStorage.load();
        } catch (error) {
            this.playlistTransferStatus(`Playlist locali non leggibili. ${error.message}`);
        }
    },

    playlistTransferStatus(message) {
        const status = document.getElementById('playlist-transfer-status');
        status.hidden = !message;
        status.textContent = message;
    },

    setupPlaylistTransfer() {
        const input = document.getElementById('playlist-import-file');
        document.getElementById('playlist-import-button').addEventListener('click', () => input.click());
        input.addEventListener('change', async () => {
            const file = input.files[0];
            input.value = '';
            if (!file) return;
            try {
                const imported = playlistStorage.decode(await file.text());
                const updated = playlistStorage.append(this.playlists, imported);
                playlistStorage.save(updated);
                this.playlists = updated;
                this.migratePlaylistPaths();
                this.renderPlaylists();
                this.playlistTransferStatus(`Playlist importate: ${imported.length}.`);
            } catch (error) {
                this.playlistTransferStatus(`Importazione non riuscita. ${error.message}`);
            }
        });
        document.getElementById('playlist-export-button').addEventListener('click', () => {
            const blob = new Blob([playlistStorage.encode(this.playlists)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'letherel-playlist.json';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
    },

    migratePlaylistPaths() {
        const available = new Set(this.serverMusicTracks.map(track => track.path));
        const projectPrefix = '/media/libreria-locale/musica/';
        let changed = false;
        for (const playlist of this.playlists) {
            for (const track of playlist.tracks) {
                if (available.has(track.path)) continue;
                const path = track.path
                    .replace(projectPrefix, '/music/')
                    .replace(/^\/media\/sito\/audio\/ost\/caccia-al-cacciatore\//, '/music/ost/')
                    .replace(/^\/(?:assets\/audio|media\/sito\/audio\/temi-personaggi)\//, '/music/Personal Mood Themes/');
                if (!path.startsWith('/music/')) continue;
                const relative = path.slice('/music/'.length);
                const target = [path, projectPrefix + relative, '/music/ost/' + relative, projectPrefix + 'ost/' + relative]
                    .find(candidate => available.has(candidate));
                if (!target) continue;
                track.path = target;
                changed = true;
            }
        }
        if (changed) this.savePlaylists();
    },

    // Save playlists to localStorage
    savePlaylists() {
        playlistStorage.save(this.playlists);
    },

    // Render playlists
    renderPlaylists() {
        const playlistsList = document.getElementById('playlistsList');

        if (this.playlists.length === 0) {
            playlistsList.innerHTML = '<div class="empty-state">No playlists. Create one to get started!</div>';
            return;
        }

        let html = '';
        this.playlists.forEach(playlist => {
            const isActive = this.currentPlaylist && this.currentPlaylist.id === playlist.id;
            const name = this.escapeHtml(playlist.name);
            html += `
                <div class="playlist-item ${isActive ? 'active' : ''}" data-playlist-id="${this.escapeHtml(playlist.id)}">
                    <button type="button" class="playlist-drag" title="Trascina o usa le frecce per riordinare" aria-label="Riordina ${name}">⠿</button>
                    <button type="button" class="playlist-open" data-playlist-action="open" aria-pressed="${Boolean(isActive)}">
                        <span class="name">${name}</span>
                        <span class="count">${playlist.tracks.length}</span>
                    </button>
                    <button type="button" class="delete-btn" data-playlist-action="delete" aria-label="Elimina ${name}">×</button>
                </div>
            `;
        });

        playlistsList.innerHTML = html;
    },

    // Create new playlist
    createPlaylist() {
        const name = prompt('Enter playlist name:');
        if (!name) return;

        const newPlaylist = {
            id: Date.now(),
            name: name,
            tracks: []
        };

        this.playlists.push(newPlaylist);
        this.savePlaylists();
        this.renderPlaylists();
    },

    // Delete playlist
    deletePlaylist(playlistId) {
        if (!confirm('Delete this playlist?')) return;

        this.playlists = this.playlists.filter(p => p.id !== playlistId);

        if (this.currentPlaylist && this.currentPlaylist.id === playlistId) {
            this.currentPlaylist = null;
            this.currentTrackIndex = -1;
            this.stop();
        }

        this.savePlaylists();
        this.renderPlaylists();
        this.renderCurrentPlaylist();
    },

    // Select playlist
    selectPlaylist(playlistId) {
        this.currentPlaylist = this.playlists.find(p => p.id === playlistId);
        this.currentTrackIndex = -1;
        this.renderPlaylists();
        this.renderCurrentPlaylist();
    },

    // Render current playlist
    renderCurrentPlaylist() {
        const container = document.getElementById('currentPlaylistTracks');
        const titleEl = document.getElementById('currentPlaylistTitle');

        if (!this.currentPlaylist) {
            titleEl.textContent = 'No Playlist Selected';
            container.innerHTML = '<div class="empty-state">Select a playlist from the left panel</div>';
            return;
        }

        titleEl.textContent = `${this.currentPlaylist.name} (${this.currentPlaylist.tracks.length})`;

        if (this.currentPlaylist.tracks.length === 0) {
            container.innerHTML = '<div class="empty-state">Add tracks from the library</div>';
            return;
        }

        let html = '';
        this.currentPlaylist.tracks.forEach((track, index) => {
            const isPlaying = index === this.currentTrackIndex && this.isPlaying;
            const trackName = this.escapeHtml(track.name.replace(/\.[^/.]+$/, ""));
            html += `
                <div class="current-track-item ${isPlaying ? 'playing' : ''}" ondblclick="app.playTrack(${index})">
                    <span class="track-name">${isPlaying ? '▶ ' : ''}${trackName}</span>
                    ${this.hasLocalServer() ? `<button class="track-rename" onclick="event.stopPropagation(); app.renamePlaylistTrack(${index})">Rinomina</button>` : ''}
                    <button class="remove-btn" onclick="app.removeFromPlaylist(${index}); event.stopPropagation();">×</button>
                </div>
            `;
        });

        container.innerHTML = html;
    },

    // Add track to current playlist
    addToCurrentPlaylist(trackIndex) {
        if (!this.currentPlaylist) {
            alert('Please select a playlist first');
            return;
        }

        const track = this.library[trackIndex];
        this.currentPlaylist.tracks.push(track);
        this.savePlaylists();
        this.renderCurrentPlaylist();
    },

    // Remove track from playlist
    removeFromPlaylist(trackIndex) {
        if (!this.currentPlaylist) return;

        // Adjust current track index if needed
        if (this.currentTrackIndex === trackIndex) {
            this.stop();
        } else if (this.currentTrackIndex > trackIndex) {
            this.currentTrackIndex--;
        }

        this.currentPlaylist.tracks.splice(trackIndex, 1);
        this.savePlaylists();
        this.renderPlaylists();
        this.renderCurrentPlaylist();
    },

    // Clear current playlist
    clearCurrentPlaylist() {
        if (!this.currentPlaylist) return;
        if (!confirm('Clear all tracks from this playlist?')) return;

        this.currentPlaylist.tracks = [];
        this.currentTrackIndex = -1;
        this.stop();
        this.savePlaylists();
        this.renderPlaylists();
        this.renderCurrentPlaylist();
    },

    // Play track from library
    playTrackFromLibrary(trackIndex) {
        // Create temporary playlist with all library tracks
        const tempPlaylist = {
            id: 0,
            name: 'Library',
            tracks: [...this.library]
        };

        this.currentPlaylist = tempPlaylist;
        this.playTrack(trackIndex);
    },

    // Play track
    ...audioPlayback,

    updateUI() {
        // Update play/pause button
        const playPauseBtn = document.querySelector('.play-pause');
        playPauseBtn.textContent = this.isPlaying ? '⏸ Pause' : '▶ Play';

        // Update shuffle button
        const shuffleBtn = document.getElementById('shuffleBtn');
        shuffleBtn.classList.toggle('active', this.isShuffle);

        // Update loop button
        const loopBtn = document.getElementById('loopBtn');
        const loopLabels = { off: 'Loop: spento', track: 'Loop: brano', playlist: 'Loop: playlist' };
        loopBtn.textContent = loopLabels[this.loopMode];
        loopBtn.classList.toggle('active', this.loopMode !== 'off');
        loopBtn.setAttribute('aria-pressed', String(this.loopMode !== 'off'));

        // Update now playing
        if (this.currentPlaylist && this.currentTrackIndex >= 0 &&
            this.currentTrackIndex < this.currentPlaylist.tracks.length) {
            const track = this.currentPlaylist.tracks[this.currentTrackIndex];
            const trackName = track.name.replace(/\.[^/.]+$/, "");
            document.getElementById('nowPlayingTitle').textContent = trackName;
            document.getElementById('nowPlayingInfo').textContent =
                `${track.folder} • Playlist: ${this.currentPlaylist.name}`;
        } else {
            document.getElementById('nowPlayingTitle').textContent = 'No track playing';
            document.getElementById('nowPlayingInfo').textContent = '';
        }

        // Re-render current playlist to update playing indicator
        this.renderCurrentPlaylist();
    }
};

// Initialize app when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => app.init());
} else {
    app.init();
}
