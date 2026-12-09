// Generatore statico senza dipendenze: `node build.mjs` -> cartella dist/
// Legge site.config.json e content/*.json, produce one page + pagine lavori + file SEO/GEO.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const DIST = path.join(ROOT, "dist");
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));

const C = read("site.config.json");
const VER = (f) => crypto.createHash("md5").update(fs.readFileSync(path.join(ROOT, f))).digest("hex").slice(0, 8);

// Logo dell'header in linea: tetto e lettere prendono il colore del testo (currentColor), così
// funziona sia sul vetro scuro sia su quello chiaro; l'accento resta verde. Serve in linea per animarlo.
const LOGO_HEADER = (() => {
  const svg = fs.readFileSync(path.join(ROOT, "assets/logo-mc.svg"), "utf8");
  const vb = svg.match(/viewBox="([^"]*)"/)[1];
  const defs = svg.match(/<defs>[\s\S]*?<\/defs>/)[0].replaceAll("mc-c", "mch-c");
  const tetto = svg.match(/<polyline[^>]*\/>/)[0].replaceAll("mc-c", "mch-c").replace(/stroke="#[0-9a-f]+"/, 'stroke="currentColor"').replace("<polyline", '<polyline class="lg-tetto"');
  const acc = svg.match(/<path d="M[^"]*Z" fill="#93c7a1"\/>/)[0];
  const lett = svg.match(/<g fill="#[0-9a-f]+"[\s\S]*?<\/g>/)[0].replace(/fill="#[0-9a-f]+"/, 'fill="currentColor"');
  // tetto e accento stanno in un gruppo che si muove insieme; le lettere in un gruppo esterno: la trasformazione CSS dello schiacciamento non sovrascrive quella del disegno
  return `<svg class="logo-anim" viewBox="${vb}" width="57" height="50" aria-hidden="true" focusable="false">${defs}<g class="lg-copertura">${tetto}${acc.replace("<path", '<path class="lg-accento"')}</g><g class="lg-lettere">${lett}</g></svg>`;
})();
const SERVIZI = read("content/servizi.json");
const FAQ = read("content/faq.json");
const DEMO = process.env.DEMO === "1"; // npm run demo: lavori di prova per vedere l'impaginazione
const CHI = read("content/chi.json");
const T = read("content/testi.json"); // tutti gli altri testi del sito e le immagini fisse
// l'ordine nel file è l'ordine sul sito; i lavori con "visibile": false restano nel file ma non vengono pubblicati
const LAVORI = read(DEMO ? "content/lavori-demo.json" : "content/lavori.json").filter((l) => l.visibile !== false);

