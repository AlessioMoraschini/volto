#!/usr/bin/env python3
"""Volto: a live face for Claude Code. Python standard library only.

  volto.py show --session ID [--style matrix] [--face woman]   open the window, or restyle it
  volto.py app [--cwd DIR] [--resume ID | --continue]          the face plus Claude Code in a built-in terminal
  volto.py connect --session ID                                point the window already open at this conversation
  volto.py stop                                                close the local server
  volto.py demo [--style matrix]                               scripted demo, no session needed
"""
import argparse, base64, hmac, json, os, queue, re, secrets, shutil, subprocess, sys, threading, time, uuid, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs, quote, urlencode, urlsplit
from urllib.request import ProxyHandler, Request, build_opener

import shortcut

HOME = Path.home() / ".volto"
SERVER_FILE = HOME / "server"          # "<port> <token>", also read by hooks/hook.sh
CONFIG_FILE = HOME / "config.json"
if sys.version_info < (3, 8):             # Path.unlink(missing_ok=True)
    sys.exit("Volto needs Python 3.8 or newer, this is " + sys.version.split()[0])

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
STYLES = ["real", "feo", "nano", "cat", "matrix", "hologram", "wireframe", "marble", "eye", "wave"]
FACES = ["neutral", "man", "woman"]
HISTORY_BYTES = 6 * 1024 * 1024      # pasted images make transcripts heavy
IDLE_EXIT = 45                         # seconds without any window before the server quits
BYE = 3                                # seconds a terminal outlives its closed window: just enough for a reload
LOST = 20                              # the same when the window vanished without saying so
QUALITIES = ("auto", "minimum", "medium", "high", "ultra")
EMOTIONS = ("sober", "natural", "expressive", "theatrical")
PAGES = ("index.html", "style.css", "app.js", "mood.js", "face.js", "models.js", "real.js", "head-data.js", "term.js",
         "vendor/xterm.js", "vendor/xterm.css", "vendor/addon-fit.js", "vendor/addon-unicode11.js")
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
            "face": cfg.get("face") if cfg.get("face") in FACES else "neutral",
            "quality": cfg.get("quality") if cfg.get("quality") in QUALITIES else "auto",
            "emotion": cfg.get("emotion") if cfg.get("emotion") in EMOTIONS else "expressive"}


def save_config(style, face, quality=None, emotion=None):
    cfg = load_config()
    if valid_style(style):
        cfg["style"] = style
    if face in FACES:
        cfg["face"] = face
    if quality in QUALITIES:
        cfg["quality"] = quality
    if emotion in EMOTIONS:
        cfg["emotion"] = emotion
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


RUNNER = r"(?:^|[;&|(\n])\s*(?:\w+=\S+\s+)*(?:(?:npx|bunx?|pnpm|yarn|npm|uv run|poetry run|sudo|timeout \S+|(?:\S*/)?python[\d.]*(?: -m)?|py(?: -\S+)*)\s+)*"
TEST = re.compile(RUNNER + r"(?:(?:(?<=npm\s)|(?<=yarn\s)|(?<=bun\s))(?:run\s+)?test(?=[\s:;&|]|$)|(?<=npm\s)t(?=\s|$)|(?<=\s)\S*(?:\btests?/|\btest_|_test\b)[\w./-]*\.py\b|(?:\S*/)?(?:pytest|unittest|tox|jest|vitest|mocha|karma|rspec|phpunit|ctest)\b|playwright test|cypress run|(?:ng|go|cargo|dotnet|deno|flutter|mix|swift|make|rake|node --)\s*test\b|(?:\S*/)?(?:mvnw?|gradlew?)(?:\.cmd|\.bat)?\s[^;&|\n]*\b(?:test|verify|check|install|package)\b)", re.I)
BUILD = re.compile(RUNNER + r"(?:(?:(?<=npm\s)|(?<=yarn\s)|(?<=bun\s))(?:run\s+)?(?:build|lint)\b|tsc\b|javac\b|eslint\b|(?:ng|go|cargo|dotnet|make|docker)\s+(?:build|vet|clippy|all)\b|make\s*(?:$|[;&|\n])|(?:\S*/)?(?:mvnw?|gradlew?)(?:\.cmd|\.bat)?\s[^;&|\n]*\b(?:compile|build|assemble|package|install|verify)\b)", re.I)
PROSE = (".md", ".txt", ".rst", ".adoc", ".log", ".csv")       # nothing to test after changing these
CODE = r"\.(?!(?:md|txt|rst|adoc|log|csv|png|jpe?g|gif|svg|pdf|zip)\b)\w{1,5}\b"
WRITES = re.compile(r"\bsed\s+(?:-\w+\s+)*-i|(?:\btee\s+(?:-a\s+)?|>>?\s*)[\"']?(?!\S*(?:te?mp|scratchpad|/dev/))[\w./\\:$~-]+" + CODE
                    + r"|open\([^)\n]*,\s*['\"][wa]|write_text\(|\b(?:Set|Add)-Content\b|\bOut-File\b|(?<![\w-])--(?:fix|write)\b"
                    + r"|\bgit\s+(?:-C\s+\S+\s+)?(?:apply|am|checkout|switch|restore|pull|merge|rebase|reset|revert|cherry-pick|stash)\b"
                    + r"|(?:^|[;&|\n])\s*(?:mv|cp|rm)\s(?![^;&|\n]*(?:te?mp|scratchpad))[^;&|\n]*" + CODE, re.I | re.M)
