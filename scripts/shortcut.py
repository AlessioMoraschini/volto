"""A desktop shortcut for the Volto app. It starts a small launcher in ~/.volto that finds the newest installed version, so it survives updates."""
import json
import os
import shlex
import shutil
import struct
import subprocess
import sys
from pathlib import Path

LAUNCHER = '''# Written by Volto: starts the newest version installed next to the one that made the shortcut.
import re, runpy, sys
from pathlib import Path
root = Path({root!r})
number = lambda p: [int(n) for n in re.findall(r"\\d+", p.name)]
if re.fullmatch(r"\\d+(\\.\\d+)+", root.name) and root.parent.is_dir():
    found = [p for p in root.parent.iterdir() if re.fullmatch(r"\\d+(\\.\\d+)+", p.name) and (p / "scripts" / "volto.py").is_file()]
    root = max(found, key=number, default=root)
script = root / "scripts" / "volto.py"
sys.path.insert(0, str(script.parent))
if script.is_file():
    sys.argv[0] = str(script)
    runpy.run_path(str(script), run_name="__main__")
elif sys.platform == "win32":
    import ctypes
    ctypes.windll.user32.MessageBoxW(None, "Volto was not found in " + str(root), "Volto", 0x10)
else:
    sys.exit("Volto was not found in " + str(root))
'''
LINK = """$ErrorActionPreference = 'Stop'; $s = New-Object -ComObject WScript.Shell; $f = Join-Path $s.SpecialFolders('Desktop') 'Volto.lnk'
$l = $s.CreateShortcut($f); $l.TargetPath = $env:V_EXE; $l.Arguments = $env:V_ARGS; $l.WorkingDirectory = $env:V_DIR; $l.IconLocation = $env:V_ICON; $l.Description = 'Volto: Claude Code with a face'; $l.Save()
[Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::Write($f)"""


def find_claude():
    """The Claude Code program, also when a desktop launch comes with a shorter PATH."""
    places = [Path.home() / ".local/bin", Path("/opt/homebrew/bin"), Path("/usr/local/bin")]
    return shutil.which("claude") or shutil.which("claude", path=os.pathsep.join(map(str, places)))


def warn(text):
    """An error for someone who started Volto with a click and has no terminal to read."""
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, "Volto", 0x10 | 0x10000)
    elif sys.platform == "darwin":
        subprocess.run(["osascript", "-e", "on run a", "-e", 'display alert "Volto" message (item 1 of a) as critical', "-e", "end run", text])
    elif shutil.which("zenity"):
        subprocess.run(["zenity", "--error", "--title=Volto", "--no-markup", "--text=" + text])
    elif shutil.which("notify-send"):
        subprocess.run(["notify-send", "Volto", text])


def create(home, root, cwd):
    """Makes or refreshes the shortcut and returns its path. Raises OSError when it cannot."""
    home.mkdir(exist_ok=True)
    launcher = home / "launch.pyw"
    launcher.write_text(LAUNCHER.format(root=str(root)), encoding="utf-8")
    picture = (root / "web" / "icon.png").read_bytes()
    args = [str(launcher), "app", "--ask", "--cwd", cwd]
    if sys.platform == "win32":
        icon = home / "volto.ico"                    # an .ico may hold a .png as it is
        icon.write_bytes(struct.pack("<3H4B2H2I", 0, 1, 1, 0, 0, 0, 0, 1, 32, len(picture), 22) + picture)
        quiet = Path(sys.executable).with_name("pythonw.exe")
        env = dict(os.environ, V_EXE=str(quiet if os.path.lexists(quiet) else sys.executable), V_ARGS=subprocess.list2cmdline(args), V_DIR=str(home), V_ICON=str(icon))
        r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", LINK], env=env, capture_output=True, stdin=subprocess.DEVNULL, timeout=30, creationflags=0x08000000)
        if r.returncode:
            raise OSError(r.stderr.decode("utf-8", "replace").strip()[:300])
        return r.stdout.decode("utf-8", "replace").strip()
    line = " ".join(map(shlex.quote, [sys.executable, *args]))
    desktop = Path.home() / "Desktop"
    if sys.platform == "darwin":
        path = desktop / "Volto.command"
        path.write_text(f"#!/bin/sh\nexec {line}\n", encoding="utf-8")
    else:
        if shutil.which("xdg-user-dir"):
            desktop = Path(subprocess.run(["xdg-user-dir", "DESKTOP"], capture_output=True, text=True).stdout.strip() or desktop)
        (home / "icon.png").write_bytes(picture)
        quoted = " ".join('"' + "".join("\\\\" + c if c in '"`$\\' else "%%" if c == "%" else c for c in a) + '"' for a in [sys.executable, *args])
        entry = f"[Desktop Entry]\nType=Application\nName=Volto\nComment=Claude Code with a face\nExec={quoted}\nIcon={home / 'icon.png'}\nTerminal=false\nCategories=Development;\n"
        menu = Path.home() / ".local/share/applications"
        menu.mkdir(parents=True, exist_ok=True)
        (menu / "volto.desktop").write_text(entry, encoding="utf-8")
        path = (desktop if desktop.is_dir() else menu) / "volto.desktop"
        path.write_text(entry, encoding="utf-8")
    path.chmod(0o755)
    return str(path)
