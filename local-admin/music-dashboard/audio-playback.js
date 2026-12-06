const audioPlayback = {
    playTrack(index) {
        if (!this.currentPlaylist || this.currentPlaylist.tracks.length === 0) {
            alert('No tracks in playlist');
            return;
        }

        this.currentTrackIndex = index;
        this.play(true);
    },

    // Play
    play(restart = false) {
        if (!this.currentPlaylist || this.currentPlaylist.tracks.length === 0) return;

        const track = this.currentPlaylist.tracks[this.currentTrackIndex];
        const source = this.resolveAudioPath(track.path);
        if (!source) {
            alert('Collega la cartella Musica che contiene questo brano.');
            return;
        }
        if (this.audio.getAttribute('src') !== source) {
            this.audio.src = source;
        } else if (restart) {
            this.audio.currentTime = 0;
        }
        this.audio.loop = this.loopMode === 'track';
        const attempt = this.audio.play();
        this.playAttempt = attempt;
        attempt.catch(error => {
            if (this.playAttempt !== attempt || error.name === 'AbortError') return;
            this.isPlaying = false;
            this.updateUI();
            console.warn('Riproduzione non riuscita.', error);
        });
        this.isPlaying = true;
        this.updateUI();
    },

    // Pause
    pause() {
        this.audio.pause();
        this.isPlaying = false;
        this.updateUI();
    },

    // Stop
    stop() {
        this.audio.pause();
        this.audio.currentTime = 0;
        this.isPlaying = false;
        this.currentTrackIndex = -1;
        this.updateUI();
    },

    // Toggle play/pause
    togglePlayPause() {
        if (this.isPlaying) {
            this.pause();
        } else {
            if (this.currentTrackIndex === -1 && this.currentPlaylist && this.currentPlaylist.tracks.length > 0) {
                this.currentTrackIndex = 0;
            }
            this.play();
        }
    },

    // Next track
    next() {
        if (!this.currentPlaylist || this.currentPlaylist.tracks.length === 0) return;

        if (this.isShuffle) {
            this.currentTrackIndex = Math.floor(Math.random() * this.currentPlaylist.tracks.length);
        } else {
            this.currentTrackIndex++;
            if (this.currentTrackIndex >= this.currentPlaylist.tracks.length) {
                if (this.loopMode === 'playlist') {
                    this.currentTrackIndex = 0;
                } else {
                    this.stop();
                    return;
                }
            }
        }

        this.play(true);
    },

    // Previous track
    previous() {
        if (!this.currentPlaylist || this.currentPlaylist.tracks.length === 0) return;

        if (this.audio.currentTime > 3) {
            this.audio.currentTime = 0;
        } else {
            this.currentTrackIndex--;
            if (this.currentTrackIndex < 0) {
                this.currentTrackIndex = this.loopMode === 'playlist' ? this.currentPlaylist.tracks.length - 1 : 0;
            }
            this.play(true);
        }
    },

    // Track ended
    onTrackEnded() {
        this.next();
    },

    // Toggle shuffle
    toggleShuffle() {
        this.isShuffle = !this.isShuffle;
        this.updateUI();
    },

    // Toggle loop
    toggleLoop() {
        const modes = ['off', 'track', 'playlist'];
        this.loopMode = modes[(modes.indexOf(this.loopMode) + 1) % modes.length];
        this.audio.loop = this.loopMode === 'track';
        this.updateUI();
    },

    // Update progress bar
    updateProgress() {
        if (!this.audio.duration) return;

        const percent = (this.audio.currentTime / this.audio.duration) * 100;
        document.getElementById('progressBarFill').style.width = percent + '%';

        document.getElementById('currentTime').textContent = this.formatTime(this.audio.currentTime);
        document.getElementById('duration').textContent = this.formatTime(this.audio.duration);
    },

    // Format time
    formatTime(seconds) {
        if (isNaN(seconds)) return '0:00';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    },

    // Fade out
    fadeOut(duration = 2000) {
        const startVolume = this.audio.volume;
        const steps = 20;
        const stepTime = duration / steps;
        const volumeStep = startVolume / steps;

        if (this.fadeInterval) clearInterval(this.fadeInterval);

        let currentStep = 0;
        this.fadeInterval = setInterval(() => {
            currentStep++;
            const newVolume = Math.max(0, startVolume - (volumeStep * currentStep));
            this.audio.volume = newVolume;
            document.getElementById('volumeSlider').value = newVolume * 100;
            document.getElementById('volumeValue').textContent = Math.round(newVolume * 100) + '%';

            if (currentStep >= steps) {
                clearInterval(this.fadeInterval);
                this.fadeInterval = null;
            }
        }, stepTime);
    },

    // Fade in
    fadeIn(duration = 2000) {
        const targetVolume = 0.7;
        const steps = 20;
        const stepTime = duration / steps;
        const volumeStep = targetVolume / steps;

        if (this.fadeInterval) clearInterval(this.fadeInterval);

        this.audio.volume = 0;
        let currentStep = 0;

        this.fadeInterval = setInterval(() => {
            currentStep++;
            const newVolume = Math.min(targetVolume, volumeStep * currentStep);
            this.audio.volume = newVolume;
            document.getElementById('volumeSlider').value = newVolume * 100;
            document.getElementById('volumeValue').textContent = Math.round(newVolume * 100) + '%';

            if (currentStep >= steps) {
                clearInterval(this.fadeInterval);
                this.fadeInterval = null;
            }
        }, stepTime);
    },

    // Update UI
};