SCRATCH = re.compile(r"[/\\](?:te?mp|scratchpad)[/\\]", re.I)
LOOKERS = ("Explore", "Plan", "claude-code-guide", "web-fetch")      # subagents that cannot change files
BROKEN = re.compile(r"BUILD FAIL(?:URE|ED)|^\W*Test (?:Suites|Files)\W+\d+ failed|npm (?:ERR!|error) |error TS\d+:|COMPILATION ERROR|^ERROR in |^error(?:\[E\d+\])?: ", re.M)      # a pipe can hide the exit code, not these
LATER = re.compile(r"^Command (?:running in background|did not complete within)", re.M)
REFUSED = re.compile(r"user doesn't want|^\W*permission (?:to use|for this)|^\W*claude requested permissions", re.I)


CD = re.compile(r"(?:^|[;&|\n])\s*cd\s+(\"[^\"]+\"|'[^']+'|[^\s;&]+)")
REST = re.compile(r"""(?:"[^"]*"|'[^']*'|(?!\s\d?>)[^;&|\n"'])*""")


def identity(cwd, code, pattern):
    """The test or build inside a command line, and its folder: `sed ...; npm test | tail` is the same run as `npm test`."""
    found = list(pattern.finditer(code))
    before, after = code[:found[0].start()], code[found[0].end():]
    if re.search(r"[(`]|\b(?:pushd|popd|export|set)\b|\$env:", before) or CD.search(after):      # not sure it is the same: keep it all
        return re.sub(r"\s+", " ", code).strip()[:300], folder(cwd, before)
    runs = [re.sub(r"\s+", " ", (m.group() + REST.match(code, m.end()).group()).strip("; &|\n\t")) for m in found]
    return " && ".join(runs)[:300], folder(cwd, before)


def folder(cwd, code):
    """Where a command runs, spelled one way: C:\\x, /c/x and `cd` count as the same place."""
    path = cwd or ""
    for step in CD.findall(code):
        step = step.strip("\"'")
        path = step if re.match(r"/|~|\$|[A-Za-z]:", step) else path + "/" + step
    path = re.sub(r"^/([A-Za-z])/", r"\1:/", path.replace("\\", "/"))
    return os.path.normpath(path).replace("\\", "/").rstrip("/").lower()


def inside(cwd, path):
    """The project itself may live in a temporary folder: its files still count."""
    home, at = folder(cwd, ""), folder(cwd, "cd '" + path + "'")
    return bool(cwd) and at.startswith(home + "/") and not SCRATCH.search(at[len(home):])