// ---------- helper ----------
const todos = new Set();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const isTodo = (s) => typeof s === "string" && s.startsWith("TODO-");
const clean = (s) => (isTodo(s) ? s.slice(5) : s);
// testo visibile: i segnaposto restano evidenziati finché non vengono sostituiti
const v = (s, where = "") => {
  if (isTodo(s)) { todos.add(`${where}: ${s}`); return `<mark class="todo">${esc(clean(s))}</mark>`; }
  return esc(s);
};
// testo con segnaposto nel mezzo: "da TODO-15 anni" -> evidenzia solo "15"; "TODO-Patentini ..." fino al punto finale
// **testo** nei contenuti diventa grassetto
const vt = (t, where) => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/TODO-([^ .,:;]+(?:[^.]*\.$)?)/g, (m, x) => { todos.add(`${where}: ${x}`); return `<mark class="todo">${x}</mark>`; });
const migliaiaN = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
// in llms.txt e nei dati strutturati vanno solo affermazioni confermate: le frasi che contengono un segnaposto TODO- si saltano
// (i motori AI leggerebbero "15 anni" come un fatto, anche se è ancora da verificare)
const soloCerto = (t) => t.replace(/\*\*/g, "").split(/(?<=\.)\s+/).filter((f) => !f.includes("TODO-")).join(" ");
// messaggio già scritto quando si apre WhatsApp dal sito
const MSG_WA = T.messaggioWhatsapp;
// ---------- contatto da salvare (vCard) e il suo QR code ----------
// Il QR contiene direttamente la scheda contatto: inquadrandolo, il telefono propone "Aggiungi ai
// contatti" già compilato, anche senza internet. Si rigenera a ogni build dai dati di site.config.json.
const qrcode = createRequire(import.meta.url)("./tools/qrcode-generator.cjs");
qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
const vcard = ({ breve = false } = {}) => {
  const r = ["BEGIN:VCARD", "VERSION:3.0", "N:Carrara;Marcello;;;", "FN:Marcello Carrara"];
  r.push(breve && C.marchio ? `ORG:${C.marchio}` : `ORG:${C.marchio ? C.marchio + " - " : ""}Coperture e impermeabilizzazioni`);
  r.push(`TEL;TYPE=CELL,VOICE:${clean(C.telefono).replace(/\s/g, "")}`);
  if (!isTodo(C.email)) r.push(`EMAIL;TYPE=WORK:${clean(C.email)}`);
  if (!isTodo(C.dominio)) r.push(`URL:${clean(C.dominio).replace(/\/$/, "")}`);
  if (!breve) r.push(`ADR;TYPE=WORK:;;${C.sede.via && !isTodo(C.sede.via) ? clean(C.sede.via) : ""};${C.sede.frazione}, ${C.sede.comune};${C.sede.provincia};${C.sede.cap};Italia`);
  r.push("END:VCARD");
  return r.join("\r\n") + "\r\n";
};
// QR disegnato su misura: moduli a puntini, i tre quadrati d'aggancio arrotondati e il logo MC al
// centro. La correzione d'errore alta (H, fino al 30% del codice recuperabile) permette di coprire
// il centro con il logo; il risultato è verificato con un lettore di QR prima di pubblicarlo.
const LOGO_QR = (() => {
  const svg = fs.readFileSync(path.join(ROOT, "assets/logo-mc.svg"), "utf8");
  return { vb: svg.match(/viewBox="([^"]*)"/)[1].split(/\s+/).map(Number), corpo: svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/id="mc-c"/g, 'id="mc-qr"').replace(/url\(#mc-c\)/g, "url(#mc-qr)") };
})();
let qrConta = 0;
const qrSvg = (testo, { classe = "", etichetta = "" } = {}) => {
  const idClip = `mc-qr${++qrConta}`;
  const q = qrcode(0, "Q"); q.addData(testo, "Byte"); q.make();
  const n = q.getModuleCount(), m = 3, T = n + 2 * m, scuro = "#2f2f2a";
  const inFinder = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  // riquadro del logo al centro: circa il 22% del lato, allineato ai moduli
  const lato = Math.round(n * 0.22) | 1, l0 = (n - lato) / 2, inLogo = (x, y) => x >= l0 - 1 && x < l0 + lato + 1 && y >= l0 - 1 && y < l0 + lato + 1;
  const punti = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++)
    if (q.isDark(y, x) && !inFinder(x, y) && !inLogo(x, y)) punti.push(`M${x + m + 0.5} ${y + m + 0.08}a.42 .42 0 1 0 .001 0z`);
  const finder = (fx, fy) => `<rect x="${fx + m + 0.5}" y="${fy + m + 0.5}" width="6" height="6" rx="1.8" fill="none" stroke="${scuro}" stroke-width="1"/><rect x="${fx + m + 2}" y="${fy + m + 2}" width="3" height="3" rx=".9" fill="${scuro}"/>`;
  const [vx, vy, vw, vh] = LOGO_QR.vb, ls = lato * 0.78, sc = ls / Math.max(vw, vh);
  const lx = l0 + m + (lato - vw * sc) / 2, ly = l0 + m + (lato - vh * sc) / 2;
  return `<svg class="${classe}" viewBox="0 0 ${T} ${T}" role="img" aria-label="${esc(etichetta)}"><rect width="${T}" height="${T}" rx="2" fill="#fff"/>`
    + `<path fill="${scuro}" d="${punti.join("")}"/>${finder(0, 0)}${finder(n - 7, 0)}${finder(0, n - 7)}`
    + `<g transform="translate(${lx.toFixed(3)} ${ly.toFixed(3)}) scale(${sc.toFixed(5)}) translate(${-vx} ${-vy})">${LOGO_QR.corpo.replaceAll("mc-qr", idClip)}</g></svg>`;
};
// nel QR la scheda è più corta (senza indirizzo): meno dati, codice meno fitto e più leggibile
const QR_CONTATTO = () => qrSvg(vcard({ breve: true }), { etichetta: "QR code: salva il contatto di Marcello Carrara" });
const isEsempio = (l) => l.slug.startsWith("esempio-");
const URL_BASE = clean(C.dominio).replace(/\/$/, "");
const url = (p = "/") => URL_BASE + p;
const tel = clean(C.telefono).replace(/\s/g, "");
const paese = (c) => (c === "CH" ? "Svizzera" : "Italia");
const servizioNome = (id) => SERVIZI.find((s) => s.id === id)?.nome ?? id;
const ORG_ID = url("/#impresa");
for (const k of ["dominio", "whatsapp"]) if (String(C[k]).includes("TODO-")) todos.add(`config.${k}: ${C[k]}`);
if (isTodo(C.sede.via)) todos.add("config.sede.via: indirizzo della sede (via e civico)");

// ---------- JSON-LD ----------
const orgLD = {
  "@type": "RoofingContractor",
  "@id": ORG_ID,
  name: C.nomeAttivita,
  alternateName: C.marchio ? [C.marchio, C.nome] : C.nome,
  founder: { "@type": "Person", name: C.nome, jobTitle: "Applicatore di impermeabilizzazioni e coperture", description: soloCerto(CHI.paragrafi.join(" ")) },
  description: C.slogan,
  url: url("/"),
  telephone: clean(C.telefono),
  // email e P.IVA solo quando sono vere: un dato finto nei dati strutturati è peggio di un dato assente
  ...(isTodo(C.email) ? {} : { email: clean(C.email) }),
  ...(isTodo(C.partitaIva) ? {} : { vatID: "IT" + clean(C.partitaIva) }),
  image: url("/assets/og.png"),
  logo: url("/assets/logo-mc-512.png"),
  priceRange: "Sopralluogo gratuito, preventivo su misura",
  address: {
    "@type": "PostalAddress",
    ...(C.sede.via && !isTodo(C.sede.via) ? { streetAddress: clean(C.sede.via) } : {}),
    addressLocality: C.sede.comune,
    addressRegion: C.sede.provincia,
    postalCode: C.sede.cap,
    addressCountry: C.sede.paese,
  },
  geo: { "@type": "GeoCoordinates", latitude: C.sede.lat, longitude: C.sede.lng },
  areaServed: [
    ...C.zone.italia.map((r) => ({ "@type": "AdministrativeArea", name: r, containedInPlace: { "@type": "Country", name: "Italia" } })),
    ...C.zone.svizzera.map((r) => ({ "@type": "AdministrativeArea", name: r, containedInPlace: { "@type": "Country", name: "Svizzera" } })),
  ],
  knowsAbout: SERVIZI.map((s) => s.nome),
  hasOfferCatalog: {
    "@type": "OfferCatalog",
    name: "Servizi per coperture e impermeabilizzazioni",
    itemListElement: [{
      "@type": "Offer", name: "Sopralluogo gratuito", price: "0", priceCurrency: "EUR",
      itemOffered: { "@type": "Service", name: "Sopralluogo della copertura", description: "Sopralluogo gratuito e senza impegno per valutare il tetto e preparare il preventivo.", provider: { "@id": ORG_ID } },
    }, ...SERVIZI.map((s) => ({
      "@type": "Offer",
      itemOffered: { "@type": "Service", name: s.nome, description: s.testo, provider: { "@id": ORG_ID } },
    }))],
  },
  ...(C.social && C.social.length ? { sameAs: C.social } : {}),
};

