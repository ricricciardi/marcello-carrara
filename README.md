# Sito Marcello Carrara – prototipo

One page statica + una pagina per ogni lavoro, generate da file JSON. Nessuna dipendenza.

```bash
npm run build    # genera dist/
npm run serve    # build + http://localhost:8080
npm run demo     # come serve, ma con 14 lavori di prova (content/lavori-demo.json)
```

## Dove si modifica
| File | Contenuto |
|---|---|
| `site.config.json` | nome, telefono, email, P.IVA, dominio, sede, zone servite |
| `content/servizi.json` | servizi (diventano card, schema.org e llms.txt) |
| `content/lavori.json` | lavori: ognuno genera `/lavori/<slug>/` |
| `content/faq.json` | domande frequenti (anche come FAQPage schema) |
| `content/testi.json` | tutti gli altri testi del sito (apertura, titoli e testi delle sezioni, etichette del modulo, menu, barra mobile, messaggio WhatsApp, titolo e descrizione per Google) e le immagini fisse (foto d'apertura, foto dei tre ambiti) |
| `content/chi.json` | sezione "Il mio lavoro" (chi è Marcello): paragrafi, numeri chiave, foto (testo di esempio da validare) |
| `assets/lavori/` | foto dei lavori |

## Cosa genera per SEO / GEO
- Dati strutturati schema.org: `RoofingContractor` (P.IVA, sede, zone servite, catalogo servizi), `FAQPage`, `ItemList` dei lavori, `BreadcrumbList` e `Service` geolocalizzato su ogni pagina lavoro.
- `robots.txt` che autorizza esplicitamente i crawler AI (GPTBot, ClaudeBot, PerplexityBot, Google-Extended…).
- `llms.txt`: riassunto testuale per gli assistenti AI.
- `sitemap.xml`: contiene solo le pagine senza segnaposto.

## Protezione dai segnaposto
Ogni valore che inizia con `TODO-` viene segnalato dalla build (`npm run build` ne stampa l'elenco). A video non è evidenziato.
Finché ne resta anche uno, la pagina è `noindex` e resta fuori dalla sitemap. I lavori con slug
`esempio-…` non vengono mai indicizzati.

## Assunzioni prese nel prototipo
- Svizzera = **Canton Ticino e Grigioni**, sito solo in italiano.
- Contatti senza modulo: telefono, WhatsApp, email.
- Coordinate della sede approssimative (centro di Serina).
- Risposte FAQ scritte in modo generico: da far validare a Marcello.
- Nessuna certificazione citata: quelle del sito di riferimento appartengono a un'altra azienda.

## Grafica
- Palette: grey #4b4b44 (P 169-16 C), verde #93c7a1 come unico colore d'accento, bianco #ffffff come fondo e come testo sulle sezioni scure.
- Due soli fondi che si alternano (chiaro e scuro), stessa testata in ogni sezione (titolo a sinistra, testo a destra), un bottone pieno e uno a contorno, raggio 4px.
- Header in vetro sfocato: scuro sopra le sezioni scure, chiaro sopra quelle chiare. Il logo dell'header è inserito in linea (generato in build da `assets/logo-mc.svg`): tetto e lettere prendono il colore del testo, l'accento resta verde. Animazione "Posa" all'apertura e al passaggio del mouse (il tetto cade e rimbalza fino a posarsi, poi l'accento cresce dalla gronda con un rimbalzo); mentre si naviga, ogni 9-14 secondi rimbalza solo l'accento; ferma con "riduci movimento". Le altre proposte sono in `tools/animazioni-logo.html`.
- Logo MC: lettere in Manrope 800, tetto dello stesso colore delle lettere che inizia e finisce sui bordi delle lettere, accento verde a destra (curva rovesciata, pieno verso la gronda) che finisce sul bordo della C. `assets/logo-mc.svg` (fondo chiaro), `assets/logo-mc-bianco.svg` (fondo scuro), `assets/favicon.svg`. Si rigenerano con `python3 tools/logo.py` (serve `pip install fonttools brotli`).
- Immagini illustrative 3D in `assets/esempi/`, generate con `tools/render-esempi.html`. La foto d'apertura si cambia con `apertura.foto` in `content/testi.json` (finché è un segnaposto si usa `apertura.fotoProvvisoria`).
- Carattere: Manrope variabile (licenza OFL), ospitato sul sito: titoli 800, testo 400.

## Movimento
Tutto si spegne con "riduci movimento" e senza JavaScript la pagina è completa e ferma.
- Apertura: la foto si avvicina lentamente, titolo, testo, bottoni e riga dei fatti entrano uno dopo l'altro.
- Comparsa allo scroll, una volta sola: testate delle sezioni, i tre ambiti, l'elenco servizi, le card dei lavori (a cascata), zone/domande e contatti.
- Foto degli ambiti: parallasse interna (la foto scorre più lenta della cornice). Foto di Marcello in un cerchio: scorre dall'alto verso il basso con lo scroll.
- Stratigrafia: parallasse a strati (vedi sopra).
- Card dei lavori: leggero zoom della foto al passaggio del mouse.
- Prima/dopo (home e pagine lavoro): ogni volta che entra nello schermo la linea va a sinistra, a destra e torna al centro; si ferma appena il visitatore lo tocca.
- Logo nell'header: vedi Grafica.

## Pagina
Apertura, Servizi (3 ambiti con immagine, stratigrafia, elenco servizi), Lavori (con filtro), Dove lavoro e Domande frequenti, Contatti.

## Modulo di contatto
- Un solo passaggio: nome, telefono, dove si trova il tetto, messaggio facoltativo, foto facoltative, consenso privacy.
- Le foto vengono ridotte nel browser a 1600 px prima dell'invio. Campo nascosto anti-spam.
- Invio: POST multipart a `form.endpoint` in `site.config.json`. Finché l'endpoint non c'è, il modulo apre WhatsApp con il messaggio già compilato.
- Accanto: telefono, WhatsApp, email e il riquadro "Sta entrando acqua adesso?".
- Su mobile c'è una barra fissa in basso con Chiama, WhatsApp e Sopralluogo.
- Pagina `/privacy/` in bozza, da completare.

## Sezione lavori
- Primo lavoro in evidenza (2 colonne), poi griglia da 3. Si vedono 6 lavori, gli altri con "Mostra altri N lavori": sono comunque tutti nell'HTML, quindi Google li legge.
- Filtri per gruppo di lavorazione (Sul tetto, Bordi e sicurezza, Terrazzi box e interrati, Prima e dopo il cantiere) con il numero di lavori.

## Pagine lavoro
Scheda con luogo, anno, superficie, materiali, foto e confronto prima/dopo con cursore (`primaDopo` in `content/lavori.json`).

## Pubblicazione (Cloudflare Workers, gratuito)
- Il repository GitHub `ricricciardi/marcello-carrara` è collegato a Cloudflare: ogni `git push` su `main` rigenera e pubblica il sito in circa un minuto.
- Indirizzo provvisorio: `https://marcello-carrara.ricciardi-ric.workers.dev` (in `site.config.json` → `dominio`).
- `wrangler.jsonc`: pubblica la cartella `dist/` come file statici; più avanti conterrà anche il pannello.
- Il build scrive `dist/_headers`: finché ci sono segnaposto ogni pagina risponde `X-Robots-Tag: noindex`; le risorse in `assets/` restano in cache un anno (CSS e JS hanno la versione nell'indirizzo).
- Il dominio definitivo (es. `.it` su Aruba, insieme all'email) si collega dal pannello Cloudflare del progetto, Settings › Domains.
- `vercel.json` e `.vercelignore` servivano all'anteprima su Vercel: il progetto Vercel si può eliminare.

## Icona sulla schermata Home (iPhone e Android)
- Da Safari: Condividi › Aggiungi alla schermata Home. L'icona si chiama come `site.config.json` → `nomeApp` ("MC Coperture") e il sito si apre a schermo intero, senza le barre del browser.
- File: `manifest.webmanifest` (generato dal build), `assets/apple-touch-icon.png` (180 px), `assets/icona-192.png`, `assets/icona-512.png` (logo bianco su grigio).
- Aperto come app non c'è il tasto indietro di Safari: nelle schede lavoro c'è "← Tutti i lavori".

## QR code del contatto
- Nella sezione contatti c'è un QR code che contiene la scheda contatto di Marcello (vCard): inquadrandolo con la fotocamera il telefono propone "Aggiungi ai contatti", anche senza internet. Toccandolo si apre a tutto schermo, per farlo inquadrare a un cliente.
- Lo stesso contatto è scaricabile da `/marcello-carrara.vcf`.
- QR e file si rigenerano a ogni build da `site.config.json` (telefono, email, dominio, indirizzo): quando arrivano i dati veri si aggiornano da soli.
- Libreria: `tools/qrcode-generator.cjs` (qrcode-generator 1.4.4 di Kazuhiko Arase, licenza MIT), inclusa nel progetto: nessuna dipendenza da installare.

## Pannello di Marcello (`/admin/`)
- Indirizzo: `/admin/` sul sito. Accesso con password, l'accesso resta valido 30 giorni sul dispositivo. Massimo 5 tentativi al minuto.
- Cosa si modifica: lavori (aggiungi, modifica, spegni/accendi, ordina, elimina; fino a 6 foto, prima/dopo facoltativo) e tutti i testi e le foto del sito, divisi per sezione.
- Le modifiche restano sul telefono (bozza) finché non si preme **Pubblica**: allora partono tutte insieme in un solo commit su GitHub e Cloudflare ripubblica il sito in circa un minuto. Senza rete la bozza non si perde.
- Le foto si rimpiccioliscono nel telefono prima di partire (JPEG 82%, lato lungo 1200–2000 px secondo l'uso).
- Se il sito è stato aggiornato da un'altra parte (per esempio un `git push` dal computer) mentre Marcello lavorava, il pannello non sovrascrive niente: avvisa e chiede se tenere o scartare le sue modifiche.
- Prima di pubblicare controlla che ogni lavoro visibile abbia titolo, comune, provincia, anno e almeno una foto.
- File: `admin/` (interfaccia, copiata in `dist/admin/` dal build), `worker/index.js` (API su `/api/*`), `wrangler.jsonc`.
- Segreti da impostare su Cloudflare (Settings › Variables and Secrets, tipo "Secret"): `PASSWORD_PANNELLO`, `CHIAVE_SESSIONE` (stringa casuale lunga), `GITHUB_TOKEN` (token GitHub "fine-grained" limitato al repository, permesso Contents: Read and write).
- Prova in locale: `npx wrangler dev` con un file `.dev.vars` (non va nel repository) che contiene gli stessi tre valori.

## Kit del logo (pannello → Logo)
Tre versioni (MC; MC Marcello Carrara; MC Marcello Carrara + Coperture e impermeabilizzazioni), ognuna per sfondo chiaro e per sfondo scuro, in `assets/logo/`:
SVG, PNG trasparente 1600 px, JPG con sfondo, PDF ed EPS vettoriali, PNG 6000 px per la stampa (e l'immagine profilo quadrata per MC), più uno .zip per versione e uno con tutto.
Le scritte sono convertite in tracciati (font Manrope, stesse proporzioni dell'intestazione del sito), quindi i file si stampano uguali anche dove il font non c'è.
I file sono nel repository: si rigenerano solo se cambia il logo, con `python3 tools/kit-logo.py` (servono fonttools, uharfbuzz, pillow e rsvg-convert).

## Brochure e presentazione (pannello → Materiali)
A ogni build (quindi a ogni pubblicazione) `tools/brochure.mjs` crea in `dist/brochure/` la brochure A4 in PDF (per email e per la tipografia, con 3 mm di abbondanza),
la presentazione PowerPoint 16:9 (una slide per lavoro) e lo zip del font Manrope. Prende testi, lavori accesi e foto dal sito; i dati con `TODO-` restano fuori.
Le librerie (pdf-lib, fontkit, pptxgenjs, jszip) sono copiate in `tools/vendor/`, i font statici in `tools/brochure/`: la build continua a non installare nulla.
Se la brochure non si crea, la build scrive "Brochure non creata" e il sito si pubblica comunque.
