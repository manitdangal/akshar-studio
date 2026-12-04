// Devanagari -> casual Roman ("Nepanglish" / "Hinglish"), the way people type on social media.
// Rules: drop the final inherent "a" (खबर -> khabar), keep it after a conjunct (गर्छ -> garcha),
// casual style writes आ as "a" and छ as "ch". A user dictionary overrides any word.

const CONS = {
  'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'ng','च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'n',
  'ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n','त':'t','थ':'th','द':'d','ध':'dh','न':'n',
  'प':'p','फ':'ph','ब':'b','भ':'bh','म':'m','य':'y','र':'r','ल':'l','ळ':'l','व':'w',
  'श':'sh','ष':'sh','स':'s','ह':'h',
  'क़':'k','ख़':'kh','ग़':'g','ज़':'z','ड़':'r','ढ़':'rh','फ़':'f','य़':'y',
};
const NUKTA = { 'ज':'z','फ':'f','ड':'r','ढ':'rh','क':'k','ख':'kh','ग':'g' };
const VOWELS = { 'अ':'a','आ':'aa','इ':'i','ई':'i','उ':'u','ऊ':'u','ऋ':'ri','ए':'e','ऐ':'ai','ओ':'o','औ':'au','ऑ':'o','ऍ':'e' };
const MATRAS = { 'ा':'aa','ि':'i','ी':'i','ु':'u','ू':'u','ृ':'ri','े':'e','ै':'ai','ो':'o','ौ':'au','ॉ':'o','ॅ':'e' };
const HALANT = '्', NUKTA_SIGN = '़';
const DIGITS = '०१२३४५६७८९';

// Common English words that Whisper writes in Devanagari inside Nepali/Hindi speech.
export const SEED_DICT = {
  'फोन':'phone','मोबाइल':'mobile','भिडियो':'video','वीडियो':'video','भिडियोमा':'video ma','च्यानल':'channel','चैनल':'channel',
  'सब्सक्राइब':'subscribe','सबस्क्राइब':'subscribe','लाइक':'like','कमेन्ट':'comment','कमेंट':'comment','शेयर':'share',
  'युट्युब':'youtube','यूट्यूब':'youtube','फेसबुक':'facebook','इन्स्टाग्राम':'instagram','टिकटक':'tiktok',
  'ओके':'ok','सरी':'sorry','सॉरी':'sorry','थ्याङ्क्यु':'thank you','थैंक्यू':'thank you','प्लिज':'please','प्लीज':'please',
  'बाइ':'bye','हाई':'hi','हेलो':'hello','हेल्लो':'hello','गाइज':'guys','गाईज':'guys','लाइफ':'life','टाइम':'time','टाईम':'time',
  'प्रोब्लम':'problem','प्रॉब्लम':'problem','सिम्पल':'simple','बेस्ट':'best','लभ':'love','सुपर':'super','कुल':'cool',
  'अफिस':'office','ऑफिस':'office','स्कुल':'school','स्कूल':'school','कलेज':'college','कॉलेज':'college','बस':'bus',
  'कार':'car','बाइक':'bike','रेस्टुरेन्ट':'restaurant','होटल':'hotel','पार्टी':'party','मार्केट':'market',
  'बिजनेस':'business','बिज़नेस':'business','मनी':'money','अनलाइन':'online','ऑनलाइन':'online','इन्टरनेट':'internet',
  'नेट':'net','लिङ्क':'link','लिंक':'link','डिस्क्रिप्सन':'description','भ्लग':'vlog','व्लॉग':'vlog',
  'नेपाल':'nepal','काठमाडौं':'kathmandu','काठमाण्डौ':'kathmandu','पोखरा':'pokhara',
  'छ':'cha','छन्':'chan','हो':'ho','के':'k','म':'ma','त':'ta','नि':'ni','र':'ra',
};

const LABIALS = new Set(['p','b','m']);

