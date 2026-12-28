# Volto

**A live face for Claude Code.** You keep typing in the terminal; a separate window shows a face that listens, thinks, works, doubts, smiles or winces while the conversation runs, with the messages mirrored beside it. *(Volto is Italian for "face". [Italiano sotto](#italiano).)*

![Volto, matrix style](docs/demo.png)

- **No extra tokens while it runs.** Moods come from session events and from simple local word matching. Only the `/volto:show` command itself uses a short turn.
- **No dependencies.** Python standard library, plain JavaScript, a 3D head generated in code. No build, no npm.
- **Local.** The server listens on 127.0.0.1 only, behind a random token, and quits when you close the window. Nothing leaves your computer.

## Install

In Claude Code:

```
/plugin marketplace add AlessioMoraschini/volto
/plugin install volto@volto
```

Needs Python 3.8+ and `curl`; on Windows also [Git for Windows](https://git-scm.com/downloads/win). A Chromium browser (Chrome, Edge, Brave) gives a clean app window; otherwise a normal tab opens in your default browser.

## Use

| Command | What it does |
|---|---|
| `/volto:show` | Opens the face for this conversation, in the last style used |
| `/volto:show cat` | Opens it, or restyles the open window |
| `/volto:show marble woman` | Style plus face: `man`, `woman`, `neutral` |
| `/volto:show demo` | Scripted demo |
| `/volto:show stop` | Closes the local server |

You can also change style and hide the chat from the window: move the mouse over it. The window title is the conversation's name.

## Styles

`matrix` · `hologram` · `wireframe` · `marble` · `eye` · `wave` · `cat` · `portrait:<pack>`

![Styles](docs/styles.png)

## Expressions

![Expressions](docs/expressions.png)

### Realistic faces

Volto ships no photorealistic face: `marble` is the closest built-in. For a realistic one, add your own picture pack in `~/.volto/portraits/<pack>/`, one image per expression (`.png`, `.webp`, `.jpg`):

`idle` (required), `listening`, `thinking`, `focused`, `happy`, `doubt`, `asking`, `error`, `sleep`

Then `/volto:show portrait:<pack>`. Images cross-fade; missing ones fall back to `idle`. Please use generated faces, or people who agreed to it.

## How it works

`scripts/volto.py` follows the session transcript and sends events to the page. Hooks add what the transcript lacks: streaming text, permission requests, end of turn. While no face is open, each hook exits at once.

The face shows the *tone* of the text and how the work is going. It is not a readout of what the model feels.

## Limits

- Tested on Windows 11 with the Claude Code CLI. macOS, Linux and the desktop app are written for but **untested**: reports welcome.
- Works in Claude Code sessions, not in ordinary Claude chats, which have no hooks.
- Tone detection knows English and Italian. In other languages the event-driven moods still work.
- The transcript format is not documented by Anthropic and may change.

This is an unofficial project, not affiliated with Anthropic.

---

## Italiano

**Un volto dal vivo per Claude Code.** Continui a scrivere dal terminale; una finestra separata mostra un volto che ascolta, pensa, lavora, dubita, sorride o si rabbuia durante la conversazione, con i messaggi a fianco.

```
/plugin marketplace add AlessioMoraschini/volto
/plugin install volto@volto
```

Poi `/volto:show`, oppure con uno stile: `/volto:show matrix`, `/volto:show marble woman`, `/volto:show cat`. `/volto:show demo` per la demo, `/volto:show stop` per chiudere.

- **Nessun token in più mentre gira**, nessuna dipendenza, tutto in locale. Serve Python 3.8+ (su Windows anche Git for Windows).
- **Volto realistico:** non è incluso. Metti le tue immagini in `~/.volto/portraits/<nome>/` (`idle.png` obbligatoria, poi le altre espressioni) e usa `/volto:show portrait:<nome>`.
- Mostra il *tono* del testo e l'andamento del lavoro, non ciò che il modello prova.
- Provato su Windows 11 con la CLI; macOS, Linux e app desktop **non ancora provati**.

## License

[MIT](LICENSE)
