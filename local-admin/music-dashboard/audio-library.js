const audioLibrary = {
    hasLocalServer() {
        return ['127.0.0.1', 'localhost'].includes(location.hostname) && location.port === '8765';
    },

    resolveAudioPath(path) {
        return this.localMusicUrls.get(path) || this.localAmbienceUrls.get(path) ||
            (this.hasLocalServer() ? path : null);
    },

    attachFolder(kind, files) {
        const isMusic = kind === 'music';
        const oldUrls = isMusic ? this.localMusicUrls : this.localAmbienceUrls;
        const oldPaths = new Set(oldUrls.keys());
        const nextUrls = new Map();
        const tracks = [];
        const ambienceFromMusic = [];
        const prefix = isMusic ? '/music/' : '/ambience/';

        for (const file of files) {
            if (!/\.(mp3|wav|ogg|m4a|flac)$/i.test(file.name)) continue;
            const parts = (file.webkitRelativePath || file.name).replace(/\\/g, '/').split('/');
            const relativePath = (parts.length > 1 ? parts.slice(1) : parts).join('/');
            const path = prefix + relativePath;
            nextUrls.set(path, URL.createObjectURL(file));
            const folder = parts.length > 2 ? parts.slice(1, -1).join('/') : 'Root';
            const track = { name: file.name, path, folder, size: file.size };
            tracks.push(track);
            if (isMusic && parts.length === 3 && parts[1].toLowerCase() === 'ambience') {
                ambienceFromMusic.push(track);
            }
        }

        if (this.currentPlaylist && oldPaths.has(this.currentPlaylist.tracks[this.currentTrackIndex]?.path)) {
            this.stop();
        }
        for (const [path, ambience] of this.activeAmbiences) {
            if (oldPaths.has(path)) {
                this.stopAmbience(path);
            }
        }
        for (const url of oldUrls.values()) URL.revokeObjectURL(url);

        if (isMusic) {
            this.localMusicUrls = nextUrls;
            this.localMusicTracks = tracks;
            this.localAmbienceFromMusic = ambienceFromMusic;
            this.syncLibrary();
        } else {
            this.localAmbienceUrls = nextUrls;
            this.localAmbienceSounds = tracks;
        }
        this.syncAmbience();
        document.getElementById('folderStatus').textContent =
            `${this.localMusicTracks.length} brani dalla cartella Musica · ${this.localAmbienceSounds.length + (this.localAmbienceFromMusic?.length || 0)} atmosfere collegate. I file restano sul tuo computer; ricollega le cartelle dopo aver riaperto la pagina.`;
    },

    syncLibrary() {
        this.library = [...new Map([...this.serverMusicTracks, ...this.localMusicTracks]
            .map(track => [track.path, track])).values()];
        this.filterLibrary(document.getElementById('searchInput').value);
        document.getElementById('trackCount').textContent = `${this.library.length} tracks loaded`;
    },

    syncAmbience() {
        this.ambienceSounds = [...new Map([
            ...this.serverAmbienceSounds,
            ...(this.localAmbienceFromMusic || []),
            ...this.localAmbienceSounds
        ].map(sound => [sound.path, sound])).values()];
        this.renderAmbienceDeck();
    },

    // Toggle compact mode (default is compact, expanded is optional)
};
