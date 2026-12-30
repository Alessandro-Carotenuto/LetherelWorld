"""Export the remaining Caverna Gelata zones through the Battlemap Editor."""
import argparse
import json
import shutil
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path
from urllib.parse import quote

import websocket
import verify_garisid_v5 as harness

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps/caverna-gelata-completa"


def export_chunk(zones, replace=False):
    with tempfile.TemporaryDirectory(prefix="caverna-export-", dir=ROOT/"tmp") as directory:
        temp = Path(directory)
        server = harness.ThreadingHTTPServer(("127.0.0.1", 0), harness.Handler)
        harness.threading.Thread(target=server.serve_forever, daemon=True).start()
        port = harness.free_port()
        url = f"http://127.0.0.1:{server.server_port}/battlemap-editor/index.html"
        process = subprocess.Popen([str(harness.EDGE), "--headless=new", "--disable-gpu", "--no-first-run",
            "--no-default-browser-check", "--disable-background-networking", "--window-size=1600,1000",
            f"--remote-debugging-port={port}", f"--user-data-dir={temp/'profile'}", "about:blank"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
        connection = None
        try:
            for _ in range(160):
                try:
                    urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version", timeout=1).close()
                    break
                except Exception:
                    time.sleep(.25)
            else:
                raise RuntimeError("Edge did not start")
            request = urllib.request.Request(f"http://127.0.0.1:{port}/json/new?{quote(url, safe='')}", method="PUT")
            page = json.load(urllib.request.urlopen(request, timeout=15))
            connection = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=180, suppress_origin=True)
            serial = 0

            def evaluate(expression):
                nonlocal serial
                serial += 1
                connection.send(json.dumps(dict(id=serial, method="Runtime.evaluate",
                    params=dict(expression=expression, awaitPromise=True, returnByValue=True))))
                while True:
                    reply = json.loads(connection.recv())
                    if reply.get("id") != serial:
                        continue
                    if "error" in reply or "exceptionDetails" in reply.get("result", {}):
                        raise RuntimeError(reply)
                    return reply["result"].get("result", {}).get("value")

            for _ in range(80):
                if evaluate("Boolean(document.querySelector('.asset-card'))"):
                    break
                time.sleep(.25)
            else:
                raise RuntimeError("Editor catalog did not load")
            evaluate("""(() => {
              window.confirm = () => true;
              const click = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function() {
                if (!this.download) return click.call(this);
                window.saved = (async () => {
                  const blob = await (await fetch(this.href)).blob();
                  const reply = await fetch('/__save', {method:'POST', body:blob});
                  if (!reply.ok) throw Error('PNG transfer failed');
                  return blob.size;
                })();
              };
            })()""")
            for zone in zones:
                source, destination = OUT/zone["project"], OUT/zone["png"]
                harness.EXPORT_PATH = temp / "export.png"
                if harness.EXPORT_PATH.exists():
                    harness.EXPORT_PATH.unlink()
                path = "/" + quote(source.relative_to(ROOT).as_posix())
                evaluate("""(async () => {
                  const status = document.getElementById('status');
                  status.textContent = 'Caricamento'; status.dataset.error = 'false';
                  const json = await (await fetch(%s)).text();
                  const input = document.getElementById('project-file'), transfer = new DataTransfer();
                  transfer.items.add(new File([json], 'battlemap.json', {type:'application/json'}));
                  input.files = transfer.files; input.dispatchEvent(new Event('change'));
                })()""" % json.dumps(path))
                for _ in range(600):
                    status = evaluate("document.getElementById('status').textContent")
                    if "Progetto aperto" in status:
                        break
                    if "Impossibile" in status:
                        raise RuntimeError(status)
                    time.sleep(.25)
                else:
                    raise RuntimeError("Project load timed out")
                evaluate("""(() => {window.saved = null; document.getElementById('export-png').click();})()""")
                for _ in range(600):
                    if evaluate("Boolean(window.saved)"):
                        break
                    time.sleep(.25)
                else:
                    raise RuntimeError("Export timed out")
                size = evaluate("window.saved")
                if not harness.EXPORT_PATH.is_file() or harness.EXPORT_PATH.stat().st_size != size:
                    raise RuntimeError("Incomplete PNG export")
                if replace:
                    ready = temp / "ready.png"
                    shutil.copyfile(harness.EXPORT_PATH, ready)
                    ready.replace(destination)
                else:
                    with harness.EXPORT_PATH.open("rb") as src, destination.open("xb") as dst:
                        shutil.copyfileobj(src, dst)
                print(f"PNG {zone['id']:02} pronto", flush=True)
        finally:
            if connection:
                connection.close()
            process.terminate()
            try:
                process.wait(15)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            server.shutdown()
            server.server_close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--replace", action="store_true", help="Replace the generated PNGs listed in the manifest")
    args = parser.parse_args()
    zones = json.loads((OUT/"manifest.json").read_text(encoding="utf-8"))["zones"]
    (ROOT/"tmp").mkdir(exist_ok=True)
    remaining = [z for z in zones if args.replace or not (OUT/z["png"]).exists()]
    for start in range(0, len(remaining), 6):
        chunk = remaining[start:start+6]
        for attempt in range(3):
            try:
                export_chunk([z for z in chunk if args.replace or not (OUT/z["png"]).exists()], args.replace)
                break
            except Exception as error:
                print(f"Tentativo {attempt+1}: {error}", flush=True)
                if attempt == 2:
                    raise


if __name__ == "__main__":
    main()
