/* Volto - turns session events into moods and mirrors the conversation. */
(function () {
'use strict';
const $ = id => document.getElementById(id), q = new URLSearchParams(location.search), demo = q.has('demo');
const it = (navigator.language || '').startsWith('it'), key = q.get('k') || '', session = q.get('s') || '';
const LABEL = it
  ? { idle: 'neutro', sleep: 'riposa', listening: 'in ascolto', thinking: 'pensa', happy: 'contento', doubt: 'perplesso', asking: 'ti ha chiesto', error: 'preoccupato', speaking: 'risponde', amused: 'divertito', tender: 'affettuoso', surprised: 'sorpreso', curious: 'incuriosito', determined: 'al lavoro', concerned: 'prudente', sorry: 'dispiaciuto', eureka: 'eureka!', alert: 'in allerta', alarmed: 'allarmato', sad: 'triste', frustrated: 'frustrato', reading: 'legge', writing: 'scrive', searching: 'cerca', delegating: 'delega', waiting: 'aspetta il risultato' }
  : { idle: 'neutral', sleep: 'resting', listening: 'listening', thinking: 'thinking', happy: 'happy', doubt: 'puzzled', asking: 'asked you', error: 'worried', speaking: 'replying', amused: 'amused', tender: 'warm', surprised: 'surprised', curious: 'curious', determined: 'working', concerned: 'careful', sorry: 'sorry', eureka: 'eureka!', alert: 'alert', alarmed: 'alarmed', sad: 'sad', frustrated: 'frustrated', reading: 'reading', writing: 'writing', searching: 'searching', delegating: 'delegating', waiting: 'waiting for the result' };

const face = window.voltoFace = new Face($('face')), mood = new VoltoMood(face), log = $('log');
let said = null, tools = {}, drafts = {}, draftNode = null, lastText = '', spoken = '';

/* ---------- conversation ---------- */
function rich(node, text) {               // bold and inline code only, always through text nodes
  node.textContent = '';
  for (const part of text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/)) {
    const m = /^(\*\*|`)([\s\S]+)\1$/.exec(part);
    if (!m) { node.append(part); continue; }
    const el = document.createElement(m[1] === '`' ? 'code' : 'strong'); el.textContent = m[2]; node.append(el);
  }
}
function add(cls, text) {
  const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80, d = document.createElement('div');
  d.className = 'msg ' + cls; rich(d, text); log.append(d);
  while (log.children.length > 200) log.firstChild.remove();
  if (stick) log.scrollTop = log.scrollHeight;
  return d;
}
function dropDraft() { if (draftNode) draftNode.remove(); draftNode = null; drafts = {}; }
function setTitle(t) { $('title').textContent = t; document.title = t + ' · Volto'; }

/* ---------- events ---------- */
function handle(e) {
  const live = !e.old;
  switch (e.t) {
    case 'title': setTitle(e.text); break;
    case 'style': applyStyle(e.style, e.face, e.quality, e.emotion); break;
    case 'user': {
      const echo = said && said.text === e.text && performance.now() - said.at < 5000; dropDraft(); if (!echo) add('user', e.text); said = null; if (live) { lastText = spoken = ''; mood.hear(e.text, echo); } else mood.heard(); break;
    }
    case 'call': mood.calling(e.on); add('tool', e.on ? (it ? '☎ in chiamata' : '☎ in a call') : (it ? '☎ chiamata finita' : '☎ call ended')); break;
    case 'talk': add((e.who === 'user' ? 'user ' : '') + 'voice', e.text); if (e.who === 'user') said = { text: e.text, at: performance.now() }; if (!live || e.late) break; if (e.who === 'user') mood.tone(e.text); else mood.say(e.text, true); break;
    case 'level': face.sound(e.v); break;
    case 'prompt': mood.prompt(); break;
    case 'session': log.textContent = ''; dropDraft(); mood.reset(); mood.activity('idle'); break;
    case 'thinking': if (live) { mood.work(); if (e.text) mood.think(e.text); } break;
    case 'delta': {
      const parts = drafts[e.id] = drafts[e.id] || []; if (parts[e.i] !== undefined) break; parts[e.i] = e.text; const text = parts.join('');
      if (!text.trim() || lastText.includes(text.trim())) break;   // the transcript can win the race
      if (!draftNode || draftNode.dataset.id !== e.id) { if (draftNode) draftNode.remove(); draftNode = add('', ''); draftNode.dataset.id = e.id; spoken = ''; }
      rich(draftNode, text); log.scrollTop = log.scrollHeight; spoken += e.text; talk(e.text); break;
    }
    case 'text': {
      dropDraft(); add('', e.text); if (!live) { mood.recall(e.text); break; }
      lastText = e.text; if (!spoken) talk(e.text); else if (e.text.startsWith(spoken.trim())) talk(e.text.slice(spoken.trim().length)); spoken = ''; break;
    }
    case 'tool': tools[e.id] = add('tool', '› ' + e.name); mood.start(e, !live); break;
    case 'result': if ((!e.ok || e.fail) && tools[e.id]) tools[e.id].classList.add('bad'); delete tools[e.id]; mood.result(e, !live); break;
    case 'broke': mood.broke(); break;
    case 'asking': mood.ask(); break;
    case 'interrupt': if (live) mood.interrupted(); else mood.heard(); break;
    case 'resume': mood.work(); break;
    case 'stop': mood.stop(); break;
    case 'end': mood.end(); break;
  }
}
function talk(text) { if (mood.act === 'asking') mood.work(); mood.say(text); }

/* ---------- style ---------- */
const opt = (sel, v, label) => { const o = document.createElement('option'); o.value = v; o.textContent = label || v; sel.append(o); };
Face.STYLES.filter(s => s !== 'portrait').forEach(s => opt($('style'), s));
Face.SHAPES.forEach(s => opt($('shape'), s));
const NAMES = it ? { auto: 'qualità auto', minimum: 'qualità minima', medium: 'qualità media', high: 'qualità alta', ultra: 'qualità ultra', sober: 'emozioni: sobrio', natural: 'emozioni: naturale', expressive: 'emozioni: espressivo', theatrical: 'emozioni: teatrale' }
  : { auto: 'quality: auto', minimum: 'quality: minimum', medium: 'quality: medium', high: 'quality: high', ultra: 'quality: ultra', sober: 'emotions: sober', natural: 'emotions: natural', expressive: 'emotions: expressive', theatrical: 'emotions: theatrical' };
Face.QUALITIES.forEach(s => opt($('quality'), s, NAMES[s])); Face.EMOTIONS.forEach(s => opt($('emotion'), s, NAMES[s]));
function applyStyle(style, shape, quality, emotion) {
  if (Face.QUALITIES.includes(quality)) { face.setQuality(quality); $('quality').value = quality; }
  if (Face.EMOTIONS.includes(emotion)) { face.emotion = emotion; $('emotion').value = emotion; }
  const [kind, pack] = (style || 'matrix').split(':');
  if (kind === 'portrait' && pack) {
    if (![...$('style').options].some(o => o.value === style)) opt($('style'), style);
    face.images = {};
    for (const e of Face.PORTRAITS) { const im = new Image(); im.onload = () => { face.images[e] = im; }; im.src = `portrait/${encodeURIComponent(pack)}/${e}?k=${key}`; }
  }
  face.setStyle(kind, shape || 'neutral'); $('style').value = style; $('shape').value = shape || 'neutral';
  $('shape').hidden = !Face.HUMAN.includes(kind);
}
function pickStyle() {
  applyStyle($('style').value, $('shape').value, $('quality').value, $('emotion').value);
  if (!demo) fetch(`style?k=${key}`, { method: 'POST', body: JSON.stringify({ style: $('style').value, face: $('shape').value, quality: $('quality').value, emotion: $('emotion').value }) }).catch(() => {});
}
$('style').onchange = $('shape').onchange = $('quality').onchange = $('emotion').onchange = pickStyle;
const term = q.get('term') || '';
window.voltoAnswered = () => { if (mood.act === 'asking') mood.work(); };        // the terminal saw the user answer
if (term) { document.body.classList.add('app'); $('toggle').textContent = 'Terminal'; }
$('toggle').onclick = () => { document.body.classList.toggle(term ? 'noterm' : 'nochat'); dispatchEvent(new Event('resize')); };
if (q.has('nochat')) document.body.classList.add('nochat');

/* ---------- loop: the face says how often it needs a frame; the browser pauses it when hidden ---------- */
const past = [];
let last = performance.now(), shown = '';
function frame() {
  requestAnimationFrame(frame);
  const t = performance.now(), dt = (t - last) / 1000; if (dt < face.wait()) return; last = t;
  const step = Math.min(0.1, dt), m = q.get('expr') ? { expr: q.get('expr'), k: 1 } : mood.tick(step);
  face.set(m.expr, m.k, m.under); face.draw(step);
  const p = face.p, label = LABEL[m.expr] + (m.why ? ': ' + m.why : '') + (m.under && m.under.why !== m.why ? ` · ${LABEL[m.under.expr]}: ${m.under.why}` : '');
  if (label !== shown) {                          // the reason is always there to read, with the last few before it
    shown = label; const box = $('mood'); box.textContent = label; past.unshift(new Date().toLocaleTimeString() + '  ' + label); past.length = Math.min(past.length, 8); box.title = past.join('\n');
  }
  document.documentElement.style.setProperty('--accent', `rgb(${p.r | 0},${p.g | 0},${p.b | 0})`);
}

$('ai').textContent = (demo ? (it ? 'DEMO, eventi simulati · ' : 'DEMO, simulated events · ') : '') + (it ? 'rappresentazione di un’AI, non è una persona reale' : 'a picture of an AI, not a real person');
applyStyle(q.get('style') || 'matrix', q.get('face') || 'neutral', q.get('quality') || 'auto', q.get('emotion') || 'expressive'); setTitle('Claude'); frame();

if (demo) {
  const T = (id, name, kind, more) => ({ t: 'tool', id, name, kind: kind || '', ...more }), R = (id, more) => ({ t: 'result', id, ok: true, fail: 0, pass: 0, ...more }), S = (i, e) => it ? i : e, test = { cmd: 'npm test' };
  const script = [
    [500, { t: 'title', text: S('Demo di Volto: eventi simulati', 'Volto demo: simulated events') }],
    [1200, { t: 'user', text: S('Il test del login è rosso. Ci guardi?', 'The login test is red. Can you take a look?') }], [2600, T(1, 'Read')], [2600, R(1)],
    [900, T(2, 'Bash', 'test', test)], [3000, R(2, { ok: false, fail: 2, pass: 40 })],
    [4600, { t: 'text', text: S('Forse è un problema di fuso orario, ma non sono sicuro.', 'Maybe it is a time zone mix-up, but I am not sure.') }], [3800, T(3, 'Grep')], [2400, R(3)],
    [800, { t: 'text', text: S('Trovata la causa: la scadenza usa l’ora locale.', 'Found the cause: the expiry uses local time.') }], [3600, T(4, 'Edit', '', { file: 'login.js' })], [2200, R(4)],
    [800, { t: 'text', text: S('Risolto!', 'Fixed!') }], [4200, T(5, 'Bash', 'test', test)], [1200, { t: 'asking' }], [3500, { t: 'resume' }], [2600, R(5, { pass: 42 })],
    [5000, { t: 'text', text: S('Ora la scadenza usa UTC. Tutti i test passano.', 'The expiry now uses UTC. All tests pass.') }], [3600, { t: 'stop' }],
    [5000, { t: 'user', text: S('Grazie. Oggi non è giornata, è morta mia nonna.', 'Thanks. Rough day, my grandmother passed away.') }], [7500, { t: 'text', text: S('Mi dispiace tanto. Il lavoro può aspettare.', 'I am so sorry. Work can wait.') }], [3500, { t: 'stop' }], [7000, null]
  ];
  const play = i => { const [wait, e] = script[i]; setTimeout(() => { if (e) handle(e); else { log.textContent = ''; mood.reset(); mood.activity('idle'); } play((i + 1) % script.length); }, wait); };
  if (q.has('expr')) script.forEach(s => s[1] && s[1].t !== 'asking' && handle(s[1])); else play(0);
} else {
  const es = new EventSource(`events?s=${encodeURIComponent(session)}&k=${key}&term=${term}`);
  es.onopen = () => { log.textContent = ''; dropDraft(); tools = {}; mood.reset(); };      // the server replays recent history on connect
  es.onmessage = m => handle(JSON.parse(m.data));
}
})();
