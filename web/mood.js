/* Volto - mood engine. One rule: the face never lies.
   Every expression comes from a fact (a tool, a test result, a refusal, a wait) or from something openly declared (a doubt, a problem),
   and carries the reason for it. No signal means a neutral face. Words alone can lower trust, never raise it:
   only a test that passed after the last change makes the face smile. Runs in the page, so it costs no tokens. */
(function () {
'use strict';
const it = (navigator.language || '').startsWith('it'), L = (i, e) => it ? i : e, many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const W = s => new RegExp('(?<![\\p{L}\\p{N}])(?:' + s + ')(?![\\p{L}\\p{N}])', 'giu');

/* ---------- what is openly declared, English and Italian: [kind, strength, pattern], first match wins ---------- */
const DECLARED = [
  ['alarmed', 1, W("(?:ho |abbiamo |hai )?pers[oi] (?:i |tutti i )?dati|dati (?:persi|cancellati)|cancellat[oi] tutto|password espost[ae]|data loss|lost (?:all |the |your )+data|leaked")],
  ['unproven', .9, W("(?:non|mai) (?:ancora |l.ho |li ho |è |sono |ho )*(?:ancora )?(?:provat|testat|verificat|controllat)[oaie]|da (?:verificare|provare|testare|confermare)|(?:not|haven't|hasn't|never)(?: been| yet| actually)* (?:tested|verified|tried|checked|run)|untested|unverified|needs? (?:testing|checking)|should work|dovrebbe (?:funzionare|bastare|andare)")],
  ['doubt', .85, W("forse|non (?:lo )?so|non (?:sono |ne sono )?(?:del tutto )?(?:sicur|cert)[oa]|probabilmente|potrebbe(?:ro)?|sembra(?:no)? (?:che|di|a posto|ok|funzion\\p{L}+|essere|risolt\\p{L})|ipotizzo|ipotesi|dubbi[oa]?|non (?:ho |è |mi è )?(?:ancora )?(?:capit|chiar|trovat)[oa]|maybe|perhaps|(?:not|i'm not) (?:sure|certain)|unsure|unclear|i (?:don't|do not) know|probably|possibly|might|i (?:think|suspect|guess)|seems? (?:to|like|ok|fine)|haven't found")],
  ['sorry', .8, W("ho sbagliato|(?:un )?mio errore|colpa mia|mi sono sbagliat[oa]|my (?:mistake|fault|bad)|i was wrong|i (?:made a mistake|got (?:it|that) wrong)")],
  ['lead', .8, W("(?:trovat|individuat|scopert|isolat)[oaie] (?:la |il |l.|lo )?(?:vera |vero )?(?:causa|colpevole|motivo|problema|errore|bug|soluzione)|ecco (?:perché|la causa|il problema|il motivo)|la causa (?:è|era)|found (?:it|why|the (?:cause|bug|culprit|problem|issue|reason|root cause))|root cause(?: is|:)|that(?:'s| is| explains) why|figured (?:it )?out")],
  ['alert', .9, W("(?:trovat[oaie]|c.è|ci sono|found|there(?:'s| is| are)) (?:un |una |altri |due |tre |a |an |another |two |three )(?:\\p{L}+ ){0,2}?(?:bug|difett[oi]|problem[ai]?|errore|error[is]?|falla|vulnerabilità|regressione|defects?|issues?|problems|race condition|regression|vulnerability)|un (?:bug|difetto)(?: \\p{L}+)?|qualcosa non (?:va|torna|quadra)|non (?:funziona|torna|quadra|compila)(?:no)?|something(?:'s| is) (?:wrong|off)|(?:doesn't|does not|don't|isn't|not) work(?:ing)?")],
  ['caution', .6, W("attenzione|rischi[oa]?|pericolos[oa]|cautela|careful|warning|risky?|caution|dangerous|beware")],
  ['claim', 1, W("fatto|funziona(?:no)?|risolt[oaie]|corrett[oaie]|sistemat[oaie]|a posto|pront[oaie]|completat[oaie]|verificat[oaie]|(?:tutti i )?test (?:passano|verdi|superati)|passano|done|fixed|solved|resolved|works|working|ready|completed?|verified|(?:all )?tests pass(?:ed)?|passe[sd]")],
  // openly voiced feelings: they colour the talk, they prove nothing about the work
  ['amused', .9, W("(?:b?ah|eh|ih)(?:ah|eh|ih)+h?|a?hah[ah]+|lol|che ridere|divertente|spassos[oa]|funny|hilarious")],
  ['regret', .8, W("mi dispiace|condoglianze|purtroppo|peccato|che tristezza|triste|sorry to hear|so sorry|unfortunately|sadly|heartbreaking")],
  ['delight', .85, W("che (?:bell[oaie]|figata|meraviglia|spettacolo|gioia)|adoro|fantastic[oa]|meraviglios[oa]|bellissim[oaie]|stupend[oa]|evviva|amazing|awesome|wonderful|fantastic|beautiful|love (?:it|this|that)|yay|hooray")],
  ['wonder', .8, W("wow|incredibile|caspita|accidenti|però!|sorprendente|inaspettat[oa]|incredible|whoa|surprising(?:ly)?|unexpected(?:ly)?|no way")],
  ['warm', .7, W("ciao|buongiorno|buonasera|buonanotte|bentornat[oa]|benvenut[oa]|piacere|volentieri|grazie|prego|content[oa]|felice|complimenti|bravissim[oa]|tranquill[oa]|bella (?:domanda|idea)|ottima (?:domanda|idea)|hi|hello|welcome|thanks?(?: you)?|glad|happy to|nice to|good (?:question|idea|morning)|congrat(?:s|ulations)|well done")]
];
const FACE = { amused: '😂🤣😆😄😁😜😹', regret: '😢😭😞😔💔🙁', delight: '🎉🥳🤩🚀', wonder: '😮😲🤯', warm: '😊🙂❤💚🤗🥰😍😻' };
const SMILEY = [[/(?<!\S):-?D|(?<!\S);-?\)/u, 'amused'], [/(?<!\S):-?\)/u, 'warm'], [/(?<!\S):-?\(/u, 'regret']];
const FEELING = { amused: ['amused', 'laugh'], regret: ['sad', 'sigh'], delight: ['happy', 'bounce'], wonder: ['surprised', 'brows'], warm: ['tender', 'slowblink'] };
const UPSET = W("che palle|che schifo|cazzo|merda|uffa|incazzat[oa]|arrabbiat[oa]|furios[oa]|non ne posso più|che nervi|sono (?:stanc[oa]|stressat[oa]|esaust[oa]|frustrat[oa])|damn|fuck|shit|annoying|i hate|i'm (?:tired|exhausted|angry|frustrated|stressed)");
const NEG = /(?<![\p{L}])(?:non|né|senza|nessun[oa]?|zero|0|not|no|never|without|isn't|doesn't|don't|didn't|won't|can't|cannot|mai)\s+(?:[\p{L}']+\s+){0,2}$/iu;
const IF = /(?<![\p{L}])(?:se|qualora|quando|if|when|unless|whether|once|would|sarebbe|vorrei)(?![\p{L}])/iu;
const LOSS = W("lutto|funerale|(?:è|sono) (?:mort|mancat|venut)[oaie](?: a mancare)?|tumore|cancro|in ospedale|(?:mi hanno|sono stat[oa]) licenziat[oa]|(?:mi ha|ci siamo) lasciat[oi]|sono (?:molto |così )?(?:triste|a pezzi|depress[oa])|(?:notizia|notizie) (?:triste|tristi)|brutt[ae] notizi[ae]|passed away|(?:has |have )?died|funeral|cancer|in (?:the )?hospital|(?:got|was|been) (?:fired|laid off)|broke up|heartbroken|i(?:'m| am) (?:so |very )?(?:sad|depressed)|(?:sad|terrible) news");
const MACHINE = W("process[oi]|server|thread|link|servizi[oi]?|batteria|sessione|script|connessione|pid|process(?:es)?|service|battery|session|connection|daemon|socket|worker|job|container|pod");
const PRAISE = W("grazie(?: mille)?|figata|bravissim[oa]|brav[oa]|ottimo(?: lavoro)?|perfetto|funziona(?: benissimo| tutto)?|molto meglio|thank(?:s| you)|great job|well done|perfect|awesome|it works|much better");

const strip = s => s.replace(/`[^`]*`/g, ' ').replace(/"[^"]*"|«[^»]*»|“[^”]*”/g, ' ');      // quoted words are mentioned, not meant
const hit = (re, s) => { for (const m of s.matchAll(re)) if (!NEG.test(s.slice(0, m.index))) return m; return null; };
/** What one sentence declares: { kind, k } or null when it declares nothing. */
function read(sentence) {
  const s = strip(sentence); if (/\?\s*$/.test(s)) return null;                                // a question states nothing
  for (const [kind, k, re] of DECLARED) if (hit(re, s) && !(IF.test(s) && ['alert', 'alarmed', 'lead', 'claim', 'delight'].includes(kind))) return { kind, k };
  for (const kind in FACE) for (const c of FACE[kind]) if (s.includes(c)) return { kind, k: .9 };
  for (const [re, kind] of SMILEY) if (re.test(s)) return { kind, k: .8 };
  return null;
}
function sentences(text) {
  const plain = text.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/^\s*[|>].*$/gm, ' ').replace(/^#+\s*/gm, '').replace(/https?:\/\/\S+/g, ' ').replace(/[*_]{1,2}/g, '');
  return plain.split(/(?<=[.!?…;])\s+|\n+/).map(s => s.replace(/^\s*(?:[-•]|\d+\.)\s+/, '').trim()).filter(s => /[\p{L}\p{N}]/u.test(s));
}
const quote = s => '“' + (s.length > 90 ? s.slice(0, 88) + '…' : s) + '”';

const TOOLS = [[/^(Read|Glob|Grep|LSP|NotebookRead|read_|list_|get_)/i, 'reading'], [/^(Edit|Write|NotebookEdit|MultiEdit|publish|create|update)/i, 'writing'],
  [/(Search|Fetch|navigate|browser|find|page)/i, 'searching'], [/^(AskUserQuestion|ExitPlanMode)/, 'asking'], [/^(Agent|Task|SendMessage)/, 'delegating']];
const DOING = { reading: L('sta leggendo', 'reading'), writing: L('sta scrivendo', 'writing'), searching: L('sta cercando', 'searching'), delegating: L('ha delegato a un agente', 'delegated to an agent'), determined: L('comando in corso', 'command running') };

const CALM = ['idle', 'listening', 'speaking', 'thinking', 'waiting', 'asking', 'sleep'], GLAD = ['happy', 'eureka', 'amused', 'tender', 'surprised'];

class Mood {
  constructor(face) {
    Object.assign(this, { face, now: 0, act: 'idle', since: 0, why: '', cues: [], cue: null, cueEnd: 0, react: null, reactEnd: 0, running: new Map() });
    this.reset();
  }
  /** The ledger: what is known to be true about the work so far. */
  reset() { this.seq = 0; this.dirty = 0; this.edited = new Set(); this.reds = new Map(); this.green = null; this.later = ''; this.fails = 0; this.failed = ''; this.question = ''; this.fault = this.loss = ''; this.lastDoubt = null; this.felt = null; this.call = false; this.running.clear(); this.clear(); }
  /** What was just felt and why: it fades over about a minute instead of vanishing when the next tool starts. */
  feel(tone) { if (!CALM.includes(tone.expr)) this.felt = { expr: tone.expr, k: tone.k, why: tone.why, at: this.now }; }
  /** The feeling under the current activity: where things stand, or what was felt a moment ago, whichever is stronger. */
  under(but) {
    const s = this.standing(), f = this.felt, left = f ? f.k * .75 * Math.exp(-(this.now - f.at) / 28) : 0, a = s && !CALM.includes(s.expr) ? s.k * .7 : 0, red = s && s.expr === 'error';
    const u = left > .08 && left > a && !(red && GLAD.includes(f.expr)) ? { expr: f.expr, k: left, why: f.why } : a ? { expr: s.expr, k: a, why: s.why } : null;
    return u && u.expr !== but ? u : null;
  }
  clear() { this.cues = []; this.cue = null; this.react = null; this.cueEnd = this.reactEnd = 0; this.face.hush(); }
  activity(a, why) { if (a !== this.act) this.since = this.now; this.act = a; this.why = why || ''; }
  flash(expr, k, sec, why, gesture) { this.react = { expr, k, why }; this.feel(this.react); this.reactEnd = this.now + sec; if (gesture) this.face.gesture(gesture, Math.min(1, k)); }

  /* ---------- facts ---------- */
  /** A tool starts. `old` events only fill the ledger, so a window opened late still knows about a red test. */
  start(e, old) {
    this.running.set(e.id, { ...e, seq: ++this.seq }); if (old) return this.work();
    this.cues = this.cues.filter(c => c.tone).slice(-1); if (!this.cue || !this.cue.tone) { this.cue = null; this.face.hush(); }   // working: the work face comes first
    if (this.act !== 'asking' || this.now - this.since > 1.5) this.work();       // the transcript can report the tool just after its permission request
  }
  work() {
    const all = [...this.running.values()], e = all.find(t => t.kind === 'test') || all[all.length - 1];
    if (!e) return this.activity('thinking', L('sta ragionando', 'reasoning'));
    if (e.kind === 'test') return this.activity('waiting', L('test in corso', 'tests running'));
    if (e.kind === 'build') return this.activity('waiting', L('build in corso', 'build running'));
    const a = (TOOLS.find(([re]) => re.test(e.name)) || [0, 'determined'])[1];
    this.activity(a, a === 'asking' ? L('una risposta', 'for an answer') : `${DOING[a]} (${e.name})`);
  }
  result(r, old) {
    const t = this.running.get(r.id) || { name: '', kind: '', seq: 0 }, show = (...a) => old || this.flash(...a); this.running.delete(r.id);
    if (r.denied) show('listening', 1, 3, L('comando negato', 'command refused'), 'nod');
    else if (r.background) { if (t.kind === 'test') { this.green = null; this.later = L('test in background, esito non ancora noto', 'tests in the background, outcome not known yet'); } }
    else if (t.kind === 'test') { if (t.file && !t.late) this.changed(t.file, t.seq); this.tested(t, r, show); }
    else if (!r.ok || (t.kind === 'build' && r.broken)) {
      this.fails = t.name === this.failed ? this.fails + 1 : 1; this.failed = t.name;
      const why = t.kind === 'build' ? L('build fallita', 'build failed') : this.fails > 1 ? L(`${this.fails} errori di fila con ${t.name}`, `${this.fails} ${t.name} errors in a row`) : L(`errore da ${t.name || 'uno strumento'}`, `${t.name || 'a tool'} returned an error`);
      if (t.kind === 'build') this.broken = why;
      if (this.fails > 2) show('frustrated', .9, 3, why, 'shake'); else if (t.kind === 'build') show('error', .9, 3, why, 'flinch'); else show('concerned', .45 + .2 * this.fails, 2.2, why);
    } else {
      if (t.name === this.failed) { this.fails = 0; this.failed = ''; }
      if (t.kind === 'build') this.broken = '';
    }
    if (!r.denied && t.file && (r.ok || /^command:/.test(t.file)) && (t.kind !== 'test' || t.late)) this.changed(t.file, /^command:/.test(t.file) ? 0 : t.seq);   // a failed command may still have changed files
    if (!r.denied && t.agent && this.green) this.changed('agent');
    if (!old || this.running.size) this.work(); else this.activity('idle');
  }
  changed(file, seq) { this.edited.add(file); this.dirty = Math.max(this.dirty, seq || ++this.seq); }      // an edit asked for before a test also runs before it
  untested() {
    const all = [...this.edited], tail = L(', nessun test dopo', ', no test since'); if (all.length === 1 && all[0] === 'agent') return L('un agente ha lavorato dopo i test', 'an agent has worked since the tests');
    return (all.some(f => /^command:|^agent$/.test(f)) ? L('file modificati', 'files changed') : many(all.length, L('file modificato', 'file changed'), L('file modificati', 'files changed'))) + tail;
  }
  /** The red run that a green one answers: same command in the same folder, or the same command with fewer restrictions. */
  answered(t, total) {
    const words = c => c.split(/\s+/), mine = words(t.cmd || '');
    return [...this.reds].filter(([, r]) => r.dir === t.dir && (r.cmd === t.cmd || (total >= Math.max(1, r.total) && mine.every(w => words(r.cmd).includes(w)))));
  }
  tested(t, r, show) {
    const total = r.fail + r.pass, key = t.dir + '\n' + t.cmd; this.later = '';
    if (!r.ok || r.fail || r.broken) {
      const why = r.fail ? many(r.fail, L('test fallito', 'test failed'), L('test falliti', 'tests failed')) + (r.pass ? L(` su ${total}`, ` of ${total}`) : '') : L('il comando dei test è uscito con errore', 'the test command ended with an error'), before = this.reds.get(key);
      this.reds.set(key, { cmd: t.cmd, dir: t.dir, total: Math.max(total, before ? before.total : 0), why }); this.green = null;
      return show('error', r.fail ? Math.min(1.15, .75 + .5 * r.fail / total) : .8, 4, why, 'flinch');
    }
    if (!r.pass) return show('doubt', .7, 3, L('test finiti, ma non leggo quanti sono passati', 'tests ended, but no passed count was found'), 'tilt');
    const why = many(r.pass, L('test superato', 'test passed'), L('test superati', 'tests passed')), solved = this.answered(t, total), fewer = solved.find(([, q]) => total < q.total);
    if (fewer) { fewer[1].soft = true; fewer[1].why = L(`${why}, ma prima erano ${fewer[1].total}`, `${why}, but there were ${fewer[1].total} before`); return show('doubt', .85, 4, fewer[1].why, 'tilt'); }
    for (const [k] of solved) this.reds.delete(k);
    const fresh = t.seq >= this.dirty; if (fresh) { this.dirty = 0; this.edited.clear(); this.lastDoubt = null; }      // files may have changed while the tests ran
    this.green = { why };
    if (this.reds.size) return show('listening', .8, 2.5, L(`${why}, ma altri sono ancora rossi`, `${why}, but others are still red`));
    if (!fresh) return;
    if (solved.length) show('eureka', 1.1, 4.5, L(`era rosso, ora ${why}`, `it was red, now ${why}`), 'eureka'); else show('happy', .8, 3, why, 'nod');
  }
  red() { const all = [...this.reds.values()]; return all.find(r => !r.soft) || all[0]; }
  /** Where things stand right now, worst news first. This is the face that stays when the work stops. */
  verdict() { return this.standing(); }
  standing() {
    const n = this.edited.size, red = this.red();
    if (this.fault) return { expr: 'error', k: .8, why: this.fault };
    if (red) return red.soft ? { expr: 'doubt', k: .8, why: red.why } : { expr: 'error', k: .75, why: L('ancora rosso: ', 'still red: ') + red.why };
    if (this.broken) return { expr: 'error', k: .7, why: this.broken };
    if (this.question) return { expr: 'asking', k: .9, why: this.question };
    if (this.later) return { expr: 'waiting', k: .8, why: this.later };
    if (n) return { expr: 'doubt', k: .8, why: this.untested() };
    if (this.lastDoubt) return { ...this.lastDoubt, k: this.lastDoubt.k * .8 };
    if (this.loss) return { expr: 'sad', k: .55, why: this.loss };                                   // green tests are no reason to smile now
    if (this.green) return { expr: 'happy', k: .6, why: this.green.why };
    return null;
  }

  /* ---------- words ---------- */
  /** What a declaration looks like on the face, once checked against the ledger. */
  judge(d, s) {
    const said = quote(s), as = (expr, k, why, gesture) => ({ expr, k, why, gesture });
    switch (d.kind) {
      case 'alarmed': return as('alarmed', 1, said, 'flinch');
      case 'alert': return as('alert', d.k, L('segnala un problema: ', 'reports a problem: ') + said, 'lean');
      case 'caution': return as('concerned', d.k, L('avverte: ', 'warns: ') + said);
      case 'sorry': return as('sorry', d.k, L('ammette un errore: ', 'admits a mistake: ') + said, 'bow');
      case 'lead': return as('curious', d.k, L('ha una pista, non ancora provata: ', 'has a lead, not proven yet: ') + said, 'brows');
      case 'unproven': return as('doubt', d.k, L('dice di non averlo verificato: ', 'says it is not verified: ') + said, 'tilt');
      case 'doubt': return as('doubt', d.k, L('non è sicuro: ', 'is not sure: ') + said, 'tilt');
      case 'claim': {
        const red = this.red(); if (red || this.broken || this.later) return as('doubt', 1, L('dice che è a posto, ma: ', 'says it is fine, but: ') + (red ? red.why : this.broken || this.later), 'tilt');
        if (this.edited.size) return as('doubt', .8, L('dice che è a posto, ma: ', 'says it is fine, but: ') + this.untested(), 'tilt');
        return this.green && !this.loss ? as('happy', .7, this.green.why, 'nod') : null;                              // nothing to prove it: stay neutral
      }
    }
    const [expr, gesture] = FEELING[d.kind], low = (this.red() || this.loss) && GLAD.includes(expr);      // no cheering over a red test or bad news
    return as(low ? 'tender' : expr, low ? d.k * .5 : d.k, L('dal tono di: ', 'from the tone of: ') + said, low ? '' : gesture);
  }
  say(text, voice) {
    const all = sentences(text);
    for (const s of all) {
      const d = read(s), tone = d && this.judge(d, s); this.cues.push({ tone, voice, text: s, dur: Math.max(.7, s.length / (voice ? 15 : 24)) });
      if (tone && ['doubt', 'unproven', 'alert', 'alarmed'].includes(d.kind)) this.lastDoubt = tone;
    }
    this.note(text); if (voice) this.face.script(text); else this.pace();
  }
  /** Long texts are paced faster, but what matters stays long enough to be seen. */
  pace() {
    const MAX = 14, felt = this.cues.filter(c => c.tone).sort((a, b) => b.tone.k - a.tone.k), drop = new Set(felt.splice(5));
    this.cues = this.cues.filter(c => !drop.has(c)); let left = MAX; for (const c of felt) { c.dur = Math.max(1.9, Math.min(c.dur, 3.4)); left -= c.dur; }
    const plain = this.cues.filter(c => !c.tone), sum = plain.reduce((a, c) => a + c.dur, 0), k = Math.min(1, Math.max(1.5, left) / (sum || 1)); for (const c of plain) c.dur *= k;
  }
  /** Reasoning, when the transcript has it: only open doubts and problems count, and the text itself is not shown. */
  think(text) {
    const d = sentences(text).map(read).filter(d => d && ['doubt', 'unproven', 'alert', 'alarmed'].includes(d.kind)).pop(); if (!d) return;
    const alert = d.kind[0] === 'a'; this.flash(alert ? 'alert' : 'doubt', d.k * .8, 2.6, alert ? L('nel ragionamento segnala un problema', 'its reasoning reports a problem') : L('nel ragionamento esprime un dubbio', 'its reasoning voices a doubt'));
  }
  hear(text, echo) {                         // echo: the same words were just heard in a voice call
    if (echo) { this.heard(); return this.activity('thinking', L('sta ragionando', 'reasoning')); }
    this.clear(); this.heard(); this.activity('thinking', L('sta ragionando', 'reasoning'));
    this.tone(text);
  }
  /** Reacts to how the user sounds; touches neither the activity nor the ledger, so it is safe in the middle of a test. */
  tone(text) {
    const all = sentences(text), find = (re, no) => all.find(s => { const p = strip(s); return hit(re, p) && !IF.test(p) && !/\?\s*$/.test(p) && !(no && p.search(no) >= 0); }), loss = find(LOSS, MACHINE), trouble = all.some(s => { const d = read(s); return d && ['alert', 'alarmed'].includes(d.kind); }), but = /(?<![\p{L}])(?:ma|però|but|however|error[ei]?s?|fallit[oaie]|failed)(?![\p{L}])/iu.test(strip(text)), nice = !trouble && !but && find(PRAISE), upset = find(UPSET), soul = !trouble && all.map(s => ({ ...(read(s) || {}), s })).find(d => FEELING[d.kind]), said = this.call ? L('hai detto: ', 'you said: ') : L('hai scritto: ', 'you wrote: ');
    if (loss) { this.loss = said + quote(loss); this.flash('sad', 1.1, 7, this.loss, 'bow'); }
    else if (upset) this.flash('concerned', .95, 3.2, said + quote(upset), 'brows');
    else if (nice) this.flash('happy', .9, 3.2, said + quote(nice), 'bounce');
    else if (soul) { const [expr, gesture] = FEELING[soul.kind]; this.flash(expr, soul.k, 3, said + quote(soul.s), gesture); }
    else if (/\?\s*$/.test(text.trim())) this.flash('curious', .8, 2.4, L('gli hai fatto una domanda', 'you asked it something'), 'tilt');
    else this.flash('listening', 1, 1.8, L('ha ricevuto il tuo messaggio', 'got your message'), 'nod');
  }
  /** Text from before the window opened: only what still weighs on the present. */
  recall(text) { this.note(text); for (const s of sentences(text)) { const d = read(s); if (d && ['doubt', 'unproven', 'alert', 'alarmed'].includes(d.kind)) this.lastDoubt = this.judge(d, s); } }
  note(text) { const all = sentences(text), last = all[all.length - 1] || ''; this.question = /\?\s*[)"»]?$/.test(last) ? quote(last) : ''; }
  heard() { this.question = this.fault = this.loss = ''; this.lastDoubt = null; this.running.clear(); this.activity('idle'); for (const [k, r] of this.reds) if (r.soft) this.reds.delete(k); }
  prompt() { if (this.now >= this.reactEnd) this.flash('listening', 1, 1.5, L('ha ricevuto il tuo messaggio', 'got your message'), 'nod'); this.activity('thinking', L('sta ragionando', 'reasoning')); }
  ask() { this.clear(); this.activity('asking', L('un permesso', 'for permission')); this.face.gesture('brows'); }
  interrupted() { this.clear(); this.running.clear(); this.activity('idle'); this.flash('listening', 1, 2.5, L('lo hai interrotto', 'you interrupted it')); }
  broke() { this.clear(); this.fault = L('la risposta si è interrotta per un errore', 'the reply stopped with an error'); this.activity('idle'); this.face.gesture('flinch', .8); }
  calling(on) { this.call = on; this.face.meter = null; if (!on) { this.cues = []; this.face.hush(); } }
  stop() { this.running.clear(); this.activity('idle'); }
  end() { this.call = false; this.felt = null; this.clear(); this.activity('sleep', L('sessione chiusa', 'session closed')); }

  /** Called every frame; returns the expression to show, its strength and its reason. Facts come before words. */
  tick(dt) { this.now += dt; const m = this.current(dt), u = this.under(m.expr); return u ? { ...m, under: u } : m; }
  current(dt) {
    const t = this.now;
    if (this.react && t < this.reactEnd) { if (this.cue) this.cueEnd += dt; return this.react; }
    if (this.act === 'asking' || this.act === 'sleep') return { expr: this.act, k: 1, why: this.why };
    const heard = this.call && this.face.meter, silent = heard && !heard.on;      // the real voice sets the pace: no sound, no talking
    if (heard && heard.quiet > 2.5) { this.cues = this.cues.filter(c => !c.voice || !heard.spoke); if (this.cue && this.cue.voice) this.cue = null; }
    if (silent && this.cue && this.cue.voice) this.cueEnd += dt;
    if (this.cue && t >= this.cueEnd) this.cue = null;
    if (!this.cue && this.cues.length && !(silent && this.cues[0].voice)) { const c = this.cue = this.cues.shift(); this.cueEnd = t + c.dur; if (!heard) this.face.speak(c.dur, c.text); if (c.tone && c.tone.gesture) this.face.gesture(c.tone.gesture, .9); if (c.tone) this.feel(c.tone); }
    if (heard && heard.on && !this.cue) return { expr: 'speaking', k: 1, talking: true, why: L('ti sta parlando', 'talking to you') };
    if (this.cue) return this.cue.tone ? { ...this.cue.tone, talking: true } : { expr: 'speaking', k: 1, talking: true, why: this.cue.voice ? L('ti sta parlando', 'talking to you') : L('sta scrivendo la risposta', 'writing the reply') };
    if (this.act === 'idle') return this.verdict() || (this.call ? { expr: 'listening', k: .9, why: L('in chiamata, ti ascolta', 'in a call, listening to you') } : null) || { expr: 'idle', k: 1, why: L('nessun segnale', 'no signal') };
    return { expr: this.act, k: 1, why: this.why };
  }
}
window.VoltoMood = Mood; Mood.read = read; Mood.sentences = sentences;
})();