const ld = (graph) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}</script>`;

// ---------- layout ----------
// Google taglia la descrizione oltre ~155 caratteri: si accorcia a fine parola; i titoli oltre 60 si segnalano
const taglia = (t, n = 155) => (t.length <= n ? t : t.slice(0, n - 1).replace(/[\s,;:.]+\S*$/, "") + "…");
const titoliLunghi = new Set();
const segnala = (t, noindex) => { if (t.length > 60 && !noindex) titoliLunghi.add(t); return t; };
const head = ({ title, desc, canonical, noindex, extra = "", lcp = "" }) => `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(segnala(title, noindex))}</title>
<meta name="description" content="${esc(taglia(desc))}">
<link rel="canonical" href="${esc(canonical)}">
${noindex ? '<meta name="robots" content="noindex,nofollow">' : '<meta name="robots" content="index,follow,max-image-preview:large">'}
<meta property="og:type" content="website">
<meta property="og:locale" content="it_IT">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(taglia(desc, 200))}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(url("/assets/og.png"))}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="geo.region" content="IT-BG">
<meta name="geo.placename" content="${esc(C.sede.frazione)}, ${esc(C.sede.comune)}">
<meta name="theme-color" content="#4b4b44">
<script>document.documentElement.className+=" js"</script>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${esc(C.nomeApp || "MC Coperture")}">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="preload" href="/assets/fonts/manrope-var.woff2" as="font" type="font/woff2" crossorigin>${lcp ? `\n<link rel="preload" href="${esc(lcp)}" as="image" fetchpriority="high">` : ""}
<link rel="stylesheet" href="/assets/style.css?v=${VER("assets/style.css")}">
${extra}
</head>
<body>
<a class="skip" href="#main">Vai al contenuto</a>
<header class="top"><div class="wrap">
  <a class="brand" href="/">${LOGO_HEADER}<span><strong>Marcello Carrara</strong><small>${esc(T.header.sottotitolo)}</small></span></a>
  <nav class="nav" aria-label="Sezioni">
    ${Object.entries(T.header.menu).map(([id, nome]) => `<a href="/#${id}">${esc(nome)}</a>`).join("")}
  </nav>
  <div class="azioni-top"><a class="btn" href="/#contatti">${esc(T.header.pulsante)}</a></div>
</div></header>`

const foot = () => `<footer><div class="wrap">
  © ${new Date().getFullYear()} ${esc(C.nomeAttivita)}, ${esc(C.sede.frazione)} di ${esc(C.sede.comune)} (${esc(C.sede.provincia)}). P.IVA ${v(C.partitaIva, "config.partitaIva")}. <a href="/privacy/">Privacy</a>
</div></footer>
<a class="su" href="#" aria-label="Torna all'inizio della pagina"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
<nav class="barra-mobile" aria-label="Contatto rapido">
  <a class="wa" href="https://wa.me/${esc(clean(C.whatsapp))}?text=${encodeURIComponent(MSG_WA)}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 4.9 4.9 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6a2.5 2.5 0 0 0 1.7-1.2 2 2 0 0 0 .1-1.2c0-.2-.2-.2-.4-.3Z"/></svg>${esc(T.barraMobile.whatsapp)}</a><a class="prev" href="/#contatti">${esc(T.barraMobile.preventivo)}</a>
