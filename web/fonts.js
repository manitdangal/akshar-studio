// Fonts bundled in /fonts (Google Fonts, SIL Open Font License) + a few Windows system fonts.
// `deva` = the font can draw Devanagari. Single-weight display fonts never get faux bold.
export const FONT_LIST = [
  { f: 'Poppins', files: { 400: 'Poppins-Regular.ttf', 700: 'Poppins-Bold.ttf' }, deva: true },
  { f: 'Poppins Black', files: { 400: 'Poppins-Black.ttf' }, deva: true },
  { f: 'Mukta', files: { 400: 'Mukta-Regular.ttf' }, deva: true },
  { f: 'Mukta ExtraBold', files: { 400: 'Mukta-ExtraBold.ttf' }, deva: true },
  { f: 'Hind', files: { 400: 'Hind-Regular.ttf', 700: 'Hind-Bold.ttf' }, deva: true },
  { f: 'Khand', files: { 400: 'Khand-Regular.ttf', 700: 'Khand-Bold.ttf' }, deva: true },
  { f: 'Rajdhani', files: { 400: 'Rajdhani-Regular.ttf', 700: 'Rajdhani-Bold.ttf' }, deva: true },
  { f: 'Kalam', files: { 400: 'Kalam-Regular.ttf', 700: 'Kalam-Bold.ttf' }, deva: true },
  { f: 'Amita', files: { 400: 'Amita-Regular.ttf', 700: 'Amita-Bold.ttf' }, deva: true },
  { f: 'Yatra One', files: { 400: 'YatraOne-Regular.ttf' }, deva: true },
  { f: 'Rozha One', files: { 400: 'RozhaOne-Regular.ttf' }, deva: true },
  { f: 'Sarpanch', files: { 400: 'Sarpanch-Regular.ttf' }, deva: true },
  { f: 'Sarpanch Black', files: { 400: 'Sarpanch-Black.ttf' }, deva: true },
  { f: 'Anton', files: { 400: 'Anton-Regular.ttf' } },
  { f: 'Bebas Neue', files: { 400: 'BebasNeue-Regular.ttf' } },
  { f: 'Bangers', files: { 400: 'Bangers-Regular.ttf' } },
  { f: 'Archivo Black', files: { 400: 'ArchivoBlack-Regular.ttf' } },
  { f: 'Righteous', files: { 400: 'Righteous-Regular.ttf' } },
  { f: 'Lilita One', files: { 400: 'LilitaOne-Regular.ttf' } },
  { f: 'Bungee', files: { 400: 'Bungee-Regular.ttf' } },
  { f: 'Pacifico', files: { 400: 'Pacifico-Regular.ttf' } },
  { f: 'Nirmala UI', sys: true, bold: true, deva: true },
  { f: 'Arial Black', sys: true },
  { f: 'Segoe UI Black', sys: true },
  { f: 'Impact', sys: true },
];

const BY = Object.fromEntries(FONT_LIST.map(x => [x.f, x]));
export const isDeva = f => !!BY[f]?.deva;
export const hasBold = f => { const x = BY[f]; return !!x && (x.bold || !!x.files?.[700]); };

export function injectFontFaces() {
  const css = FONT_LIST.filter(x => x.files).flatMap(x => Object.entries(x.files).map(([w, file]) =>
    `@font-face{font-family:'${x.f}';src:url('/fonts/${file}') format('truetype');font-weight:${w};font-display:block}`)).join('\n');
  const st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);
  // Warm the fonts so previews don't flash a fallback.
  return Promise.all(FONT_LIST.filter(x => x.files).map(x => document.fonts.load(`32px '${x.f}'`, 'Aa अ').catch(() => {})));
}
