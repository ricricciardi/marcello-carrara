# Audit SEO e GEO – sito Marcello Carrara (MC)

Data: 9 dicembre 2026, secondo giro. Misurato sul sito generato (`dist/`), 12 pagine: home, 10 schede lavoro, privacy.
Lighthouse 12 eseguito togliendo il `noindex` dei segnaposto, per misurare il sito come sarà online.
Anteprima pubblicata su `https://marcello-carrara.vercel.app` (bloccata per i motori con `X-Robots-Tag: noindex`).

## 1. Numeri

| Misura | Home mobile | Home desktop | Scheda lavoro mobile | Scheda lavoro desktop |
|---|---|---|---|---|
| Prestazioni | 96 | 100 | 100 | 100 |
| Accessibilità | 100 | 100 | 100 | 100 |
| Best practice | 100 | 100 | 100 | 100 |
| SEO | 100 | 100 | 100 | 100 |
| LCP | 2,7 s | 0,6 s | 1,8 s | 0,6 s |
| CLS | 0 | 0 | 0 | 0 |
| TBT | 10 ms | 0 ms | 0 ms | 0 ms |
| Peso | 382 KB | 627 KB | 349 KB | 349 KB |

Misurato in locale, con un server **senza compressione e senza cache**: su Vercel CSS, JS e HTML arrivano compressi
(circa 60 KB in meno) e le risorse hanno la cache di un anno, quindi i valori online sono pari o migliori.
L'LCP mobile della home (2,7 s) è il testo dell'header, che aspetta il carattere Manrope; non pesa sul punteggio,
ma è il primo punto da guardare se in Search Console i Core Web Vitals mobile risultassero lenti.

Controlli automatici su tutte le pagine: 1 solo H1 per pagina, nessun salto di livello nei titoli, tutte le immagini
con testo alternativo e misure dichiarate, canonical su ogni pagina, `lang="it"`, dati strutturati JSON validi.

## 2. Bloccanti prima della messa online

Finché questi punti restano aperti il sito è volutamente in `noindex` e la sitemap è vuota.

| # | Cosa | Effetto |
|---|---|---|
| B1 | Dominio definitivo (`site.config.json` → `dominio`) e `X-Robots-Tag` tolto da `vercel.json` | Ora canonical, sitemap e dati strutturati puntano all'anteprima su vercel.app |
| B2 | Ragione sociale esatta (MC …), email, P.IVA, indirizzo con via e civico, anni di esperienza | Nome e indirizzo devono essere identici su sito, scheda Google e directory: è il segnale su cui Google e i motori AI incrociano l'impresa |
| B3 | Lavori reali al posto dei 10 di esempio | Le schede di esempio non verranno mai indicizzate; senza lavori reali il sito ha una sola pagina utile |
| B4 | Foto d'apertura reale | Ora è un'immagine illustrativa |
| B5 | Privacy completa e collegamento del modulo | Obbligatori per raccogliere contatti |

## 3. Sistemato in questo audit

- **Sitemap coerente**: la home entrava nella sitemap anche quando era in `noindex` (segnali contraddittori a Google). Ora la sitemap elenca solo pagine indicizzabili.
- **`llms.txt` e dati strutturati senza dati finti**: le frasi con un segnaposto (es. "da 15 anni", "nel 2024") venivano pubblicate come fatti, togliendo solo la marcatura. Ora quelle frasi vengono saltate; email e P.IVA compaiono nei dati strutturati solo quando sono vere.
- **Marchio MC**: in `llms.txt` ("Marcello Carrara (impresa MC)") e nei dati strutturati come nome alternativo.
- **Descrizione dell'impresa nei dati strutturati** allineata al posizionamento: "Impermeabilizzazione e rifacimento di coperture industriali e capannoni in Nord Italia e Svizzera".
- **Indirizzo nei dati strutturati**: località Serina e campo per la via, da compilare.
- **Descrizioni delle schede lavoro**: tagliate a 155 caratteri a fine parola; sigle dei materiali maiuscole (PVC, TPO, PIR); superfici con il punto delle migliaia (7.200 m²).
- **Titoli oltre 60 caratteri**: il build li segnala quando la pagina è indicizzabile.
- **Immagine d'apertura** caricata in anticipo (`preload` con priorità alta) per l'LCP desktop.

## 4. Da decidere

