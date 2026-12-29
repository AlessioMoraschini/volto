---
name: app
description: Open the Volto app: the live face with Claude Code running inside it, in a built-in terminal.
argument-hint: "[shortcut] | [--continue | --resume ID]"
disable-model-invocation: true
allowed-tools: Bash(sh *scripts/run.sh*)
---
The user asked: "$ARGUMENTS"

Run this with the Bash tool:

`sh "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" app --cwd "${CLAUDE_PROJECT_DIR:-.}"`

Add `--continue` if the user wants the last conversation of the folder, `--resume ID` for a given one, and `--style X` or `--face X` if they named a look.

If the user asked for a shortcut or a desktop icon, run the same command with `shortcut` in place of `app`, without the options above: it creates the icon and opens nothing.

Then reply with one short line, in the user's language, and nothing else.

If it ends with exit code 3, Python is missing. Say in one line why it is needed, show the exact command or link it printed, and ask for confirmation. Never install anything without an explicit yes. After a yes, run that command (on Linux let the user run it: never run `sudo`), then run the first command again: it also finds a Python that this session's PATH does not know yet. If it still fails, ask the user to restart the terminal.