</nav>
<script src="/assets/sito.js?v=${VER("assets/sito.js")}" defer></script>
</body></html>`;

// stratigrafia di un tetto piano: [classe css, etichetta, ancora del servizio]
// (le etichette sono in content/testi.json → servizi.strati, nello stesso ordine)
const STRATI = [
  ["manto", "impermeabilizzazioni"],
  ["guaina", "impermeabilizzazioni"],
  ["pir", "coibentazione"],
  ["barriera", "coibentazione"],
  ["massetto", null],
  ["soletta", null],
].map(([cls, id], i) => [cls, T.servizi.strati[i], SERVIZI.some((s) => s.id === id) ? id : null]); // se il servizio è stato tolto, niente link
const sezioneTetto = () => `<div class="sezione" role="img" aria-label="Sezione di un tetto piano: ${esc(T.servizi.strati.join(", ").toLowerCase())}">
${STRATI.map(([cls, label, id], i) => { const k = `style="--k:${STRATI.length - 1 - i}"`; return `  <div class="strato ${cls}" ${k}></div>${id ? `<a class="l" href="#${id}" ${k}>${esc(label)}</a>` : `<span class="l" ${k}>${esc(label)}</span>`}`; }).join("\n")}
</div>`;

// ---------- pagina lavoro ----------
function paginaLavoro(l) {
  const luogo = `${clean(l.comune)} (${l.provincia})`;
  const pieno = `${clean(l.titolo)} a ${luogo}`;
  const title = pieno.length <= 40 ? `${pieno} | Marcello Carrara` : pieno; // oltre ~60 caratteri Google taglia il titolo
  // descrizione per Google con i soli dati presenti (superficie e materiali possono mancare)
  const dati = [clean(l.superficieMq) ? `${migliaiaN(clean(l.superficieMq))} m²` : "", ...(l.materiali || []).map((m) => (/^[A-Z][a-zà-ù]/.test(m) ? m[0].toLowerCase() + m.slice(1) : m))].filter(Boolean);
  const desc = `${clean(l.titolo)} a ${luogo}${l.paese === "CH" ? ", Svizzera" : ""}${dati.length ? ": " + dati.join(", ") : ""}. Lavoro realizzato da Marcello Carrara.`;
  const canonical = url(`/lavori/${l.slug}/`);
  const graph = [
    {
      "@type": "WebPage", "@id": canonical, url: canonical, name: title, description: desc, inLanguage: "it-IT",
      about: {
        "@type": "Service",
        name: clean(l.titolo),
        serviceType: l.servizi.map(servizioNome),
        provider: { "@id": ORG_ID },
        areaServed: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: clean(l.comune), addressRegion: l.provincia, addressCountry: l.paese } },
      },
      primaryImageOfPage: url(`/assets/lavori/${l.foto[0].file}`),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: url("/") },
        { "@type": "ListItem", position: 2, name: "Lavori", item: url("/#lavori") },
        { "@type": "ListItem", position: 3, name: clean(l.titolo), item: canonical },
      ],
    },
    orgLD,
  ];
  const w = `lavoro ${l.slug}`;
  const voce = (k, val) => `<div><dt>${k}</dt><dd>${val}</dd></div>`;
  // senza prima/dopo, la prima foto prende il suo posto in grande e la galleria mostra le altre
  const conPD = !!(l.primaDopo && l.primaDopo.prima && l.primaDopo.dopo);
  const fotoGrande = !conPD && (l.foto || []).length ? l.foto[0] : null;
  const galleria = (l.foto || []).slice(fotoGrande ? 1 : 0);
  // un dato vuoto non lascia righe vuote: la voce (o il blocco) non compare
  const c = (x) => String(clean(x) ?? "").trim() !== "";
  return `${head({ title, desc, canonical, noindex: isEsempio(l) || hasTodo(l), extra: ld(graph) })}
<main id="main" class="wrap job chiaro" data-tema="chiaro">
  <a class="torna" href="/#lavori">${esc(T.schedaLavoro.torna)}</a>
  <nav class="crumbs" aria-label="Percorso"><a href="/">Home</a> / <a href="/#lavori">Lavori</a> / ${esc(clean(l.titolo))}</nav>
  <h1>${v(l.titolo, w)} a ${v(l.comune, w)} (${esc(l.provincia)})</h1>
  <dl class="scheda">
    ${voce("Luogo", `${v(l.comune, w)} (${esc(l.provincia)}), ${paese(l.paese)}`)}
    ${c(l.anno) ? voce("Anno", v(l.anno, w)) : ""}
    ${c(l.tipologia) ? voce("Tipo di copertura", esc(clean(l.tipologia))) : ""}
    ${c(l.superficieMq) ? voce("Superficie", `${isTodo(l.superficieMq) ? v(l.superficieMq, w) : migliaiaN(clean(l.superficieMq))} m²`) : ""}
    ${c(l.durataGiorni) ? voce("Durata del cantiere", `${v(l.durataGiorni, w)} giorni`) : ""}
    ${(l.materiali || []).length ? voce("Materiali", l.materiali.map(esc).join(", ")) : ""}
  </dl>
  ${c(l.descrizione) ? `<p class="testo">${v(l.descrizione, w)}</p>` : ""}
  ${conPD ? primaDopo(l.primaDopo) : fotoGrande ? `<figure class="foto-grande"><img src="/assets/lavori/${esc(fotoGrande.file)}" alt="${esc(clean(fotoGrande.alt))}" width="1600" height="1067"><figcaption>${v(fotoGrande.alt, w)}</figcaption></figure>` : ""}
  ${(l.servizi || []).length ? `<p>Lavorazioni: ${l.servizi.map((s) => `<a href="/#${s}">${esc(servizioNome(s))}</a>`).join(", ")}</p>` : ""}
  ${galleria.length ? `<div class="gallery">${galleria.map((f) => `<figure><img src="/assets/lavori/${esc(f.file)}" alt="${esc(clean(f.alt))}" loading="lazy" width="800" height="600"><figcaption>${v(f.alt, w)}</figcaption></figure>`).join("")}</div>` : ""}
  <a class="btn" href="/#contatti">${esc(T.schedaLavoro.pulsante)}</a>
