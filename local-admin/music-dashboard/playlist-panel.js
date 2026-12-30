function setupPlaylistPanel(app) {
    const panel = document.getElementById('playlistsPanel');
    const list = document.getElementById('playlistsList');
    setupPlaylistResize(panel);
    setupPlaylistOrder(panel, list, app);
}

function setupPlaylistResize(panel) {
    const divider = document.getElementById('playlistDivider');
    const container = panel.parentElement;
    const preference = 'dnd_playlist_panel_width';
    const minimum = 175;
    let width = Number(localStorage.getItem(preference)) || 300;
    let drag;

    function limits() {
        return Math.max(minimum, Math.min(640, Math.floor(container.clientWidth * 0.46)));
    }

    function applyWidth(requested) {
        const maximum = limits();
        const actual = Math.max(minimum, Math.min(maximum, Math.round(requested)));
        container.style.setProperty('--playlist-width', `${actual}px`);
        divider.setAttribute('aria-valuemin', minimum);
        divider.setAttribute('aria-valuemax', maximum);
        divider.setAttribute('aria-valuenow', actual);
        divider.setAttribute('aria-valuetext', `${actual} pixel`);
        return actual;
    }

    divider.addEventListener('pointerdown', event => {
        if (event.button !== 0 || drag) return;
        event.preventDefault();
        divider.focus({ preventScroll: true });
        divider.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX, start: panel.getBoundingClientRect().width };
        divider.classList.add('is-resizing');
    });
    window.addEventListener('pointermove', event => {
        if (drag?.id === event.pointerId) applyWidth(drag.start + event.clientX - drag.x);
    });
    window.addEventListener('pointerup', event => {
        if (drag?.id !== event.pointerId) return;
        width = applyWidth(drag.start + event.clientX - drag.x);
        localStorage.setItem(preference, width);
        drag = null;
        divider.classList.remove('is-resizing');
    });
    function cancelResize(event) {
        if (drag?.id !== event.pointerId) return;
        drag = null;
        divider.classList.remove('is-resizing');
        applyWidth(width);
    }

    window.addEventListener('pointercancel', cancelResize);
    divider.addEventListener('lostpointercapture', cancelResize);
    divider.addEventListener('keydown', event => {
        const current = Number(divider.getAttribute('aria-valuenow'));
        const options = { ArrowLeft: current - 20, ArrowRight: current + 20, Home: minimum, End: limits() };
        if (!Object.hasOwn(options, event.key)) return;
        event.preventDefault();
        width = applyWidth(options[event.key]);
        localStorage.setItem(preference, width);
    });
    window.addEventListener('resize', () => applyWidth(width));
    applyWidth(width);
}

function setupPlaylistOrder(panel, list, app) {
    let drag;

    function itemIndex(item) {
        return app.playlists.findIndex(playlist => String(playlist.id) === item.dataset.playlistId);
    }

    function movePlaylist(from, to) {
        if (from < 0 || to < 0 || to >= app.playlists.length || from === to) return;
        const [playlist] = app.playlists.splice(from, 1);
        app.playlists.splice(to, 0, playlist);
        app.savePlaylists();
        app.renderPlaylists();
        list.children[to]?.querySelector('.playlist-drag').focus();
    }

    list.addEventListener('click', event => {
        const action = event.target.closest('[data-playlist-action]');
        if (!action) return;
        const index = itemIndex(action.closest('[data-playlist-id]'));
        if (index < 0) return;
        const id = app.playlists[index].id;
        if (action.dataset.playlistAction === 'delete') app.deletePlaylist(id);
        else app.selectPlaylist(id);
    });
    list.addEventListener('keydown', event => {
        const grip = event.target.closest('.playlist-drag');
        const offsets = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
        if (!grip || !Object.hasOwn(offsets, event.key)) return;
        event.preventDefault();
        const index = itemIndex(grip.closest('[data-playlist-id]'));
        movePlaylist(index, index + offsets[event.key]);
    });

    function clearDrop() {
        if (drag.target) delete drag.target.dataset.drop;
        drag.target = null;
    }

    list.addEventListener('pointerdown', event => {
        const grip = event.target.closest('.playlist-drag');
        if (!grip || event.button !== 0 || drag) return;
        event.preventDefault();
        grip.focus({ preventScroll: true });
        list.setPointerCapture(event.pointerId);
        drag = {
            id: event.pointerId,
            item: grip.closest('[data-playlist-id]'),
            x: event.clientX,
            y: event.clientY,
            target: null
        };
    });
    window.addEventListener('pointermove', event => {
        if (drag?.id !== event.pointerId) return;
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5
            && !drag.item.classList.contains('is-dragging')) return;

        drag.item.classList.add('is-dragging');
        clearDrop();
        const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-playlist-id]');
        if (!target || target === drag.item || target.parentElement !== list) return;

        const box = target.getBoundingClientRect();
        const grid = panel.classList.contains('compact-view')
            && getComputedStyle(list).gridTemplateColumns.split(' ').length > 1;
        const after = grid ? event.clientX >= box.left + box.width / 2 : event.clientY >= box.top + box.height / 2;
        drag.target = target;
        drag.after = after;
        target.dataset.drop = `${grid ? 'grid' : 'list'}-${after ? 'after' : 'before'}`;
    });

    function finishDrag(event, commit) {
        if (drag?.id !== event.pointerId) return;
        const { item, target, after } = drag;
        clearDrop();
        item.classList.remove('is-dragging');
        drag = null;
        if (!commit || !target) return;
        const from = itemIndex(item);
        const targetIndex = itemIndex(target);
        if (targetIndex < 0) return;
        const to = targetIndex + Number(after) - Number(from < targetIndex);
        movePlaylist(from, to);
    }

    window.addEventListener('pointerup', event => finishDrag(event, true));
    window.addEventListener('pointercancel', event => finishDrag(event, false));
    list.addEventListener('lostpointercapture', event => finishDrag(event, false));
}
