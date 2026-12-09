#!/usr/bin/env python3
"""Kit del logo MC: 3 versioni x 2 sfondi, in tutti i formati utili per web e stampa.

    python3 tools/kit-logo.py

Serve: fonttools, uharfbuzz, pillow (pip) e rsvg-convert (librsvg). Scrive in assets/logo/
i file e kit.json, l'elenco che il pannello mostra in "Logo". Va rilanciato solo se cambia il
logo (assets/logo-mc.svg), il font o le scritte qui sotto; i file generati vanno nel repository.

Le scritte sono convertite in tracciati: il logo si stampa identico anche dove il font non c'è.
Le proporzioni sono quelle dell'intestazione del sito (logo 57x50, spazio 14, nome 18px 800,
sottotitolo 13.5px 400, interlinea 1.15, testo centrato in altezza sul logo).
"""
import hashlib, io, json, os, re, subprocess, zipfile
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "logo")
FONT = os.path.join(ROOT, "assets", "fonts", "manrope-var.woff2")

NOME = "Marcello Carrara"
SOTTOTITOLO = "Coperture e impermeabilizzazioni"

TEMI = {
    # sfondo chiaro: inchiostro grigio scuro; sfondo scuro: bianco. L'accento resta verde.
    "chiaro": {"nome": "Per sfondo chiaro", "inchiostro": "#4b4b44", "testo2": "#66665e", "fondo": "#ffffff"},
    "scuro": {"nome": "Per sfondo scuro", "inchiostro": "#ffffff", "testo2": "#c8c8c0", "fondo": "#4b4b44"},
}
VERDE = "#93c7a1"
VERSIONI = {
    "mc": {"nome": "MC", "righe": []},
    "mc-nome": {"nome": "MC Marcello Carrara", "righe": [(NOME, 18, 800, "inchiostro")]},
    "mc-completo": {"nome": "MC Marcello Carrara — Coperture e impermeabilizzazioni", "righe": [(NOME, 18, 800, "inchiostro"), (SOTTOTITOLO, 13.5, 400, "testo2")]},
}
NOME_FILE = {"mc": "MC", "mc-nome": "MC-Marcello-Carrara", "mc-completo": "MC-Marcello-Carrara-coperture"}

# ---------- font: forme delle lettere con la crenatura vera (HarfBuzz) ----------
tt = TTFont(FONT)
UPM = tt["head"].unitsPerEm
ASC, DESC = tt["hhea"].ascent, tt["hhea"].descent
# HarfBuzz vuole il font non compresso
_buf = io.BytesIO(); tt.flavor = None; tt.save(_buf); FONT_BYTES = _buf.getvalue()
tt = TTFont(io.BytesIO(FONT_BYTES))
ORDINE = tt.getGlyphOrder()

def riga_in_tracciati(testo, size, peso, x0, base):
    """Restituisce (path d, x_fine, bbox) del testo, con la linea di base a y=base."""
    face = hb.Face(FONT_BYTES); font = hb.Font(face); font.set_variations({"wght": peso})
    buf = hb.Buffer(); buf.add_str(testo); buf.guess_segment_properties()
    hb.shape(font, buf, {"kern": True, "liga": True})
    gs = tt.getGlyphSet(location={"wght": peso})
    k = size / UPM
    pen = SVGPathPen(gs, ntos=lambda v: ("%.3f" % v).rstrip("0").rstrip("."))
    bp = BoundsPen(gs)
    x = 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        nome = ORDINE[info.codepoint]
        t = (k, 0, 0, -k, x0 + (x + pos.x_offset) * k, base - pos.y_offset * k)
        gs[nome].draw(TransformPen(pen, t)); gs[nome].draw(TransformPen(bp, t))
        x += pos.x_advance
    return pen.getCommands(), x0 + x * k, bp.bounds

# ---------- il segno MC, dal file del sito ----------
src = open(os.path.join(ROOT, "assets", "logo-mc.svg"), encoding="utf8").read()
VB = [float(v) for v in re.search(r'viewBox="([^"]+)"', src).group(1).split()]
DEFS = re.search(r"<defs>[\s\S]*?</defs>", src).group(0)
TETTO = re.search(r"<polyline[^>]*/>", src).group(0)
ACCENTO = re.search(r'<path d="M[^"]*Z" fill="#93c7a1"/>', src).group(0)
LETTERE = re.search(r'<g fill="#[0-9a-f]+"[\s\S]*?</g>', src).group(0)

