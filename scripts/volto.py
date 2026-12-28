#!/usr/bin/env python3
"""Volto: a live face for Claude Code. Python standard library only.

  volto.py show --session ID [--style matrix] [--face woman]   open the window, or restyle it
  volto.py stop                                                close the local server
  volto.py demo [--style matrix]                               scripted demo, no session needed
"""
import argparse, hmac, json, os, queue, re, secrets, shutil, subprocess, sys, threading, time, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlencode, urlsplit
from urllib.request import ProxyHandler, Request, build_opener

HOME = Path.home() / ".volto"
SERVER_FILE = HOME / "server"          # "<port> <token>", also read by hooks/hook.sh
CONFIG_FILE = HOME / "config.json"
WEB = Path(__file__).resolve().parent.parent / "web"
STYLES = ["matrix", "hologram", "wireframe", "marble", "eye", "wave", "cat"]
FACES = ["neutral", "man", "woman"]
HISTORY_BYTES = 512 * 1024
HISTORY_ITEMS = 40
IDLE_EXIT = 45                         # seconds without any window before the server quits
MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
        ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}


def valid_style(style):
    return style in STYLES or bool(re.fullmatch(r"portrait:[\w-]+", style or ""))


def load_config():
    try:
        cfg = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        cfg = {}
    if not isinstance(cfg, dict):
        cfg = {}
    return {"style": cfg.get("style") if valid_style(cfg.get("style")) else "matrix",
            "face": cfg.get("face") if cfg.get("face") in FACES else "neutral"}


def save_config(style, face):
    cfg = load_config()
    if valid_style(style):
        cfg["style"] = style
    if face in FACES:
        cfg["face"] = face
    HOME.mkdir(exist_ok=True)
    CONFIG_FILE.write_text(json.dumps(cfg), encoding="utf-8")
    return cfg


# ---------- transcript ----------
def find_transcript(session):
    if not re.fullmatch(r"[\w-]+", session or ""):
        return None
    root = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude") / "projects"
    return next(root.glob(f"*/{session}.jsonl"), None)


HIDDEN = re.compile(r"<(system-reminder|command-message|command-args|local-command-\w+|task-notification|ide_\w+|tools-used-before-summary)\b[^>]*>.*?</\1>", re.S)


def clean(text):
    if "<agent-message" in text or "[SYSTEM NOTIFICATION" in text:
        return ""
    return re.sub(r"</?(command-name|pasted_content)\b[^>]*>", "", HIDDEN.sub("", text)).strip()


def parse(line):
    """One transcript line to zero or more events. The format is undocumented, so be forgiving."""
    try:
        d = json.loads(line)
        if not isinstance(d, dict):
            return
        kind = d.get("type")
        if kind in ("ai-title", "custom-title"):
            title = d.get("customTitle") or d.get("aiTitle")
            if title:
                yield {"t": "title", "text": str(title), "custom": kind == "custom-title"}
            return
        if kind not in ("user", "assistant") or d.get("isMeta") or d.get("isSidechain") or d.get("isCompactSummary"):
            return
        content = d.get("message", {}).get("content")
        for b in [{"type": "text", "text": content}] if isinstance(content, str) else content or []:
            bt = b.get("type")
            if bt == "text":
                text = clean(b.get("text") or "") if kind == "user" else (b.get("text") or "").strip()
                if text.startswith("[Request interrupted"):
                    yield {"t": "interrupt"}
                elif text:
                    yield {"t": "user" if kind == "user" else "text", "text": text}
            elif bt == "thinking":
                yield {"t": "thinking"}
            elif bt == "tool_use":
                yield {"t": "tool", "name": str(b.get("name", "tool")).split("__")[-1]}
            elif bt == "tool_result":
                yield {"t": "toolbad" if b.get("is_error") else "toolok"}
    except (ValueError, AttributeError, TypeError):
        return