def tool_facts(b, cwd=""):
    """What a tool call is, so the face can tell a test from any other command."""
    name, args = str(b.get("name", "tool")), b.get("input") if isinstance(b.get("input"), dict) else {}
    e = {"t": "tool", "name": name.split("__")[-1], "id": str(b.get("id")), "kind": ""}
    cmd = args.get("command")
    if name in ("Bash", "PowerShell") and isinstance(cmd, str):
        code = re.sub(r"<<-?\s*['\"]?(\w+)['\"]?.*?^\1$", "", cmd, flags=re.S | re.M)       # a heredoc is data, not a command
        test = TEST.search(code)
        e["kind"] = "test" if test and not re.search(r"-DskipTests|-Dmaven\.test\.skip|-x test\b", code) else "build" if BUILD.search(code) else ""
        if e["kind"]:
            e["cmd"], e["dir"] = identity(cwd, code, TEST if e["kind"] == "test" else BUILD)
        writes = [m.start() for m in WRITES.finditer(cmd)]
        if writes:
            e["file"] = "command:" + e["id"]
            e["late"] = bool(test) and writes[-1] > cmd.find(test.group().strip())      # changed again after its own tests
    elif re.match(r"(?:Edit|Write|MultiEdit|NotebookEdit)$", name):
        path = str(args.get("file_path") or args.get("notebook_path") or "")
        if path and not path.lower().endswith(PROSE) and (inside(cwd, path) or not SCRATCH.search(path)):
            e["file"] = path
    elif name in ("Agent", "Task") and args.get("subagent_type") not in LOOKERS:
        e["agent"] = True
    return e


def counts(text):
    """(failed, passed) from the summary of the usual test runners; zeros when there is none."""
    def total(pattern):
        return sum(int(n) for n in re.findall(pattern, text, re.I | re.M))
    m = re.findall(r"^.*Tests run: (\d+), Failures: (\d+), Errors: (\d+)(?:, Skipped: (\d+))?(?!.*Time elapsed)", text, re.M)      # Maven: the last line is the total
    if m:
        ran, *lost = (int(n or 0) for n in m[-1])
        return sum(lost[:2]), max(0, ran - sum(lost))
    m = re.findall(r"^Ran (\d+) tests?", text, re.M)                                                    # unittest
    if m:
        lost = total(r"^FAILED \(.*?failures=(\d+)") + total(r"^FAILED \(.*?errors=(\d+)")
        return lost, max(0, sum(map(int, m)) - lost)
    m = re.findall(r"Failed:\s+(\d+), Passed:\s+(\d+)", text)                                          # dotnet
    if m:
        return sum(int(a) for a, _ in m), sum(int(b) for _, b in m)
    m = re.findall(r"Executed (\d+) of \d+(?: \((\d+) FAILED\))?", text)                               # karma: progress lines, keep the last
    if m:
        lost = int(m[-1][1] or 0)
        return lost, int(m[-1][0]) - lost
    if re.search(r"^(?:ok|FAIL|---) ?.*\t|^--- (?:FAIL|PASS)", text, re.M):                              # go: packages, or tests with -v
        lost, good = len(re.findall(r"^\s*--- FAIL", text, re.M)), len(re.findall(r"^\s*--- PASS", text, re.M))
        return lost or len(re.findall(r"^FAIL\t", text, re.M)), good or len(re.findall(r"^ok\s", text, re.M))
    m = [total(rf"^\W*{w} (\d+)$") for w in ("fail", "pass")]                                           # node --test
    if any(m):
        return tuple(m)
    text = "\n".join(l for l in text.splitlines() if not re.match(r"\W*Test (?:Suites|Files)", l))       # pytest, jest, vitest, mocha, cargo
    return total(r"\b(\d+) (?:failed|failing|errors?\b(?= in |,))"), total(r"\b(\d+) (?:passed|passing)\b")


def result_facts(b):
    c = b.get("content")
    text = c if isinstance(c, str) else "\n".join(str(p.get("text") or "") for p in c or [] if isinstance(p, dict))
    text = re.sub(r"\x1b\[[0-9;]*m", "", text[-20000:])
    fail, good = counts(text)
    ok = not b.get("is_error")
    return {"t": "result", "id": str(b.get("tool_use_id")), "ok": ok, "fail": fail, "pass": good,
            "denied": not ok and bool(REFUSED.search(text[:300])), "broken": bool(BROKEN.search(text)), "background": bool(LATER.search(text))}


