---
name: show
description: Open, restyle or close Volto, the live face window for this conversation.
argument-hint: "[real|feo|nano|cat|matrix|hologram|wireframe|marble|eye|wave|portrait:<pack>] [man|woman|neutral] [minimum|medium|high|ultra] [sober|natural|expressive|theatrical] | stop | demo"
disable-model-invocation: true
allowed-tools: Bash(sh *scripts/run.sh*)
---
The user asked: "$ARGUMENTS"

Run one command with the Bash tool:

- Open or restyle: `sh "${CLAUDE_PLUGIN_ROOT}/scripts/run.sh" show --session "${CLAUDE_SESSION_ID}"`
  - add `--style X` only if the user named a style: real (lifelike person), feo (ginger and white cat), nano (long-haired cream cat), cat (grey tabby), matrix, hologram, wireframe, marble, eye, wave, portrait:<pack>
  - add `--face X` only if the user named a face: man, woman, neutral ("a realistic woman" means `--style real --face woman`)
  - add `--quality X` only if the user asked for lighter or finer graphics: auto, minimum, medium, high, ultra
  - add `--emotion X` only if the user asked for a calmer or more emotional face: sober, natural, expressive, theatrical
  - the last choices are remembered, so with no arguments pass none
- Close: same script with `stop`
- Demo: same script with `demo`

Map free wording, in any language, to the closest option. Then reply with one short line, in the user's language, and nothing else.

If it ends with exit code 3, Python is missing. Say in one line why it is needed, show the exact command or link it printed, and ask for confirmation. Never install anything without an explicit yes. After a yes, run that command (on Linux let the user run it: never run `sudo`), then run the first command again: it also finds a Python that this session's PATH does not know yet. If it still fails, ask the user to restart the terminal.
