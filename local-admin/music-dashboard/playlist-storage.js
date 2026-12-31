const playlistStorage = (() => {
    const key = 'dnd_playlists';

    function encode(playlists) {
        return JSON.stringify({ version: 1, playlists }, null, 2);
    }

    function decode(text) {
        const document = JSON.parse(text);
        const playlists = Array.isArray(document) ? document : document?.version === 1 ? document.playlists : null;
        if (!Array.isArray(playlists) || playlists.some(playlist =>
            typeof playlist?.name !== 'string' || !playlist.name.trim() || !Array.isArray(playlist.tracks) ||
            playlist.tracks.some(track => typeof track?.name !== 'string' ||
                typeof track.path !== 'string' || !/^\/(?:music|assets\/audio|media)\//.test(track.path) ||
                /[\\\r\n]/.test(track.path))
        )) throw new Error('Il file non contiene playlist valide.');
        return playlists;
    }

    function load() {
        const stored = localStorage.getItem(key);
        return stored ? decode(stored) : [];
    }

    function save(playlists) {
        localStorage.setItem(key, JSON.stringify(playlists));
    }

    function append(existing, imported) {
        let next = Math.max(Date.now(), ...existing.map(playlist => Number(playlist.id) || 0));
        return [...existing, ...imported.map(({ name, tracks }) => ({ id: ++next, name, tracks }))];
    }

    return { encode, decode, load, save, append };
})();