def voice(d):
    """A voice call (undocumented format): what was said, and when the call starts and ends."""
    text = str(d.get("content") or "")
    if d.get("subtype") == "local_command":
        m = re.search(r"\b(Started a|Ended the) call\b", text)
        if m:
            yield {"t": "call", "on": m.group(1) == "Started a"}
    elif d.get("subtype") == "voice_call_talk":
        said = next((v["saidAt"] for v in d.values() if isinstance(v, dict) and v.get("saidAt")), d.get("timestamp"))
        try:
            late = time.time() - datetime.fromisoformat(str(said).replace("Z", "+00:00")).timestamp() > 8
        except ValueError:
            late = False
        for m in re.finditer(r"^(User|Claude) \(voice\): (.*?)(?=^(?:User|Claude) \(voice\): |\Z)", text, re.M | re.S):
            if m.group(2).strip():
                yield {"t": "talk", "who": m.group(1).lower(), "text": m.group(2).strip(), "late": late}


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
        if kind == "system":
            yield from voice(d)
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
                yield {"t": "thinking", "text": str(b.get("thinking") or "")[:4000]}
            elif bt == "tool_use":
                yield tool_facts(b, str(d.get("cwd") or ""))
            elif bt == "tool_result":
                yield result_facts(b)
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
        shown = [dict(e, old=True) for e in events if e["t"] in ("user", "text", "tool", "result", "interrupt", "talk", "call")]
        return titles + shown       # all of it: an old red test still counts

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
    return {"Stop": {"t": "stop"}, "StopFailure": {"t": "broke"}, "SessionEnd": {"t": "end"}}.get(ev)


# ---------- built-in terminal ----------
class Terminal:
    """Claude Code in a pseudo terminal. Output is kept, so a reloaded window can catch up."""

    def __init__(self, server, options):
        self.server, self.id, self.lock = server, uuid.uuid4().hex, threading.Lock()
        self.cwd = options.get("cwd") if os.path.isdir(options.get("cwd") or "") else str(Path.home())
        self.extra, self.cols, self.rows, self.pty = options, 100, 30, None
        self.listeners, self.output, self.session = [], bytearray(), ""
        self.end = time.time() + LOST           # when to close it; None while a window shows it

    def start(self):
        from pty_host import Pty
        with self.lock:
            if self.pty:
                return
            exe = shortcut.find_claude()
            if not exe:
                return self._emit(b"\x1b[31mClaude Code was not found on the PATH.\x1b[0m Install it, then press Enter.\r\n")
            args = [exe, "--plugin-dir", str(ROOT)]
            if self.extra.get("resume"):
                self.session = str(self.extra["resume"])
                args += ["--resume", self.session]
            elif self.extra.get("continue"):
                args.append("--continue")          # SessionStart tells which conversation it is
            else:
                self.session = str(uuid.uuid4())
                args += ["--session-id", self.session]
            self.extra = {}
            if exe.lower().endswith((".cmd", ".bat")):
                args = [os.environ.get("COMSPEC", "cmd.exe"), "/c", *args]
            # Without these the child would think it runs inside the session that opened Volto.
            env = {k: v for k, v in os.environ.items() if not re.match(r"CLAUDECODE$|CLAUDE_CODE_(?!USE_|GIT_BASH)|CLAUDE_PID$|CLAUDE_EFFORT$", k)}
            env.update(VOLTO_TERM=self.id, TERM="xterm-256color", COLORTERM="truecolor")
            try:
                self.pty = Pty(args, self.cwd, env, self.cols, self.rows)
            except OSError as e:
                return self._emit(f"\x1b[31mCould not start Claude Code: {e}\x1b[0m\r\n".encode())
        threading.Thread(target=self._pump, args=(self.pty,), daemon=True).start()
        if self.session:
            self.server.move(self.id, self.session)

    def _emit(self, data):
        self.output += data
        if len(self.output) > 1 << 20:
            del self.output[:len(self.output) - (1 << 19)]
        for q in self.listeners:
            q.put(bytes(data))

    def _pump(self, pty):
        while True:
            data = pty.read()
            with self.lock:
                if not data:
                    self.pty = None
                    self._emit("\r\n\x1b[2m[Claude Code closed. Press Enter to start a new conversation]\x1b[0m\r\n".encode())
                    return
                self._emit(data)

    def write(self, data):
        if self.pty:
            self.pty.write(data)
        elif b"\r" in data:
            self.start()

    def resize(self, cols, rows):
        self.cols, self.rows = max(20, min(500, cols)), max(5, min(300, rows))
        if self.pty:
            self.pty.resize(self.cols, self.rows)

    def close(self):
        if self.pty:
            self.pty.close()


