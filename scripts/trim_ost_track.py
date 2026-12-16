"""Shorten an OST MP3 in place and keep an original copy for restoration."""

import argparse
import math
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory, mkdtemp


ROOT = Path(__file__).resolve().parents[1]
BACKUPS = ROOT / "tmp" / "ost-backups"
MAX_SECONDS = 210
FADE_SECONDS = 10
MP3_PADDING_SECONDS = 0.06


def duration_seconds(file):
    duration = float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(file),
    ], text=True).strip())
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError(f"Durata audio non valida: {file}")
    return duration


def trim_track(source):
    original = source.stat()
    length = min(duration_seconds(source), MAX_SECONDS - MP3_PADDING_SECONDS)
    fade = min(FADE_SECONDS, length / 2)
    filters = f"afade=t=in:st=0:d={fade:.6f},afade=t=out:st={length - fade:.6f}:d={fade:.6f}"

    with TemporaryDirectory(prefix="ost-trim-", dir=source.parent) as temporary:
        edited = Path(temporary) / source.name
        subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-i", str(source),
            "-map", "0:a:0", "-map_metadata", "0", "-t", f"{length:.6f}",
            "-af", filters, "-ar", "48000", "-c:a", "libmp3lame", "-q:a", "2", str(edited),
        ], check=True)
        actual = duration_seconds(edited)
        if actual > MAX_SECONDS:
            raise ValueError(f"Il risultato supera {MAX_SECONDS} s: {actual:.3f} s")
        current = source.stat()
        if (current.st_mtime_ns, current.st_size) != (original.st_mtime_ns, original.st_size):
            raise RuntimeError(f"Il brano è cambiato durante l'elaborazione: {source}")

        BACKUPS.mkdir(parents=True, exist_ok=True)
        backup = Path(mkdtemp(prefix="originale-", dir=BACKUPS)) / source.name
        shutil.copy2(source, backup)
        try:
            edited.replace(source)
        except PermissionError:
            # Windows can allow writes while a reader has blocked replacement.
            try:
                shutil.copyfile(edited, source)
            except OSError:
                shutil.copy2(backup, source)
                raise

    return backup, actual


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("track", type=Path, help="Percorso del brano MP3")
    source = parser.parse_args().track.resolve()
    if not source.is_file() or source.suffix.lower() != ".mp3":
        parser.error("Indica un file MP3 esistente.")
    backup, duration = trim_track(source)
    print(f"Brano aggiornato ({duration:.3f} s): {source}")
    print(f"Copia originale: {backup}")


if __name__ == "__main__":
    main()