</main>
${foot()}`;
}
function hasTodo(o) { return JSON.stringify(o).includes('"TODO-'); }

// ---------- prima / dopo ----------
const primaDopo = (pd, cls = "") => `<figure class="pd ${cls}" style="--pos:50%">
    <div class="pd-area"><img src="/assets/lavori/${esc(pd.dopo)}" alt="Dopo: ${esc(clean(pd.alt))}" width="1800" height="1200" loading="lazy"><img class="pd-prima" src="/assets/lavori/${esc(pd.prima)}" alt="Prima: ${esc(clean(pd.alt))}" width="1800" height="1200" loading="lazy"><span class="pd-l pd-l1">Prima</span><span class="pd-l pd-l2">Dopo</span><span class="pd-maniglia" aria-hidden="true"></span></div>
    <label class="pd-cursore"><span class="hp">Sposta per confrontare prima e dopo</span><input type="range" min="0" max="100" value="50"></label>
  </figure>`;
function primaDopoHome() {
  const l = LAVORI.find((x) => x.primaDopo && x.primaDopo.prima && x.primaDopo.dopo);
  if (!l) return "";
  return `<div class="pd-home">${primaDopo(l.primaDopo)}
    <div class="pd-testo"><h3>${v(l.titolo, "lavoro " + l.slug)}</h3><p>${v(l.comune, "lavoro " + l.slug)} (${esc(l.provincia)})${clean(l.anno) ? `, ${v(l.anno, "lavoro " + l.slug)}` : ""}. <span class="pd-t">${esc(T.lavori.primaDopoTesto)}</span></p><a href="/lavori/${l.slug}/">${esc(T.lavori.primaDopoLink)}</a></div>
  </div>`;
}

// ---------- griglia lavori ----------
const MOSTRA = 6; // lavori visibili prima di "Mostra altri"
function lavoriGriglia() {
  // filtri per gruppo di servizi (4 voci al massimo), non per singolo servizio
  const gruppiDi = (l) => [...new Set(l.servizi.map((id) => SERVIZI.find((x) => x.id === id)?.gruppo).filter(Boolean))];
  const slugG = (g) => g.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const conta = (g) => LAVORI.filter((l) => gruppiDi(l).includes(g)).length;
  const gruppi = [...new Set(SERVIZI.map((x) => x.gruppo))].filter((g) => conta(g) > 0);
  const migliaia = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const mq = (l) => (clean(l.superficieMq) ? `${migliaia(clean(l.superficieMq))} m²` : "");
  const minuscola = (t) => (t ? t[0].toLowerCase() + t.slice(1) : "");
  const card = (l, i) => `<a href="/lavori/${l.slug}/" data-rivela style="--i:${i % 3}" class="${i === 0 ? "in-evidenza" : ""}" data-gruppi="${gruppiDi(l).map(slugG).join(" ")}"${i >= MOSTRA ? " data-oltre" : ""}>
    <span class="foto"><img src="/assets/lavori/${esc(l.foto[0].file)}" alt="${esc(clean(l.foto[0].alt))}" loading="lazy" width="900" height="600"></span>
    <div><h3>${v(l.titolo, "lavoro " + l.slug)}</h3><small>${v(l.comune, "lavoro " + l.slug)} (${esc(l.provincia)})${clean(l.anno) ? `, ${v(l.anno, "lavoro " + l.slug)}` : ""}${mq(l) || l.materiali[0] ? `<br>${[mq(l), esc(minuscola(l.materiali[0] || ""))].filter(Boolean).join(", ")}` : ""}</small></div>
  </a>`;
  return `<div class="strumenti-lavori">
    <div class="filtri" role="group" aria-label="Filtra per lavorazione"><button type="button" data-filtro="tutti" aria-pressed="true">Tutti <span>${LAVORI.length}</span></button>${gruppi.length > 1 ? gruppi.map((g) => `<button type="button" data-filtro="${slugG(g)}" aria-pressed="false">${esc(g)} <span>${conta(g)}</span></button>`).join("") : ""}</div>
  </div>
  <div class="griglia-lavori" data-mostra="${MOSTRA}">${LAVORI.map(card).join("")}</div>
  <p class="altri"><button type="button" class="btn contorno" data-mostra-altri hidden>${esc(T.lavori.mostraAltri)}</button></p>`;
}

// ---------- contatti: modulo corto ----------
function contatti() {
  const endpoint = isTodo(C.form.endpoint) ? "" : C.form.endpoint;
  if (!endpoint) todos.add(`config.form.endpoint: ${C.form.endpoint} (finché manca, il modulo invia su WhatsApp)`);
  return `<section id="contatti" class="sez scuro"><div class="wrap">
  <div class="testata impilata" data-rivela><h2>${esc(T.contatti.titolo)}</h2><p>${esc(T.contatti.testo)}</p></div>
  <div class="contatti-griglia" data-rivela>
    <div>
      <form id="modulo" class="modulo" novalidate data-endpoint="${esc(endpoint)}" data-whatsapp="${esc(clean(C.whatsapp))}">
        <div class="campo"><label for="nome">${esc(T.contatti.campoNome)}</label><input id="nome" name="nome" required autocomplete="name"></div>
        <div class="campo"><label for="telefono">${esc(T.contatti.campoTelefono)}</label><input id="telefono" name="telefono" type="tel" required autocomplete="tel" inputmode="tel"></div>
        <div class="campo pieno"><label for="comune">${esc(T.contatti.campoDove)}</label><input id="comune" name="comune" required placeholder="${esc(T.contatti.campoDoveEsempio)}"></div>
        <div class="campo pieno"><label for="messaggio">${esc(T.contatti.campoMessaggio)} <span>(facoltativo)</span></label><textarea id="messaggio" name="messaggio" rows="3" placeholder="${esc(T.contatti.campoMessaggioEsempio)}"></textarea></div>
        <p class="hp" aria-hidden="true"><label>Non compilare<input name="sito_web" tabindex="-1" autocomplete="off"></label></p>
        <label class="consenso pieno"><input type="checkbox" name="privacy" value="si" required><span>Acconsento a essere ricontattato, come descritto nell'<a href="/privacy/">informativa privacy</a>.</span></label>
        <div class="invio pieno"><button class="btn" type="submit">${esc(T.contatti.invia)}</button></div>
      </form>
      <div class="esito-invio" hidden tabindex="-1" aria-live="polite"></div>
    </div>
    <aside class="recapiti">
      <h3>${esc(T.contatti.chiamare)}</h3>
      <a class="tel" href="tel:${esc(tel)}">${v(C.telefono, "config.telefono")}</a>
      <ul>
        <li><a href="https://wa.me/${esc(clean(C.whatsapp))}?text=${encodeURIComponent(MSG_WA)}">${esc(T.contatti.whatsapp)}</a></li>
        <li><a href="mailto:${esc(clean(C.email))}">${v(C.email, "config.email")}</a></li>
        <li><span>${esc(C.sede.frazione)}, ${esc(C.sede.cap)} ${esc(C.sede.comune)} (${esc(C.sede.provincia)})</span></li>
      </ul>
      <div class="qr-contatto">
        <button type="button" class="qr" data-qr-apri aria-label="Ingrandisci il QR code del contatto">${QR_CONTATTO()}</button>
        <div>
          <b>${esc(T.contatti.qrTitolo)}</b>
          <p>${esc(T.contatti.qrTesto)}<span class="solo-telefono">, oppure</span></p>
          <a class="solo-telefono" href="/marcello-carrara.vcf" download="Marcello Carrara.vcf">${esc(T.contatti.qrLink)}</a>
        </div>
      </div>
      <dialog class="qr-grande" aria-label="QR code del contatto">
        <div class="qr-grande-box">
          ${QR_CONTATTO()}
          <p><b>Marcello Carrara</b>${C.marchio ? ` · ${esc(C.marchio)}` : ""}<br>${esc(T.contatti.qrGrandeTesto)}</p>
          <button type="button" class="btn" data-qr-chiudi>Chiudi</button>
        </div>
      </dialog>
    </aside>
  </div>