# ---------- server ----------
class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self):
        super().__init__(("127.0.0.1", 0), Handler)
        self.token, self.lock, self.clients, self.last_seen = secrets.token_urlsafe(24), threading.Lock(), {}, time.time()
        self.terminals, self.calls = {}, set()          # calls: the windows whose conversation is in a voice call

    def send(self, event, session=None):
        with self.lock:
            targets = [c for c, (s, _) in self.clients.items() if session in (None, s)]
        for c in targets:
            c.put(event)

    def listen(self):
        """During a voice call, tells the windows how loud Claude's voice is right now."""
        import voice_meter
        meter, last, sent = None, None, 0
        while voice_meter.available():
            with self.lock:
                calls = [c for c in self.calls if c in self.clients]
            if not calls:
                if meter:
                    meter.close()
                    meter = None
                time.sleep(.3)
                continue
            try:
                meter = meter or voice_meter.Meter()
                level = meter.level()
            except OSError:                          # no audio device: the lips follow the text
                time.sleep(2)
                continue
            now, level = time.time(), None if level is None else round(level, 2)
            if level is not None and (level != last or now - sent > .25):
                last, sent = level, now
                for c in calls:
                    c.put({"t": "level", "v": level})
            time.sleep(.025)

    def move(self, term, session):
        """Point windows at another conversation: those of one terminal, or (term "") all the plain ones."""
        with self.lock:
            targets = [c for c, (s, t) in self.clients.items() if t == term and s != session]
            for c in targets:
                self.clients[c] = (session, term)
        for c in targets:
            c.put({"t": "session", "s": session})
        return len(targets)

    def reaper(self):
        while True:
            time.sleep(.5)
            # Each terminal goes with its own window: a voice call must never go on, microphone open, with nothing on screen.
            for t in list(self.terminals.values()):
                if t.end and time.time() > t.end:
                    del self.terminals[t.id]
                    t.close()
            with self.lock:
                if self.clients:
                    self.last_seen = time.time()
            if not self.terminals and time.time() - self.last_seen > IDLE_EXIT:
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
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    def allowed(self, query):
        """Loopback host name (blocks DNS rebinding) and the secret token."""
        host_ok = self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"
        origin = self.headers.get("Origin")          # another web page may not drive this server, even with the token
        if origin and origin != f"http://127.0.0.1:{self.server.server_port}":
            return False
        return host_ok and hmac.compare_digest(query.get("k", [""])[0].encode(), self.server.token.encode())

    def do_GET(self):
        url = urlsplit(self.path)
        query, path = parse_qs(url.query), url.path.lstrip("/") or "index.html"
        if path in PAGES:
            return self.reply(200, (WEB / path).read_bytes(), MIME[Path(path).suffix])
        if not self.allowed(query):
            return self.reply(403)
        if path == "events":
            return self.stream(query.get("s", [""])[0], query.get("term", [""])[0])
        if path == "term":
            return self.terminal(self.server.terminals.get(query.get("term", [""])[0]))
        if path == "sessions":
            with self.server.lock:
                return self.reply(200, json.dumps([s for s, _ in self.server.clients.values()]).encode(), "application/json")
        m = re.fullmatch(r"portrait/([\w-]+)/([a-z]+)", path)
        if m:
            for ext in (".png", ".webp", ".jpg", ".jpeg"):
                f = HOME / "portraits" / m[1] / (m[2] + ext)
                if f.is_file():
                    return self.reply(200, f.read_bytes(), MIME[ext])
        self.reply(404)

    def do_POST(self):
        url = urlsplit(self.path)
        query = parse_qs(url.query)
        if not self.allowed(query):
            return self.reply(403)
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
            if not isinstance(data, dict):
                raise ValueError
            term = self.server.terminals.get(query.get("term", [""])[0])
            if url.path == "/hook":
                if term and data.get("hook_event_name") == "SessionStart" and not data.get("agent_id"):
                    term.session = str(data.get("session_id"))
                    self.server.move(term.id, term.session)
                event = hook_event(data)
                if event:
                    self.server.send(event, str(data.get("session_id")))
            elif url.path == "/keys" and term:
                term.write(str(data.get("d", "")).encode("utf-8", "replace"))
            elif url.path == "/size" and term:
                term.resize(int(data["c"]), int(data["r"]))
                term.start()
            elif url.path == "/bye" and term:
                term.end = time.time() + BYE
            elif url.path == "/open":
                term = Terminal(self.server, data)
                self.server.terminals[term.id] = term
                return self.reply(200, json.dumps({"term": term.id}).encode(), "application/json")
            elif url.path == "/shortcut" and term:
                try:
                    done = {"path": shortcut.create(HOME, ROOT, term.cwd)}
                except (OSError, subprocess.SubprocessError) as e:
                    done = {"error": str(e)}
                return self.reply(200, json.dumps(done).encode(), "application/json")
            elif url.path == "/connect":
                n = self.server.move("", str(data.get("session")))
                return self.reply(200, json.dumps({"windows": n}).encode(), "application/json")
            elif url.path == "/style":
                self.server.send(dict(save_config(*(data.get(k) for k in ("style", "face", "quality", "emotion"))), t="style"))
            elif url.path == "/stop":
                for t in self.server.terminals.values():
                    t.close()
                threading.Thread(target=self.server.shutdown, daemon=True).start()
            else:
                return self.reply(404)
        except (ValueError, TypeError, KeyError):
            return self.reply(400)
        self.reply(204)

    def terminal(self, term):
        if not term:
            return self.reply(404)
        inbox = queue.Queue()
        with term.lock:
            if term.output:
                inbox.put(bytes(term.output))
            term.listeners.append(inbox)
            term.end = None
        try:
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            while True:
                try:
                    data = inbox.get(timeout=5)
                    while not inbox.empty() and len(data) < 1 << 18:
                        data += inbox.get()
                    self.wfile.write(b"data: " + base64.b64encode(data) + b"\n\n")
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except OSError:
            pass
        finally:
            with term.lock:
                term.listeners.remove(inbox)
                if not term.listeners and not term.end:
                    term.end = time.time() + LOST

    def stream(self, session, term=""):
        if term in self.server.terminals:
            session = self.server.terminals[term].session
        inbox, tail = queue.Queue(), Tail(session)
        with self.server.lock:
            self.server.clients[inbox] = (session, term)
        try:
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            for e in tail.history():
                self.push(e)
                self.note_call(inbox, e)
            beat = time.time()
            while True:
                try:
                    batch = [inbox.get(timeout=0.15)]
                except queue.Empty:
                    batch = []
                if batch and batch[0]["t"] == "session":
                    tail = Tail(batch[0]["s"])
                    self.server.calls.discard(inbox)
                    self.push(batch.pop())
                    batch = tail.history()
                batch = tail.poll() + batch
                for e in batch:
                    self.push(e)
                    self.note_call(inbox, e)
                if time.time() - beat > 5:        # a failed write reveals a closed window
                    beat = time.time()
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
        except OSError:
            pass
        finally:
            with self.server.lock:
                self.server.clients.pop(inbox, None)
                self.server.calls.discard(inbox)

    def note_call(self, inbox, e):
        if e["t"] == "call" or e["t"] == "end":
            with self.server.lock:
                (self.server.calls.add if e.get("on") else self.server.calls.discard)(inbox)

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
    threading.Thread(target=server.listen, daemon=True).start()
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