class Tail:
    """Follows a transcript, handing over only complete lines."""

    def __init__(self, session):
        self.session, self.path, self.pos, self.custom = session, None, 0, False

    def _events(self, data):
        for raw in data.split(b"\n"):
            for e in parse(raw.decode("utf-8", "replace")) if raw.strip() else ():
                if e["t"] == "title":            # a name given by the user wins over the generated one
                    if self.custom and not e["custom"]:
                        continue
                    self.custom = e.pop("custom")
                yield e

    def history(self):
        self.path = find_transcript(self.session)
        if not self.path:
            return []
        with open(self.path, "rb") as f:
            size = f.seek(0, 2)
            start = max(0, size - HISTORY_BYTES)
            f.seek(start)
            data = f.read()
        end = data.rfind(b"\n") + 1
        self.pos = start + end
        first = data.find(b"\n") + 1 if start else 0
        events = list(self._events(data[first:end]))
        titles = [e for e in events if e["t"] == "title"][-1:]
        shown = [dict(e, old=True) for e in events if e["t"] in ("user", "text", "tool", "toolbad")]
        return titles + shown[-HISTORY_ITEMS:]

    def poll(self):
        if not self.path:
            return self.history()
        try:
            size = self.path.stat().st_size
            if size < self.pos:
                self.pos = 0
            if size == self.pos:
                return []
            with open(self.path, "rb") as f:
                f.seek(self.pos)
                data = f.read()
        except OSError:
            return []
        end = data.rfind(b"\n") + 1
        self.pos += end
        return list(self._events(data[:end]))


def hook_event(d):
    """Hook payload to event: only what the transcript cannot tell, or tells late."""
    if d.get("agent_id"):
        return None
    ev = d.get("hook_event_name")
    if ev == "UserPromptSubmit":
        return {"t": "prompt"}
    if ev == "MessageDisplay":
        return {"t": "delta", "id": str(d.get("message_id")), "i": int(d.get("index") or 0), "text": d.get("delta") or ""}
    if ev == "PermissionRequest":
        return {"t": "asking"}
    if ev == "Notification" and d.get("notification_type") in ("permission_prompt", "elicitation_dialog", "agent_needs_input"):
        return {"t": "asking"}
    return {"Stop": {"t": "stop"}, "StopFailure": {"t": "toolbad"}, "SessionEnd": {"t": "end"}}.get(ev)


# ---------- server ----------
class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self):
        super().__init__(("127.0.0.1", 0), Handler)
        self.token, self.lock, self.clients, self.last_seen = secrets.token_urlsafe(24), threading.Lock(), {}, time.time()

    def send(self, event, session=None):
        with self.lock:
            targets = [c for c, s in self.clients.items() if session in (None, s)]
        for c in targets:
            c.put(event)

    def reaper(self):
        while True:
            time.sleep(3)
            with self.lock:
                if self.clients:
                    self.last_seen = time.time()
            if time.time() - self.last_seen > IDLE_EXIT:
                self.shutdown()
                return