</div></section>`;
}

// ---------- privacy ----------
function privacy() {
  todos.add("pagina privacy: testo da completare e far verificare");
  return `${head({ title: "Informativa privacy | Marcello Carrara", desc: "Informativa sul trattamento dei dati personali raccolti dal sito.", canonical: url("/privacy/"), noindex: true })}
<main id="main" class="wrap job chiaro" data-tema="chiaro" style="max-width:820px">
  <h1 style="margin-top:48px">Informativa privacy</h1>
  <p class="testo"><mark class="todo">BOZZA DA COMPLETARE E FAR VERIFICARE.</mark> Titolare del trattamento: ${esc(C.nomeAttivita)}, ${esc(C.sede.frazione)}, ${esc(C.sede.cap)} ${esc(C.sede.comune)} (${esc(C.sede.provincia)}), P.IVA ${v(C.partitaIva, "config.partitaIva")}, email ${v(C.email, "config.email")}.</p>
  <p class="testo">Dati raccolti con il modulo di contatto: nome, telefono, comune, messaggio facoltativo e foto caricate. Sono usati solo per rispondere alla richiesta, fissare il sopralluogo e preparare il preventivo.</p>
  <p class="testo">Il sito non usa cookie di profilazione né strumenti di statistica. I caratteri tipografici sono ospitati sul sito stesso.</p>
  <p class="testo"><mark class="todo">Da completare: base giuridica, tempi di conservazione, fornitore che riceve i dati del modulo, diritti dell'interessato.</mark></p>