def open_window(url, size="1040,720"):
    names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser", "chrome", "msedge"]
    paths = [shutil.which(n) for n in names]
    for root in filter(None, map(os.environ.get, ("ProgramFiles", "ProgramFiles(x86)", "LocalAppData"))):
        paths += [rf"{root}\Google\Chrome\Application\chrome.exe", rf"{root}\Microsoft\Edge\Application\msedge.exe"]
    paths += [f"/Applications/{n}.app/Contents/MacOS/{n}" for n in ("Google Chrome", "Microsoft Edge", "Chromium", "Brave Browser")]
    exe = next((p for p in paths if p and os.path.isfile(p)), None)
    if not exe:
        webbrowser.open(url)
        return "default browser"
    spawn([exe, f"--app={url}", f"--user-data-dir={HOME / 'browser'}", f"--window-size={size}", "--no-first-run", "--no-default-browser-check"])
    return Path(exe).stem


def main():
    ap = argparse.ArgumentParser(description="A live face for Claude Code")
    ap.add_argument("command", choices=["show", "app", "connect", "stop", "demo", "shortcut", "serve"])
    ap.add_argument("--session", default="")
    ap.add_argument("--style", help=", ".join(STYLES) + ", portrait:<pack>")
    ap.add_argument("--face", choices=FACES)
    ap.add_argument("--quality", choices=QUALITIES)
    ap.add_argument("--emotion", choices=EMOTIONS)
    ap.add_argument("--cwd", help="folder Claude Code starts in (app)")
    ap.add_argument("--resume", metavar="ID", help="conversation to resume (app)")
    ap.add_argument("--continue", dest="again", action="store_true", help="continue the last conversation of the folder (app)")
    ap.add_argument("--ask", action="store_true", help="started from the shortcut: offer a voice chat, show errors in a window (app)")
    a = ap.parse_args()
    if a.ask:
        try:
            return run(a)
        except SystemExit as e:
            if isinstance(e.code, str):
                shortcut.warn(e.code)
            raise
    run(a)


