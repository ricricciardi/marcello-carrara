# Logo MC: lettere in Manrope 800, tetto che inizia e finisce esattamente sui bordi delle lettere,
# tetto dello stesso colore delle lettere, accento verde a destra (curva rovesciata, pieno verso la gronda).
# Uso: pip install fonttools brotli && python3 tools/logo.py  (dalla cartella del progetto)
import math, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
QUI=os.path.dirname(os.path.abspath(__file__)); ASSETS=os.path.join(QUI,'..','assets')
_f=instantiateVariableFont(TTFont(os.path.join(ASSETS,'fonts','manrope-var.woff2')),{"wght":800})
_gs=_f.getGlyphSet(); _cmap=_f.getBestCmap()
def _glifo(ch):
    n=_cmap[ord(ch)]; p=SVGPathPen(_gs); _gs[n].draw(p); b=BoundsPen(_gs); _gs[n].draw(b)
    return {"d":p.getCommands(),"bounds":b.bounds}
M,C=_glifo("M"),_glifo("C")
CAP=687; s=CAP/1440            # scala: altezza maiuscole come prima
gap=40
mL,mR=M['bounds'][0],M['bounds'][2]; cL,cR=C['bounds'][0],C['bounds'][2]
offM=-mL*s; offC=(mR-mL)*s+gap-cL*s
W=offC+cR*s                    # larghezza esatta delle lettere: da 0 a W
t=96                           # spessore del tetto
ya=t/2; k=0.4576               # stessa pendenza di prima
R=ya+k*W/2
ang=math.atan(k)
# spazio tra il bordo inferiore del tetto (alla gronda, sopra la M) e le lettere = spazio tra M e C
bordo_inferiore_gronda=R+(t/2)/math.cos(ang)
base=bordo_inferiore_gronda+gap+CAP
VERDE="#93c7a1"
def y(x): return ya+k*abs(x-W/2)
ang=math.atan(k)
def _punti(wmax, d, bulge, x_da, x_a):
    n=(math.sin(ang), -math.cos(ang))      # normale verso l'esterno della falda destra
    out=[]; inn=[]; N=80
    for i in range(N+1):
        u=i/N
        x=W-(W/2)*(x_da+(x_a-x_da)*u)
        w=wmax*(1-u)**1.1*math.sqrt(max(0,1-(1-min(1,u*7))**2))   # pieno alla gronda, punta verso il colmo
        dist=t/2+d+bulge*math.sin(math.pi*u)                       # bulge < 0: curva rovesciata (estremi che si alzano)
        cx=x+n[0]*dist; cy=y(x)+n[1]*dist
        out.append((cx+n[0]*w/2, cy+n[1]*w/2)); inn.append((cx-n[0]*w/2, cy-n[1]*w/2))
    return out+inn[::-1]
def accento(wmax=120, stacco=56, bulge=-34, x_a=0.80):
    # stacco = spazio minimo, misurato di traverso alla falda, tra il bordo del tetto e l'accento
    N=80
    def larg(u): return wmax*(1-u)**1.1*math.sqrt(max(0,1-(1-min(1,u*7))**2))
    d=stacco-min(bulge*math.sin(math.pi*i/N)-larg(i/N)/2 for i in range(N+1))
    # l'estremo destro dell'accento finisce esattamente dove finisce la C (x = W)
    lo,hi=-0.5,0.6
    for _ in range(60):
        mid=(lo+hi)/2
        if max(p[0] for p in _punti(wmax,d,bulge,mid,x_a))>W: lo=mid
        else: hi=mid
    pts=_punti(wmax,d,bulge,hi,x_a)
    return '<path d="M'+" L".join(f"{p[0]:.1f},{p[1]:.1f}" for p in pts)+f' Z" fill="{VERDE}"/>'
def mark(letter, bg=None, pad=16, square=False, wmax=120, stacco=56):
    acc=accento(wmax=wmax, stacco=stacco)
    import re as _re
    y_acc=min(float(v) for v in _re.findall(r'-?[0-9.]+,(-?[0-9.]+)', acc))
    top=min(0, y_acc)              # il riquadro parte dal punto più alto del disegno
    x0=-pad; y0=top-pad; vw=W+2*pad; vh=base+12+pad-y0
    if square:
        side=max(vw,vh); x0-=(side-vw)/2; y0-=(side-vh)/2; vw=vh=side
    bgr=f'<rect x="{x0:.0f}" y="{y0:.0f}" width="{vw:.0f}" height="{vh:.0f}" rx="{vw*0.16:.0f}" fill="{bg}"/>' if bg else ''
    lx=-300; rx=W+300
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.0f} {y0:.0f} {vw:.0f} {vh:.0f}" role="img" aria-label="Marcello Carrara">
{bgr}<defs><clipPath id="mc-c"><rect x="0" y="-400" width="{W:.1f}" height="{R+600:.0f}"/></clipPath></defs>
<polyline clip-path="url(#mc-c)" points="{lx:.1f},{y(lx):.1f} {W/2:.1f},{ya:.1f} {rx:.1f},{y(rx):.1f}" fill="none" stroke="{letter}" stroke-width="{t}" stroke-linejoin="miter" stroke-miterlimit="4"/>
{acc}
<g fill="{letter}" transform="translate(0 {base:.1f}) scale({s:.5f} {-s:.5f})"><path transform="translate({offM/s:.1f} 0)" d="{M['d']}"/><path transform="translate({offC/s:.1f} 0)" d="{C['d']}"/></g>
</svg>'''
if __name__=="__main__":
    d=ASSETS+'/'
    open(d+'logo-mc.svg','w').write(mark('#4b4b44'))
    open(d+'logo-mc-bianco.svg','w').write(mark('#ffffff'))
    open(d+'favicon.svg','w').write(mark('#ffffff',bg='#4b4b44',pad=230,square=True,wmax=150,stacco=70))
    print(W,R)
