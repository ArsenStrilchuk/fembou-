#!/usr/bin/env python3
"""UwU Engine v16.0 :3 — Cross-platform Desktop App (Arch Linux & Windows) + Live AI Bridge + Multiplayer + File Watcher."""

import argparse
import importlib
import json
import mimetypes
import os
import queue
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse


def get_base_dir() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)
    return Path(__file__).resolve().parent.parent.parent


def get_games_dir(base_dir: Path) -> Path:
    env_dir = os.environ.get("UWU_GAMES_DIR")
    if env_dir:
        p = Path(env_dir)
        p.mkdir(parents=True, exist_ok=True)
        return p
    local_games = base_dir / "games"
    if os.access(base_dir, os.W_OK):
        local_games.mkdir(parents=True, exist_ok=True)
        return local_games
    user_games = Path.home() / ".local" / "share" / "uwu-engine" / "games"
    user_games.mkdir(parents=True, exist_ok=True)
    if local_games.exists():
        import shutil
        for item in local_games.iterdir():
            dst = user_games / item.name
            if item.is_dir() and not dst.exists():
                shutil.copytree(item, dst)
    return user_games


class EventHub:
    def __init__(self):
        self._lock = threading.Lock()
        self._clients: list[queue.Queue] = []

    def subscribe(self) -> queue.Queue:
        q: queue.Queue = queue.Queue()
        with self._lock:
            self._clients.append(q)
        return q

    def unsubscribe(self, q: queue.Queue):
        with self._lock:
            if q in self._clients:
                self._clients.remove(q)

    def broadcast(self, payload: dict):
        data = f"data: {json.dumps(payload, ensure_ascii=False)}\n\n".encode("utf-8")
        with self._lock:
            for q in list(self._clients):
                q.put(data)


class MultiplayerHub:
    """In-memory LAN / Localhost multiplayer room state + event relay."""

    def __init__(self):
        self._lock = threading.Lock()
        self._rooms: dict[str, dict[str, dict]] = {}
        self._subs: dict[str, list[queue.Queue]] = {}

    def subscribe(self, room: str) -> queue.Queue:
        q: queue.Queue = queue.Queue()
        with self._lock:
            self._subs.setdefault(room, []).append(q)
        return q

    def unsubscribe(self, room: str, q: queue.Queue):
        with self._lock:
            subs = self._subs.get(room)
            if subs and q in subs:
                subs.remove(q)

    def update_player(self, room: str, player_id: str, payload: dict):
        now = time.time()
        with self._lock:
            r = self._rooms.setdefault(room, {})
            # Prune stale players (>8s)
            stale = [pid for pid, p in r.items() if now - p.get("_ts", 0) > 8.0]
            for pid in stale:
                del r[pid]
            if payload.get("type") == "leave":
                r.pop(player_id, None)
            elif payload.get("type") in ("state", "join"):
                entry = dict(payload)
                entry["id"] = player_id
                entry["_ts"] = now
                r[player_id] = entry
            snapshot = list(r.values())

        msg = {"type": payload.get("type", "state"), "from": player_id, "data": payload, "players": snapshot}
        raw = f"data: {json.dumps(msg, ensure_ascii=False)}\n\n".encode("utf-8")
        with self._lock:
            for q in list(self._subs.get(room, [])):
                q.put(raw)

    def get_players(self, room: str) -> list[dict]:
        now = time.time()
        with self._lock:
            r = self._rooms.get(room, {})
            return [p for p in r.values() if now - p.get("_ts", 0) <= 8.0]