function parse(word, casual) {
  // Returns aksharas: [{c: consonantRoman|'' , v: vowelRoman, inherent: bool, conj: bool}]
  const out = [];
  let prevHalant = false;
  for (let i = 0; i < word.length; i++) {
    let ch = word[i];
    if (CONS[ch] !== undefined) {
      let c = CONS[ch];
      if (word[i + 1] === NUKTA_SIGN) { c = NUKTA[ch] || c; i++; }
      if (casual && c === 'chh') c = 'ch';
      const next = word[i + 1];
      const unit = { c, v: '', inherent: false, conj: prevHalant };
      if (next === HALANT) { unit.v = ''; i++; prevHalant = true; out.push(unit); continue; }
      prevHalant = false;
      if (MATRAS[next] !== undefined) { unit.v = MATRAS[next]; i++; }
      else { unit.v = 'a'; unit.inherent = true; }
      out.push(unit);
      continue;
    }
    prevHalant = false;
    if (VOWELS[ch] !== undefined) { out.push({ c: '', v: VOWELS[ch], inherent: false }); continue; }
    if (ch === 'ं' || ch === 'ँ') { out.push({ nasal: true }); continue; }
    if (ch === 'ः') { out.push({ raw: 'h' }); continue; }
    if (ch === 'ॐ') { out.push({ raw: 'om' }); continue; }
    if (ch === '।' || ch === '॥') { out.push({ raw: '.' }); continue; }
    const d = DIGITS.indexOf(ch);
    if (d >= 0) { out.push({ raw: String(d) }); continue; }
    if (ch === '‌' || ch === '‍') continue; // ZWNJ / ZWJ
    out.push({ raw: ch });
  }
  return out;
}

function deva2roman(word, { casual = true, lang = 'ne' } = {}) {
  const u = parse(word, casual);
  const ak = u.filter(x => x.c !== undefined && !x.nasal && x.raw === undefined);
  // Final schwa deletion: last akshara with inherent a, word longer than one akshara,
  // not a conjunct (गर्छ keeps "a").
  const lastIdx = (() => { for (let i = u.length - 1; i >= 0; i--) { if (u[i].c !== undefined) return i; if (!u[i].nasal) return -1; } return -1; })();
  if (lastIdx >= 0 && u[lastIdx].inherent && ak.length > 1 && !u[lastIdx].conj) u[lastIdx].v = '';
  // Hindi drops more medial schwas: V C a C V -> V C C V (करना -> karna).
  if (lang === 'hi') {
    for (let i = 1; i < u.length - 1; i++) {
      const p = u[i - 1], x = u[i], n = u[i + 1];
      if (x.inherent && x.v === 'a' && p.c !== undefined && p.v && !p.deleted && n.c && n.v && !x.conj) {
        x.v = ''; x.deleted = true;
      }
    }
  }
  let s = '';
  for (let i = 0; i < u.length; i++) {
    const x = u[i];
    if (x.raw !== undefined) { s += x.raw; continue; }
    if (x.nasal) {
      const n = u[i + 1];
      s += (n && n.c && LABIALS.has(n.c[0])) ? 'm' : 'n';
      continue;
    }
    let v = x.v;
    if (casual && v === 'aa') v = 'a';
    s += x.c + v;
  }
  return s;
}

const DEVA_RE = /[ऀ-ॿ]/;
const PUNCT_RE = /^([\s"'“”‘’(\[]*)(.*?)([\s"'“”‘’)\],.!?।॥:;-]*)$/u;

export function hasDevanagari(s) { return DEVA_RE.test(s); }

export function romanizeWord(word, dict, opts) {
  if (!DEVA_RE.test(word)) return word;
  const m = word.match(PUNCT_RE) || ['', '', word, ''];
  const [, pre, core, post] = m;
  const fixedPost = post.replace(/[।॥]/g, '.');
  const hit = dict[core];
  if (hit !== undefined) return pre + hit + fixedPost;
  return pre + deva2roman(core, opts) + fixedPost;
}

export function romanize(text, dict, opts) {
  return text.split(/(\s+)/).map(p => (/\s/.test(p) ? p : romanizeWord(p, dict, opts))).join('');
}
