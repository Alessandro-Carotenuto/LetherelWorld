"""Export an editable project through the Battlemap Editor in headless Edge."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import urllib.request
from urllib.parse import quote

import websocket
import verify_garisid_v5 as harness

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument("png", type=Path)
    parser.add_argument("--replace", action="store_true", help="Replace the destination if it exists")
    args = parser.parse_args()
    source, destination = args.project.resolve(), args.png.resolve()
    if not source.is_relative_to(ROOT) or not destination.is_relative_to(ROOT):
        parser.error("Project and output must be inside the repository")
    if not source.is_file() or source.suffix.lower() != ".json" or destination.suffix.lower() != ".png":
        parser.error("Expected an existing JSON project and a PNG destination")
    if destination.exists() and not args.replace:
        parser.error("Destination exists. Use --replace to replace it")
    (ROOT / "tmp").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="battlemap-render-", dir=ROOT / "tmp") as directory:
        temporary = Path(directory)
        harness.EXPORT_PATH = temporary / "export.png"
        server = harness.ThreadingHTTPServer(("127.0.0.1", 0), harness.Handler)
        harness.threading.Thread(target=server.serve_forever, daemon=True).start()
        port = harness.free_port()
        url = f"http://127.0.0.1:{server.server_port}/battlemap-editor/index.html"
        process = subprocess.Popen([str(harness.EDGE), "--headless=new", "--disable-gpu", "--no-first-run",
            "--no-default-browser-check", "--disable-background-networking", "--window-size=1600,1000",
            f"--remote-debugging-port={port}", f"--user-data-dir={temporary / 'profile'}", "about:blank"],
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
            target = urllib.request.Request(f"http://127.0.0.1:{port}/json/new?{quote(url, safe='')}", method="PUT")
            page = json.load(urllib.request.urlopen(target, timeout=15))
            connection = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=25, suppress_origin=True)
            serial = 0

            def call(method, params):
                nonlocal serial
                serial += 1
                connection.send(json.dumps(dict(id=serial, method=method, params=params)))
                while True:
                    reply = json.loads(connection.recv())
                    if reply.get("id") != serial:
                        continue
                    if "error" in reply:
                        raise RuntimeError(reply["error"])
                    return reply["result"]

            def evaluate(expression):
                result = call("Runtime.evaluate", dict(expression=expression, awaitPromise=True, returnByValue=True))
                if "exceptionDetails" in result:
                    raise RuntimeError(result["exceptionDetails"])
                return result.get("result", {}).get("value")

            def until(expression, message, attempts=600):
                for _ in range(attempts):
                    if evaluate(expression):
                        return
                    time.sleep(.25)
                state = evaluate("""({url:location.href, ready:document.readyState,
                  catalog:document.getElementById('asset-grid')?.textContent?.slice(0,250),
                  status:document.getElementById('status')?.textContent,
                  title:document.title})""")
                raise RuntimeError(f"{message}: {state}")

            until("Boolean(document.querySelector('.asset-card'))", "Catalog did not load", 80)
            connection.settimeout(180)
            path = "/" + quote(source.relative_to(ROOT).as_posix())
            evaluate("""(async () => {
              const json = await (await fetch(%s)).text();
              const input = document.getElementById('project-file'), transfer = new DataTransfer();
              transfer.items.add(new File([json], 'battlemap.json', {type:'application/json'}));
              input.files=transfer.files; input.dispatchEvent(new Event('change'));
            })()""" % json.dumps(path))
            until("""document.getElementById('status').textContent.includes('Progetto aperto')
              || document.getElementById('status').dataset.error === 'true'""", "Project did not load")
            status = evaluate("document.getElementById('status').textContent")
            if "Progetto aperto" not in status:
                raise RuntimeError(status)
            evaluate("""(() => {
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
              document.getElementById('export-png').click();
            })()""")
            until("Boolean(window.saved)", "PNG export did not finish")
            size = evaluate("window.saved")
            if not harness.EXPORT_PATH.is_file() or size != harness.EXPORT_PATH.stat().st_size:
                raise RuntimeError("Incomplete PNG export")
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
        destination.parent.mkdir(parents=True, exist_ok=True)
        with harness.EXPORT_PATH.open("rb") as src, destination.open("wb" if args.replace else "xb") as dst:
            shutil.copyfileobj(src, dst)
    print(destination)


if __name__ == "__main__":
    main()
