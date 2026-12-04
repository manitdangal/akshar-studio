import { SEED_DICT, romanizeWord, hasDevanagari } from './translit.js';
import { BASE_STYLE, TEMPLATES, TEXT_PRESETS, resolveStyle, finalStyle, group, renderOverlay, findLine, previewHtml, uid } from './captions.js';
import { FONT_LIST, isDeva, injectFontFaces } from './fonts.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = t => { t = Math.max(0, t || 0); const m = Math.floor(t / 60); return `${String(m).padStart(2, '0')}:${(t - m * 60).toFixed(2).padStart(5, '0')}`; };
const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const S = {
  pid: null, name: 'Untitled', canvas: { w: 1080, h: 1920, auto: true, fit: 'fit', bg: '#000000' },
  media: [], clips: [], captions: [], texts: [], style: { ...BASE_STYLE, ...TEMPLATES[1].s },
  settings: { templateId: 'karaoke', script: 'roman', casual: true, lang: 'ne', aspect: 'orig' },
  t: 0, playing: false, sel: null, pps: 60,
};

// ======================================================= dictionary / text
const userDict = JSON.parse(localStorage.getItem('akshar.dict') || '{}');
const dict = () => ({ ...SEED_DICT, ...userDict });
const saveDict = () => localStorage.setItem('akshar.dict', JSON.stringify(userDict));
const core = w => w.replace(/^[\s"'“”‘’(\[]+|[\s"'“”‘’)\],.!?।॥:;-]+$/gu, '');
const display = w => S.settings.script === 'roman'
  ? romanizeWord(w.o, dict(), { casual: S.settings.casual, lang: S.settings.lang }) : w.o;
const refreshText = () => { for (const l of S.captions) for (const w of l.words) w.t = display(w); };

// ======================================================= timeline math
const starts = () => { let t = 0; return S.clips.map(c => { const s = t; t += c.out - c.in; return s; }); };
const total = () => S.clips.reduce((a, c) => a + c.out - c.in, 0);
const mediaOf = c => S.media.find(m => m.id === c.media);
function locate(T) {
  const st = starts();
  for (let i = 0; i < S.clips.length; i++) {
    const c = S.clips[i], d = c.out - c.in;
    if (T < st[i] + d || i === S.clips.length - 1) return { i, c, start: st[i], local: c.in + clamp(T - st[i], 0, d) };
  }
  return null;
}

// ======================================================= history + save
const undoStack = [], redoStack = [];
const snap = () => JSON.stringify({ clips: S.clips, captions: S.captions, texts: S.texts, style: S.style, canvas: S.canvas });
function commit() { undoStack.push(snap()); if (undoStack.length > 100) undoStack.shift(); redoStack.length = 0; }
function restore(json) {
  Object.assign(S, JSON.parse(json));
  if (S.sel && !findSel()) S.sel = null;
  refreshAll();
}
function undo() { if (!undoStack.length) return; redoStack.push(snap()); restore(undoStack.pop()); }
function redo() { if (!redoStack.length) return; undoStack.push(snap()); restore(redoStack.pop()); }
$('undo').onclick = undo; $('redo').onclick = redo;

let saveTimer = null;
function save(now = false) {
  if (!S.pid) return Promise.resolve();
  clearTimeout(saveTimer);
  const go = () => fetch(`/api/project/${S.pid}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: S.name, canvas: S.canvas, clips: S.clips, captions: S.captions, texts: S.texts, style: S.style, settings: S.settings }),
  });
  if (now) return go();
  saveTimer = setTimeout(go, 600);
  return Promise.resolve();
}

// ======================================================= player
const videos = {};
let cur = null; // {i, v}
function vid(mid) {
  if (!videos[mid]) {
    const v = document.createElement('video');
    v.src = `/api/project/${S.pid}/media/${mid}`; v.preload = 'auto'; v.playsInline = true;
    v.addEventListener('seeked', () => { if (!S.playing) draw(); });
    $('videos').appendChild(v); videos[mid] = v;
  }
  return videos[mid];
}
function showAt(T) {
  const loc = locate(T);
  if (!loc) { Object.values(videos).forEach(v => v.classList.remove('on')); cur = null; return; }
  const v = vid(loc.c.media);
  for (const o of Object.values(videos)) if (o !== v) { o.classList.remove('on'); if (!o.paused) o.pause(); }
  v.classList.add('on');
  v.volume = clamp(loc.c.vol ?? 1, 0, 1);
  if (Math.abs(v.currentTime - loc.local) > 0.04) v.currentTime = loc.local;
  cur = { i: loc.i, v };
}
function play() {
  if (!S.clips.length) return;
  if (S.t >= total() - 0.05) S.t = 0;
  showAt(S.t); S.playing = true; $('play').textContent = '❚❚';
  cur.v.play().catch(() => {});
  requestAnimationFrame(tick);
}
function pause() { S.playing = false; $('play').textContent = '▶'; cur?.v.pause(); draw(); }
function tick() {
  if (!S.playing || !cur) return;
  const c = S.clips[cur.i], st = starts()[cur.i];
  if (!c) return pause();
  if (cur.v.currentTime >= c.out - 0.03 || cur.v.ended) {
    const next = cur.i + 1;
    if (next >= S.clips.length) { S.t = total(); pause(); return; }
    cur.v.pause(); S.t = starts()[next]; showAt(S.t); cur.v.play().catch(() => {});
  } else S.t = st + (cur.v.currentTime - c.in);
  draw(true);
  requestAnimationFrame(tick);
}
function seek(T) { S.t = clamp(T, 0, Math.max(0, total())); showAt(S.t); draw(); }
$('play').onclick = () => (S.playing ? pause() : play());

// canvas fit + overlay
function layoutCanvas() {
  const vp = $('viewport'), c = $('canvas');
  const W = vp.clientWidth - 32, H = vp.clientHeight - 8;
  const k = Math.min(W / S.canvas.w, H / S.canvas.h);
  c.style.width = S.canvas.w * k + 'px'; c.style.height = S.canvas.h * k + 'px';
  c.style.background = S.canvas.bg;
  document.querySelectorAll('#videos video').forEach(v => { v.style.objectFit = S.canvas.fit === 'fill' ? 'cover' : 'contain'; });
  return k;
}
const capStyle = () => resolveStyle(S.style, S.settings.script);
const textLine = it => ({ id: it.id, s: it.s, e: it.e, words: [{ t: it.text, s: it.s, e: it.e }] });
let lastActive = null;
function draw(playing = false) {
  const k = layoutCanvas();
  renderOverlay($('overlay'), [
    { lines: S.captions, kind: 'cap', style: () => capStyle() },
    { lines: S.texts.map(textLine), kind: 'text', style: l => resolveStyle(S.texts.find(x => x.id === l.id).style, S.settings.script) },
  ], S.t, S.canvas.h, k, S.sel);
  $('empty').style.display = S.clips.length ? 'none' : 'grid';
  $('tcur').textContent = fmt(S.t); $('tdur').textContent = fmt(total());
  const x = S.t * S.pps;
  $('phead').style.left = x + 'px';
  if (playing) {
    const sc = $('tlscroll');
    if (x > sc.scrollLeft + sc.clientWidth - 60 || x < sc.scrollLeft) sc.scrollLeft = x - 80;
  }
  const a = S.captions[findLine(S.captions, S.t)]?.id ?? null;
  if (a !== lastActive) {
    document.querySelectorAll('.ln.on').forEach(e => e.classList.remove('on'));
    const el = a && document.querySelector(`.ln[data-id="${a}"]`);
    if (el) { el.classList.add('on'); if (!el.contains(document.activeElement)) el.scrollIntoView({ block: 'nearest' }); }
    lastActive = a;
  }
}
new ResizeObserver(() => draw()).observe($('viewport'));

// drag captions / text on the video
$('overlay').addEventListener('pointerdown', e => {
  const el = e.target.closest('.cap-line'); if (!el) return;
  const kind = el.dataset.kind, id = el.dataset.id;
  select({ kind, id });
  const target = kind === 'text' ? S.texts.find(x => x.id === id).style : S.style;
  const r = $('canvas').getBoundingClientRect();
  const x0 = e.clientX, y0 = e.clientY, ox = target.x ?? 0.5, oy = target.y ?? 0.78;
  let moved = false;
  const mv = ev => {
    if (!moved) { commit(); moved = true; }
    target.y = clamp(oy + (ev.clientY - y0) / r.height, 0.03, 0.97);
    if (kind === 'text') target.x = clamp(ox + (ev.clientX - x0) / r.width, 0.05, 0.95);
    draw();
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (moved) { save(); renderInspector(); } };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});

// ======================================================= selection
function findSel() {
  const s = S.sel; if (!s) return null;
  if (s.kind === 'clip') return S.clips.find(c => c.id === s.id);
  if (s.kind === 'cap') return S.captions.find(c => c.id === s.id);
  if (s.kind === 'text') return S.texts.find(c => c.id === s.id);
}
function select(sel) {
  S.sel = sel;
  document.querySelectorAll('.item.sel').forEach(e => e.classList.remove('sel'));
  if (sel) document.querySelector(`.item[data-id="${sel.id}"]`)?.classList.add('sel');
  const labels = { clip: 'Video clip selected', cap: 'Caption line selected', text: 'Text selected' };
  $('selInfo').textContent = sel ? labels[sel.kind] : '';
  renderInspector(); draw();
}

// ======================================================= timeline
function renderTimeline() {
  const T = Math.max(total(), 10), pps = S.pps;
  $('tlinner').style.width = (T * pps + 300) + 'px';
  // ruler
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const step = steps.find(s => s * pps >= 70) || 600;
  let html = '';
  for (let t = 0; t <= T + 10; t += step) {
    html += `<div class="tk" style="left:${t * pps}px">${fmt(t).replace(/\.\d+$/, '')}</div>`;
    for (let m = 1; m < 4; m++) html += `<div class="tk minor" style="left:${(t + step * m / 4) * pps}px"></div>`;
  }
  $('ruler').innerHTML = html;
  // clips
  const st = starts();
  $('trVid').innerHTML = S.clips.map((c, i) => {
    const m = mediaOf(c), w = (c.out - c.in) * pps;
    let tiles = '';
    if (m?.strip) {
      const tw = m.strip.w, n = Math.min(200, Math.ceil(w / tw));
      for (let j = 0; j < n; j++) {
        const tt = c.in + (j * tw + tw / 2) / pps;
        const idx = clamp(Math.floor(tt / m.strip.interval), 0, m.strip.n - 1);
        tiles += `<div style="width:${tw}px;background-image:url(/api/project/${S.pid}/media/${m.id}/strip);background-position:-${idx * tw}px 0;background-size:${m.strip.n * tw}px 100%"></div>`;
      }
    }
    return `<div class="item clip${S.sel?.id === c.id ? ' sel' : ''}" data-kind="clip" data-id="${c.id}" style="left:${st[i] * pps}px;width:${w}px">
      <div class="strip">${tiles}</div><span class="lbl">${escH(m?.name || '')} · ${(c.out - c.in).toFixed(1)}s${(c.vol ?? 1) !== 1 ? ` · 🔊${Math.round(c.vol * 100)}%` : ''}</span>
      <div class="hd l"></div><div class="hd r"></div></div>`;
  }).join('');
  const block = (kind, it, label) => `<div class="item ${kind}${S.sel?.id === it.id ? ' sel' : ''}" data-kind="${kind}" data-id="${it.id}" style="left:${it.s * pps}px;width:${Math.max(4, (it.e - it.s) * pps)}px">${escH(label)}<div class="hd l"></div><div class="hd r"></div></div>`;
  $('trCap').innerHTML = S.captions.map(l => block('cap', l, l.words.map(w => w.t).join(' '))).join('');
  $('trText').innerHTML = S.texts.map(t => block('text', t, t.text)).join('');
  draw();
}

function seekFromX(clientX) {
  const r = $('tlinner').getBoundingClientRect();
  seek((clientX - r.left) / S.pps);
}
$('ruler').addEventListener('pointerdown', e => {
  if (S.playing) pause();
  seekFromX(e.clientX);
  const mv = ev => seekFromX(ev.clientX);
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});

$('tlinner').addEventListener('pointerdown', e => {
  if (e.target.closest('.ruler')) return;
  const item = e.target.closest('.item');
  if (!item) { if (S.playing) pause(); seekFromX(e.clientX); select(null); return; }
  const kind = item.dataset.kind, id = item.dataset.id;
  const handle = e.target.classList.contains('hd') ? (e.target.classList.contains('l') ? 'l' : 'r') : 'move';
  if (S.sel?.id !== id) select({ kind, id });
  const x0 = e.clientX, pps = S.pps;
  const obj = findSel(); const orig = JSON.parse(JSON.stringify(obj));
  let moved = false, dropIdx = null;
  const mark = document.createElement('div'); mark.className = 'dropmark';

  const mv = ev => {
    const dx = (ev.clientX - x0) / pps;
    if (!moved && Math.abs(ev.clientX - x0) < 3) return;
    if (!moved) { commit(); moved = true; }
    if (kind === 'clip') {
      const m = mediaOf(obj);
      if (handle === 'l') obj.in = clamp(orig.in + dx, 0, orig.out - 0.1);
      else if (handle === 'r') obj.out = clamp(orig.out + dx, orig.in + 0.1, m.duration);
      else {
        // reorder: find the gap closest to the pointer
        const r = $('tlinner').getBoundingClientRect(), T = (ev.clientX - r.left) / pps;
        const st = starts(); let best = 0, bd = Infinity;
        for (let i = 0; i <= S.clips.length; i++) {
          const edge = i < S.clips.length ? st[i] : total();
          if (Math.abs(edge - T) < bd) { bd = Math.abs(edge - T); best = i; }
        }
        dropIdx = best; mark.style.left = ((best < S.clips.length ? st[best] : total()) * pps) + 'px';
        if (!mark.parentNode) $('trVid').appendChild(mark);
        item.classList.add('ghost');
        return;
      }
    } else {
      const it = obj;
      if (handle === 'move') {
        const d = Math.max(dx, -orig.s);
        it.s = orig.s + d; it.e = orig.e + d;
        if (it.words && kind === 'cap') it.words.forEach((w, j) => { w.s = orig.words[j].s + d; w.e = orig.words[j].e + d; });
      } else {
        if (handle === 'l') it.s = clamp(orig.s + dx, 0, orig.e - 0.1); else it.e = Math.max(orig.s + 0.1, orig.e + dx);
        if (kind === 'cap') {
          const od = orig.e - orig.s || 1, nd = it.e - it.s;
          it.words.forEach((w, j) => { w.s = it.s + (orig.words[j].s - orig.s) / od * nd; w.e = it.s + (orig.words[j].e - orig.s) / od * nd; });
        }
      }
      if (kind === 'cap') S.captions.sort((a, b) => a.s - b.s);
      if (kind === 'text') S.texts.sort((a, b) => a.s - b.s);
    }
    renderTimeline(); seek(S.t);
  };
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
    if (kind === 'clip' && dropIdx !== null) {
      const from = S.clips.indexOf(obj);
      S.clips.splice(from, 1);
      S.clips.splice(dropIdx > from ? dropIdx - 1 : dropIdx, 0, obj);
      mark.remove();
    }
    if (moved) { renderTimeline(); renderLines(); seek(S.t); save(); }
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});

$('zoom').oninput = e => { S.pps = +e.target.value; renderTimeline(); };
$('tlscroll').addEventListener('wheel', e => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  S.pps = clamp(S.pps * (e.deltaY < 0 ? 1.15 : 0.87), 5, 400); $('zoom').value = S.pps; renderTimeline();
}, { passive: false });
function fitZoom() {
  const w = $('tlscroll').clientWidth - 120;
  S.pps = clamp(w / Math.max(total(), 5), 5, 400); $('zoom').value = S.pps;
}

// split / delete
function split() {
  const T = S.t;
  const sel = findSel();
  if (S.sel?.kind === 'cap' && sel && sel.s < T && T < sel.e) {
    commit();
    const a = sel.words.filter(w => w.s < T), b = sel.words.filter(w => w.s >= T);
    if (!a.length || !b.length) return;
    const nl = { id: uid('l'), s: T, e: sel.e, words: b };
    sel.e = T; sel.words = a;
    S.captions.splice(S.captions.indexOf(sel) + 1, 0, nl);
  } else if (S.sel?.kind === 'text' && sel && sel.s < T && T < sel.e) {
    commit();
    const nt = { ...JSON.parse(JSON.stringify(sel)), id: uid('t'), s: T };
    sel.e = T; S.texts.splice(S.texts.indexOf(sel) + 1, 0, nt);
  } else {
    const loc = locate(T);
    if (!loc || loc.local - loc.c.in < 0.05 || loc.c.out - loc.local < 0.05) return;
    commit();
    const c2 = { ...loc.c, id: uid('c'), in: loc.local };
    loc.c.out = loc.local;
    S.clips.splice(loc.i + 1, 0, c2);
  }
  refreshAll();
}
function del() {
  const sel = findSel(); if (!sel) return;
  commit();
  if (S.sel.kind === 'clip') S.clips.splice(S.clips.indexOf(sel), 1);
  if (S.sel.kind === 'cap') S.captions.splice(S.captions.indexOf(sel), 1);
  if (S.sel.kind === 'text') S.texts.splice(S.texts.indexOf(sel), 1);
  S.sel = null; refreshAll();
}
$('split').onclick = split; $('del').onclick = del;

document.addEventListener('keydown', e => {
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.type !== 'range';
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
  if (typing) return;
  if (e.code === 'Space') { e.preventDefault(); S.playing ? pause() : play(); }
  else if (e.key === 's' || e.key === 'S') split();
  else if (e.key === 'Delete' || e.key === 'Backspace') del();
  else if (e.key === 'ArrowLeft') seek(S.t - (e.shiftKey ? 1 : 1 / 30));
  else if (e.key === 'ArrowRight') seek(S.t + (e.shiftKey ? 1 : 1 / 30));
});

// ======================================================= media
function renderMedia() {
  $('mgrid').innerHTML = S.media.map(m => `<div class="mcard" data-id="${m.id}" title="${escH(m.name)}">
    <div style="height:100%;margin:auto;aspect-ratio:${m.width}/${m.height};background:url(/api/project/${S.pid}/media/${m.id}/strip) 0 0/${m.strip.n * 100}% 100%"></div>
    <span class="nm">${escH(m.name)}</span><span class="dur">${fmt(m.duration).replace(/\.\d+$/, '')}</span>
    <button class="add" title="Add to timeline">＋</button></div>`).join('');
  document.querySelectorAll('.mcard').forEach(el => {
    const add = () => addClip(S.media.find(m => m.id === el.dataset.id));
    el.querySelector('.add').onclick = e => { e.stopPropagation(); add(); };
    el.ondblclick = add;
  });
}
function addClip(m) {
  commit();
  S.clips.push({ id: uid('c'), media: m.id, in: 0, out: m.duration, vol: 1 });
  fitZoom(); refreshAll();
}
async function importFiles(files) {
  if (!S.pid) await newProject();
  for (const f of files) {
    $('status').textContent = `Importing ${f.name}…`;
    const fd = new FormData(); fd.append('file', f);
    const r = await fetch(`/api/project/${S.pid}/media`, { method: 'POST', body: fd });
    const j = await r.json();
    if (!r.ok) { alert(`${f.name}: ${j.detail}`); continue; }
    S.media.push(j.media); S.canvas = j.canvas;
    if (S.name === 'Untitled') { S.name = f.name.replace(/\.[^.]+$/, ''); $('projName').value = S.name; }
    addClip(j.media);
  }
  $('status').textContent = 'Ready. Choose the language and press Generate.';
  renderMedia(); applyAspect(S.settings.aspect, false); save(true);
}
$('file').onchange = e => { importFiles([...e.target.files]); e.target.value = ''; };
const drop = $('drop');
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); importFiles([...e.dataTransfer.files]); });
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { if (!e.target.closest('#drop')) { e.preventDefault(); if (e.dataTransfer.files.length) importFiles([...e.dataTransfer.files]); } });

// canvas settings
const ASPECTS = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '4:5': [1080, 1350] };
function applyAspect(a, user = true) {
  if (user) commit();
  S.settings.aspect = a;
  if (ASPECTS[a]) { [S.canvas.w, S.canvas.h] = ASPECTS[a]; S.canvas.auto = false; }
  else {
    const m = S.clips.length ? mediaOf(S.clips[0]) : S.media[0];
    if (m) { S.canvas.w = m.width - m.width % 2; S.canvas.h = m.height - m.height % 2; }
    S.canvas.auto = true;
  }
  $('aspect').value = a; draw(); if (user) save();
}
$('aspect').onchange = e => applyAspect(e.target.value);
$('fit').onchange = e => { commit(); S.canvas.fit = e.target.value; draw(); save(); };
$('bg').oninput = e => { S.canvas.bg = e.target.value; draw(); save(); };

// ======================================================= captions panel
function renderLines() {
  $('lineCount').textContent = S.captions.length ? `(${S.captions.length})` : '';
  const box = $('lines'); box.innerHTML = '';
  for (const l of S.captions) {
    const d = document.createElement('div');
    d.className = 'ln'; d.dataset.id = l.id;
    const orig = l.words.map(w => w.o).join(' ');
    d.innerHTML = `<div class="tm"><span>${fmt(l.s)} → ${fmt(l.e)}</span></div><input class="tx">${S.settings.script === 'roman' && hasDevanagari(orig) ? '<div class="orig"></div>' : ''}`;
    d.querySelector('.tx').value = l.words.map(w => w.t).join(' ');
    const o = d.querySelector('.orig'); if (o) o.textContent = orig;
    d.onclick = e => { if (e.target.tagName !== 'INPUT') { seek(l.s + 0.01); select({ kind: 'cap', id: l.id }); } };
    d.querySelector('.tx').addEventListener('focus', () => { pause(); seek(l.s + 0.01); select({ kind: 'cap', id: l.id }); });
    d.querySelector('.tx').addEventListener('change', e => editLine(l, e.target.value));
    box.appendChild(d);
  }
  lastActive = null;
}
function editLine(l, text) {
  commit();
  const toks = text.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) { S.captions.splice(S.captions.indexOf(l), 1); return refreshAll(); }
  if (toks.length === l.words.length) {
    toks.forEach((tok, j) => {
      const w = l.words[j];
      if (tok === w.t) return;
      if (S.settings.script === 'roman' && hasDevanagari(w.o) && $('learn').checked) userDict[core(w.o)] = core(tok);
      else w.o = tok;
    });
    saveDict(); renderDict();
  } else {
    const tot = toks.reduce((a, t) => a + t.length + 1, 0);
    let t = l.s; const span = l.e - l.s;
    l.words = toks.map(tok => { const d = (tok.length + 1) / tot * span; const w = { o: tok, s: t, e: t + d * 0.95 }; t += d; return w; });
  }
  refreshText(); refreshAll();
}

let es = null;
$('go').onclick = async () => {
  if (es) { es.close(); es = null; $('go').textContent = 'Generate captions'; $('status').textContent = 'Stopped.'; return; }
  if (!S.clips.length) { $('status').textContent = 'Add a clip to the timeline first.'; return; }
  if (S.captions.length && !confirm('Replace the current captions?')) return;
  commit();
  await save(true);
  const words = [];
  S.captions = []; refreshAll();
  const q = new URLSearchParams({ lang: $('lang').value, model: $('model').value, task: $('task').value, full: $('full').checked });
  es = new EventSource(`/api/project/${S.pid}/transcribe?${q}`);
  $('go').textContent = 'Stop'; $('bar').style.width = '0';
  const finish = msg => { es?.close(); es = null; $('go').textContent = 'Generate captions'; $('status').textContent = msg; save(); };
  es.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.type === 'status') $('status').textContent = m.message;
    if (m.type === 'info') $('status').textContent = `Heard: ${m.language}. Captions appear live…`;
    if (m.type === 'segment') {
      for (const w of m.words) words.push({ o: w.o, s: w.s, e: w.e });
      S.captions = group(words, S.style.wordsPerLine);
      refreshText(); $('bar').style.width = (m.progress * 100) + '%';
      renderLines(); renderTimeline();
    }
    if (m.type === 'done') { $('bar').style.width = '100%'; finish(`Done: ${S.captions.length} lines. Click a line to fix it.`); }
    if (m.type === 'error') finish('Error: ' + m.message);
  };
  es.onerror = () => finish('Connection lost. Is the app still running?');
};
function setScript(v) {
  S.settings.script = v;
  document.querySelectorAll('#script button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
}
document.querySelectorAll('#script button').forEach(b => b.onclick = () => { setScript(b.dataset.v); refreshText(); refreshAll(); renderTemplates(); });
$('casual').onchange = e => { S.settings.casual = e.target.checked; refreshText(); refreshAll(); };
$('lang').onchange = e => { S.settings.lang = e.target.value; refreshText(); refreshAll(); };

// ======================================================= templates & text presets
function sample() { return S.settings.script === 'roman' ? ['ramro', 'cha', 'khabar'] : ['राम्रो', 'छ', 'खबर']; }
function renderTemplates() {
  $('tgrid').innerHTML = TEMPLATES.map(tp => `<button class="tcard${tp.id === S.settings.templateId ? ' on' : ''}" data-id="${tp.id}">
    <div class="pv">${previewHtml(resolveStyle(tp.s, S.settings.script), sample(), 250)}</div><div class="nm">${tp.name}</div></button>`).join('');
  document.querySelectorAll('#tgrid .tcard').forEach(b => b.onclick = () => {
    const tp = TEMPLATES.find(t => t.id === b.dataset.id);
    commit();
    const oldW = S.style.wordsPerLine;
    S.settings.templateId = tp.id; S.style = { ...BASE_STYLE, ...tp.s };
    if (oldW !== S.style.wordsPerLine && S.captions.length) S.captions = group(S.captions.flatMap(l => l.words), S.style.wordsPerLine);
    renderTemplates(); refreshAll();
  });
  $('textgrid').innerHTML = TEXT_PRESETS.map((p, i) => `<button class="tcard" data-i="${i}">
    <div class="pv">${previewHtml(p.s, [p.text], 220)}</div><div class="nm">${p.name}</div></button>`).join('');
  document.querySelectorAll('#textgrid .tcard').forEach(b => b.onclick = () => {
    const p = TEXT_PRESETS[+b.dataset.i];
    commit();
    const it = { id: uid('t'), s: S.t, e: S.t + 3, text: p.text, style: { ...BASE_STYLE, ...p.s, mode: 'static' } };
    // Don't stack exactly on top of a text that's already showing there.
    while (S.texts.some(o => o.s < it.e && it.s < o.e && Math.abs((o.style.y ?? 0.5) - it.style.y) < 0.06) && it.style.y < 0.9) it.style.y += 0.1;
    S.texts.push(it); S.texts.sort((a, b) => a.s - b.s);
    S.sel = { kind: 'text', id: it.id }; refreshAll();
    setTimeout(() => $('insText')?.select(), 0);
  });
}

// ======================================================= inspector
const MODES = [['static', 'Whole line'], ['karaoke', 'Word highlight'], ['pop', 'Word pop'], ['reveal', 'Word reveal'], ['word', 'One word at a time']];
const ANIMS = [['none', 'None'], ['popin', 'Pop in'], ['bounce', 'Bounce'], ['fade', 'Fade'], ['slide', 'Slide up']];

function fontPicker(target, key = 'font', onlyDeva = false) {
  const txt = f => (isDeva(f) ? 'Aa अ' : 'Aa');
  return `<div class="fontpick" data-key="${key}">${FONT_LIST.filter(f => !onlyDeva || f.deva).map(f =>
    `<button data-f="${escH(f.f)}" class="${target[key] === f.f ? 'on' : ''}" style="font-family:'${f.f}'">${txt(f.f)}<small>${f.f}</small></button>`).join('')}</div>`;
}
const rng = (key, label, min, max, step, v) => `<div class="field"><span>${label}</span><div class="rng"><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${v}"><output>${(+v).toFixed(step < 0.01 ? 3 : 2)}</output></div></div>`;
const sel = (key, label, opts, v) => `<div class="field"><span>${label}</span><select data-k="${key}">${opts.map(([a, b]) => `<option value="${a}" ${a == v ? 'selected' : ''}>${b}</option>`).join('')}</select></div>`;
const col = (key, label, v) => `<label>${label}<input type="color" data-k="${key}" value="${v}"></label>`;
const chk = (key, label, v) => `<label class="check"><input type="checkbox" data-k="${key}" ${v ? 'checked' : ''}> ${label}</label>`;

function styleControls(st, isCaption) {
  return `
  <div class="sec"><div class="ph sub">Font</div>${fontPicker(st)}
    ${S.settings.script === 'deva' || !isCaption ? '' : ''}
    <div class="field" style="margin-top:8px"><span>Font for Devanagari text</span><select data-k="devaFont">${FONT_LIST.filter(f => f.deva).map(f => `<option ${f.f === st.devaFont ? 'selected' : ''}>${f.f}</option>`).join('')}</select></div>
    ${rng('size', 'Size', 0.02, 0.15, 0.001, st.size)}
    <div class="row2">${chk('bold', 'Bold', st.bold)}${chk('italic', 'Italic', st.italic)}</div>
    ${chk('uppercase', 'CAPITALS (Roman)', st.uppercase)}
  </div>
  <div class="sec"><div class="ph sub">Colours</div>
    <div class="colors">${col('color', 'Text', st.color)}${isCaption ? col('hl', 'Highlight', st.hl) : ''}${col('outline', 'Outline', st.outline)}${col('boxColor', 'Box', st.boxColor)}${col('shadowColor', 'Shadow', st.shadowColor)}</div>
    ${rng('outlineW', 'Outline width', 0, 0.015, 0.0005, st.outlineW)}
    ${rng('shadow', 'Shadow', 0, 0.012, 0.0005, st.shadow)}
    ${chk('box', 'Background box', st.box)}${rng('boxOpacity', 'Box opacity', 0, 1, 0.05, st.boxOpacity)}
    ${chk('glow', 'Glow', st.glow)}
  </div>
  <div class="sec"><div class="ph sub">Animation</div>
    ${isCaption ? sel('mode', 'Caption style', MODES, st.mode) : ''}
    ${sel('anim', 'Entrance', ANIMS, st.anim)}
    ${isCaption ? rng('hlScale', 'Pop size', 1, 1.5, 0.01, st.hlScale) + rng('wordsPerLine', 'Words per line', 1, 10, 1, st.wordsPerLine) : ''}
  </div>
  <div class="sec"><div class="ph sub">Position</div>
    ${!isCaption ? rng('x', 'Horizontal', 0.05, 0.95, 0.005, st.x ?? 0.5) : ''}
    ${rng('y', 'Vertical', 0.03, 0.97, 0.005, st.y)}
    ${rng('maxWidth', 'Max width', 0.3, 1, 0.01, st.maxWidth)}
  </div>`;
}

function bindStyle(root, st, isCaption) {
  let committed = false;
  const once = () => { if (!committed) { commit(); committed = true; } };
  root.querySelectorAll('[data-k]').forEach(inp => {
    const k = inp.dataset.k;
    const ev = inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'change' : 'input';
    inp.addEventListener(ev, () => {
      once();
      st[k] = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' ? +inp.value : inp.value;
      if (inp.type === 'range') inp.nextElementSibling.textContent = (+inp.value).toFixed(+inp.step < 0.01 ? 3 : 2);
      if (k === 'wordsPerLine' && isCaption && S.captions.length) { S.captions = group(S.captions.flatMap(l => l.words), st.wordsPerLine); renderLines(); renderTimeline(); }
      draw(); save();
    });
    inp.addEventListener('change', () => { committed = false; });
  });
  root.querySelectorAll('.fontpick button').forEach(b => b.onclick = () => {
    commit(); st.font = b.dataset.f;
    root.querySelectorAll('.fontpick button').forEach(x => x.classList.toggle('on', x === b));
    draw(); save();
  });
}

function renderInspector() {
  const el = $('inspector');
  const obj = findSel();
  if (S.sel?.kind === 'clip' && obj) {
    const m = mediaOf(obj);
    el.innerHTML = `<div class="ph">Video clip</div>
      <div class="sec"><div class="hint">${escH(m?.name)}<br>${fmt(obj.in)} – ${fmt(obj.out)} of ${fmt(m?.duration)}</div>
      ${rng('vol', 'Volume', 0, 2, 0.05, obj.vol ?? 1)}
      <div class="row"><button id="iSplit">✂ Split</button><button id="iDel">🗑 Delete</button></div></div>`;
    const r = el.querySelector('[data-k=vol]');
    r.addEventListener('pointerdown', () => commit(), { once: true });
    r.oninput = () => { obj.vol = +r.value; r.nextElementSibling.textContent = (+r.value).toFixed(2); if (cur) cur.v.volume = clamp(obj.vol, 0, 1); save(); };
    r.onchange = () => renderTimeline();
    $('iSplit').onclick = split; $('iDel').onclick = del;
    return;
  }
  if (S.sel?.kind === 'text' && obj) {
    el.innerHTML = `<div class="ph">Text</div><div class="sec"><textarea id="insText">${escH(obj.text)}</textarea>
      <div class="row" style="margin-top:8px"><button id="iDel">🗑 Delete</button></div></div>${styleControls(obj.style, false)}`;
    const ta = $('insText');
    ta.addEventListener('focus', () => commit(), { once: true });
    ta.oninput = () => { obj.text = ta.value; draw(); save(); };
    ta.onchange = () => renderTimeline();
    $('iDel').onclick = del;
    bindStyle(el, obj.style, false);
    return;
  }
  let top = '';
  if (S.sel?.kind === 'cap' && obj) top = `<div class="sec"><div class="hint">Selected line · ${fmt(obj.s)} → ${fmt(obj.e)}</div>
     <input id="insLine" value="${escH(obj.words.map(w => w.t).join(' '))}"><div class="row" style="margin-top:8px"><button id="iSplit">✂ Split here</button><button id="iDel">🗑 Delete</button></div></div>`;
  el.innerHTML = `<div class="ph">Caption style</div>${top}${styleControls(S.style, true)}`;
  if (top) {
    $('insLine').onchange = e => editLine(obj, e.target.value);
    $('iSplit').onclick = split; $('iDel').onclick = del;
  }
  bindStyle(el, S.style, true);
}

// ======================================================= dictionary
function renderDict() {
  const q = $('dfilter').value.trim();
  const list = $('dlist'); list.innerHTML = '';
  const entries = Object.entries(userDict).reverse().concat(Object.entries(SEED_DICT).filter(([k]) => !(k in userDict)));
  for (const [k, v] of entries) {
    if (q && !k.includes(q) && !v.includes(q)) continue;
    const d = document.createElement('div'); d.className = 'de';
    d.innerHTML = `<span></span><input><button title="${k in userDict ? 'Remove' : 'Built-in'}">${k in userDict ? '✕' : '·'}</button>`;
    d.children[0].textContent = k; d.children[1].value = v;
    d.children[1].addEventListener('change', e => { userDict[k] = e.target.value.trim(); saveDict(); refreshText(); refreshAll(); });
    d.children[2].onclick = () => { if (k in userDict) { delete userDict[k]; saveDict(); renderDict(); refreshText(); refreshAll(); } };
    list.appendChild(d);
  }
}
$('dfilter').addEventListener('input', renderDict);
$('dadd').onclick = () => {
  const k = core($('dk').value.trim()), v = $('dv').value.trim();
  if (!k || !v) return;
  userDict[k] = v; saveDict(); $('dk').value = $('dv').value = ''; renderDict(); refreshText(); refreshAll();
};

// ======================================================= projects
async function renderProjects() {
  const items = await (await fetch('/api/projects')).json();
  $('plist').innerHTML = items.map(p => `<div class="pitem${p.id === S.pid ? ' on' : ''}" data-id="${p.id}"><span>${escH(p.name || 'Untitled')}</span><small class="dim">${p.clips} clips</small><button title="Delete project">✕</button></div>`).join('');
  document.querySelectorAll('.pitem').forEach(el => {
    el.onclick = () => openProject(el.dataset.id);
    el.querySelector('button').onclick = async e => {
      e.stopPropagation();
      if (!confirm('Delete this project and its imported media copies? This cannot be undone.')) return;
      await fetch(`/api/project/${el.dataset.id}`, { method: 'DELETE' });
      if (el.dataset.id === S.pid) { S.pid = null; await newProject(); } else renderProjects();
    };
  });
  return items;
}
async function newProject() {
  const p = await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Untitled' }) })).json();
  await openProject(p.id);
}
async function openProject(id) {
  if (S.playing) pause();
  const p = await (await fetch(`/api/project/${id}`)).json();
  Object.values(videos).forEach(v => v.remove()); for (const k in videos) delete videos[k];
  Object.assign(S, {
    pid: p.id, name: p.name || 'Untitled', canvas: p.canvas, media: p.media || [], clips: p.clips || [],
    captions: p.captions || [], texts: p.texts || [], style: { ...BASE_STYLE, ...(p.style || TEMPLATES[1].s) },
    settings: { ...S.settings, ...(p.settings || {}) }, t: 0, sel: null,
  });
  undoStack.length = redoStack.length = 0;
  localStorage.setItem('akshar.last', id);
  $('projName').value = S.name;
  $('casual').checked = S.settings.casual; $('lang').value = S.settings.lang;
  $('aspect').value = S.settings.aspect || 'orig'; $('fit').value = S.canvas.fit || 'fit'; $('bg').value = S.canvas.bg || '#000000';
  setScript(S.settings.script);
  fitZoom(); refreshText(); renderMedia(); renderTemplates(); refreshAll(); seek(0);
  renderProjects();
}
$('newProj').onclick = newProject;
$('projName').onchange = e => { S.name = e.target.value.trim() || 'Untitled'; save(); };

// ======================================================= export
$('exportBtn').onclick = () => {
  $('exRes').textContent = `${S.canvas.w} × ${S.canvas.h} · ${fmt(total())}`;
  $('exStatus').textContent = ''; $('exBar').style.width = '0';
  $('exportModal').classList.add('on');
};
$('exClose').onclick = () => $('exportModal').classList.remove('on');
function exportGroups() {
  const groups = [];
  const cs = capStyle(), byFont = new Map();
  for (const l of S.captions) {
    const fs = finalStyle(cs, l.words.map(w => w.t).join(' '));
    const key = fs.font + fs.bold;
    if (!byFont.has(key)) { byFont.set(key, { lines: [], style: fs, layer: 0 }); groups.push(byFont.get(key)); }
    byFont.get(key).lines.push(l);
  }
  for (const it of S.texts) groups.push({ lines: [textLine(it)], style: finalStyle(resolveStyle(it.style, S.settings.script), it.text), layer: 1 });
  return groups;
}
$('exGo').onclick = async () => {
  if (!S.clips.length) { $('exStatus').textContent = 'The timeline is empty.'; return; }
  await save(true);
  $('exGo').disabled = true; $('exStatus').textContent = 'Rendering…';
  const r = await fetch(`/api/project/${S.pid}/export`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ groups: exportGroups(), fps: +$('exFps').value, quality: $('exQ').value }),
  });
  if (!r.ok) { $('exStatus').textContent = 'Export failed: ' + (await r.json()).detail; $('exGo').disabled = false; return; }
  const poll = setInterval(async () => {
    const j = await (await fetch(`/api/project/${S.pid}/export/status`)).json();
    $('exBar').style.width = (j.progress * 100) + '%';
    $('exStatus').textContent = `Rendering… ${Math.round(j.progress * 100)}%`;
    if (!j.done) return;
    clearInterval(poll); $('exGo').disabled = false;
    if (j.error) { $('exStatus').textContent = 'Export failed: ' + j.error; return; }
    if (window.pywebview?.api?.save_file) {
      const path = await window.pywebview.api.save_file(`${S.name}.mp4`);
      if (path) {
        await fetch(`/api/project/${S.pid}/export/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) });
        $('exStatus').innerHTML = `Saved to ${escH(path)} <a href="#" id="exOpen">Show in folder</a>`;
        $('exOpen').onclick = e => { e.preventDefault(); window.pywebview.api.reveal(path); };
      } else $('exStatus').textContent = 'Rendered (not saved).';
    } else {
      $('exStatus').innerHTML = `Done. <a href="/api/project/${S.pid}/export/file">Download the video</a>`;
    }
  }, 600);
};
$('exSrt').onclick = async () => {
  const j = await (await fetch(`/api/project/${S.pid}/srt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ captions: S.captions }) })).json();
  if (window.pywebview?.api?.save_text) { const p = await window.pywebview.api.save_text(`${S.name}.srt`, j.srt); if (p) $('exStatus').textContent = 'Saved ' + p; return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([j.srt], { type: 'text/plain' })); a.download = `${S.name}.srt`; a.click();
};

// ======================================================= panels + boot
document.querySelectorAll('#rail button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#rail button, .pane').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); $('p-' + b.dataset.p).classList.add('on');
  if (b.dataset.p === 'projects') renderProjects();
});
async function checkDevice() {
  const i = await (await fetch('/api/info')).json();
  const b = $('device');
  b.classList.toggle('gpu', i.cuda); b.style.cursor = '';
  b.onclick = null;
  if (i.cuda) { b.textContent = 'GPU ready'; return; }
  if (!i.gpuFound) { b.textContent = 'CPU mode'; b.title = 'No NVIDIA GPU found. Captions still work, just slower.'; return; }
  b.textContent = '⚡ Enable GPU'; b.style.cursor = 'pointer';
  b.title = 'NVIDIA GPU found. Download NVIDIA CUDA libraries (~1.2 GB, once) for 5-10x faster captions.';
  b.onclick = () => {
    if (!confirm('Download NVIDIA CUDA libraries (cuBLAS + cuDNN, about 1.2 GB) from PyPI to enable GPU captions?')) return;
    b.onclick = null;
    const ev = new EventSource('/api/gpu/setup');
    ev.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'progress') b.textContent = `GPU setup ${Math.round(m.progress * 100)}%`;
      if (m.type === 'done' || m.type === 'error') { ev.close(); if (m.type === 'error') alert('GPU setup failed: ' + m.message); checkDevice(); }
    };
    ev.onerror = () => { ev.close(); checkDevice(); };
  };
}

function refreshAll() { renderTimeline(); renderLines(); renderInspector(); select(S.sel); save(); }

(async function boot() {
  await injectFontFaces();
  checkDevice();
  // Use the fine-tuned Nepali model when it's installed; otherwise fall back to Large v3.
  fetch('/api/models').then(r => r.json()).then(ms => {
    const o = document.querySelector('#model option[value="nepali-codemix"]');
    if (!ms.includes('nepali-codemix')) { o.textContent += ' (not installed)'; o.disabled = true; $('model').value = 'large-v3'; }
  });
  renderDict();
  const items = await (await fetch('/api/projects')).json();
  const last = localStorage.getItem('akshar.last');
  const pick = items.find(p => p.id === last) || items[0];
  if (pick) await openProject(pick.id); else await newProject();
})();
