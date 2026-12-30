import json
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import websocket

ROOT = Path(__file__).resolve().parents[1]
NAME = "garisid-caverna-ghiacciata-sala-del-bivacco-v5"
EDGE = Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
EXPORT_PATH = None
sys_path = str(ROOT / "scripts")
import sys
sys.path.insert(0, sys_path)
from battlemap_catalog import build_catalog

CATALOG = json.dumps(build_catalog(), ensure_ascii=False).encode("utf-8")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *_):
        pass

    def do_GET(self):
        if self.path == "/api/battlemap-assets":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(CATALOG)
        else:
            try:
                super().do_GET()
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass

    def do_POST(self):
        if self.path != "/__save" or not 8 < int(self.headers.get("Content-Length", 0)) < 100_000_000:
            self.send_error(400)
            return
        data = self.rfile.read(int(self.headers["Content-Length"]))
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            self.send_error(400)
            return
        EXPORT_PATH.write_bytes(data)
        self.send_response(200)
        self.end_headers()


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def main():
    global EXPORT_PATH
    (ROOT / "tmp").mkdir(exist_ok=True)
    temp = Path(tempfile.mkdtemp(prefix="garisid-v5-edge-", dir=ROOT / "tmp")).resolve()
    EXPORT_PATH = ROOT / "output/battlemaps" / f"{NAME}.png" if "--write-map" in sys.argv else temp / "render.png"
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = free_port()
    url = f"http://127.0.0.1:{server.server_port}/battlemap-editor/index.html"
    process = subprocess.Popen([str(EDGE), "--headless=new", "--disable-gpu", "--no-first-run",
        "--no-default-browser-check", "--disable-background-networking", "--window-size=1600,1000",
        f"--remote-debugging-port={port}", f"--user-data-dir={temp}", url],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
    ws = None
    try:
        for _ in range(160):
            try:
                pages = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=1))
                page = next(p for p in pages if p.get("type") == "page" and "battlemap-editor" in p.get("url", ""))
                break
            except Exception:
                time.sleep(.25)
        else:
            raise RuntimeError("Edge did not start")
        ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=180, suppress_origin=True)
        seq = 0

        def call(method, params=None):
            nonlocal seq
            seq += 1
            ident = seq
            ws.send(json.dumps(dict(id=ident, method=method, params=params or {})))
            while True:
                data = json.loads(ws.recv())
                if data.get("id") == ident:
                    if "error" in data:
                        raise RuntimeError(data["error"])
                    return data.get("result")

        def evaluate(expression):
            result = call("Runtime.evaluate", dict(expression=expression, awaitPromise=True, returnByValue=True))
            if "exceptionDetails" in result:
                raise RuntimeError(result["exceptionDetails"])
            return result.get("result", {}).get("value")

        for _ in range(160):
            if evaluate("Boolean(document.querySelector('.asset-card'))"):
                break
            time.sleep(.25)
        else:
            raise RuntimeError("Catalog not loaded")
        print(evaluate("""(async () => {
          window.confirm = () => true;
          const json = await (await fetch('/output/battlemaps/' + %s + '.json')).text();
          const input = document.getElementById('project-file');
          const transfer = new DataTransfer();
          transfer.items.add(new File([json], %s + '.json', {type:'application/json'}));
          input.files = transfer.files; input.dispatchEvent(new Event('change'));
          for(let i=0;i<200;i++) {
            if(document.getElementById('status').textContent.includes('Progetto aperto')) return 'Progetto aperto';
            await new Promise(r=>setTimeout(r,100));
          }
          throw Error(document.getElementById('status').textContent);
        })()""" % (json.dumps(NAME), json.dumps(NAME))))
        print(evaluate("""(async () => {
          const p = await import('./project.js'), g = await import('./placement.js'),
            t = await import('./detail-brush.js'), w = await import('./walls.js'),
            e = await import('./export-presets.js');
          const source = await (await fetch('/output/battlemaps/' + %s + '.json')).text();
          const map = p.parseProject(source), objects = map.objects;
          const groups = w.wallGroups(map, objects);
          if(!groups.length || !map.terrainStrokes.length || !objects.some(g.freePose)) throw Error('Scene data');
          const pose = g.poseAt({x:0,y:0,width:1,height:1,turn:0,layer:'middle',asset:'a'}, {x:4.2,y:4.1}, 37);
          if(!g.hitPose(pose,{x:4.2,y:4.1}) || !g.fitsMap(map.bounds,pose)) throw Error('Pose');
          const track=t.trackStroke([], .5, 70, 42);
          t.traceTrack(track,map.bounds,{x:2,y:2}); t.traceTrack(track,map.bounds,{x:4,y:2});
          t.finishTrack(track,map.bounds);
          if(track.count<4 || track.details[0].step%%2===track.details[1].step%%2) throw Error('Tracks');
          if(e.exportScene(map,e.EXPORT_GRIDS.vtt).visibility.grid) throw Error('VTT');
          document.getElementById('export-preset').value='vtt';
          document.getElementById('export-preset').dispatchEvent(new Event('change'));
          if(document.getElementById('export-grid').checked) throw Error('Preset UI');
          document.getElementById('export-preset').value='preview';
          document.getElementById('export-preset').dispatchEvent(new Event('change'));
          return {walls:groups.length, free:objects.filter(g.freePose).length, steps:track.count};
        })()""" % json.dumps(NAME)))
        print(evaluate("""(() => {
          const original = HTMLAnchorElement.prototype.click;
          HTMLAnchorElement.prototype.click = function() {
            if(!this.download) return original.call(this);
            window.exportResult = (async () => {
              const blob = await (await fetch(this.href)).blob();
              const res = await fetch('/__save',{method:'POST',body:blob});
              if(!res.ok) throw Error('Save failed');
              return blob.size;
            })();
          };
          document.getElementById('export-png').click(); return 'Export avviato';
        })()"""))
        for _ in range(600):
            status = evaluate("document.getElementById('status').textContent")
            if "PNG scaricato" in status:
                print(status, evaluate("window.exportResult"))
                break
            if "fallita" in status:
                raise RuntimeError(status)
            time.sleep(.5)
        else:
            raise RuntimeError("Export timed out")
        evaluate("""(() => {
          document.getElementById('map-height').value=12;
          document.getElementById('map-width').value=12;
          document.getElementById('new-project').click();
          const search=document.getElementById('asset-search');
          search.value='Roccia viva'; search.dispatchEvent(new Event('input'));
        })()""")
        for _ in range(50):
            if evaluate("Boolean(document.querySelector('.asset-card'))"):
                break
            time.sleep(.1)
        evaluate("""(() => {
          document.querySelector('.asset-card').click();
          document.querySelector('.tool[data-tool="terrain"]').click();
        })()""")
        viewport = evaluate("""(() => {
          const r=document.getElementById('viewport').getBoundingClientRect();
          const s=Math.max(.8,Math.min(240,(r.width-64)/12,(r.height-64)/12));
          return {x:r.x+(r.width-12*s)/2,y:r.y+(r.height-12*s)/2,s};
        })()""")

        def drag(points):
            def at(point):
                return {"x": viewport["x"] + point[0] * viewport["s"],
                        "y": viewport["y"] + point[1] * viewport["s"]}
            call("Input.dispatchMouseEvent", dict(type="mouseMoved", **at(points[0])))
            call("Input.dispatchMouseEvent", dict(type="mousePressed", button="left", buttons=1, clickCount=1, **at(points[0])))
            for point in points[1:]:
                call("Input.dispatchMouseEvent", dict(type="mouseMoved", button="left", buttons=1, **at(point)))
                time.sleep(.06)
            call("Input.dispatchMouseEvent", dict(type="mouseReleased", button="left", buttons=0, clickCount=1, **at(points[-1])))
            time.sleep(.12)

        def tool(name):
            evaluate("document.querySelector('.tool[data-tool=\"%s\"]').click()" % name)

        drag([(2.2, 3.2), (3.4, 3.7), (5.0, 4.1)])
        tool("polygon")
        for point in [(2.5, 2.0), (3.5, 2.0), (3.1, 2.8)]:
            drag([point])
        evaluate("document.getElementById('polygon-finish').click()")
        tool("scatter")
        drag([(6.5, 3.5), (7.5, 4.5)])
        evaluate("document.getElementById('free-placement').checked=true;document.getElementById('free-placement').dispatchEvent(new Event('change'))")
        tool("place")
        drag([(4.1, 5.2), (4.3, 5.5)])
        evaluate("document.getElementById('wall-mode').checked=true;document.getElementById('wall-mode').dispatchEvent(new Event('change'))")
        drag([(7.5, 6.5)])
        drag([(8.5, 6.5)])
        tool("details")
        evaluate("document.getElementById('detail-kind').value='track'")
        drag([(2.2, 7.2), (4.1, 7.7), (5.6, 8.5)])
        evaluate("""(() => {
          const field=document.getElementById('depth-enabled');
          field.checked=true; field.dispatchEvent(new Event('change'));
          document.getElementById('undo').click(); document.getElementById('redo').click();
          HTMLAnchorElement.prototype.click=function() {
            if(this.download) window.savedJson=fetch(this.href).then(r=>r.json());
          };
          document.getElementById('save-project').click();
        })()""")
        result = evaluate("""(async () => {
          const p=await window.savedJson;
          return {terrain:p.terrainStrokes.length, polygons:p.terrainStrokes.filter(s=>s.shape==='polygon').length,
            walls:p.objects.filter(o=>o.wall).length,
            free:p.objects.filter(o=>o.offsetX!==undefined).length,
            steps:p.details.filter(d=>d.step!==undefined).length, depth:p.depth.enabled};
        })()""")
        print("Interazioni", result)
        if not (result["terrain"] and result["polygons"] and result["walls"] >= 2 and result["free"] and result["steps"] >= 4 and result["depth"]):
            raise RuntimeError("Interactive checks failed")
    finally:
        if ws:
            ws.close()
        process.terminate()
        try:
            process.wait(15)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        server.shutdown()
        server.server_close()
        if temp.parent == (ROOT / "tmp").resolve():
            shutil.rmtree(temp, ignore_errors=True)


if __name__ == "__main__":
    main()
