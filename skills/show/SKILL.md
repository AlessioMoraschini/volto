---
name: show
description: Open, restyle or close Volto, the live face window for this conversation.
argument-hint: "[matrix|hologram|wireframe|marble|eye|wave|cat|portrait:<pack>] [man|woman|neutral] | stop | demo"
disable-model-invocation: true
allowed-tools: Bash(python3 *volto.py*), Bash(python *volto.py*)
---
The user asked: "$ARGUMENTS"

Run one command with the Bash tool, using `python3`, or `python` if that is missing (on Windows try `python` first):

- Open or restyle: `python3 "${CLAUDE_PLUGIN_ROOT}/scripts/volto.py" show --session "${CLAUDE_SESSION_ID}"`
  - add `--style X` only if the user named a style: matrix, hologram, wireframe, marble, eye, wave, cat, portrait:<pack>
  - add `--face X` only if the user named a face: man, woman, neutral
  - the last choice is remembered, so with no arguments pass neither
- Close: same script with `stop`
- Demo: same script with `demo`

Map free wording, in any language, to the closest option. Then reply with one short line, in the user's language, and nothing else.