</main>
${foot()}`;
}

// ---------- one page ----------
function home() {
  const title = T.seo.titolo;
  const desc = T.seo.descrizione;
  const A = T.apertura, S = T.servizi;
  const fotoApertura = isTodo(A.foto) ? A.fotoProvvisoria : A.foto;
  // ogni foto esiste in due misure: "nome.jpg" (1800 px) e "nome-900.jpg"
  const p900 = (f) => f.replace(/\.jpg$/, "-900.jpg");
  const graph = [
    { "@type": "WebSite", "@id": url("/#sito"), url: url("/"), name: C.nomeAttivita, inLanguage: "it-IT", publisher: { "@id": ORG_ID } },
    orgLD,
    {
      "@type": "FAQPage", "@id": url("/#faq"),
      mainEntity: FAQ.filter((f) => !isTodo(f.r)).map((f) => ({ "@type": "Question", name: f.d, acceptedAnswer: { "@type": "Answer", text: f.r } })),
    },
    {
      "@type": "ItemList", "@id": url("/#lavori"), name: "Lavori realizzati",
      itemListElement: LAVORI.map((l, i) => ({ "@type": "ListItem", position: i + 1, url: url(`/lavori/${l.slug}/`), name: clean(l.titolo) })),
    },
  ];
  const anyTodo = hasTodo(C) || hasTodo(FAQ) || hasTodo(T) || JSON.stringify(CHI).includes("TODO-");
  if (isTodo(A.foto)) todos.add(`testi.apertura.foto: foto d'apertura reale (ora è quella illustrativa)`);

  return `${head({ title, desc, canonical: url("/"), noindex: anyTodo, extra: ld(graph), lcp: `/assets/${fotoApertura}` })}
<main id="main">
<section class="hero"><div class="hero-bg" style="background-image:url('/assets/${esc(fotoApertura)}')" aria-hidden="true"></div><div class="wrap">
  <h1><span class="h1-parola">${esc(A.titoloEvidenza)}</span> ${esc(A.titoloResto)}</h1>
  <p class="lead">${esc(A.testo)}</p>
  <div class="cta"><a class="btn" href="#contatti">${esc(A.pulsantePrincipale)}</a><a class="btn contorno" href="#lavori">${esc(A.pulsanteSecondario)}</a></div>
  <ul class="fatti">${A.punti.filter((p) => String(p.testo || "").trim()).map((p) => `<li>${p.evidenza ? `<b>${esc(p.testo)}</b>` : esc(p.testo)}</li>`).join("")}</ul>
</div></section>

<section id="servizi" class="sez chiaro"><div class="wrap">
  <div class="testata" data-rivela><h2>${esc(S.titolo)}</h2><p>${esc(S.testo)}</p></div>
  <div class="ambiti">
${S.ambiti.map((a, i) => `    <article class="ambito" data-rivela style="--i:${i}"><span class="foto"><img data-parallasse src="/assets/${esc(p900(a.foto))}" srcset="/assets/${esc(p900(a.foto))} 900w, /assets/${esc(a.foto)} 1800w" sizes="(max-width:900px) 100vw, 33vw" alt="${esc(a.alt)}" width="900" height="600" loading="lazy"></span><h3>${esc(a.titolo)}</h3><p>${esc(a.testo)}</p></article>`).join("\n")}
  </div>
  <p class="nota-img">${esc(S.notaImmagini)}</p>

  <div class="strati-blocco" data-rivela>
    <div><h3>${esc(S.stratiTitolo)}</h3><p>${esc(S.stratiTesto)}</p></div>
    ${sezioneTetto()}
  </div>

  <ul class="elenco-servizi">${SERVIZI.map((s, i) => `<li id="${s.id}" data-rivela style="--i:${i % 2}"><h4>${esc(s.nome)}</h4><p>${esc(s.breve)}</p></li>`).join("")}</ul>
</div></section>

<section id="lavori" class="sez scuro"><div class="wrap">
  <div class="testata" data-rivela><h2>${esc(T.lavori.titolo)}</h2></div>
  ${primaDopoHome()}
  ${lavoriGriglia()}
  <p class="nessuno" hidden>${esc(T.lavori.nessuno)}</p>
</div></section>

<section id="chi" class="sez chiaro"><div class="wrap chi">
  <figure class="chi-foto" data-rivela>${isTodo(CHI.foto) ? `<img src="/assets/ritratto-placeholder.svg" alt="" width="800" height="1000" loading="lazy">` : `<img src="/assets/${esc(CHI.foto)}" srcset="/assets/${esc(CHI.foto.replace(".jpg", "-700.jpg"))} 700w, /assets/${esc(CHI.foto)} 1200w" sizes="(max-width:860px) 100vw, 40vw" alt="${esc(CHI.fotoAlt || "Marcello Carrara")}" width="1200" height="1600" loading="lazy">`}</figure>
  <div data-rivela style="--i:1">
    <h2>${esc(CHI.titolo)}</h2>
    ${CHI.paragrafi.map((p) => `<p>${vt(p, "chi")}</p>`).join("")}
    <dl class="chi-fatti">${CHI.fatti.filter((f) => String(clean(f.valore) ?? "").trim()).map((f) => `<div><dt>${v(f.valore, "chi.fatti")}</dt><dd>${esc(f.etichetta)}</dd></div>`).join("")}</dl>
  </div>
</div></section>

<section id="zone" class="sez chiaro" style="padding-top:0"><div class="wrap">
  <div class="due-col" data-rivela>
    <div><h2>${esc(T.zone.titolo)}</h2></div>
    <div>
      <p class="zone-testo"><span class="z-it">${C.zone.italia.map(esc).join(", ")}</span>. <span class="z-ch-t">${esc(T.zone.inSvizzera)}</span> <span class="z-ch">${C.zone.svizzera.map(esc).join(" e ")}</span>.</p>
      <p class="province"><span class="z-base">${esc(T.zone.base)}</span> <span class="z-prov-t">${esc(T.zone.province)}</span> <span class="z-prov">${C.province.map(esc).join(", ")}</span>.</p>
    </div>
  </div>
  <div class="due-col sotto" id="faq" data-rivela>
    <div><h2>${esc(T.faq.titolo)}</h2></div>
    <div class="faq">${FAQ.map((f) => `<details><summary>${esc(f.d)}</summary><p>${v(f.r, "faq")}</p></details>`).join("")}</div>
  </div>
</div></section>

${contatti()}
</main>
${foot()}`;
}

// ---------- file per motori di ricerca e AI ----------
const robots = () => `# Motori di ricerca e assistenti AI sono benvenuti
User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/

User-agent: GPTBot
Allow: /
Disallow: /admin/
Disallow: /api/
User-agent: OAI-SearchBot
Allow: /
Disallow: /admin/
Disallow: /api/
User-agent: ChatGPT-User
Allow: /
Disallow: /admin/
Disallow: /api/
User-agent: ClaudeBot
Allow: /
Disallow: /admin/
Disallow: /api/
User-agent: Claude-SearchBot
Allow: /
Disallow: /admin/
Disallow: /api/
User-agent: PerplexityBot
Allow: /
Disallow: /admin/
Disallow: /api/
User-agent: Google-Extended
Allow: /
Disallow: /admin/
Disallow: /api/

Sitemap: ${url("/sitemap.xml")}
`;

const sitemap = (pages) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${esc(url(p))}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>`).join("\n")}
</urlset>
`;

const llms = (lavori) => `# ${C.nomeAttivita}

> ${C.nome}${C.marchio ? ` (impresa ${C.marchio})` : ""} è un'impresa specializzata in impermeabilizzazione e rifacimento di coperture industriali (capannoni, stabilimenti, centri commerciali e logistici); segue anche tetti e terrazzi di privati. Sopralluogo gratuito. Base operativa a ${C.sede.frazione}, ${C.sede.comune} (${C.sede.provincia}, Lombardia). Lavora in tutto il Nord Italia (${C.zone.italia.join(", ")}) e in Svizzera (${C.zone.svizzera.join(", ")}).

## Chi è
${soloCerto(CHI.paragrafi.join(" "))}

## Contatti
- Telefono: ${clean(C.telefono)}
${isTodo(C.email) ? "" : `- Email: ${clean(C.email)}\n`}- Sito: ${url("/")}

## Servizi
${SERVIZI.map((s) => `- ${s.nome}: ${s.testo}`).join("\n")}

## Lavori realizzati
${lavori.map((l) => `- [${clean(l.titolo)} a ${clean(l.comune)} (${l.provincia}), ${clean(l.anno)}](${url(`/lavori/${l.slug}/`)})`).join("\n") || "- (in aggiornamento)"}

## Domande frequenti
${FAQ.filter((f) => !isTodo(f.r)).map((f) => `- ${f.d} ${f.r}`).join("\n")}
`;