def run(a):
    if a.style and not valid_style(a.style):
        sys.exit(f"Unknown style '{a.style}'. Available: {', '.join(STYLES)}, portrait:<pack>")
    if a.command == "serve":
        return serve()
    if a.command == "stop":
        print("Volto closed." if call("stop", {}) is not None else "Volto is not running.")
        return
    if a.command == "shortcut":
        try:
            return print("Shortcut created:", shortcut.create(HOME, ROOT, os.path.abspath(a.cwd or os.getcwd())))
        except (OSError, subprocess.SubprocessError) as e:
            sys.exit(f"The shortcut could not be created: {e}")
    if a.ask and not shortcut.find_claude():
        sys.exit("Claude Code was not found on this computer. Volto needs it: install it from https://code.claude.com/docs and try again.\n\n"
                 "Claude Code non è installato su questo computer. Volto ne ha bisogno: installalo da https://code.claude.com/docs e riprova.")
    HOME.mkdir(exist_ok=True)
    cfg = save_config(a.style, a.face, a.quality, a.emotion)
    if a.command == "demo":
        return print("Demo opened in", open_window((WEB / "index.html").as_uri() + "?" + urlencode(dict(cfg, demo=1))))
    if a.command != "app" and not find_transcript(a.session):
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
    if a.command == "app":
        cwd = os.path.abspath(a.cwd or os.getcwd())
        if Path(cwd) == ROOT:                    # started by double click on the launcher
            cwd = str(Path.home())
        opened = call("open", {"cwd": cwd, "resume": a.resume, "continue": a.again})
        port, token = SERVER_FILE.read_text().split()
        url = f"http://127.0.0.1:{port}/?" + urlencode(dict(cfg, term=opened["term"], k=token, **({"ask": 1} if a.ask else {})), quote_via=quote)
        return print(f"Volto app opened in {open_window(url, '1440,860')}, folder {cwd}")
    if a.command == "connect" and a.session not in sessions and call("connect", {"session": a.session})["windows"]:
        return print("The open Volto window now follows this conversation.")
    if a.session in sessions:
        call("style", cfg)
        return print(f"Volto is now: {cfg['style']} ({cfg['face']})")
    port, token = SERVER_FILE.read_text().split()
    url = f"http://127.0.0.1:{port}/?" + urlencode(dict(cfg, s=a.session, k=token), quote_via=quote)
    print(f"Volto opened in {open_window(url)}: {cfg['style']} ({cfg['face']})")


if __name__ == "__main__":
    main()
