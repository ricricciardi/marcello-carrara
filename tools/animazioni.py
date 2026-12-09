# Genera tools/animazioni-logo.html: tre proposte di animazione del logo, con SVG in linea.
import re, os
QUI=os.path.dirname(os.path.abspath(__file__))
svg=open(os.path.join(QUI,'..','assets','logo-mc.svg')).read()
vb=re.search(r'viewBox="([^"]*)"',svg).group(1)
tetto=re.search(r'<polyline[^>]*/>',svg).group(0)
clip=re.search(r'<defs>.*?</defs>',svg,re.S).group(0)
acc=re.search(r'<path d="M[^"]*Z" fill="#93c7a1"/>',svg).group(0)
lett=re.search(r'<g fill="#4b4b44".*?</g>',svg,re.S).group(0)
W=float(re.search(r'clipPath id="mc-c"><rect x="0" y="-400" width="([0-9.]+)"',svg).group(1))
def logo(i):
    c=clip.replace('mc-c',f'mc-c{i}')
    t=tetto.replace('mc-c',f'mc-c{i}').replace('<polyline','<polyline class="tetto" pathLength="1"')
    return f'''<svg class="logo" viewBox="{vb}" role="img" aria-label="Marcello Carrara">{c}
<defs><mask id="riv{i}"><rect class="rivela" x="{W/2-60:.0f}" y="-300" width="{W/2+80:.0f}" height="700" fill="#fff"/></mask></defs>
{t}<g mask="url(#riv{i})">{acc.replace('<path','<path class="accento"')}</g><g class="lettere">{lett}</g></svg>'''
V=[("v1","Costruzione","Il tetto si disegna da sinistra a destra, le lettere salgono, per ultimo arriva l'accento. Circa 1,6 secondi: per l'apertura della pagina."),
   ("v2","Posa","Le lettere ci sono già, il tetto scende dall'alto e si appoggia, poi l'accento si stende sulla falda. Circa 1,2 secondi."),
   ("v3","Pennellata","Fermo tutto tranne l'accento, che si stende come una pennellata. Circa 0,6 secondi: discreto, adatto all'header e da ripetere al passaggio del mouse.")]
cards="".join(f'''<figure class="card {c}"><div class="palco">{logo(i)}</div><figcaption><b>{n}</b><span>{d}</span><button type="button">Riproduci</button></figcaption></figure>''' for i,(c,n,d) in enumerate(V))
html=f'''<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Animazioni del logo</title>
<style>
@font-face{{font-family:Manrope;src:url(../assets/fonts/manrope-var.woff2);font-weight:200 800}}
body{{margin:0;font-family:Manrope,sans-serif;background:#f3f3f0;color:#4b4b44;padding:40px}}
h1{{font-size:28px;letter-spacing:-.02em;margin:0 0 28px}}
.griglia{{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}}
@media (max-width:900px){{.griglia{{grid-template-columns:1fr}}}}
.card{{margin:0;background:#fff;border-radius:6px;overflow:hidden}}
.palco{{display:grid;place-items:center;height:300px}}
.logo{{width:220px;overflow:visible}}
figcaption{{padding:18px 22px 22px;font-size:15px;line-height:1.5}} figcaption b{{display:block;font-size:18px}} figcaption span{{color:#66665e;display:block;margin:4px 0 14px}}
button{{font:inherit;font-weight:700;background:#93c7a1;color:#2f2f2a;border:0;border-radius:4px;padding:9px 14px;cursor:pointer}}
/* ---- animazioni ---- */
.tetto{{stroke-dasharray:1 1}}
.rivela{{transform-box:fill-box;transform-origin:right center}}
.lettere{{transform-box:fill-box;transform-origin:center bottom}}
.v1 .tetto{{animation:disegna .8s cubic-bezier(.6,0,.3,1) both}}
.v1 .lettere{{animation:sale .6s .45s cubic-bezier(.2,.7,.2,1) both}}
.v1 .rivela{{animation:stendi .55s 1s cubic-bezier(.3,.6,.2,1) both}}
.v2 .tetto{{stroke-dasharray:none;animation:posa .55s cubic-bezier(.3,1.5,.5,1) both}}
.v2 .rivela{{animation:stendi .55s .6s cubic-bezier(.3,.6,.2,1) both}}
.v3 .tetto{{stroke-dasharray:none}}
.v3 .rivela{{animation:stendi .6s .2s cubic-bezier(.3,.6,.2,1) both}}
@keyframes disegna{{from{{stroke-dashoffset:1}}to{{stroke-dashoffset:0}}}}
@keyframes sale{{from{{opacity:0;transform:translateY(60px)}}to{{opacity:1;transform:none}}}}
@keyframes posa{{from{{opacity:0;transform:translateY(-220px)}}to{{opacity:1;transform:none}}}}
@keyframes stendi{{from{{transform:scaleX(0)}}to{{transform:scaleX(1)}}}}
@media (prefers-reduced-motion:reduce){{.tetto,.lettere,.rivela{{animation:none!important}}}}
</style></head><body><h1>Animazioni del logo</h1><div class="griglia">{cards}</div>
<script>
document.querySelectorAll('.card').forEach(c=>{{c.querySelector('button').onclick=()=>{{const s=c.querySelector('svg');s.replaceWith(s.cloneNode(true))}}}});
</script></body></html>'''
open(os.path.join(QUI,'animazioni-logo.html'),'w').write(html)
