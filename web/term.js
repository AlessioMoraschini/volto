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
  t.focus(); window.voltoTerm = t;
})();
})();
