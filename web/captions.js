// Templates, grouping and the live preview renderer.
// The preview follows the same rules as server/ass.py so the export matches.
import { isDeva, hasBold } from './fonts.js';

export const BASE_STYLE = {
  font: 'Poppins', devaFont: 'Mukta ExtraBold', size: 0.055, color: '#FFFFFF', hl: '#FFE600',
  outline: '#000000', outlineW: 0.004, shadow: 0, shadowColor: '#000000',
  box: false, boxColor: '#000000', boxOpacity: 0.6, boxPad: 0.012,
  glow: false, mode: 'static', uppercase: false, x: 0.5, y: 0.78, bold: true, italic: false,
  anim: 'none', hlScale: 1.15, maxWidth: 0.86, wordsPerLine: 4,
};

export const TEMPLATES = [
  { id: 'clean', name: 'Clean', s: { font: 'Poppins', devaFont: 'Mukta ExtraBold' } },
  { id: 'karaoke', name: 'Karaoke Yellow', s: { mode: 'karaoke', font: 'Poppins Black', hl: '#FFE600', outlineW: 0.005, anim: 'popin', wordsPerLine: 3 } },
  { id: 'popgreen', name: 'Pop Green', s: { mode: 'pop', font: 'Anton', devaFont: 'Khand', uppercase: true, hl: '#39FF6A', outlineW: 0.006, wordsPerLine: 3, anim: 'popin', hlScale: 1.2, size: 0.065 } },
  { id: 'redpop', name: 'Red Punch', s: { mode: 'pop', font: 'Archivo Black', devaFont: 'Sarpanch Black', hl: '#FF3B3B', outlineW: 0.005, wordsPerLine: 3, anim: 'bounce' } },
  { id: 'oneword', name: 'One Word', s: { mode: 'word', font: 'Bebas Neue', devaFont: 'Khand', size: 0.11, y: 0.5, color: '#FFE600', outlineW: 0.007, anim: 'bounce', uppercase: true } },
  { id: 'reveal', name: 'Word Reveal', s: { mode: 'reveal', font: 'Poppins', hl: '#7CF3FF', outlineW: 0.004, shadow: 0.003, wordsPerLine: 5 } },
  { id: 'boxed', name: 'Dark Box', s: { box: true, font: 'Poppins', devaFont: 'Hind', size: 0.046, anim: 'fade', boxOpacity: 0.7 } },
  { id: 'yellowbox', name: 'Yellow Tag', s: { box: true, boxColor: '#FFD400', boxOpacity: 1, color: '#111111', font: 'Archivo Black', devaFont: 'Sarpanch Black', uppercase: true, size: 0.045, anim: 'slide', wordsPerLine: 3 } },
  { id: 'neon', name: 'Neon', s: { mode: 'karaoke', font: 'Righteous', devaFont: 'Rajdhani', color: '#FFFFFF', hl: '#00E5FF', outline: '#00B8FF', outlineW: 0.005, glow: true, anim: 'fade' } },
  { id: 'comic', name: 'Comic', s: { mode: 'karaoke', font: 'Bangers', devaFont: 'Yatra One', size: 0.07, hl: '#FF4FD8', outlineW: 0.008, shadow: 0.006, anim: 'bounce', wordsPerLine: 3, spacing: 2 } },
  { id: 'bubble', name: 'Bubble Pop', s: { mode: 'pop', font: 'Lilita One', devaFont: 'Yatra One', size: 0.062, color: '#FFFFFF', hl: '#FFB800', outline: '#5B2BD9', outlineW: 0.007, anim: 'popin', wordsPerLine: 3 } },
  { id: 'hand', name: 'Handwritten', s: { font: 'Kalam', size: 0.06, outlineW: 0.003, shadow: 0.004, anim: 'fade', wordsPerLine: 5 } },
  { id: 'elegant', name: 'Elegant Serif', s: { font: 'Rozha One', size: 0.058, outlineW: 0, shadow: 0.004, anim: 'fade', wordsPerLine: 5, color: '#FFF4D6' } },
  { id: 'bungee', name: 'Street', s: { mode: 'karaoke', font: 'Bungee', devaFont: 'Sarpanch Black', size: 0.05, hl: '#FF8A00', outlineW: 0.006, anim: 'popin', wordsPerLine: 3 } },
  { id: 'gamer', name: 'Gamer', s: { mode: 'karaoke', font: 'Rajdhani', size: 0.065, hl: '#B26BFF', outline: '#7A2CFF', outlineW: 0.005, glow: true, uppercase: true, anim: 'slide', wordsPerLine: 3 } },
  { id: 'subtle', name: 'Cinematic', s: { font: 'Hind', size: 0.04, y: 0.9, outlineW: 0.002, shadow: 0.003, wordsPerLine: 7, bold: false } },
  { id: 'center', name: 'Center Pop', s: { mode: 'pop', font: 'Poppins Black', y: 0.55, size: 0.07, hl: '#22D3C5', outlineW: 0.006, anim: 'bounce', wordsPerLine: 2 } },
  { id: 'nepali', name: 'Nepali Classic', s: { font: 'Yatra One', size: 0.06, hl: '#FFD400', mode: 'karaoke', outlineW: 0.005, wordsPerLine: 4, anim: 'fade' } },
];

