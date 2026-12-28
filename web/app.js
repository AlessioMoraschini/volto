/* Volto - turns session events into moods and mirrors the conversation. */
(function () {
'use strict';
const $ = id => document.getElementById(id), q = new URLSearchParams(location.search), demo = q.has('demo');
const it = (navigator.language || '').startsWith('it'), key = q.get('k') || '', session = q.get('s') || '';
const LABEL = it
  ? { idle: 'in attesa', sleep: 'sonnecchia', listening: 'in ascolto', thinking: 'pensa', focused: 'al lavoro', happy: 'soddisfatto', doubt: 'dubbioso', asking: 'aspetta te', error: 'qualcosa è andato storto', talking: 'parla' }
  : { idle: 'idle', sleep: 'dozing', listening: 'listening', thinking: 'thinking', focused: 'working', happy: 'satisfied', doubt: 'doubtful', asking: 'waiting for you', error: 'something went wrong', talking: 'talking' };

const face = new Face($('face')), log = $('log');
let base = 'idle', hold = null, holdUntil = 0, lastEvent = performance.now(), detail = '', drafts = {}, draftNode = null, lastTone = null, lastText = '', listenUntil = 0;

/* ---------- mood ---------- */
const now = () => performance.now();
const flash = (expr, sec) => { hold = expr; holdUntil = now() + sec * 1000; };
const setBase = (expr, info) => { base = expr; detail = info || ''; };

// Plain word matching, run locally: it reads the tone of the text, nothing more.
const TONES = {
  error: /\b(errore|errori|fallit[oaie]|non funziona|rott[oa]|purtroppo|mi dispiace|scusa|error|failed|failure|broken|crash(ed)?|unfortunately|sorry|can't|cannot)\b/gi,
  doubt: /\b(forse|dubbi[oa]?|non so|non sono sicur[oa]|probabilmente|dovrebbe|potrebbe|da verificare|non provat[oa]|maybe|perhaps|not sure|unsure|probably|might|should work|unclear|untested)\b/gi,
  happy: /(\b(fatto|funziona|riuscit[oa]|perfetto|ottimo|bene|bell[oa]|risolt[oa]|pronto|verde|done|works|working|fixed|solved|great|nice|perfect|passed|ready|success(ful)?(ly)?)\b|🎉|✅|😊)/gi
};
function tone(text) {
  const clean = text.replace(/```[\s\S]*?```/g, ' ').replace(/\bnon funziona\b/gi, 'fallito').replace(/\b(no|senza|without|0|zero) (errori|errore|errors?)\b/gi, 'ok');
  let best = null, top = 0;
  for (const k in TONES) { const n = (clean.match(TONES[k]) || []).length; if (n > top) { top = n; best = k; } }
  return best || (/\?\s*$/.test(clean) ? 'listening' : null);
}
function currentMood() {
  if (now() < listenUntil) return 'listening';
  if (hold && now() < holdUntil) return hold;
  hold = null;
  return base === 'idle' && now() - lastEvent > 180000 ? 'sleep' : base;
}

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
  if (live && !['title', 'style'].includes(e.t)) lastEvent = now();
  switch (e.t) {
    case 'title': setTitle(e.text); break;
    case 'style': applyStyle(e.style, e.face); break;
    case 'user': dropDraft(); add('user', e.text); if (live) { hold = lastTone = null; lastText = ''; listenUntil = now() + 1300; setBase('thinking'); } break;
    case 'prompt': hold = null; listenUntil = now() + 1300; setBase('thinking'); break;
    case 'thinking': if (live) setBase('thinking'); break;
    case 'delta': {
      const parts = drafts[e.id] = drafts[e.id] || []; parts[e.i] = e.text; const text = parts.join('');
      if (!text.trim() || lastText.includes(text.trim())) break;   // the transcript can win the race
      if (!draftNode || draftNode.dataset.id !== e.id) { if (draftNode) draftNode.remove(); draftNode = add('', ''); draftNode.dataset.id = e.id; }
      rich(draftNode, text); log.scrollTop = log.scrollHeight;
      react(e.text); break;
    }
    case 'text': { const seen = draftNode; dropDraft(); add('', e.text); if (live) { lastText = e.text; lastTone = tone(e.text); if (!seen) react(e.text); } break; }
    case 'tool': add('tool', '› ' + e.name); if (live) setBase('focused', e.name); break;
    case 'toolok': if (live && base === 'asking') setBase('focused'); break;
    case 'toolbad': { const l = log.lastElementChild; if (l && l.classList.contains('tool')) l.classList.add('bad'); if (live) { setBase('thinking'); flash('error', 2.6); } break; }
    case 'asking': setBase('asking'); hold = null; break;
    case 'interrupt': setBase('idle'); flash('doubt', 3); break;
    case 'stop': setBase('idle'); if (lastTone) flash(lastTone, 7); lastTone = null; break;
    case 'end': setBase('sleep'); hold = null; break;
  }
}
function react(text) { if (base === 'asking') setBase('thinking');  face.speak(Math.max(0.8, text.length / 45)); const t = tone(text); if (t) flash(t, Math.max(3, face.talk + 1)); }

/* ---------- style ---------- */
const opt = (sel, v, label) => { const o = document.createElement('option'); o.value = v; o.textContent = label || v; sel.append(o); };
Face.STYLES.filter(s => s !== 'portrait').forEach(s => opt($('style'), s));
Face.SHAPES.forEach(s => opt($('shape'), s));
function applyStyle(style, shape) {
  const [kind, pack] = (style || 'matrix').split(':');
  if (kind === 'portrait' && pack) {
    if (![...$('style').options].some(o => o.value === style)) opt($('style'), style);
    face.images = {};
    for (const e of Face.EXPRESSIONS) { const im = new Image(); im.onload = () => { face.images[e] = im; }; im.src = `portrait/${encodeURIComponent(pack)}/${e}?k=${key}`; }
  }
  face.setStyle(kind, shape || 'neutral'); $('style').value = style; $('shape').value = shape || 'neutral';
  $('shape').hidden = !['matrix', 'hologram', 'wireframe', 'marble'].includes(kind);
}
function pickStyle() {
  applyStyle($('style').value, $('shape').value);
  if (!demo) fetch(`style?k=${key}`, { method: 'POST', body: JSON.stringify({ style: $('style').value, face: $('shape').value }) }).catch(() => {});
}
$('style').onchange = $('shape').onchange = pickStyle;
$('toggle').onclick = () => document.body.classList.toggle('nochat');
if (q.has('nochat')) document.body.classList.add('nochat');

/* ---------- loop: ~30 fps, paused by the browser when hidden ---------- */
let last = now(), shown = '';
function frame() {
  requestAnimationFrame(frame);
  const t = now(), dt = (t - last) / 1000; if (dt < 0.03) return; last = t;
  const m = q.get('expr') || currentMood(); face.set(m); face.draw(Math.min(0.1, dt));
  const p = face.p, label = (face.talk > 0 && (m === base || m === 'thinking') ? LABEL.talking : LABEL[m]) + (m === 'focused' && detail ? ' · ' + detail : '');
  if (label !== shown) $('mood').textContent = shown = label;
  document.documentElement.style.setProperty('--accent', `rgb(${p.r | 0},${p.g | 0},${p.b | 0})`);
}

applyStyle(q.get('style') || 'matrix', q.get('face') || 'neutral'); setTitle('Claude'); frame();

if (demo) {
  const script = [
    [500, { t: 'title', text: 'Volto demo' }], [1200, { t: 'user', text: 'The login test is red. Can you take a look?' }], [2800, { t: 'tool', name: 'Read' }], [2200, { t: 'tool', name: 'Bash' }],
    [2200, { t: 'toolbad' }], [3200, { t: 'text', text: 'The token expires one hour early. It is **probably** a time zone mix-up, but I am not sure yet.' }], [5000, { t: 'tool', name: 'Edit' }],
    [2500, { t: 'asking' }], [4000, { t: 'tool', name: 'Bash' }], [2500, { t: 'text', text: 'Fixed: the expiry now uses UTC. All 42 tests **passed**.' }], [2500, { t: 'stop' }], [9000, null]
  ];
  const play = i => { const [wait, e] = script[i]; setTimeout(() => { if (e) handle(e); else log.textContent = ''; play((i + 1) % script.length); }, wait); };
  if (q.has('expr')) script.forEach(s => s[1] && s[1].t !== 'asking' && handle(s[1])); else play(0);
} else {
  const es = new EventSource(`events?s=${encodeURIComponent(session)}&k=${key}`);
  es.onopen = () => { log.textContent = ''; dropDraft(); };      // the server replays recent history on connect
  es.onmessage = m => handle(JSON.parse(m.data));
}
})();
