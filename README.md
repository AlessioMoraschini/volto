# Volto

> **Beta, a personal project.** Built with Claude Code and tried by its author on one Windows 11 laptop. Expect rough edges, and do not use it to decide whether code is correct: read the tests.
>
> **On 0.4.0 or 0.5.0? Please update.** In those versions a voice call, microphone included, could stay on after closing the app window. Fixed in 0.5.1.

**A live face for Claude Code.** You keep working as usual; a window shows a face that follows what happens in the session: a tool running, a red test, a joke, a change nobody tested. The reason for each expression is written under the face. It tries to show only what the session gives evidence for, and **it can be wrong** (see [Limits](#limits)). *(Volto is Italian for "face". [Italiano sotto](#italiano).)*

![Volto app with Claude Code inside](docs/demo.png)

- **No model calls of its own.** The face is driven by code in the window, which reads session events and text already there. Only the `/volto:...` commands use a short turn.
- **Adjustable.** Five quality levels, automatic by default.
- **Local.** The server listens on 127.0.0.1 only, behind a random token, and quits by itself after you close the window. Volto sends nothing out; Claude Code keeps talking to Anthropic as it always does.

## Requirements

| | |
|---|---|
| [Claude Code](https://code.claude.com/docs) | in the terminal |
| Python 3.8 or newer | runs the small local server. If it is missing, Volto shows the command to install it and asks first |
| A browser | Chrome, Edge or Brave give a clean app window; otherwise a normal tab opens |
| Windows only: [Git for Windows](https://git-scm.com/downloads/win) | its Git Bash runs the hooks |

Nothing else: no npm, no build. The built-in terminal uses a bundled copy of xterm.js.

To install Python yourself: Windows `winget install --id Python.Python.3.13 -e --scope user`, macOS `brew install python`, Debian and Ubuntu `sudo apt install python3`, or [python.org](https://www.python.org/downloads/). Then reopen the terminal.

## Install

**1.** Open Claude Code and type these two commands, one at a time:

```
/plugin marketplace add AlessioMoraschini/volto
/plugin install volto@volto
```

**2.** Restart Claude Code, so that the hooks are loaded.

**3.** Turn on automatic updates, once: type `/plugin`, open the **Marketplaces** tab, select `volto` and enable auto-update. From then on Claude Code downloads new versions by itself, and they load at the next start. Claude Code keeps this off for third-party plugins until you choose it.

**4.** Type `/volto:show`. The face opens beside your terminal and follows this conversation.

To update by hand: `/plugin marketplace update volto`, then `claude plugin update volto@volto` in a terminal, then restart. If you use a copy of this repository with `volto.cmd` or `volto.command`, update it with `git pull`. To remove: `/plugin uninstall volto@volto`.

## Use

There are two ways, with the same face:

**Beside your terminal.** Keep Claude Code where it is and open the face with `/volto:show`.

**All in one window.** `/volto:app` opens the face with Claude Code in a built-in terminal. Without a session: get this repository, then double-click `volto.cmd` on Windows, or run `./volto.command` on macOS and Linux.

| Command | What it does |
|---|---|
| `/volto:show` | Opens the face for this conversation, with your last choices |
| `/volto:show feo` | Opens it, or changes the style of the open window |
| `/volto:show real woman` | Style plus face: `man`, `woman`, `neutral` |
| `/volto:show matrix minimum sober` | Style, quality and emotions together |
| `/volto:show demo` | A one-minute demo with simulated events |
| `/volto:show stop` | Closes Volto, and Claude Code if it runs inside it |
| `/volto:app` | The face with Claude Code inside |
| `/volto:app shortcut` | Puts a Volto icon on the desktop, for this folder |
| `/volto:connect` | Points the window already open at this conversation |

You can write the commands in your own words too: `/volto:show the long-haired cat, more emotional`.

**Desktop icon.** In the app, move the mouse over the face and press **Create shortcut**. One click on the icon then opens Volto with Claude Code in that folder and asks whether to start a voice chat: with a yes it types `/voice call` for you, which turns on the microphone. If Claude Code is not installed, it tells you. The icon looks for the newest installed version each time.

**In the window:** move the mouse over it to show the menus for style, face, emotions and quality, and the button that hides the chat or the terminal. Choices are remembered. Hover the line under the face to read the last few reasons.

**Launcher options:** `--cwd DIR`, `--continue`, `--resume ID`, `--style X`, `--face X`, `--quality X`, `--emotion X`. In the terminal, `Shift+Enter` starts a new line. Closing the window ends the Claude Code inside it within a few seconds, and any voice call with it; reopen the conversation with `--resume`.

## Styles

- **Lifelike:** `real` (with `man`, `woman` or `neutral`)
- **Cats, with real strands of fur:** `feo` (ginger and white), `nano` (long-haired cream), `cat` (grey tabby). Feo and Nano are the author's cats.
- **Film AI:** `matrix`, `hologram`, `wireframe`, `marble`, `eye`, `wave`
- **Your own pictures:** `portrait:<pack>`

![Styles](docs/styles.png)

## Emotions

![Expressions](docs/expressions.png)

![Feo's expressions](docs/feo.png)

Choose how strong they are: `sober`, `natural`, `expressive` (default), `theatrical`. The rules that choose the expression stay the same.

The rules it follows:

- **An expression needs a cause:** a tool running, a test result, an error, a refused command, a wait, the tone of what you or Claude just said. No cause, neutral face.
- **Feelings last.** After a red test the face goes back to reading or writing, but stays worried. After a laugh, the smile fades slowly.
- **Being happy about the work takes a passed test,** run *after* the last change it noticed. Claude writing "done, it works" is not enough. (It also smiles at praise or a joke; the line under the face says which.) If Claude says all is well while a test is red, the face looks puzzled and names the red test.
- **Doubt shows, and stays.** "Not sure" or "not tested yet" remain on the face until you reply or a test settles it.
- **Eureka** means a test that was red is now green. A cause found but not proven is only a curious look.

What it cannot know: whether the tests that passed cover the change, or whether they are any good. It recognises pytest, unittest, jest, vitest, mocha, karma, Maven, Gradle, Go, Cargo, dotnet, node and a few more; when it cannot read the result, it looks puzzled.

## Voice calls

During a voice call (`/voice call`) the face listens, reacts to what you both say, and moves its lips with the words: they close on m, b and p, round on o and u. On Windows the mouth follows the real voice: Volto reads the output volume of the `claude` program, a single number, never the sound itself or the microphone. The mouth opens and closes with the loudness; the shape of the lips comes from the text and is approximate, so single letters often do not match. With Bluetooth headphones the voice may reach you slightly after the lips. On macOS and Linux the timing is estimated from the text, so it can drift. The way Claude Code records calls is not documented and may change.

## Quality

| Level | For |
|---|---|
| `auto` | the default: starts at medium, then moves between minimum and high by measuring your computer |
| `minimum` | the lightest: a fifth of the hair, 20 frames per second |
| `medium` | half of the hair, 30 frames per second |
| `high` | all of the hair, sharp shadows |
| `ultra` | a good graphics card: soft shadows, hair that casts shadows, finer skin and eyes, up to 60 frames per second |

Measured on one laptop only (integrated Intel UHD graphics): about 20, 30 and 50 frames per second at `minimum`, `high` and `ultra`. No low-end computer has been tried. Without a usable graphics card Volto draws simpler 2D faces. If it feels slow, choose `minimum`.

### Your own portraits

`real` is a computer-made 3D head and looks like one. For a photographic face, add your own picture pack in `~/.volto/portraits/<pack>/`, one image per expression (`.png`, `.webp`, `.jpg`):

`idle` (required), `listening`, `thinking`, `happy`, `doubt`, `asking`, `error`, `sleep`

Then `/volto:show portrait:<pack>`. Images cross-fade; missing ones fall back to `idle`. Please use generated faces, or people who agreed to it.

## If something goes wrong

- **The window opens but the face does not move:** restart Claude Code, so that the hooks are loaded. On Windows check that Git for Windows is installed.
- **"Volto needs Python 3.8 or newer":** install it as shown above and reopen the terminal. On Windows, `python` alone can be a Microsoft Store shortcut and not Python.
- **It follows another conversation:** type `/volto:connect` in the right one.
- **It is slow:** choose `minimum` from the menu.

## How it works

`scripts/volto.py` follows the session transcript and sends events to the page. `web/mood.js` keeps a ledger of facts and turns it into expressions, `web/models.js` and `web/real.js` draw the heads. Hooks add what the transcript lacks: streaming text, permission requests, end of turn. While no face is open, each hook exits at once. The app runs Claude Code in a pseudo terminal (ConPTY on Windows, `pty` elsewhere).

Tests: `python tests/test_facts.py`, and open `tests/mood.html` in a browser.

The face is a picture of an AI at work, and the window says so. It is not a real person, and not a readout of what the model feels.

## Limits

- **The face can be wrong.** Several cases where it said the opposite of the facts were found and fixed during development; there are surely more. If you see one, please open an issue with the line written under the face.
- Tested on one Windows 11 computer with the Claude Code CLI. macOS, Linux and the desktop app are written for but **untested**: reports welcome.
- Works in Claude Code sessions, not in ordinary Claude chats, which have no hooks.
- Doubts, problems and tone are found by word matching, in English and Italian, and can be missed or misread. Test results are read from the usual output of the test tools listed above.
- After you grant a permission, the face learns it only when the command ends (in the built-in terminal, as soon as you press the key).
- The transcript format is not documented by Anthropic: a Claude Code update can break Volto.

This is an unofficial project, not affiliated with Anthropic.

---

## Italiano

> **Beta, progetto personale.** Fatto con Claude Code e provato dall'autore su un solo portatile con Windows 11. Può avere difetti: non usarlo per decidere se il codice è corretto, guarda i test.
>
> **Hai la 0.4.0 o la 0.5.0? Aggiorna.** In quelle versioni una chiamata vocale, microfono compreso, poteva restare attiva dopo aver chiuso la finestra dell'app. Risolto nella 0.5.1.

**Un volto dal vivo per Claude Code.** Lavori come sempre; una finestra mostra un volto che segue quello che succede nella sessione: uno strumento in corso, un test rosso, una battuta, una modifica che nessuno ha provato. Sotto il volto c'è scritto il motivo di ogni espressione. Cerca di mostrare solo ciò che risulta dalla sessione, e **può sbagliare**: dubbi e tono li riconosce cercando parole, in italiano e inglese.

### Cosa serve

- **Claude Code** nel terminale.
- **Python 3.8 o più recente.** Se manca, Volto mostra il comando per installarlo e chiede prima conferma. Su Windows: `winget install --id Python.Python.3.13 -e --scope user`, poi riapri il terminale.
- **Un browser.** Con Chrome, Edge o Brave hai una finestra pulita.
- **Solo su Windows:** [Git for Windows](https://git-scm.com/downloads/win), che fa girare gli hook.

### Installazione

**1.** Apri Claude Code e scrivi questi due comandi, uno alla volta:

```
/plugin marketplace add AlessioMoraschini/volto
/plugin install volto@volto
```

**2.** Riavvia Claude Code, così carica gli hook.

**3.** Attiva gli aggiornamenti automatici, una volta sola: scrivi `/plugin`, apri la scheda **Marketplaces**, scegli `volto` e abilita l'auto-update. Da lì Claude Code scarica da solo le nuove versioni, che si caricano all'avvio successivo. Per i plugin di terzi è spento finché non lo scegli tu.

**4.** Scrivi `/volto:show`: il volto si apre accanto al terminale e segue la conversazione.

Per aggiornare a mano: `/plugin marketplace update volto`, poi `claude plugin update volto@volto` nel terminale, poi riavvia. Se usi una copia del repository con `volto.cmd` o `volto.command`, aggiornala con `git pull`. Per toglierlo: `/plugin uninstall volto@volto`.

### Uso

| Comando | Cosa fa |
|---|---|
| `/volto:show` | Apre il volto con le ultime scelte |
| `/volto:show feo` | Lo apre, o cambia stile alla finestra aperta |
| `/volto:show real woman` | Stile e volto: `man`, `woman`, `neutral` |
| `/volto:show matrix minimum sober` | Stile, qualità ed emozioni insieme |
| `/volto:show demo` | Demo di un minuto con eventi simulati |
| `/volto:show stop` | Chiude Volto, e Claude Code se gira al suo interno |
| `/volto:app` | Il volto con Claude Code dentro, in un'unica finestra |
| `/volto:app shortcut` | Mette sul desktop un'icona di Volto, per questa cartella |
| `/volto:connect` | Collega la finestra già aperta a questa conversazione |

- **Senza passare da una sessione:** scarica il repository e fai doppio clic su `volto.cmd` (Windows), oppure lancia `./volto.command` (macOS, Linux).
- **Icona sul desktop:** nell'app passa il mouse sul volto e premi **Crea scorciatoia**. Un clic sull'icona apre Volto con Claude Code in quella cartella e chiede se vuoi una chat vocale: se dici sì, scrive per te `/voice call`, che accende il microfono. Se Claude Code non è installato, te lo dice. Ogni volta cerca la versione più recente installata.
- **Chiudere:** la X chiude in pochi secondi anche il Claude Code all'interno e l'eventuale chiamata vocale. La conversazione si riprende con `--resume`.
- **Nella finestra:** passa il mouse sopra il volto per i menu di stile, volto, emozioni e qualità. Le scelte restano salvate. Passa sulla scritta sotto il volto per leggere gli ultimi motivi.
- **Emozioni:** `sober`, `natural`, `expressive` (predefinito), `theatrical`. Cambia l'intensità, non le regole: per essere contento del lavoro gli serve un test passato dopo l'ultima modifica che ha visto. Non può sapere se quei test sono buoni.
- **Qualità:** `auto` (predefinita) si regola da sola; `minimum` è la più leggera, `ultra` la più pesante. Misurata su un solo portatile, mai su un PC davvero lento.
- **Chiamate vocali:** con `/voice call` il volto ascolta, reagisce e muove le labbra seguendo le parole. Su Windows la bocca segue la voce vera: Volto legge solo il volume in uscita del programma `claude`, mai l'audio né il microfono. La forma delle labbra viene dal testo ed è approssimata. Su macOS e Linux i tempi sono stimati dal testo e possono scostarsi.
- **Se il volto non si muove:** riavvia Claude Code. Se segue un'altra conversazione, scrivi `/volto:connect` in quella giusta.

Provato su un solo PC, Windows 11 con la CLI; macOS, Linux e app desktop **non ancora provati**. È la rappresentazione di un'AI al lavoro, non una persona reale, né ciò che il modello prova.

## License

[MIT](LICENSE). The human head shapes come from ICT-FaceKit (MIT) and the built-in terminal is xterm.js (MIT): see [THIRD_PARTY.md](THIRD_PARTY.md).
