#!/bin/sh
# Volto app for macOS and Linux: live face plus Claude Code. Optional: --cwd DIR --continue
sh "$(dirname "$0")/scripts/run.sh" app "$@"
code=$?
[ $code -ne 0 ] && [ -t 0 ] && { printf 'Press Enter to close. '; read -r _; }
exit $code