class Handler(BaseHTTPRequestHandler):
    server_version, sys_version = "Volto", ""

    def log_message(self, *args):
        pass

    def reply(self, code, body=b"", mime="text/plain; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    def allowed(self, query):
        """Loopback host name (blocks DNS rebinding) and the secret token."""
        host_ok = self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"
        return host_ok and hmac.compare_digest(query.get("k", [""])[0].encode(), self.server.token.encode())

    def do_GET(self):
        url = urlsplit(self.path)
        query, path = parse_qs(url.query), url.path.lstrip("/") or "index.html"
        if path in ("index.html", "face.js", "app.js", "style.css"):
            return self.reply(200, (WEB / path).read_bytes(), MIME[Path(path).suffix])
        if not self.allowed(query):
            return self.reply(403)
        if path == "events":
            return self.stream(query.get("s", [""])[0])
        if path == "sessions":
            with self.server.lock:
                return self.reply(200, json.dumps(list(self.server.clients.values())).encode(), "application/json")
        m = re.fullmatch(r"portrait/([\w-]+)/([a-z]+)", path)
        if m:
            for ext in (".png", ".webp", ".jpg", ".jpeg"):
                f = HOME / "portraits" / m[1] / (m[2] + ext)
                if f.is_file():
                    return self.reply(200, f.read_bytes(), MIME[ext])
        self.reply(404)

    def do_POST(self):
        url = urlsplit(self.path)
        if not self.allowed(parse_qs(url.query)):
            return self.reply(403)
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
            if not isinstance(data, dict):
                raise ValueError
            if url.path == "/hook":
                event = hook_event(data)
                if event:
                    self.server.send(event, str(data.get("session_id")))
            elif url.path == "/style":
                self.server.send(dict(save_config(data.get("style"), data.get("face")), t="style"))
            elif url.path == "/stop":
                threading.Thread(target=self.server.shutdown, daemon=True).start()
            else:
                return self.reply(404)
        except (ValueError, TypeError):
            return self.reply(400)
        self.reply(204)

    def stream(self, session):
        inbox, tail = queue.Queue(), Tail(session)
        with self.server.lock:
            self.server.clients[inbox] = session
        try:
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            for e in tail.history():
                self.push(e)
            beat = time.time()
            while True:
                try:
                    batch = [inbox.get(timeout=0.15)]
                except queue.Empty:
                    batch = []
                batch = tail.poll() + batch
                for e in batch:
                    self.push(e)
                if time.time() - beat > 5:        # a failed write reveals a closed window
                    beat = time.time()
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
        except OSError:
            pass
        finally:
            with self.server.lock:
                self.server.clients.pop(inbox, None)

    def push(self, event):
        self.wfile.write(b"data: " + json.dumps(event).encode() + b"\n\n")
        self.wfile.flush()


def serve():
    HOME.mkdir(exist_ok=True)
    server = Server()
    fd = os.open(SERVER_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", newline="\n") as f:
        f.write(f"{server.server_port} {server.token}\n")
    threading.Thread(target=server.reaper, daemon=True).start()
    try:
        server.serve_forever(0.2)
    finally:
        try:                                     # leave the file alone if a newer server owns it
            if server.token in SERVER_FILE.read_text():
                SERVER_FILE.unlink()
        except OSError:
            pass


# ---------- client commands ----------
def spawn(args):
    flags = {"creationflags": 0x00000008 | 0x00000200} if os.name == "nt" else {"start_new_session": True}
    null = subprocess.DEVNULL
    return subprocess.Popen(args, stdin=null, stdout=null, stderr=null, close_fds=True, cwd=str(HOME), **flags)


def call(path, data=None):
    """Request to the running server: parsed reply, or None when it is not running."""
    try:
        port, token = SERVER_FILE.read_text().split()
        req = Request(f"http://127.0.0.1:{port}/{path}?k={token}", None if data is None else json.dumps(data).encode())
        with build_opener(ProxyHandler({})).open(req, timeout=3) as r:
            return json.loads(r.read() or b"{}")
    except (OSError, ValueError):
        return None


def open_window(url):
    names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser", "chrome", "msedge"]
    paths = [shutil.which(n) for n in names]
    for root in filter(None, map(os.environ.get, ("ProgramFiles", "ProgramFiles(x86)", "LocalAppData"))):
        paths += [rf"{root}\Google\Chrome\Application\chrome.exe", rf"{root}\Microsoft\Edge\Application\msedge.exe"]
    paths += [f"/Applications/{n}.app/Contents/MacOS/{n}" for n in ("Google Chrome", "Microsoft Edge", "Chromium", "Brave Browser")]
    exe = next((p for p in paths if p and os.path.isfile(p)), None)
    if not exe:
        webbrowser.open(url)
        return "default browser"
    spawn([exe, f"--app={url}", f"--user-data-dir={HOME / 'browser'}", "--window-size=1040,720", "--no-first-run", "--no-default-browser-check"])
    return Path(exe).stem


def main():
    ap = argparse.ArgumentParser(description="A live face for Claude Code")
    ap.add_argument("command", choices=["show", "stop", "demo", "serve"])
    ap.add_argument("--session", default="")
    ap.add_argument("--style", help=", ".join(STYLES) + ", portrait:<pack>")
    ap.add_argument("--face", choices=FACES)
    a = ap.parse_args()
    if a.style and not valid_style(a.style):
        sys.exit(f"Unknown style '{a.style}'. Available: {', '.join(STYLES)}, portrait:<pack>")
    if a.command == "serve":
        return serve()
    if a.command == "stop":
        print("Volto closed." if call("stop", {}) is not None else "Volto is not running.")
        return
    HOME.mkdir(exist_ok=True)
    cfg = save_config(a.style, a.face)
    if a.command == "demo":
        return print("Demo opened in", open_window((WEB / "index.html").as_uri() + "?" + urlencode(dict(cfg, demo=1))))
    if not find_transcript(a.session):
        print("Warning: no transcript found yet for this session; the window will wait for it.", file=sys.stderr)
    sessions = call("sessions")
    if sessions is None:
        SERVER_FILE.unlink(missing_ok=True)
        spawn([sys.executable, str(Path(__file__).resolve()), "serve"])
        for _ in range(60):
            time.sleep(0.1)
            sessions = call("sessions")
            if sessions is not None:
                break
        else:
            sys.exit("Volto could not start its local server.")
    if a.session in sessions:
        call("style", cfg)
        return print(f"Volto is now: {cfg['style']} ({cfg['face']})")
    port, token = SERVER_FILE.read_text().split()
    url = f"http://127.0.0.1:{port}/?" + urlencode(dict(cfg, s=a.session, k=token), quote_via=quote)
    print(f"Volto opened in {open_window(url)}: {cfg['style']} ({cfg['face']})")


if __name__ == "__main__":
    main()
