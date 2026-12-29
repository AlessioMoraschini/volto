#!/bin/sh
# Runs volto.py with the first Python 3.8+ that really works. Exit code 3: none was found, and the way to install one is printed.
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
command -v cygpath >/dev/null 2>&1 && here=$(cygpath -m "$here")

works() {   # run it, do not just look for it: on Windows "python" can be a Microsoft Store shortcut
  [ "$1" = python3 ] || [ "$1" = /usr/bin/python3 ] && [ "$(uname)" = Darwin ] && [ "$(command -v "$1")" = /usr/bin/python3 ] && ! xcode-select -p >/dev/null 2>&1 && return 1   # would open an installer
  "$@" -c 'import sys; sys.exit(sys.version_info < (3, 8))' >/dev/null 2>&1 </dev/null
}
works python3 && exec python3 "$here/volto.py" "$@"
works python && exec python "$here/volto.py" "$@"
works py -3 && exec py -3 "$here/volto.py" "$@"
# Just installed: this session's PATH does not know it yet
for p in "$LOCALAPPDATA"/Programs/Python/Python3*/python.exe "$PROGRAMFILES"/Python3*/python.exe /opt/homebrew/bin/python3 /usr/local/bin/python3; do
  [ -x "$p" ] && works "$p" && exec "$p" "$here/volto.py" "$@"
done

echo "Volto needs Python 3.8 or newer: it runs the small local server behind the face. None was found."
case "$(uname)" in
  MINGW*|MSYS*|CYGWIN*)
    if winget --version >/dev/null 2>&1; then echo "Install command: winget install --id Python.Python.3.13 -e --scope user"
    else echo "Download it from https://www.python.org/downloads/windows/"; fi ;;
  Darwin)
    if command -v brew >/dev/null 2>&1; then echo "Install command: brew install python"
    else echo "Download it from https://www.python.org/downloads/macos/"; fi ;;
  *)
    if command -v apt-get >/dev/null 2>&1; then c="sudo apt install python3"
    elif command -v dnf >/dev/null 2>&1; then c="sudo dnf install python3"
    elif command -v pacman >/dev/null 2>&1; then c="sudo pacman -S python"
    elif command -v zypper >/dev/null 2>&1; then c="sudo zypper install python3"
    elif command -v apk >/dev/null 2>&1; then c="sudo apk add python3"; fi
    if [ -n "$c" ]; then echo "Command for the user to run in their own terminal: $c"; else echo "Install python3 with your package manager."; fi ;;
esac
exit 3