export const TEXT_PRESETS = [
  { name: 'Title', text: 'Title', s: { font: 'Poppins Black', size: 0.08, outlineW: 0, shadow: 0.005, anim: 'popin', y: 0.3 } },
  { name: 'Subtitle', text: 'Subtitle', s: { font: 'Poppins', size: 0.045, outlineW: 0.003, anim: 'fade', y: 0.4 } },
  { name: 'Yellow Tag', text: 'BREAKING', s: { font: 'Archivo Black', box: true, boxColor: '#FFD400', boxOpacity: 1, color: '#111111', size: 0.045, anim: 'slide', y: 0.2 } },
  { name: 'Neon', text: 'NEON', s: { font: 'Righteous', size: 0.08, outline: '#00B8FF', outlineW: 0.005, glow: true, anim: 'fade', y: 0.3 } },
  { name: 'Handwritten', text: 'Hello!', s: { font: 'Kalam', size: 0.07, outlineW: 0.002, shadow: 0.004, anim: 'fade', y: 0.3 } },
  { name: 'Comic', text: 'WOW!', s: { font: 'Bangers', size: 0.1, color: '#FFE600', outlineW: 0.008, shadow: 0.006, anim: 'bounce', y: 0.3 } },
  { name: 'Elegant', text: 'Elegant', s: { font: 'Rozha One', size: 0.07, outlineW: 0, shadow: 0.004, anim: 'fade', y: 0.3, color: '#FFF4D6' } },
  { name: 'नेपाली', text: 'नमस्ते', s: { font: 'Yatra One', size: 0.09, color: '#FFD400', outlineW: 0.006, anim: 'bounce', y: 0.3 } },
  { name: 'Lower Third', text: 'Your Name', s: { font: 'Poppins', box: true, boxColor: '#111111', boxOpacity: 0.85, size: 0.038, anim: 'slide', y: 0.82, x: 0.5 } },
];

export function resolveStyle(style, script) {
  const s = { ...BASE_STYLE, ...style };
  if (script === 'deva') s.uppercase = false;
  return s;
}
// Pick a Devanagari-capable font for text that contains Devanagari.
export function fontFor(s, text) {
  return (/[ऀ-ॿ]/.test(text) && !isDeva(s.font)) ? (s.devaFont || 'Mukta ExtraBold') : s.font;
}
// Final style for one line of text (font swap + no faux bold).
export function finalStyle(s, text) {
  const font = fontFor(s, text);
  return { ...s, font, bold: s.bold && hasBold(font) };
}

let _id = 0;
export const uid = p => p + Date.now().toString(36) + (++_id).toString(36);

// Group a flat word list into caption lines.
export function group(words, perLine = 4) {
  const lines = [];
  let cur = [];
  const flush = () => {
    if (!cur.length) return;
    lines.push({ id: uid('l'), s: cur[0].s, e: cur[cur.length - 1].e, words: cur });
    cur = [];
  };
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev && (w.s - prev.e > 0.6)) flush();
    cur.push(w);
    if (cur.length >= perLine || /[.!?।॥]$/.test(w.o || w.t || '')) flush();
  }
  flush();
  for (let i = 0; i < lines.length; i++) {
    const next = lines[i + 1];
    const want = Math.max(lines[i].e, lines[i].s + 0.7);
    lines[i].e = next ? Math.min(want, next.s) : want;
  }
  return lines;
}