def start_script_watcher(base_dir: Path, games_dir: Path, hub: EventHub, state: dict):
    """Watch root folder (*.uwuscript) and active games/<proj>/*.uwuscript for live hot-reload."""
    mtimes: dict[str, float] = {}

    def scan_files(initial: bool = False):
        watch_dirs = [base_dir, Path.cwd()]
        active_dir = games_dir / state["active"]
        if active_dir.is_dir():
            watch_dirs.append(active_dir)

        seen = set()
        for d in watch_dirs:
            if not d.is_dir():
                continue
            for f in d.glob("*.uwuscript"):
                try:
                    key = str(f.resolve())
                    if key in seen:
                        continue
                    seen.add(key)
                    mt = f.stat().st_mtime
                    prev = mtimes.get(key)
                    mtimes[key] = mt
                    if not initial and prev is not None and mt > prev:
                        code = f.read_text("utf-8")
                        print(f"[Hot-Reload] {f.name} updated -> running in engine")
                        hub.broadcast({"type": "eval", "code": code, "filename": f.name, "path": key})
                    elif not initial and prev is None:
                        code = f.read_text("utf-8")
                        print(f"[Hot-Reload] New script {f.name} detected -> running in engine")
                        hub.broadcast({"type": "eval", "code": code, "filename": f.name, "path": key})
                except Exception:
                    pass

    scan_files(initial=True)

    def loop():
        while True:
            time.sleep(0.45)
            scan_files(initial=False)

    t = threading.Thread(target=loop, daemon=True)
    t.start()