// ---------- build ----------
try { fs.rmSync(DIST, { recursive: true, force: true }); } catch { /* senza permesso di cancellare: sovrascrive */ }
fs.mkdirSync(DIST, { recursive: true });
const homeIndicizzabileDa = (html) => !html.includes('content="noindex');
const copyDir = (src, dst) => {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const a = path.join(src, e.name), b = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(a, b); else if (e.isFile() && !e.name.startsWith(".")) fs.writeFileSync(b, fs.readFileSync(a));
  }
};
copyDir(path.join(ROOT, "assets"), path.join(DIST, "assets"));
copyDir(path.join(ROOT, "admin"), path.join(DIST, "admin")); // pannello di Marcello (le sue API sono in worker/index.js)
// il pannello usa lo stesso logo animato del sito: disegno e animazioni si prendono da qui, una sola fonte
{
  const css = fs.readFileSync(path.join(ROOT, "assets/style.css"), "utf8");
  const inizio = css.indexOf(".lg-copertura,.lg-lettere{");
  let fine = inizio;
  for (const m of css.slice(inizio).matchAll(/@keyframes lg-[a-z]+\{/g)) {
    let k = inizio + m.index + m[0].length, d = 1;
    while (d) { if (css[k] === "{") d++; else if (css[k] === "}") d--; k++; }
    fine = Math.max(fine, k);
  }
  const fPannelloCss = path.join(DIST, "admin", "pannello.css"), fPannelloJs = path.join(DIST, "admin", "pannello.js");
  fs.writeFileSync(fPannelloCss, fs.readFileSync(fPannelloCss, "utf8").replace("/*__LOGO_CSS__*/", css.slice(inizio, fine)));
  fs.writeFileSync(fPannelloJs, fs.readFileSync(fPannelloJs, "utf8").replace('"__LOGO_SVG__"', JSON.stringify(LOGO_HEADER)));
}

// brochure PDF e presentazione PowerPoint con i contenuti appena pubblicati (pannello → Materiali)
// se qualcosa va storto la brochure manca, ma il sito si pubblica lo stesso
try {
  const { creaBrochure } = await import("./tools/brochure.mjs");
  const br = await creaBrochure({ ROOT, DIST, C, T, CHI, SERVIZI, LAVORI, vcard, qrcode });
  console.log("Brochure:", br.file.map((f) => `${f.file} ${Math.round(f.byte / 1024)} KB`).join(", "));
} catch (e) { console.warn("Brochure non creata:", e.message); }

fs.writeFileSync(path.join(DIST, "index.html"), home());
fs.mkdirSync(path.join(DIST, "privacy"), { recursive: true });
fs.writeFileSync(path.join(DIST, "privacy", "index.html"), privacy());
for (const l of LAVORI) {
  const dir = path.join(DIST, "lavori", l.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), paginaLavoro(l));
}
const lavoriPubblicabili = LAVORI.filter((l) => !isEsempio(l) && !hasTodo(l));
fs.writeFileSync(path.join(DIST, "robots.txt"), robots());
// intestazioni HTTP per Cloudflare Pages (file _headers): finché il sito è un'anteprima con dati di
// esempio nessuna pagina va indicizzata; le risorse in assets/ hanno la versione nell'indirizzo e
// possono restare in cache un anno
const ANTEPRIMA = !homeIndicizzabileDa(fs.readFileSync(path.join(DIST, "index.html"), "utf8"));
fs.writeFileSync(path.join(DIST, "_headers"), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin${ANTEPRIMA ? "\n  X-Robots-Tag: noindex, nofollow" : ""}

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/admin/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-cache

/brochure/*
  X-Robots-Tag: noindex
  Cache-Control: no-cache
`);
fs.writeFileSync(path.join(DIST, "marcello-carrara.vcf"), vcard());
// installazione sulla schermata Home (iPhone e Android): si apre a schermo intero, come un'app
fs.writeFileSync(path.join(DIST, "manifest.webmanifest"), JSON.stringify({
  name: C.nomeAttivita,
  short_name: C.nomeApp || "MC Coperture",
  description: C.slogan,
  lang: "it",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#4b4b44",
  theme_color: "#4b4b44",
  icons: [
    { src: "/assets/icona-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/assets/icona-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/assets/icona-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
}, null, 2));
// la sitemap elenca solo pagine indicizzabili: finché la home è in noindex (segnaposto) resta fuori anche lei
const homeIndicizzabile = !fs.readFileSync(path.join(DIST, "index.html"), "utf8").includes('content="noindex');
fs.writeFileSync(path.join(DIST, "sitemap.xml"), sitemap([...(homeIndicizzabile ? ["/"] : []), ...lavoriPubblicabili.map((l) => `/lavori/${l.slug}/`)]));
fs.writeFileSync(path.join(DIST, "llms.txt"), llms(lavoriPubblicabili));

console.log(`Build ok: dist/ (1 home + ${LAVORI.length} pagine lavori, ${lavoriPubblicabili.length + (homeIndicizzabile ? 1 : 0)} pagine in sitemap)`);
if (titoliLunghi.size) console.log(`\n⚠  Titoli oltre 60 caratteri (Google li taglia):\n${[...titoliLunghi].map((t) => `  - ${t} (${t.length})`).join("\n")}`);
if (todos.size) {
  console.log(`\n⚠  ${todos.size} segnaposto da sostituire (le pagine che li contengono sono in noindex):`);
  for (const t of todos) console.log("  - " + t);
}
