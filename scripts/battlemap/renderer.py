"""Render editable projects through a reusable headless Battlemap Editor session."""
from contextlib import ExitStack
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
from urllib.parse import quote

from . import verify_garisid_v5 as harness


class BattlemapRenderer:
    def __init__(self):
        self.resources = ExitStack()
        self.connection = None
        self.serial = 0

    def __enter__(self):
        try:
            (harness.ROOT / "tmp").mkdir(exist_ok=True)
            directory = self.resources.enter_context(tempfile.TemporaryDirectory(
                prefix="battlemap-render-", dir=harness.ROOT / "tmp"))
            self.directory = Path(directory)
            server = harness.ThreadingHTTPServer(("127.0.0.1", 0), harness.Handler)
            self.resources.callback(server.server_close)
            harness.threading.Thread(target=server.serve_forever, daemon=True).start()
            self.resources.callback(server.shutdown)
            url = f"http://127.0.0.1:{server.server_port}/battlemap-editor/index.html"
            self.connection = subprocess.Popen(
                ["node", str(Path(__file__).with_name("cdp.mjs")), str(harness.EDGE), url,
                 str(self.directory / "profile")],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")
            self.resources.callback(self.close_connection)
            try:
                self.until("Boolean(document.querySelector('.asset-card'))", "Catalog did not load", 80)
            except RuntimeError:
                navigation = self.call("Page.navigate", {"url": url})
                if navigation.get("errorText"):
                    raise RuntimeError(f"Editor navigation failed: {navigation['errorText']}")
                self.until("Boolean(document.querySelector('.asset-card'))", "Catalog did not load", 160)
            self.evaluate("""(() => {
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
            return self
        except BaseException:
            self.resources.close()
            raise

    @staticmethod
    def stop_process(process):
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(15)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()

    def __exit__(self, *exc):
        return self.resources.__exit__(*exc)

    def close_connection(self):
        self.connection.stdin.close()
        try:
            self.connection.wait(10)
        except subprocess.TimeoutExpired:
            self.stop_process(self.connection)
        self.connection.stdout.close()

    def call(self, method, params=None):
        self.serial += 1
        request = dict(id=self.serial, method=method, params=params or {})
        self.connection.stdin.write(json.dumps(request) + "\n")
        self.connection.stdin.flush()
        response = self.connection.stdout.readline()
        if not response:
            raise RuntimeError("DevTools client exited")
        reply = json.loads(response)
        if reply.get("id") != self.serial or "error" in reply:
            raise RuntimeError(reply)
        return reply["result"]

    def evaluate(self, expression):
        result = self.call("Runtime.evaluate", dict(expression=expression, awaitPromise=True, returnByValue=True))
        if "exceptionDetails" in result:
            raise RuntimeError(result["exceptionDetails"])
        return result.get("result", {}).get("value")

    def until(self, expression, message, attempts=600):
        for _ in range(attempts):
            if self.evaluate(expression):
                return
            time.sleep(.25)
        status = self.evaluate("""({url:location.href, title:document.title, ready:document.readyState,
          status:document.getElementById('status')?.textContent,
          catalog:document.getElementById('asset-grid')?.textContent?.slice(0, 250)})""")
        raise RuntimeError(f"{message}: {status}")

    @staticmethod
    def validate(source, destination, replace=False):
        source, destination = Path(source).resolve(), Path(destination).resolve()
        if not source.is_relative_to(harness.ROOT) or not destination.is_relative_to(harness.ROOT):
            raise ValueError("Project and output must be inside the repository")
        if not source.is_file() or source.suffix.lower() != ".json" or destination.suffix.lower() != ".png":
            raise ValueError("Expected an existing JSON project and a PNG destination")
        if destination.exists() and not replace:
            raise FileExistsError(destination)
        return source, destination

    def render(self, source, destination, replace=False):
        source, destination = self.validate(source, destination, replace)
        exported = self.directory / "export.png"
        if exported.exists():
            exported.unlink()
        harness.EXPORT_PATH = exported
        path = "/" + quote(source.relative_to(harness.ROOT).as_posix())
        self.evaluate("""(async () => {
          const status = document.getElementById('status');
          status.textContent = 'Caricamento'; status.dataset.error = 'false';
          const json = await (await fetch(%s)).text();
          const input = document.getElementById('project-file'), transfer = new DataTransfer();
          transfer.items.add(new File([json], 'battlemap.json', {type:'application/json'}));
          input.files = transfer.files; input.dispatchEvent(new Event('change'));
        })()""" % json.dumps(path))
        self.until("""document.getElementById('status').textContent.includes('Progetto aperto')
          || document.getElementById('status').dataset.error === 'true'""", "Project did not load")
        if self.evaluate("document.getElementById('status').dataset.error === 'true'"):
            raise RuntimeError(self.evaluate("document.getElementById('status').textContent"))
        self.evaluate("(() => {window.saved = null; document.getElementById('export-png').click();})()")
        self.until("Boolean(window.saved)", "PNG export did not finish")
        size = self.evaluate("window.saved")
        if not exported.is_file() or exported.stat().st_size != size:
            raise RuntimeError("Incomplete PNG export")
        destination.parent.mkdir(parents=True, exist_ok=True)
        if replace:
            with tempfile.NamedTemporaryFile(dir=destination.parent, suffix=".png", delete=False) as temporary:
                staged = Path(temporary.name)
            try:
                shutil.copyfile(exported, staged)
                staged.replace(destination)
            finally:
                staged.unlink(missing_ok=True)
        else:
            with exported.open("rb") as src, destination.open("xb") as dst:
                shutil.copyfileobj(src, dst)