def make_handler(web_dir: Path, games_dir: Path, base_dir: Path, hub: EventHub, mp_hub: MultiplayerHub, state: dict):
    class UwUHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format, *args):
            pass

        def _send_json(self, code: int, obj: dict):
            raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(raw)

        def _read_json(self) -> dict:
            length = int(self.headers.get("Content-Length", "0") or 0)
            raw = self.rfile.read(length) if length > 0 else b"{}"
            return json.loads(raw.decode("utf-8"))

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()

        def do_DELETE(self):
            path = urlparse(self.path).path
            if path.startswith("/api/project/"):
                import shutil
                name = Path(unquote(path[len("/api/project/"):]).strip("/")).name
                pdir = games_dir / name
                if not name or not pdir.is_dir():
                    return self._send_json(404, {"error": f"Project '{name}' not found"})
                shutil.rmtree(pdir)
                projects = sorted([d.name for d in games_dir.iterdir() if d.is_dir()]) if games_dir.exists() else []
                state["active"] = projects[0] if projects else "uwu_city"
                return self._send_json(200, {"ok": True, "deleted": name, "active": state["active"], "projects": projects})
            return self._send_json(404, {"error": "Unknown endpoint"})

        def do_GET(self):
            parsed = urlparse(self.path)
            path = parsed.path

            if path == "/api/health":
                return self._send_json(200, {"ok": True, "engine": "UwU Engine v16.0", "active_project": state["active"]})

            if path == "/api/spec":
                guide = base_dir / "AI_GUIDE.md"
                text = guide.read_text("utf-8") if guide.exists() else "UwU Engine v16.0 AI SDK"
                raw = text.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/markdown; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
                return

            if path == "/api/workspace-scripts":
                scripts = {}
                for d in (base_dir, Path.cwd()):
                    if d.is_dir():
                        for f in sorted(d.glob("*.uwuscript")):
                            scripts[f.name] = f.read_text("utf-8")
                return self._send_json(200, {"scripts": scripts, "dir": str(Path.cwd())})

            if path == "/api/projects":
                projects = sorted([d.name for d in games_dir.iterdir() if d.is_dir()]) if games_dir.exists() else []
                return self._send_json(200, {"projects": projects, "active": state["active"]})

            if path.startswith("/api/project/"):
                name = unquote(path[len("/api/project/"):]).strip("/")
                pdir = games_dir / name
                if not pdir.is_dir():
                    return self._send_json(404, {"error": f"Project '{name}' not found"})
                state["active"] = name
                scene_file = pdir / "scene.uwuscene"
                scene = json.loads(scene_file.read_text("utf-8")) if scene_file.exists() else []
                files = {}
                for f in sorted(pdir.iterdir()):
                    if f.is_file() and f.suffix in (".uwuscript", ".js", ".json") and f.name != "scene.uwuscene":
                        files[f.name] = f.read_text("utf-8")
                return self._send_json(200, {"name": name, "scene": scene, "files": files})

            if path.startswith("/api/net/events/"):
                room = unquote(path[len("/api/net/events/"):]).strip("/") or "uwu_city"
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "keep-alive")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                q = mp_hub.subscribe(room)
                try:
                    init_pkt = {"type": "snapshot", "players": mp_hub.get_players(room)}
                    self.wfile.write(f"data: {json.dumps(init_pkt, ensure_ascii=False)}\n\n".encode("utf-8"))
                    self.wfile.flush()
                    while True:
                        try:
                            chunk = q.get(timeout=12)
                            self.wfile.write(chunk)
                            self.wfile.flush()
                        except queue.Empty:
                            self.wfile.write(b": keepalive\n\n")
                            self.wfile.flush()
                except Exception:
                    pass
                finally:
                    mp_hub.unsubscribe(room, q)
                return

            if path == "/api/events":
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "keep-alive")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                q = hub.subscribe()
                try:
                    self.wfile.write(b": connected\n\n")
                    self.wfile.flush()
                    while True:
                        try:
                            chunk = q.get(timeout=15)
                            self.wfile.write(chunk)
                            self.wfile.flush()
                        except queue.Empty:
                            self.wfile.write(b": keepalive\n\n")
                            self.wfile.flush()
                except Exception:
                    pass
                finally:
                    hub.unsubscribe(q)
                return

            rel = "index.html" if path in ("/", "") else path.lstrip("/")
            target = (web_dir / rel).resolve()
            if not str(target).startswith(str(web_dir.resolve())) or not target.is_file():
                self.send_response(404)
                self.send_header("Content-Length", "9")
                self.end_headers()
                self.wfile.write(b"Not Found")
                return
            mime, _ = mimetypes.guess_type(str(target))
            raw = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", (mime or "application/octet-stream") + "; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_POST(self):
            parsed = urlparse(self.path)
            path = parsed.path
            try:
                body = self._read_json()
            except Exception as exc:
                return self._send_json(400, {"error": f"Invalid JSON: {exc}"})

            if path == "/api/net/send":
                room = str(body.get("room") or "uwu_city")
                player_id = str(body.get("id") or "anon")
                mp_hub.update_player(room, player_id, body)
                return self._send_json(200, {"ok": True})

            if path == "/api/workspace-script":
                fname = Path(str(body.get("filename") or "script.uwuscript")).name
                if not fname.endswith(".uwuscript"):
                    fname += ".uwuscript"
                target = Path.cwd() / fname
                target.write_text(str(body.get("code") or ""), "utf-8")
                return self._send_json(200, {"ok": True, "path": str(target)})

            if path == "/api/eval":
                code = body.get("code", "")
                filename = body.get("filename", "ai_live.uwuscript")
                hub.broadcast({"type": "eval", "code": code, "filename": filename})
                return self._send_json(200, {"ok": True, "dispatched": "eval"})

            if path == "/api/scene":
                scene = body.get("scene")
                if not isinstance(scene, list):
                    return self._send_json(400, {"error": "'scene' must be a list"})
                hub.broadcast({"type": "scene", "scene": scene})
                return self._send_json(200, {"ok": True, "dispatched": "scene"})

            if path == "/api/project/load":
                name = body.get("name", "")
                if not (games_dir / name).is_dir():
                    return self._send_json(404, {"error": f"Project '{name}' not found"})
                state["active"] = name
                hub.broadcast({"type": "project", "name": name})
                return self._send_json(200, {"ok": True, "active": name})

            if path.startswith("/api/project/"):
                name = unquote(path[len("/api/project/"):]).strip("/")
                if not name:
                    return self._send_json(400, {"error": "Missing project name"})
                pdir = games_dir / name
                pdir.mkdir(parents=True, exist_ok=True)
                if "scene" in body:
                    (pdir / "scene.uwuscene").write_text(json.dumps(body["scene"], indent=2, ensure_ascii=False), "utf-8")
                if "files" in body and isinstance(body["files"], dict):
                    for fname, content in body["files"].items():
                        safe = Path(fname).name
                        (pdir / safe).write_text(str(content), "utf-8")
                state["active"] = name
                if body.get("reload"):
                    hub.broadcast({"type": "project", "name": name})
                return self._send_json(200, {"ok": True, "saved": name})

            return self._send_json(404, {"error": "Unknown endpoint"})

    return UwUHandler