const hexA = (hex, a) => {
  let h = (hex || '#000').replace('#', '');
  if (h.length === 3) h = [...h].map(c => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
};

export function textCss(s, H, k) {
  const fs = s.size * H * k;
  const bord = s.outlineW * H * k;
  const css = {
    fontFamily: `'${s.font}', 'Nirmala UI', sans-serif`,
    fontSize: fs + 'px', fontWeight: s.bold ? '700' : '400', fontStyle: s.italic ? 'italic' : 'normal',
    color: s.color, lineHeight: '1.25', letterSpacing: (s.spacing || 0) * k + 'px',
  };
  if (s.box) {
    const pad = s.boxPad * H * k;
    css.background = hexA(s.boxColor, s.boxOpacity);
    css.padding = `${pad * 0.25}px ${pad}px`;
    css.boxDecorationBreak = 'clone';
    css.webkitBoxDecorationBreak = 'clone';
  } else if (bord > 0) {
    css.webkitTextStroke = `${bord * 2}px ${s.outline}`;
    css.paintOrder = 'stroke fill';
  }
  const sh = [];
  if (s.glow) sh.push(`0 0 ${bord * 2}px ${s.outline}`, `0 0 ${bord * 5}px ${s.outline}`);
  if (s.shadow > 0) { const d = s.shadow * H * k; sh.push(`${d}px ${d}px ${d}px ${hexA(s.shadowColor, 0.7)}`); }
  if (sh.length) css.textShadow = sh.join(',');
  return css;
}
export const cssText = css => Object.entries(css)
  .map(([a, b]) => `${a.replace(/[A-Z]/g, m => '-' + m.toLowerCase()).replace(/^webkit/, '-webkit')}:${b}`).join(';');

const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/\n/g, '<br>');

export function findLine(lines, t) {
  let lo = 0, hi = lines.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (lines[m].e <= t) lo = m + 1; else if (lines[m].s > t) hi = m - 1; else return m;
  }
  return -1;
}

function lineHtml(line, s0, t, H, k, attrs, selected) {
  const words = line.words.filter(w => w.t);
  if (!words.length) return '';
  const s = finalStyle(s0, words.map(w => w.t).join(' '));
  const txt = w => esc(s.uppercase ? w.t.toUpperCase() : w.t);
  let html, since = t - line.s;
  if (s.mode === 'word') {
    let wi = words.length - 1;
    for (let j = 0; j < words.length; j++) if ((words[j + 1]?.s ?? Infinity) > t) { wi = j; break; }
    html = txt(words[wi]); since = t - Math.max(line.s, words[wi].s);
  } else if (s.mode === 'karaoke' || s.mode === 'pop' || s.mode === 'reveal') {
    let active = -1;
    for (let j = 0; j < words.length; j++) if (words[j].s <= t) active = j;
    html = words.map((w, j) => {
      if (s.mode === 'reveal') {
        if (j > active) return `<span style="visibility:hidden">${txt(w)}</span>`;
        return j === active ? `<span style="color:${s.hl}">${txt(w)}</span>` : txt(w);
      }
      if (j !== active) return txt(w);
      const pop = s.mode === 'pop' ? `display:inline-block;transform:scale(${s.hlScale});margin:0 ${(s.hlScale - 1) * 0.5}em;` : '';
      return `<span style="color:${s.hl};${pop}">${txt(w)}</span>`;
    }).join(' ');
  } else html = words.map(txt).join(' ');

  const ms = since * 1000;
  let tf = 'translate(-50%,-50%)', op = 1;
  if (s.anim === 'popin' && ms < 140) tf += ` scale(${0.7 + 0.3 * ms / 140})`;
  if (s.anim === 'bounce' && ms < 220) tf += ` scale(${ms < 132 ? 0.6 + 0.52 * ms / 132 : 1.12 - 0.12 * (ms - 132) / 88})`;
  if (s.anim === 'fade' && ms < 120) op = ms / 120;
  if (s.anim === 'slide' && ms < 160) tf = `translate(-50%,calc(-50% + ${(1 - ms / 160) * 0.03 * H * k}px))`;
  return `<div class="cap-line${selected ? ' sel' : ''}" ${attrs} style="left:${s.x * 100}%;top:${s.y * 100}%;width:${s.maxWidth * 100}%;transform:${tf};opacity:${op}">` +
    `<span style="${cssText(textCss(s, H, k))}">${html}</span></div>`;
}

// items: [{lines, style, kind, layer}] -> render everything visible at t.
export function renderOverlay(el, items, t, H, k, sel) {
  let out = '';
  for (const it of items) {
    for (const line of it.lines) {
      if (line.s <= t && t < line.e) {
        const selected = sel && sel.id === line.id;
        out += lineHtml(line, it.style(line), t, H, k, `data-kind="${it.kind}" data-id="${line.id}"`, selected);
      }
    }
  }
  el.innerHTML = out;
}

// Small helper for template/preset previews.
export function previewHtml(style, words, H = 300) {
  const line = { id: 'pv', s: 0, e: 10, words: words.map((t, i) => ({ t, s: i, e: i + 1 })) };
  return lineHtml(line, { ...BASE_STYLE, ...style, y: 0.5, x: 0.5, maxWidth: 0.94, anim: 'none' }, 1.5, H, 1, '', false);
}
