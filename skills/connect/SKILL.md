---
name: connect
description: Point the Volto window that is already open at this conversation.
disable-model-invocation: true
allowed-tools: Bash(sh *scripts/run.sh*)
---
The user asked: "$ARGUMENTS"

Run this with the Bash tool:

`sh "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" connect --session "${CLAUDE_SESSION_ID}"`

If no window is open, the command opens one.

Then reply with one short line, in the user's language, and nothing else.

If it ends with exit code 3, Python is missing. Say in one line why it is needed, show the exact command or link it printed, and ask for confirmation. Never install anything without an explicit yes. After a yes, run that command (on Linux let the user run it: never run `sudo`), then run the first command again: it also finds a Python that this session's PATH does not know yet. If it still fails, ask the user to restart the terminal.