def start_server(host: str, port: int, base_dir: Path, games_dir: Path):
    web_dir = base_dir / "src" / "web"
    hub = EventHub()
    mp_hub = MultiplayerHub()
    projects = sorted([d.name for d in games_dir.iterdir() if d.is_dir()]) if games_dir.exists() else []
    state = {"active": "uwu_city" if "uwu_city" in projects else (projects[0] if projects else "uwu_city")}
    start_script_watcher(base_dir, games_dir, hub, state)
    handler = make_handler(web_dir, games_dir, base_dir, hub, mp_hub, state)
    server = ThreadingHTTPServer((host, port), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


def _configure_qt_env(software: bool = False):
    if os.name == "posix":
        if os.environ.get("WAYLAND_DISPLAY") and os.environ.get("DISPLAY") and "QT_QPA_PLATFORM" not in os.environ:
            os.environ["QT_QPA_PLATFORM"] = "xcb"
        flags = os.environ.get("QTWEBENGINE_CHROMIUM_FLAGS", "")
        if not flags:
            base_flags = "--no-sandbox --disable-gpu-sandbox --disable-gpu-compositing --disable-features=Vulkan --ignore-gpu-blocklist"
            if software:
                base_flags += " --use-gl=angle --use-angle=swiftshader --enable-webgl"
            os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = base_flags
        os.environ.setdefault("QTWEBENGINE_DISABLE_SANDBOX", "1")


def _maybe_reexec_system_python():
    if os.name != "posix" or getattr(sys, "frozen", False):
        return
    try:
        import PySide6.QtWebEngineWidgets  # noqa: F401
        return
    except ImportError:
        pass
    sys_py = Path("/usr/bin/python3")
    if sys_py.exists() and Path(sys.executable).resolve() != sys_py.resolve():
        import subprocess
        chk = subprocess.run([str(sys_py), "-c", "import PySide6.QtWebEngineWidgets"], capture_output=True)
        if chk.returncode == 0:
            os.execv(str(sys_py), [str(sys_py), *sys.argv])


def _launch_gtk_gui(port: int) -> int | None:
    os.environ.setdefault("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
    try:
        gi = importlib.import_module("gi")
        gi.require_version("Gtk", "3.0")
        gi.require_version("WebKit2", "4.1")
        Gtk = importlib.import_module("gi.repository.Gtk")
        WebKit2 = importlib.import_module("gi.repository.WebKit2")
    except Exception:
        return None

    win = Gtk.Window(title="UwU Engine v16.0 :3 — Pro Studio Edition")
    win.set_default_size(1380, 860)
    win.connect("destroy", Gtk.main_quit)
    web = WebKit2.WebView()
    settings = web.get_settings()
    settings.set_enable_webgl(True)
    web.load_uri(f"http://127.0.0.1:{port}/")
    win.add(web)
    win.show_all()
    Gtk.main()
    return 0


def _launch_browser_gui(port: int) -> int:
    import webbrowser
    url = f"http://127.0.0.1:{port}/"
    print("Opening UwU Engine in default browser:", url)
    webbrowser.open(url)
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        pass
    return 0


def _launch_qt_gui(port: int, base_dir: Path) -> int:
    _configure_qt_env()
    from PySide6.QtCore import Qt, QUrl
    from PySide6.QtGui import QIcon, QKeySequence, QShortcut
    from PySide6.QtWebEngineCore import QWebEnginePage, QWebEngineSettings
    from PySide6.QtWebEngineWidgets import QWebEngineView
    from PySide6.QtWidgets import QApplication, QMainWindow

    class UwUPage(QWebEnginePage):
        def __init__(self, parent=None):
            super().__init__(parent)
            if hasattr(self, "permissionRequested"):
                self.permissionRequested.connect(self._on_new_permission)
            else:
                self.featurePermissionRequested.connect(self._on_legacy_permission)

        def _on_new_permission(self, permission):
            try:
                from PySide6.QtWebEngineCore import QWebEnginePermission
                pt = permission.permissionType()
                if pt in (
                    QWebEnginePermission.PermissionType.MouseLock,
                    QWebEnginePermission.PermissionType.DesktopAudioVideoCapture,
                ):
                    permission.grant()
                else:
                    permission.deny()
            except Exception:
                pass

        def _on_legacy_permission(self, origin, feature):
            if feature in (
                QWebEnginePage.Feature.MouseLock,
                QWebEnginePage.Feature.DesktopAudioVideoCapture,
            ):
                self.setFeaturePermission(origin, feature, QWebEnginePage.PermissionPolicy.PermissionGrantedByUser)
            else:
                self.setFeaturePermission(origin, feature, QWebEnginePage.PermissionPolicy.PermissionDeniedByUser)

    app = QApplication(sys.argv)
    app.setApplicationName("UwU Engine v16.0")
    app.setOrganizationName("UwUStudio")

    icon_path = base_dir / "assets" / "uwu-icon.svg"
    if icon_path.exists():
        app.setWindowIcon(QIcon(str(icon_path)))

    win = QMainWindow()
    win.setWindowTitle("UwU Engine v16.0 :3 — Pro Studio Edition")
    win.resize(1380, 860)

    view = QWebEngineView(win)
    page = UwUPage(view)
    settings = page.settings()
    settings.setAttribute(QWebEngineSettings.WebAttribute.WebGLEnabled, True)
    settings.setAttribute(QWebEngineSettings.WebAttribute.Accelerated2dCanvasEnabled, True)
    settings.setAttribute(QWebEngineSettings.WebAttribute.LocalStorageEnabled, True)
    settings.setAttribute(QWebEngineSettings.WebAttribute.JavascriptCanAccessClipboard, True)

    view.setPage(page)
    view.load(QUrl(f"http://127.0.0.1:{port}/"))
    win.setCentralWidget(view)

    def toggle_fullscreen():
        if win.isFullScreen():
            win.showNormal()
        else:
            win.showFullScreen()

    shortcut = QShortcut(QKeySequence(Qt.Key.Key_F11), win)
    shortcut.activated.connect(toggle_fullscreen)
    win.show()
    return app.exec()


def launch_gui(port: int, base_dir: Path, backend: str = "auto") -> int:
    if backend == "browser":
        return _launch_browser_gui(port)
    if backend == "gtk":
        code = _launch_gtk_gui(port)
        return code if code is not None else _launch_browser_gui(port)
    if backend == "qt":
        return _launch_qt_gui(port, base_dir)

    if os.name == "posix" and not getattr(sys, "frozen", False):
        try:
            import PySide6.QtWebEngineWidgets  # noqa: F401
            import subprocess
            proc = subprocess.run([sys.executable, str(Path(__file__).resolve()), "--gui-only", "--backend", "qt", "--port", str(port)])
            if proc.returncode == 0:
                return 0
            print(f"QtWebEngine exited with code {proc.returncode}, falling back to GTK WebKit2...")
        except ImportError:
            pass
        gtk_code = _launch_gtk_gui(port)
        if gtk_code is not None:
            return gtk_code
        return _launch_browser_gui(port)

    try:
        return _launch_qt_gui(port, base_dir)
    except ImportError:
        gtk_code = _launch_gtk_gui(port)
        return gtk_code if gtk_code is not None else _launch_browser_gui(port)


def main():
    parser = argparse.ArgumentParser(description="UwU Engine v16.0 Desktop, Multiplayer & AI Bridge")
    parser.add_argument("--host", default="0.0.0.0", help="Bind host (default: 0.0.0.0 for LAN multiplayer)")
    parser.add_argument("--port", type=int, default=17707, help="Local bridge HTTP port (default: 17707)")
    parser.add_argument("--headless", action="store_true", help="Run HTTP/AI/Multiplayer server without GUI")
    parser.add_argument("--backend", choices=["auto", "qt", "gtk", "browser"], default="auto", help="GUI backend")
    parser.add_argument("--gui-only", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()

    if not args.headless and args.backend in ("auto", "qt"):
        _maybe_reexec_system_python()

    base_dir = get_base_dir()
    if args.gui_only:
        return launch_gui(args.port, base_dir, args.backend)

    games_dir = get_games_dir(base_dir)
    server = start_server(args.host, args.port, base_dir, games_dir)
    print(f"UwU Engine Bridge listening on http://{args.host}:{args.port} (games: {games_dir})")

    if args.headless:
        try:
            threading.Event().wait()
        except KeyboardInterrupt:
            server.shutdown()
        return 0

    code = launch_gui(args.port, base_dir, args.backend)
    server.shutdown()
    return code


if __name__ == "__main__":
    sys.exit(main())