- **Titolo della sezione "Il mio lavoro"**: non contiene più il nome. Il nome resta in titolo della pagina, logo, dati strutturati e testo, quindi l'effetto è piccolo; un titolo come "Marcello Carrara, il mio lavoro" lo recupera senza cambiare il menu.

## 5. SEO – cosa funziona

- Pagina veloce e leggera, senza librerie esterne, caratteri ospitati sul sito.
- Parola chiave principale nel titolo, nell'H1 e nella descrizione: *impermeabilizzazione capannoni / coperture industriali*.
- Dati strutturati: `RoofingContractor` con nome e marchio MC, fondatore, coordinate, zone servite (8 regioni + 2 cantoni), catalogo servizi, sopralluogo gratuito a prezzo zero; `FAQPage` con 6 domande; `ItemList` dei lavori; ogni scheda lavoro con `Service` geolocalizzato e `BreadcrumbList`.
- Ogni lavoro ha una pagina propria con comune, provincia, materiali e superficie: è il modo corretto di coprire il Nord Italia senza pagine città finte.
- Tutto il contenuto è nell'HTML (anche i lavori dietro "Mostra altri" e le risposte delle FAQ chiuse).

## 6. SEO – da fare, in ordine di impatto

1. **Google Business Profile.** Per le ricerche locali ("impermeabilizzazione capannoni Bergamo") Google mostra prima la mappa con 3 imprese; senza scheda non si entra. La verifica dell'indirizzo richiede giorni: va aperta subito, con lo stesso nome (MC …) e lo stesso indirizzo del sito.
2. **Recensioni** sulla scheda Google dopo ogni cantiere.
3. **Pagine per servizio** (impermeabilizzazione capannoni, coperture per fotovoltaico, ricerca perdite, linee vita), ognuna con lavori collegati e FAQ proprie.
4. **Lavori con descrizioni vere**: 4-6 frasi per scheda (stato iniziale, problema, soluzione, materiali, tempi).
5. **Citazioni esterne coerenti**: stesso nome, indirizzo e telefono su Pagine Gialle, Houzz, Habitissimo, associazioni di categoria, elenchi applicatori dei produttori.
6. **Svizzera**: per i Grigioni di lingua tedesca servirebbe almeno una pagina in tedesco.
7. **Search Console e Bing Webmaster Tools** al lancio: invio della sitemap e controllo dell'indicizzazione.
8. **Immagini in WebP/AVIF** quando arrivano le foto reali: Lighthouse stima 120-230 KB risparmiati sulla home.

## 7. GEO (ChatGPT, Perplexity, Gemini, Claude, AI Overviews)

Cosa c'è:
- `robots.txt` che autorizza GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot, PerplexityBot, Google-Extended.
- `llms.txt` con impresa e marchio, chi è, zone, contatti, servizi, FAQ; solo affermazioni confermate.
- Sezione "Il mio lavoro" in prima persona con formazione, metodo ("seguo personalmente ogni cantiere") e materiali.
- Testo fattuale e citabile, FAQ in linguaggio naturale, immagini dichiarate come illustrative.

Cosa manca (i motori AI citano chi è confermato da più fonti):
1. **Dati verificabili**: anni di attività, numero di cantieri, metri quadri, patentini e attestati, assicurazione, garanzia. Oggi sono segnaposto e restano fuori da `llms.txt` finché non sono confermati.
2. **Fonti esterne**: scheda Google, recensioni, directory. Il campo `sameAs` dei dati strutturati si attiva appena si inseriscono i profili in `site.config.json` → `social`.
3. **Domande reali dei clienti** con le risposte di Marcello (costi indicativi, durata dei materiali, lavori con l'azienda in attività).
4. **Validazione dei testi tecnici** (FAQ, consigli in caso di infiltrazione) da parte di Marcello.

## 8. Prossimi passi

1. Raccogliere i dati bloccanti (B1–B5) e aprire la scheda Google Business Profile.
2. Inserire 5-10 lavori reali con foto e descrizione; togliere i 10 di esempio.
3. Pubblicare sul dominio definitivo: il `noindex` sparisce da solo quando non restano segnaposto; togliere l'`X-Robots-Tag` da `vercel.json`; inviare la sitemap a Search Console.
4. Dopo 4-6 settimane: misurare in Search Console su quali ricerche compare il sito e decidere quali pagine per servizio creare per prime.