def segno(inchiostro, idc):
    corpo = DEFS + TETTO.replace('stroke="#4b4b44"', f'stroke="{inchiostro}"') + ACCENTO + re.sub(r'fill="#[0-9a-f]+"', f'fill="{inchiostro}"', LETTERE, count=1)
    return corpo.replace('id="mc-c"', f'id="{idc}"').replace("url(#mc-c)", f"url(#{idc})")

def disegna(versione, tema):
    T = TEMI[tema]; V = VERSIONI[versione]
    L, H = 57.0, 50.0  # il segno, come nell'intestazione
    s = L / VB[2]
    parti = [f'<g transform="translate({-VB[0]*s:.4f} {-VB[1]*s:.4f}) scale({s:.6f})">{segno(T["inchiostro"], "mc-" + versione + "-" + tema)}</g>']
    x_max, y_min, y_max = L, 0.0, H
    if V["righe"]:
        alt = [r[1] * 1.15 for r in V["righe"]]
        # come nell'intestazione del sito: il nome ha 10 px di margine sopra (lo allinea al tetto del logo)
        # e il blocco di testo, margine compreso, resta centrato in altezza sul logo
        SOPRA = 10.0
        y = (H - sum(alt) - SOPRA) / 2 + SOPRA
        for (testo, size, peso, colore), a in zip(V["righe"], alt):
            # come il browser: mezza interlinea sopra, poi l'ascendente
            base = y + (a - (ASC - DESC) * size / UPM) / 2 + ASC * size / UPM
            d, fine, bb = riga_in_tracciati(testo, size, peso, L + 14, base)
            parti.append(f'<path fill="{T[colore]}" d="{d}"/>')
            x_max = max(x_max, bb[2]); y_min = min(y_min, bb[1]); y_max = max(y_max, bb[3])
            y += a
    m = 6.0  # margine di rispetto intorno al logo
    x0, y0, w, h = -m, y_min - m, x_max + 2 * m, (y_max - y_min) + 2 * m
    titolo = "Marcello Carrara" + (" — " + SOTTOTITOLO if versione == "mc-completo" else "")
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.3f} {y0:.3f} {w:.3f} {h:.3f}" width="{w*10:.0f}" height="{h*10:.0f}" role="img" aria-label="{titolo}">'
           f"<title>{titolo}</title>{''.join(parti)}</svg>\n")
    return svg, w / h

def esegui(*a): subprocess.run(a, check=True)

def png(svg_file, out, lato_lungo, rapporto):
    w, h = (lato_lungo, round(lato_lungo / rapporto)) if rapporto >= 1 else (round(lato_lungo * rapporto), lato_lungo)
    esegui("rsvg-convert", "-w", str(w), "-h", str(h), "-o", out, svg_file)
    return w, h

