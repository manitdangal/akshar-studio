"""Turn caption/text tracks into one ASS subtitle file for ffmpeg/libass.

Each group = {"lines": [...], "style": {...resolved style...}}. The browser
preview (web/captions.js) follows the same rules, so the export matches it.
"""
from __future__ import annotations


def _ass_color(hex_color: str, alpha: float = 1.0) -> str:
    h = (hex_color or "#FFFFFF").lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    r, g, b = h[0:2], h[2:4], h[4:6]
    a = 255 - int(round(max(0.0, min(1.0, alpha)) * 255))
    return f"&H{a:02X}{b}{g}{r}".upper()


def _tc(t: float) -> str:
    cs = int(round(max(0.0, t) * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02}:{cs // 100 % 60:02}.{cs % 100:02}"


def _esc(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "(").replace("}", ")").replace("\n", "\\N")


HEADER = """[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
{styles}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def _style_line(name: str, st: dict, W: int, H: int) -> str:
    size = max(8, round(st.get("size", 0.055) * H))
    box = bool(st.get("box"))
    bord = round((st.get("boxPad", 0.012) if box else st.get("outlineW", 0.004)) * H, 1)
    shadow = round(st.get("shadow", 0) * H, 1)
    outline_c = (_ass_color(st.get("boxColor", "#000000"), st.get("boxOpacity", 0.6)) if box
                 else _ass_color(st.get("outline", "#000000")))
    back_c = _ass_color(st.get("shadowColor", "#000000"), 0.7)
    wrap_w = round(W * st.get("maxWidth", 0.86))
    margin = max(0, (W - wrap_w) // 2)
    return (f"Style: {name},{st.get('font', 'Nirmala UI')},{size},{_ass_color(st.get('color', '#FFFFFF'))},"
            f"{_ass_color(st.get('hl', '#FFE600'))},{outline_c},{back_c},{-1 if st.get('bold', True) else 0},"
            f"{-1 if st.get('italic') else 0},0,0,100,100,{st.get('spacing', 0)},0,{3 if box else 1},{bord},{shadow},"
            f"5,{margin},{margin},0,1")


def _events(lines: list[dict], st: dict, W: int, H: int, name: str, layer: int) -> list[str]:
    upper = bool(st.get("uppercase"))
    mode = st.get("mode", "static")
    anim = st.get("anim", "none")
    hl = _ass_color(st.get("hl", "#FFE600"))
    base_c = _ass_color(st.get("color", "#FFFFFF"))
    hl_scale = int(st.get("hlScale", 1.15) * 100)
    bord = st.get("outlineW", 0.004) * H
    glow_tag = f"\\blur{max(2, round(bord * 1.5))}" if st.get("glow") else ""
    x, y = round(st.get("x", 0.5) * W), round(st.get("y", 0.78) * H)
    out: list[str] = []

    def word_text(w):
        t = w.get("t") or w.get("o") or ""
        return _esc(t.upper() if upper else t)

    def intro(dur_ms: int) -> str:
        if anim == "fade":
            return f"\\pos({x},{y})\\fad(120,60)"
        if anim == "popin":
            return f"\\pos({x},{y})\\fscx70\\fscy70\\t(0,{min(140, dur_ms)},\\fscx100\\fscy100)"
        if anim == "bounce":
            d = min(220, dur_ms)
            return (f"\\pos({x},{y})\\fscx60\\fscy60\\t(0,{d * 6 // 10},\\fscx112\\fscy112)"
                    f"\\t({d * 6 // 10},{d},\\fscx100\\fscy100)")
        if anim == "slide":
            return f"\\move({x},{y + round(0.03 * H)},{x},{y},0,{min(160, dur_ms)})"
        return f"\\pos({x},{y})"

    def add(start, end, text, tags):
        if end - start >= 0.02:
            out.append(f"Dialogue: {layer},{_tc(start)},{_tc(end)},{name},,0,0,0,,{{{tags}{glow_tag}}}{text}")

    for cap in lines:
        words = [w for w in cap.get("words", []) if (w.get("t") or w.get("o"))]
        if not words:
            continue
        cs, ce = cap["s"], cap["e"]
        line_ms = int((ce - cs) * 1000)
        plain = f"\\pos({x},{y})"

        if mode == "static":
            add(cs, ce, " ".join(word_text(w) for w in words), intro(line_ms))
            continue
        if mode == "word":
            for i, w in enumerate(words):
                ws = max(cs, w["s"])
                we = words[i + 1]["s"] if i + 1 < len(words) else ce
                add(ws, max(we, ws + 0.05), word_text(w), intro(int((we - ws) * 1000)))
            continue

        # karaoke / pop / reveal: one event per active word.
        first = intro(line_ms)
        if words[0]["s"] > cs + 0.02:
            if mode == "reveal":
                pass  # nothing visible until the first word is spoken
            else:
                add(cs, words[0]["s"], " ".join(word_text(w) for w in words), first)
                first = plain
        for i, w in enumerate(words):
            ws = max(cs, w["s"])
            we = words[i + 1]["s"] if i + 1 < len(words) else ce
            parts = []
            for j, o in enumerate(words):
                txt = word_text(o)
                if mode == "reveal":
                    if j > i:
                        parts.append(f"{{\\alpha&HFF&}}{txt}{{\\alpha&H00&}}")
                    elif j == i:
                        parts.append(f"{{\\1c{hl}}}{txt}{{\\1c{base_c}}}")
                    else:
                        parts.append(txt)
                elif j == i:
                    tag = f"\\1c{hl}" + (f"\\fscx{hl_scale}\\fscy{hl_scale}" if mode == "pop" else "")
                    parts.append(f"{{{tag}}}{txt}{{\\1c{base_c}\\fscx100\\fscy100}}")
                else:
                    parts.append(txt)
            add(ws, we, " ".join(parts), first if i == 0 else plain)
    return out


def build_ass(groups: list[dict], W: int, H: int) -> str:
    styles, events = [], []
    for gi, g in enumerate(groups):
        st = g.get("style") or {}
        name = f"S{gi}"
        styles.append(_style_line(name, st, W, H))
        events += _events(g.get("lines") or [], st, W, H, name, layer=int(g.get("layer", gi)))
    if not styles:
        styles.append(_style_line("S0", {}, W, H))
    return HEADER.format(W=W, H=H, styles="\n".join(styles)) + "\n".join(events) + "\n"
