/* Volto - built-in terminal: xterm.js on this side, a pseudo terminal running Claude Code on the server side. */
(function () {
'use strict';
const q = new URLSearchParams(location.search), id = q.get('term'), key = q.get('k'); if (!id) return;
const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
const post = (path, body) => fetch(`${path}?k=${key}&term=${id}`, { method: 'POST', body: JSON.stringify(body) });

(async () => {
  await load('vendor/xterm.js'); await load('vendor/addon-fit.js'); await load('vendor/addon-unicode11.js');
  const box = document.getElementById('term'), fit = new FitAddon.FitAddon();
  const t = new Terminal({ fontFamily: '"Cascadia Mono", Consolas, "SF Mono", Menlo, "DejaVu Sans Mono", monospace', fontSize: 14, scrollback: 8000, allowProposedApi: true,
    theme: { background: '#0b0d0c', foreground: '#d9dedb', cursor: '#5aff96', selectionBackground: '#2c4a3a' } });
  t.loadAddon(fit); t.loadAddon(new Unicode11Addon.Unicode11Addon()); t.unicode.activeVersion = '11'; t.open(box);

  // Keys travel one request at a time: parallel requests could arrive out of order.
  let queue = '', busy = false;
  const flush = async () => { if (busy) return; busy = true; while (queue) { const d = queue; queue = ''; try { await post('keys', { d }); } catch (e) { queue = ''; } } busy = false; };
  const send = d => { if (/^[\r1-9]$/.test(d)) voltoAnswered(); queue += d; flush(); };
  t.onData(send); t.onBinary(send);
  t.attachCustomKeyEventHandler(e => {
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && k === 'v') return false;                                  // let the browser paste
    if (mod && !e.altKey && k === 'c' && t.hasSelection()) { if (e.type === 'keydown') { navigator.clipboard.writeText(t.getSelection()); t.clearSelection(); } e.preventDefault(); return false; }
    if (e.key === 'Enter' && e.shiftKey) { if (e.type === 'keydown') send('\x1b\r'); e.preventDefault(); return false; }   // new line in the prompt
    return true;
  });

  let last = '', timer = 0;
  const size = () => { if (!box.clientWidth) return; fit.fit(); const s = t.cols + 'x' + t.rows; if (s !== last) { last = s; post('size', { c: t.cols, r: t.rows }); } };
  new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(size, 80); }).observe(box);
  await document.fonts.ready; size();

  const es = new EventSource(`term?k=${key}&term=${id}`);
  es.onopen = () => t.reset();                                                        // the server replays what was on screen
  es.onmessage = m => t.write(Uint8Array.from(atob(m.data), c => c.charCodeAt(0)));
  addEventListener('beforeunload', e => e.preventDefault());                           // closing the window ends Claude Code
  addEventListener('pagehide', () => navigator.sendBeacon(`bye?k=${key}&term=${id}`));  // ... and any voice call with it, at once
  t.focus(); window.voltoTerm = t;

  // Shortcut on the desktop, and the question it asks when it opens the app
  const it = navigator.language.startsWith('it'), $ = i => document.getElementById(i); let hide = 0;
  const note = s => { $('note').textContent = s; $('note').hidden = false; clearTimeout(hide); hide = setTimeout(() => { $('note').hidden = true; }, 7000); };
  $('shortcut').hidden = false; $('shortcut').textContent = it ? 'Crea scorciatoia' : 'Create shortcut';
  $('shortcut').title = it ? 'Icona sul desktop che apre Volto in questa cartella' : 'A desktop icon that opens Volto in this folder';
  $('shortcut').onclick = async () => {
    let r; try { r = await (await post('shortcut', {})).json(); } catch (e) { r = { error: it ? 'Volto non risponde' : 'Volto does not answer' }; }
    note(r.path ? (it ? 'Scorciatoia creata: ' : 'Shortcut created: ') + r.path : (it ? 'Scorciatoia non creata: ' : 'Shortcut not created: ') + r.error); t.focus();
  };
  // Claude Code waits for a prompt when a line starting with > sits between two rules: a menu, such as the trust question, does not look like that
  const ready = () => { const b = t.buffer.active, l = i => { const x = b.getLine(b.baseY + i); return x ? x.translateToString(true) : ''; }; for (let i = 1; i < t.rows - 1; i++) if (/^\s*[❯>]/.test(l(i)) && /─{10}/.test(l(i - 1)) && /─{10}/.test(l(i + 1))) return true; return false; };
  if (q.has('ask')) {
    q.delete('ask'); history.replaceState(null, '', '?' + q);                         // a reload does not ask again
    $('asktext').textContent = it ? 'Vuoi avviare una chat vocale?' : 'Start a voice chat?'; $('yes').textContent = it ? 'Sì, parliamo' : 'Yes, let’s talk'; $('no').textContent = it ? 'No, scrivo' : 'No, I’ll type';
    $('ask').onclose = async () => {
      t.focus(); if ($('ask').returnValue !== 'yes') return;
      const end = Date.now() + 120000; while (!ready() && Date.now() < end) await new Promise(r => setTimeout(r, 300));
      if (!ready()) return note(it ? 'Claude Code non è pronto: scrivi tu /voice call' : 'Claude Code is not ready: type /voice call yourself');
      send('/voice call'); setTimeout(() => send('\r'), 500);
    };
    $('ask').showModal();
  }
})();
})();