def con_fondo(png_in, out, fondo, formato="JPEG", quadrato=None):
    im = Image.open(png_in).convert("RGBA")
    if quadrato:
        lato = quadrato; tela = Image.new("RGBA", (lato, lato), fondo)
        im.thumbnail((int(lato * 0.62), int(lato * 0.62)), Image.LANCZOS)
        tela.alpha_composite(im, ((lato - im.width) // 2, (lato - im.height) // 2)); im = tela
    else:
        bordo = int(max(im.size) * 0.06)
        tela = Image.new("RGBA", (im.width + 2 * bordo, im.height + 2 * bordo), fondo)
        tela.alpha_composite(im, (bordo, bordo)); im = tela
    im.convert("RGB").save(out, formato, quality=95, dpi=(300, 300))
    return im.size

def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
    kit = {"versioni": []}
    tutti = []
    for versione, V in VERSIONI.items():
        voce = {"id": versione, "nome": V["nome"], "temi": []}
        for tema, T in TEMI.items():
            base = f"{NOME_FILE[versione]}-{tema}"
            p = lambda ext: os.path.join(OUT, base + ext)
            svg, r = disegna(versione, tema)
            open(p(".svg"), "w", encoding="utf8").write(svg)
            esegui("rsvg-convert", "-f", "pdf", "-o", p(".pdf"), p(".svg"))
            esegui("rsvg-convert", "-f", "eps", "-o", p(".eps"), p(".svg"))
            w1, h1 = png(p(".svg"), p("-web.png"), 1600, r)
            w2, h2 = png(p(".svg"), p("-stampa.png"), 6000, r)
            # JPG con lo sfondo: grande abbastanza per documenti e messaggi, leggero da mandare
            png(p(".svg"), os.path.join(OUT, "_tmp.png"), 1800, r)
            wj, hj = con_fondo(os.path.join(OUT, "_tmp.png"), p(".jpg"), T["fondo"]); os.remove(os.path.join(OUT, "_tmp.png"))
            file = [
                {"gruppo": "web", "file": base + ".svg", "formato": "SVG", "titolo": "SVG vettoriale", "uso": "Per il sito, per chi fa grafica: si ingrandisce senza perdere qualità."},
                {"gruppo": "web", "file": base + "-web.png", "formato": "PNG", "titolo": f"PNG trasparente {w1}×{h1} px", "uso": "Per social, email, documenti online: sfondo trasparente."},
                {"gruppo": "web", "file": base + ".jpg", "formato": "JPG", "titolo": f"JPG con sfondo {wj}×{hj} px", "uso": "Per Word, WhatsApp, programmi che non gestiscono la trasparenza."},
                {"gruppo": "stampa", "file": base + ".pdf", "formato": "PDF", "titolo": "PDF vettoriale", "uso": "Il formato da mandare alla tipografia: biglietti, volantini, adesivi, cartelli."},
                {"gruppo": "stampa", "file": base + ".eps", "formato": "EPS", "titolo": "EPS vettoriale", "uso": "Per tipografie e serigrafie che usano programmi più vecchi (furgone, abbigliamento)."},
                {"gruppo": "stampa", "file": base + "-stampa.png", "formato": "PNG", "titolo": f"PNG alta risoluzione {w2}×{h2} px", "uso": f"Immagine grande: a 300 dpi stampa fino a {w2/300*2.54:.0f} cm di larghezza."},
            ]
            if versione == "mc":
                wq, hq = con_fondo(p("-stampa.png"), p("-profilo.jpg"), T["fondo"], quadrato=1080)
                file.insert(3, {"gruppo": "web", "file": base + "-profilo.jpg", "formato": "JPG", "titolo": "Immagine profilo 1080×1080 px", "uso": "Quadrata, per la foto profilo di WhatsApp Business, Facebook, Instagram, Google."})
            for x in file:
                dati = open(os.path.join(OUT, x["file"]), "rb").read()
                x["byte"] = len(dati); x["v"] = hashlib.md5(dati).hexdigest()[:8]
                tutti.append(x["file"])
            # pacchetto di questa versione e tema
            zipnome = base + ".zip"
            with zipfile.ZipFile(os.path.join(OUT, zipnome), "w", zipfile.ZIP_DEFLATED) as z:
                for x in file: z.write(os.path.join(OUT, x["file"]), x["file"])
            dz = open(os.path.join(OUT, zipnome), "rb").read()
            voce["temi"].append({"id": tema, "nome": T["nome"], "fondo": T["fondo"], "anteprima": base + ".svg", "zip": {"file": zipnome, "byte": len(dz), "v": hashlib.md5(dz).hexdigest()[:8]}, "file": file})
        kit["versioni"].append(voce)
    # tutto il kit in un solo pacchetto
    with zipfile.ZipFile(os.path.join(OUT, "Logo-MC-Marcello-Carrara.zip"), "w", zipfile.ZIP_DEFLATED) as z:
        for f in tutti: z.write(os.path.join(OUT, f), f)
    dz = open(os.path.join(OUT, "Logo-MC-Marcello-Carrara.zip"), "rb").read()
    kit["tutto"] = {"file": "Logo-MC-Marcello-Carrara.zip", "byte": len(dz), "v": hashlib.md5(dz).hexdigest()[:8]}
    json.dump(kit, open(os.path.join(OUT, "kit.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print("Kit del logo:", len(tutti), "file in assets/logo/, pacchetto completo", round(len(dz) / 1e6, 1), "MB")

if __name__ == "__main__":
    main()
