// Pannello di Marcello: modifica testi, foto e lavori del sito dal telefono.
// Le modifiche restano sul telefono (bozza) finché non si preme "Pubblica": allora partono tutte
// insieme verso /api/pubblica, che le salva su GitHub; Cloudflare ripubblica il sito in circa un minuto.
// Senza rete la bozza non si perde: resta salvata sul telefono e si può riprovare.
(function () {
  "use strict";

  // ---------------------------------------------------------------- utilità
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var app = $("#app");
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function copia(o) { return JSON.parse(JSON.stringify(o)); }
  function isTodo(v) { return typeof v === "string" && v.indexOf("TODO-") === 0; }
  function senzaTodo(v) { return isTodo(v) ? v.slice(5) : (v == null ? "" : v); }
  function slugify(t) {
    return String(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")
      .replace(/^(.{0,70})-.*$/, function (m, a) { return m.length > 70 ? a : m; }); // al massimo ~70 caratteri, senza tagliare una parola
  }
  // percorso "a.b.0.c" dentro un oggetto
  function leggi(o, p) { return p.split(".").reduce(function (x, k) { return x == null ? undefined : x[k]; }, o); }
  function scrivi(o, p, v) {
    var k = p.split("."), last = k.pop();
    var x = k.reduce(function (x, kk) { return x[kk]; }, o);
    x[last] = v;
  }

  // ---------------------------------------------------------------- finestre di conferma e di avviso
  // al posto di confirm() e alert() del browser: stessa grafica del pannello, testi chiari, pulsanti grandi
  function finestra(o) {
    return new Promise(function (ok) {
      var d = document.createElement("dialog");
      d.className = "finestra" + (o.largo ? " larga" : "");
      d.innerHTML = '<form method="dialog">' +
        (o.titolo ? '<h2>' + esc(o.titolo) + '</h2>' : "") +
        (o.testo ? '<p>' + o.testo + '</p>' : "") +
        '<div class="finestra-azioni' + (o.terzo ? " con-terzo" : "") + '">' +
        (o.annulla === false ? "" : '<button value="no" class="btn secondario">' + esc(o.annulla || "Annulla") + '</button>') +
        '<button value="si" class="btn' + (o.pericolo ? " pericolo-pieno" : "") + '">' + esc(o.conferma || "OK") + '</button>' +
        (o.terzo ? '<button value="terzo" class="btn secondario pericolo-testo">' + esc(o.terzo) + '</button>' : "") +
        '</div></form>';
      document.body.appendChild(d);
      // con un terzo pulsante la risposta è "si", "no" o "terzo"; altrimenti vero/falso
      d.addEventListener("close", function () { var v = d.returnValue; d.remove(); ok(o.terzo ? (v === "si" || v === "terzo" ? v : "no") : v === "si"); });
      d.addEventListener("click", function (e) { if (e.target === d) d.close("no"); }); // tocco fuori = annulla
      d.showModal();
      var principale = d.querySelector('button[value="' + (o.pericolo ? "no" : "si") + '"]') || d.querySelector("button");
      principale.focus();
    });
  }
  function conferma(o) { return finestra(o); }
  function avviso(testo, titolo) { return finestra({ titolo: titolo || "Attenzione", testo: esc(testo), conferma: "Ho capito", annulla: false }); }

  // ---------------------------------------------------------------- anteprima: formato computer o telefono
  // sul computer l'anteprima si può stringere alla larghezza di un telefono (390 px) per vedere il sito mobile;
  // la scelta resta per tutte le schermate finché non la si cambia
  var anteprimaTelefono = false, telefonoAutomatico = false;
  // due icone, computer e telefono: quella accesa è il formato attuale
  function disegnaFormato() {
    var g = $("#anteprima-formato"), a = $("#anteprima"); if (!g || !a) return;
    a.classList.toggle("telefono", anteprimaTelefono);
    $$("[data-formato]", g).forEach(function (b) {
      var attivo = (b.dataset.formato === "telefono") === anteprimaTelefono;
      b.classList.toggle("attivo", attivo); b.setAttribute("aria-pressed", attivo ? "true" : "false");
    });
  }
  function formatoAnteprima(telefono, automatico) {
    var g = $("#anteprima-formato"); if (!g || !g.offsetParent) return; // sul telefono le icone non ci sono
    if (telefono === anteprimaTelefono) return;
    anteprimaTelefono = telefono; telefonoAutomatico = !!automatico && telefono;
    disegnaFormato();
  }
  function collegaFormatoAnteprima() {
    var g = $("#anteprima-formato"); if (!g) return;
    disegnaFormato();
    $$("[data-formato]", g).forEach(function (b) {
      b.onclick = function () {
        anteprimaTelefono = b.dataset.formato === "telefono"; telefonoAutomatico = false; disegnaFormato();
        // dopo il cambio di larghezza il punto evidenziato va riportato in vista
        setTimeout(function () { if (ultimoEvidenziato) mostraElemento(ultimoEvidenziato); }, 350);
      };
    });
  }

  // ---------------------------------------------------------------- logo animato (lo stesso del sito)
  var LOGO = "__LOGO_SVG__"; // sostituito dal build con il disegno del logo del sito
  if (LOGO.indexOf("<svg") !== 0) LOGO = '<img class="logo-anim" src="/assets/logo-mc-bianco.svg" alt="">'; // pannello aperto senza build
  var logoGiaAnimato = false;
  function animaLogo(el, classe) {
    if (!el || !el.classList || el.dataset.occupato) return; // una animazione alla volta per ogni logo
    el.dataset.occupato = "1";
    el.classList.remove("anima", "pulsa"); void el.getBoundingClientRect(); el.classList.add(classe);
    setTimeout(function () { delete el.dataset.occupato; el.classList.remove("anima", "pulsa"); }, 2100);
  }
  // caricamento: il logo di Marcello che rimbalza (il tetto resta al suo posto) finché la schermata non cambia
  function htmlCaricamento(testo) { return '<div class="caricamento con-logo" role="status">' + LOGO + '<p>' + esc(testo) + '</p></div>'; }
  function avviaCaricamento() {
    var el = $(".caricamento.con-logo .logo-anim"); if (!el) return;
    var giro = function () { if (!document.body.contains(el)) return clearInterval(t); animaLogo(el, "pulsa"); };
    var t = setInterval(giro, 2200); giro();
  }
  function collegaLogo() {
    var el = $(".logo-anim", app); if (!el) return;
    if (!logoGiaAnimato) { logoGiaAnimato = true; animaLogo(el, "anima"); }
    el.addEventListener("mouseenter", function () { animaLogo(el, "anima"); });
    el.addEventListener("click", function () { animaLogo(el, "anima"); });
  }
  // ogni tanto, come sul sito, il logo fa il suo sobbalzo elastico
  (function ripeti() {
    setTimeout(function () { if (!document.hidden) animaLogo($(".logo-anim", app), "pulsa"); ripeti(); }, 9000 + Math.random() * 5000);
  })();

  // ---------------------------------------------------------------- stato
  var F = { lavori: "content/lavori.json", testi: "content/testi.json", chi: "content/chi.json", faq: "content/faq.json", servizi: "content/servizi.json", config: "site.config.json" };
  var S = { base: null, orig: {}, dati: null, elimina: [], fotoNuove: {}, fotoMostra: {}, nuovi: {} };
  // fotoNuove: foto caricate e non ancora pubblicate; fotoMostra: appena pubblicate, si mostrano dal telefono finché il sito non si aggiorna
  var CHIAVE_BOZZA = "mc_bozza_v1";

  // ---------------------------------------------------------------- foto nuove: IndexedDB (non stanno in localStorage)
  var db = null;
  function apriDb() {
    return new Promise(function (ok) {
      if (!window.indexedDB) return ok(null);
      var r = indexedDB.open("mc_pannello", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("foto"); };
      r.onsuccess = function () { db = r.result; ok(db); };
      r.onerror = function () { ok(null); };
    });
  }
  function fotoMetti(percorso, dati) {
    S.fotoNuove[percorso] = dati;
    if (!db) return;
    db.transaction("foto", "readwrite").objectStore("foto").put(dati, percorso);
  }
  function fotoCaricaTutte() {
    return new Promise(function (ok) {
      if (!db) return ok();
      var st = db.transaction("foto").objectStore("foto"), r = st.openCursor();
      r.onsuccess = function () { var c = r.result; if (c) { S.fotoNuove[c.key] = c.value; c.continue(); } else ok(); };
      r.onerror = function () { ok(); };
    });
  }
  function fotoSvuota() { S.fotoNuove = {}; if (db) db.transaction("foto", "readwrite").objectStore("foto").clear(); }

  // ---------------------------------------------------------------- bozza sul telefono
  function salvaBozza() {
    try { localStorage.setItem(CHIAVE_BOZZA, JSON.stringify({ base: S.base, dati: S.dati, elimina: S.elimina, nuovi: S.nuovi })); } catch (e) { /* spazio pieno: resta in memoria */ }
    disegnaBarraPubblica();
  }
  function leggiBozza() { try { return JSON.parse(localStorage.getItem(CHIAVE_BOZZA) || "null"); } catch (e) { return null; } }
  function cancellaBozza() { try { localStorage.removeItem(CHIAVE_BOZZA); } catch (e) {} fotoSvuota(); }

  function fileCambiati() {
    var out = {};
    Object.keys(F).forEach(function (k) {
      var f = F[k];
      var nuovo = JSON.stringify(S.dati[f], null, 2) + "\n";
      if (JSON.stringify(S.dati[f]) !== JSON.stringify(JSON.parse(S.orig[f]))) out[f] = nuovo;
    });
    return out;
  }
  // le foto nuove che servono ancora (una foto caricata e poi tolta non si pubblica)
  function fotoUsate() {
    var testo = JSON.stringify(S.dati);
    return Object.keys(S.fotoNuove).filter(function (p) {
      var rel = p.replace(/^assets\/lavori\//, "").replace(/^assets\//, "");
      var principale = rel.replace(/-(900|700)\.jpg$/, ".jpg");
      return testo.indexOf('"' + rel + '"') >= 0 || testo.indexOf('"' + principale + '"') >= 0;
    });
  }
  function numeroModifiche() { return Object.keys(fileCambiati()).length + fotoUsate().length + S.elimina.length; }

  // ---------------------------------------------------------------- server
  function chiama(metodo, percorso, corpo) {
    return fetch(percorso, {
      method: metodo, credentials: "same-origin",
      headers: corpo ? { "Content-Type": "application/json", "X-Pannello": "1" } : {},
      body: corpo ? JSON.stringify(corpo) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { d._stato = r.status; return d; });
    });
  }

  // ---------------------------------------------------------------- avvio
  function avvia() {
    apriDb().then(fotoCaricaTutte).then(caricaContenuti);
  }
  function caricaContenuti() {
    app.innerHTML = htmlCaricamento("Carico il pannello…"); avviaCaricamento();
    chiama("GET", "/api/contenuti").then(function (r) {
      if (r._stato === 401) return mostraAccesso();
      if (r._stato !== 200) return mostraErroreAvvio(r.errore || "Il pannello non risponde.");
      S.base = r.base;
      S.orig = r.file;
      var pulito = {};
      Object.keys(r.file).forEach(function (f) { pulito[f] = JSON.parse(r.file[f]); });
      var b = leggiBozza();
      if (b && b.dati && b.base === r.base) {
        S.dati = b.dati; S.elimina = b.elimina || []; S.nuovi = b.nuovi || {};
      } else if (b && b.dati && b.base !== r.base && bozzaHaModifiche(b, pulito)) {
        S.dati = pulito; S.elimina = []; S.nuovi = {};
        return mostraBozzaVecchia(b);
      } else {
        S.dati = pulito; S.elimina = []; S.nuovi = {};
      }
      vai();
    }).catch(function () { mostraErroreAvvio("Connessione assente. Controlla la rete e riprova."); });
  }
  function bozzaHaModifiche(b, pulito) {
    return (b.elimina && b.elimina.length) || Object.keys(pulito).some(function (f) { return JSON.stringify(b.dati[f]) !== JSON.stringify(pulito[f]); });
  }
  function mostraErroreAvvio(msg) {
    app.innerHTML = '<div class="contenuto"><div class="avviso errore"><p>' + esc(msg) + '</p><div class="azioni"><button class="btn" id="riprova">Riprova</button></div></div></div>';
    $("#riprova").onclick = caricaContenuti;
  }
  // il sito è stato aggiornato da un'altra parte dopo l'inizio delle modifiche
  function mostraBozzaVecchia(b) {
    app.innerHTML = barra("Pannello") + '<div class="contenuto"><div class="avviso errore">' +
      '<p><b>Il sito è stato aggiornato da un\'altra parte</b> dopo che avevi iniziato le tue modifiche (per esempio da Riccardo).</p>' +
      '<p>Se tieni le tue modifiche, sostituiscono quelle nuove nelle stesse parti del sito.</p>' +
      '<div class="azioni"><button class="btn" id="tieni">Tieni le mie modifiche</button><button class="btn secondario" id="scarta">Scarta le mie modifiche</button></div></div></div>';
    $("#tieni").onclick = function () { S.dati = b.dati; S.elimina = b.elimina || []; S.nuovi = b.nuovi || {}; salvaBozza(); vai(); };
    $("#scarta").onclick = function () {
      conferma({ titolo: "Scartare le tue modifiche?", testo: "Le modifiche non pubblicate su questo telefono verranno perse.", conferma: "Scarta", pericolo: true })
        .then(function (si) { if (si) { cancellaBozza(); vai(); } });
    };
  }

  // ---------------------------------------------------------------- accesso
  function mostraAccesso(msg) {
    app.innerHTML = '<div class="accesso"><form id="entra" autocomplete="on">' +
      LOGO +
      '<h1>Pannello del sito</h1>' +
      (msg ? '<div class="avviso errore"><p>' + esc(msg) + '</p></div>' : "") +
      '<input type="text" name="username" value="marcello" autocomplete="username" hidden>' +
      '<div class="campo"><label for="pw">Password</label><input id="pw" type="password" name="password" autocomplete="current-password" required></div>' +
      '<button class="btn largo" type="submit">Entra</button></form></div>';
    $("#entra").onsubmit = function (e) {
      e.preventDefault();
      var btn = $("button", e.target); btn.disabled = true; btn.textContent = "Entro…";
      chiama("POST", "/api/entra", { password: $("#pw").value }).then(function (r) {
        if (r.ok) { logoGiaAnimato = false; return caricaContenuti(); }
        mostraAccesso(r.errore || "Accesso non riuscito.");
      }).catch(function () { mostraAccesso("Connessione assente. Riprova."); });
    };
    logoGiaAnimato = false; collegaLogo();
    setTimeout(function () { var pw = $("#pw"); if (pw) pw.focus(); }, 50);
  }

  // ---------------------------------------------------------------- navigazione
  window.addEventListener("hashchange", function () { if (S.dati) vai(); });
  function vai() {
    var h = (location.hash || "#lavori").slice(1).split("/");
    if (h[0] === "lavoro" && h[1]) return schermataLavoro(decodeURIComponent(h[1]));
    if (h[0] === "testi" && h[1]) return schermataSezione(h[1]);
    if (h[0] === "testi") return schermataTesti();
    if (h[0] === "storico") return schermataStorico();
    if (h[0] === "logo") return schermataLogo();
    return schermataLavori();
  }
  function barra(titolo, indietro) {
    return '<header class="barra' + (indietro ? "" : " principale") + '">' + (indietro ? '<a class="indietro" href="' + indietro + '" aria-label="Indietro">←</a>' : "") +
      LOGO +
      '<h1>' + esc(titolo) + '</h1>' + (indietro ? "" : '<a href="#storico" class="con-icona">' + ICONA_STORICO + 'Storico</a>') + '<a href="/" target="_blank" rel="noopener" class="con-icona">' + ICONA_FRECCIA + 'Vai al sito</a>' +
      (indietro ? "" : '<button class="link con-icona" id="esci">' + ICONA_ESCI + 'Esci</button>') + '</header>';
  }
  function schede(attiva) {
    return '<nav class="schede" aria-label="Cosa vuoi modificare"><div class="schede-gruppo">' +
      '<a href="#lavori" class="' + (attiva === "lavori" ? "attiva" : "") + '"' + (attiva === "lavori" ? ' aria-current="page"' : "") + '>Lavori</a>' +
      '<a href="#testi" class="' + (attiva === "testi" ? "attiva" : "") + '"' + (attiva === "testi" ? ' aria-current="page"' : "") + '>Testi e foto</a>' +
      '<a href="#logo" class="' + (attiva === "logo" ? "attiva" : "") + '"' + (attiva === "logo" ? ' aria-current="page"' : "") + '>Materiali</a></div></nav>';
  }
  // orologio con freccia all'indietro: la cronologia delle pubblicazioni
  var ICONA_STORICO = '<svg class="icona-barra" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4v4h4M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // freccia verso l'alto a destra: il sito si apre in un'altra scheda
  var ICONA_FRECCIA = '<svg class="icona-barra" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // porta con freccia che esce
  var ICONA_ESCI = '<svg class="icona-barra" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H14M10 12h10m-3.5-3.5L20 12l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function collegaEsci() {
    var b = $("#esci"); if (!b) return;
    b.onclick = function () {
      var n = numeroModifiche();
      (n ? conferma({ titolo: "Uscire dal pannello?", testo: "Hai modifiche non ancora pubblicate. Non le perdi: restano su questo telefono e le ritrovi al prossimo accesso.", conferma: "Esci" }) : Promise.resolve(true))
        .then(function (si) { if (si) chiama("POST", "/api/esci", {}).then(function () { mostraAccesso(); }); });
    };
  }
  // il campo che si sta modificando resta giallo, come il suo punto nell'anteprima, finché se ne sceglie un altro
  // (vale nei testi e nella scheda del lavoro; nella lista dei lavori lo fa la riga, vedi segnaRigaEvidenziata)
  app.addEventListener("focusin", function (e) {
    var t = e.target;
    if (!t.matches || !t.matches("input, textarea, select") || !t.closest("main.editor") || t.closest("#elenco-lavori")) return;
    var box = t.closest(".voce-lista, label.spunta, .campo"); if (!box) return;
    $$(".campo-evidenziato", app).forEach(function (x) { if (x !== box) x.classList.remove("campo-evidenziato"); });
    box.classList.add("campo-evidenziato");
  });
  function pagina(html) {
    app.innerHTML = html + '<div id="barra-pubblica"></div>';
    collegaLogo();
    collegaFormatoAnteprima();
    collegaEsci();
    disegnaBarraPubblica();
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------- pubblica
  var avvisoPubblica = null; // {tipo, testo, riprova}
  function disegnaBarraPubblica() {
    var box = $("#barra-pubblica"); if (!box) return;
    var n = numeroModifiche();
    // avviso e pulsante stanno insieme nella barra fissa in basso, sempre visibili
    var html = "";
    if (avvisoPubblica) {
      html += '<div class="avviso ' + avvisoPubblica.tipo + '"><p>' + avvisoPubblica.testo + '</p>' +
        (avvisoPubblica.ricarica ? '<div class="azioni"><button class="btn piccolo" id="ricarica">Ricarica i contenuti</button></div>' : "") + '</div>';
    }
    if (n) {
      html += '<div class="riga-pubblica"><p><b>Modifiche non ancora online.</b><br>Restano su questo telefono finché non pubblichi.</p>' +
        '<button class="btn" id="pubblica">Pubblica</button></div>';
    }
    box.innerHTML = html ? '<div class="pubblica">' + html + '</div>' : "";
    var p = $("#pubblica"); if (p) p.onclick = pubblica;
    var r = $("#ricarica"); if (r) r.onclick = function () { avvisoPubblica = null; caricaContenuti(); };
  }
  // ---------------------------------------------------------------- riepilogo delle modifiche
  // confronta la bozza con quello che è online e lo racconta a parole, sezione per sezione
  function breve(v) {
    if (v == null || v === "") return "";
    if (Array.isArray(v)) return v.map(function (x) { return typeof x === "object" ? (x.nome || x.d || x.testo || x.valore || "…") : x; }).join(", ");
    if (typeof v === "boolean") return v ? "sì" : "no";
    return String(senzaTodo(v)).replace(/\s+/g, " ").trim();
  }
  // dove due testi differiscono: la parola (o le parole) cambiate, con un po' di testo intorno
  // restituisce { prima: [prima, cambiato, dopo], dopo: [prima, cambiato, dopo] }
  function differenza(a, b) {
    a = breve(a); b = breve(b);
    var i = 0, n = Math.min(a.length, b.length);
    while (i < n && a[i] === b[i]) i++;
    var j = 0;
    while (j < n - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    // si allarga fino a parole intere, così si legge la parola e non due lettere
    while (i > 0 && /\S/.test(a[i - 1]) && (/\S/.test(a[i] || "") || /\S/.test(b[i] || ""))) i--;
    while (j > 0 && /\S/.test(a[a.length - j]) && (/\S/.test(a[a.length - j - 1] || "") || /\S/.test(b[b.length - j - 1] || ""))) j--;
    var CONTESTO = 40;
    var taglia = function (s, fine, inizio) {
      // fine: testo prima del cambio (si tengono gli ultimi caratteri); altrimenti testo dopo (i primi)
      if (s.length <= CONTESTO) return s;
      if (inizio) { var t = s.slice(0, CONTESTO); return t.replace(/\s+\S*$/, "") + " …"; }
      var u = s.slice(-CONTESTO); return "… " + u.replace(/^\S*\s+/, "");
    };
    var pre = taglia(a.slice(0, i), true, false), postA = taglia(a.slice(a.length - j), false, true), postB = taglia(b.slice(b.length - j), false, true);
    return { prima: [pre, a.slice(i, a.length - j), postA], dopo: [pre, b.slice(i, b.length - j), postB], vuotoPrima: !a, vuotoDopo: !b };
  }
  var NOMI_CAMPI_LAVORO = { titolo: "Titolo", comune: "Comune", provincia: "Provincia", paese: "Paese", anno: "Anno", tipologia: "Tipo di copertura", superficieMq: "Superficie (m²)", durataGiorni: "Durata (giorni)", descrizione: "Descrizione", materiali: "Materiali" };

  // il riepilogo: gruppi { sopra, titolo, voci: [{ etichetta, prima, dopo } oppure { etichetta, nota }, + dove andare] }
  function riepilogo() {
    var gruppi = [];
    var gruppo = function (sopra, titolo) {
      var g = gruppi.filter(function (x) { return x.sopra === sopra && x.titolo === titolo; })[0];
      if (!g) { g = { sopra: sopra, titolo: titolo, voci: [] }; gruppi.push(g); }
      return g;
    };
    var voce = function (g, v, dove) { if (dove) for (var k in dove) v[k] = dove[k]; g.voci.push(v); };
    var prima = {}; Object.keys(F).forEach(function (k) { prima[F[k]] = JSON.parse(S.orig[F[k]]); });
    var nomeServizio = function (id) { var s = S.dati[F.servizi].concat(prima[F.servizi]).filter(function (x) { return x.id === id; })[0]; return s ? s.nome : id; };

    // lavori: un gruppo per lavoro
    var L0 = prima[F.lavori], L1 = S.dati[F.lavori];
    var perSlug = function (L) { var m = {}; L.forEach(function (l) { m[l.slug] = l; }); return m; };
    var m0 = perSlug(L0), m1 = perSlug(L1);
    L1.forEach(function (l) {
      var nome = senzaTodo(l.titolo) || "Lavoro senza titolo";
      var o = m0[l.slug], vai = "lavoro/" + encodeURIComponent(l.slug);
      if (!o) {
        var nf = (l.foto || []).length;
        return voce(gruppo("Nuovo lavoro", nome), { etichetta: "Aggiunto", nota: (nf ? nf + " foto" : "senza foto") + (l.visibile === false ? ", spento (non si vede sul sito)" : "") }, { vai: vai });
      }
      var g = null, G = function () { return g || (g = gruppo("Lavoro", nome)); };
      if ((o.visibile !== false) !== (l.visibile !== false)) voce(G(), { etichetta: "Visibilità", nota: l.visibile === false ? "Spento: non si vede più sul sito" : "Riacceso: torna visibile sul sito" }, { vai: "lavori" });
      Object.keys(NOMI_CAMPI_LAVORO).forEach(function (k) {
        if (JSON.stringify(o[k]) !== JSON.stringify(l[k])) voce(G(), { etichetta: NOMI_CAMPI_LAVORO[k], prima: breve(o[k]), dopo: breve(l[k]) }, { vai: vai, campo: CAMPO_DA_ANTEPRIMA[k] || "#c-" + k });
      });
      if (JSON.stringify(o.servizi) !== JSON.stringify(l.servizi)) {
        var piu = (l.servizi || []).filter(function (x) { return (o.servizi || []).indexOf(x) < 0; }).map(nomeServizio);
        var meno = (o.servizi || []).filter(function (x) { return (l.servizi || []).indexOf(x) < 0; }).map(nomeServizio);
        voce(G(), { etichetta: "Lavorazioni", nota: [piu.length ? "aggiunte " + piu.join(", ") : "", meno.length ? "tolte " + meno.join(", ") : ""].filter(Boolean).join("; ") || "ordine cambiato" }, { vai: vai, campo: CAMPO_DA_ANTEPRIMA.servizi });
      }
      var f0 = (o.foto || []).map(function (f) { return f.file; }), f1 = (l.foto || []).map(function (f) { return f.file; });
      if (JSON.stringify(f0) !== JSON.stringify(f1)) {
        var nuove = f1.filter(function (x) { return f0.indexOf(x) < 0; }).length, tolte = f0.filter(function (x) { return f1.indexOf(x) < 0; }).length;
        voce(G(), { etichetta: "Foto", nota: [nuove ? nuove + (nuove === 1 ? " aggiunta" : " aggiunte") : "", tolte ? tolte + (tolte === 1 ? " tolta" : " tolte") : "", !nuove && !tolte ? "ordine cambiato" : "", f0[0] !== f1[0] ? "nuova copertina" : ""].filter(Boolean).join(", ") }, { vai: vai, campo: CAMPO_DA_ANTEPRIMA.foto });
      }
      if (JSON.stringify(o.primaDopo || null) !== JSON.stringify(l.primaDopo || null)) voce(G(), { etichetta: "Prima e dopo", nota: !l.primaDopo ? "tolto" : !o.primaDopo ? "aggiunto" : "foto cambiate" }, { vai: vai, campo: CAMPO_DA_ANTEPRIMA.primaDopo });
    });
    L0.forEach(function (o) { if (!m1[o.slug]) voce(gruppo("Lavoro", senzaTodo(o.titolo) || o.slug), { etichetta: "Eliminato", nota: "non c'è più sul sito né nel pannello" }); });
    var ord0 = L0.map(function (l) { return l.slug; }).filter(function (s) { return m1[s]; }), ord1 = L1.map(function (l) { return l.slug; }).filter(function (s) { return m0[s]; });
    if (JSON.stringify(ord0) !== JSON.stringify(ord1)) voce(gruppo("Lavori", "Ordine"), { etichetta: "Ordine cambiato", nota: "in evidenza ora: " + (senzaTodo(L1[0] && L1[0].titolo) || "—") }, { vai: "lavori" });

    // testi e foto: un gruppo per sezione, una voce per campo
    SEZIONI.forEach(function (sez) {
      sez.campi.forEach(function (c, ci) {
        var a = c.p ? leggi(prima[c.f], c.p) : prima[c.f], b = c.p ? leggi(S.dati[c.f], c.p) : S.dati[c.f];
        if (JSON.stringify(a) === JSON.stringify(b)) return;
        var g = gruppo("Testi e foto", sez.nome), dove = { vai: "testi/" + sez.id, testiCampo: String(ci), sez: sez.id };
        if (c.t === "foto") return voce(g, { etichetta: c.l, nota: "nuova foto" }, dove);
        if (c.t === "lista" || c.t === "elenco") {
          a = a || []; b = b || [];
          var chiave = function (x) { return typeof x === "object" ? (x.id || x.d || x.nome || x.testo || x.valore || JSON.stringify(x)) : x; };
          var ka = a.map(chiave), kb = b.map(chiave);
          var agg = b.filter(function (x, i) { return ka.indexOf(kb[i]) < 0; }), tol = a.filter(function (x, i) { return kb.indexOf(ka[i]) < 0; });
          var mod = b.filter(function (x, i) { var k = ka.indexOf(kb[i]); return k >= 0 && JSON.stringify(a[k]) !== JSON.stringify(x); }).length;
          var parti = [];
          if (agg.length) parti.push((agg.length === 1 ? "aggiunta " : "aggiunte ") + breve(agg));
          if (tol.length) parti.push((tol.length === 1 ? "tolta " : "tolte ") + breve(tol));
          if (mod) parti.push(mod + (mod === 1 ? " voce modificata" : " voci modificate"));
          return voce(g, { etichetta: c.l, nota: parti.join("; ") || "ordine cambiato" }, dove);
        }
        voce(g, { etichetta: c.l, prima: breve(a), dopo: breve(b) }, dove);
      });
    });
    if (S.elimina.length) voce(gruppo("Foto", "Pulizia"), { etichetta: "Foto non più usate", nota: S.elimina.length + (S.elimina.length === 1 ? " viene cancellata" : " vengono cancellate") });
    return gruppi;
  }

  // testo salvato su GitHub (e riletto dallo Storico): righe semplici, leggibili anche lì
  function riepilogoInTesto(gruppi) {
    var n = gruppi.reduce(function (t, g) { return t + g.voci.length; }, 0);
    var riga = function (v) {
      if (v.nota != null) return "- " + v.etichetta + " — " + v.nota;
      var d = differenza(v.prima, v.dopo);
      return "- " + v.etichetta + " — «" + d.prima.join("") + "» → «" + d.dopo.join("") + "»";
    };
    return (n === 1 ? "1 modifica" : n + " modifiche") + "\n" + gruppi.map(function (g) { return g.sopra + " › " + g.titolo + "\n" + g.voci.map(riga).join("\n"); }).join("\n\n");
  }
  function testoInRiepilogo(corpo) {
    return corpo.split("\n\n").map(function (blocco) {
      var r = blocco.split("\n"), t = r.shift(), k = t.indexOf(" › ");
      return {
        sopra: k > 0 ? t.slice(0, k) : "", titolo: k > 0 ? t.slice(k + 3) : t,
        voci: r.map(function (x) {
          x = x.replace(/^- /, "");
          var m = x.match(/^(.*?) — «([\s\S]*)» → «([\s\S]*)»$/);
          if (m) return { etichetta: m[1], prima: m[2], dopo: m[3] };
          m = x.match(/^(.*?) — ([\s\S]*)$/);
          return m ? { etichetta: m[1], nota: m[2] } : { etichetta: "", nota: x };
        }),
      };
    });
  }
  // disegna il riepilogo; conLink: ogni voce ha "Modifica" che porta al campo
  function riepilogoHtml(gruppi, conLink, punti) {
    if (!gruppi.length) return "<p>Nessuna modifica nei contenuti.</p>";
    var testo = function (parti, tag) { return esc(parti[0]) + (parti[1] ? "<" + tag + ">" + esc(parti[1]) + "</" + tag + ">" : "") + esc(parti[2]); };
    return gruppi.map(function (g) {
      return '<section class="mod-gruppo"><h3>' + (g.sopra ? '<small>' + esc(g.sopra) + '</small>' : "") + esc(g.titolo) + '</h3>' + g.voci.map(function (v) {
        var link = "";
        if (conLink && v.vai) { punti.push(v); link = '<a class="mod-vai" href="#' + v.vai + '" data-punto="' + (punti.length - 1) + '">Modifica</a>'; }
        var corpo;
        if (v.nota != null) corpo = '<p class="mod-nota">' + esc(v.nota) + '</p>';
        else {
          var d = differenza(v.prima, v.dopo);
          corpo = '<dl class="mod-confronto"><dt>Prima</dt><dd>' + (d.vuotoPrima ? '<i>vuoto</i>' : testo(d.prima, "del")) + '</dd>' +
            '<dt>Dopo</dt><dd>' + (d.vuotoDopo ? '<i>vuoto</i>' : testo(d.dopo, "ins")) + '</dd></dl>';
        }
        return '<div class="mod"><div class="mod-testa"><b>' + esc(v.etichetta) + '</b>' + link + '</div>' + corpo + '</div>';
      }).join("") + '</section>';
    }).join("");
  }

  // ogni problema porta con sé dove andare per sistemarlo: { testo, vai: hash, campo: selettore da evidenziare }
  function controlliPrimaDiPubblicare() {
    var errori = [];
    var elenco = function (a) { return a.length > 1 ? a.slice(0, -1).join(", ") + " e " + a[a.length - 1] : a[0]; };
    var sezServizi = SEZIONI.filter(function (s) { return s.id === "servizi"; })[0];
    var iServizi = sezServizi.campi.map(function (c) { return c.speciale; }).indexOf("servizi");
    S.dati[F.servizi].forEach(function (s, i) {
      var manca = [];
      if (!String(s.nome || "").trim()) manca.push("il nome");
      if (!String(s.gruppo || "").trim()) manca.push("il gruppo");
      if (manca.length) errori.push({ testo: "Lavorazione \"" + (s.nome || "n. " + (i + 1)) + "\": manca " + elenco(manca), vai: "testi/servizi", testiCampo: iServizi + "|" + i + "|" + (s.nome ? "gruppo" : "nome") });
    });
    S.dati[F.lavori].forEach(function (l) {
      if (l.visibile === false) return;
      var nome = senzaTodo(l.titolo) || "Lavoro senza titolo";
      var manca = [], primo = null;
      var segna = function (cosa, campo) { manca.push(cosa); if (!primo) primo = campo; };
      if (!senzaTodo(l.titolo)) segna("il titolo", "#c-titolo");
      if (!senzaTodo(l.comune)) segna("il comune", "#c-comune");
      if (!/^[A-Z]{2}$/.test(l.provincia || "")) segna("la provincia (due lettere)", "#c-provincia");
      if (!senzaTodo(l.anno)) segna("l'anno", "#c-anno");
      if (!l.foto || !l.foto.length) segna("almeno una foto", "#foto");
      if (l.primaDopo && (!l.primaDopo.prima || !l.primaDopo.dopo)) segna("le foto del prima e dopo (oppure spegni il confronto)", "#pd-foto");
      if (manca.length) errori.push({ testo: nome + ": " + (manca.length === 1 && /^(le|almeno)/.test(manca[0]) ? "mancano " : "manca ") + elenco(manca), vai: "lavoro/" + encodeURIComponent(l.slug), campo: primo });
    });
    return errori;
  }

  // porta alla schermata giusta e, se c'è, evidenzia il campo: { vai: hash, campo: selettore nel lavoro, testiCampo + sez: campo dei testi }
  function vaiAlPunto(er) {
    if (er.testiCampo) campoDaAprire = { sez: er.sez || "servizi", chiave: er.testiCampo };
    if (location.hash === "#" + er.vai) vai(); else location.hash = er.vai;
    // nella scheda del lavoro: si scorre al campo e lo si evidenzia
    if (er.campo) setTimeout(function () {
      var el = $(er.campo, app); if (!el) return;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      var box = el.closest(".campo, .gruppo") || el;
      box.classList.add("da-completare-evidenza"); setTimeout(function () { box.classList.remove("da-completare-evidenza"); }, 2500);
      if (el.matches("input, textarea")) setTimeout(function () { el.focus({ preventScroll: true }); }, 300);
    }, 150);
  }

  function pubblica() {
    var errori = controlliPrimaDiPubblicare();
    if (errori.length) {
      avvisoPubblica = { tipo: "errore", testo: "<b>Prima di pubblicare completa questi punti</b> (i lavori incompleti puoi anche spegnerli). Tocca un punto per andarci:" +
        '<ul class="da-sistemare">' + errori.map(function (er, i) { return '<li><a href="#' + er.vai + '" data-errore="' + i + '">' + esc(er.testo) + ' ›</a></li>'; }).join("") + '</ul>' };
      disegnaBarraPubblica();
      $$("[data-errore]").forEach(function (a) {
        a.onclick = function (ev) { ev.preventDefault(); avvisoPubblica = null; vaiAlPunto(errori[+a.dataset.errore]); };
      });
      return;
    }
    var gruppi = riepilogo(), punti = [];
    var html = riepilogoHtml(gruppi, true, punti);
    // un link nel riepilogo chiude la finestra senza pubblicare e porta alla modifica
    setTimeout(function () {
      $$("dialog.finestra [data-punto]").forEach(function (a) {
        a.onclick = function (ev) { ev.preventDefault(); var d = a.closest("dialog"); d.close("no"); vaiAlPunto(punti[+a.dataset.punto]); };
      });
    }, 0);
    finestra({ titolo: "Riepilogo delle modifiche", testo: '</p><div class="riepilogo">' + html + '</div><p class="riepilogo-nota">Controlla e poi pubblica: il sito si aggiorna in circa un minuto. Il riepilogo resta nello Storico.', conferma: "Pubblica", annulla: "Torna alle modifiche", terzo: "Scarta le modifiche", largo: true })
      .then(function (r) {
        if (r === "si") return inviaPubblicazione(riepilogoInTesto(gruppi));
        if (r === "terzo") conferma({ titolo: "Sei sicuro?", testo: "Tutte le modifiche non pubblicate verranno perse e il pannello torna com'è il sito adesso. Non si può annullare.", conferma: "Sì, scarta tutto", annulla: "No, tienile", pericolo: true })
          .then(function (si) { if (si) scartaModifiche(); });
      });
  }
  function scartaModifiche() {
    Object.keys(F).forEach(function (k) { S.dati[F[k]] = JSON.parse(S.orig[F[k]]); });
    S.elimina = []; S.nuovi = {};
    cancellaBozza();
    avvisoPubblica = { tipo: "ok", testo: "Modifiche scartate: il pannello è tornato com'è il sito adesso." };
    disegnaBarraPubblica(); vai();
  }
  function inviaPubblicazione(messaggio) {
    var btn = $("#pubblica"); if (btn) { btn.disabled = true; btn.textContent = "Pubblico…"; }
    var foto = fotoUsate();
    var corpo = {
      base: S.base,
      file: fileCambiati(),
      immagini: foto.map(function (p) { return { percorso: p, dati: S.fotoNuove[p] }; }),
      elimina: S.elimina,
      messaggio: messaggio,
    };
    chiama("POST", "/api/pubblica", corpo).then(function (r) {
      if (r._stato === 401) { avvisoPubblica = null; return mostraAccesso("L'accesso è scaduto. Entra di nuovo: le modifiche sono ancora qui."); }
      if (r._stato === 409) {
        avvisoPubblica = { tipo: "errore", testo: "<b>Non pubblicato.</b> " + esc(r.errore) + " Le tue modifiche sono ancora qui.", ricarica: true };
        return disegnaBarraPubblica();
      }
      if (!r.ok) {
        avvisoPubblica = { tipo: "errore", testo: "<b>Non pubblicato.</b> " + esc(r.errore || "Errore sconosciuto.") + " Le modifiche restano sul telefono: riprova." };
        return disegnaBarraPubblica();
      }
      // pubblicato: il nuovo stato diventa quello di partenza
      S.base = r.base;
      Object.keys(F).forEach(function (k) { S.orig[F[k]] = JSON.stringify(S.dati[F[k]], null, 2) + "\n"; });
      // le foto appena pubblicate da ora si vedono dal sito (tra circa un minuto): finché non c'è, si tiene la copia locale
      foto.forEach(function (p) { S.fotoMostra[p] = S.fotoNuove[p]; });
      S.elimina = []; S.nuovi = {};
      cancellaBozza();
      avvisoPubblica = { tipo: "ok", testo: "<b>Pubblicato.</b> Il sito si aggiorna da solo in circa un minuto." };
      disegnaBarraPubblica();
      setTimeout(function () { if (avvisoPubblica && avvisoPubblica.tipo === "ok") { avvisoPubblica = null; disegnaBarraPubblica(); } }, 8000);
    }).catch(function () {
      avvisoPubblica = { tipo: "errore", testo: "<b>Connessione assente.</b> Le modifiche restano su questo telefono: riprova quando c'è rete." };
      disegnaBarraPubblica();
    });
  }

  // ---------------------------------------------------------------- logo: anteprime e file da scaricare
  // I file sono già pronti in /assets/logo (li genera tools/kit-logo.py); qui si mostrano e si scaricano.
  function pesoFile(b) { return b >= 1e6 ? (b / 1e6).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB"; }
  function linkLogo(x) { return "/assets/logo/" + encodeURIComponent(x.file) + "?v=" + x.v; }
  function schermataLogo() {
    pagina(barra("Pannello") + schede("logo") + '<main class="contenuto logo-kit">' + htmlCaricamento("Carico i materiali…") + '</main>'); avviaCaricamento();
    var t = Date.now();
    Promise.all([
      fetch("/assets/logo/kit.json?t=" + t).then(function (r) { return r.json(); }),
      fetch("/brochure/brochure.json?t=" + t).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
    ]).then(function (ris) {
      var kit = ris[0], br = ris[1];
      var main = $("main.logo-kit"); if (!main) return;
      main.innerHTML = htmlBrochure(br) + '<h2 class="titolo-materiali">Logo</h2><p class="intro-logo">Il logo in tre versioni, per sfondo chiaro e per sfondo scuro. Con <b>Esporta</b> scegli il file giusto per il web o per la tipografia: le scritte sono già convertite in forme, quindi si stampa uguale ovunque.</p>' +
        '<a class="btn largo" href="' + linkLogo(kit.tutto) + '" download="' + esc(kit.tutto.file) + '">Scarica tutti i loghi (.zip, ' + pesoFile(kit.tutto.byte) + ')</a>' +
        kit.versioni.map(function (v, iv) {
          return '<section class="gruppo logo-versione"><h2>' + esc(v.nome) + '</h2><div class="logo-coppia">' + v.temi.map(function (t, it) {
            return '<figure class="logo-tema"><div class="logo-prova" style="background:' + esc(t.fondo) + '"><img src="' + linkLogo({ file: t.anteprima, v: t.file[0].v }) + '" alt="' + esc(v.nome + ", " + t.nome.toLowerCase()) + '"></div>' +
              '<figcaption><span>' + esc(t.nome) + '</span><button type="button" class="btn piccolo" data-esporta="' + iv + '|' + it + '">Esporta</button></figcaption></figure>';
          }).join("") + '</div></section>';
        }).join("");
      $$("[data-esporta]", main).forEach(function (b) {
        b.onclick = function () { var k = b.dataset.esporta.split("|"); esportaLogo(kit.versioni[+k[0]], kit.versioni[+k[0]].temi[+k[1]]); };
      });
    }).catch(function () { var main = $("main.logo-kit"); if (main) main.innerHTML = '<div class="avviso errore"><p>I loghi non si caricano: controlla la connessione e riapri questa scheda.</p></div>'; });
  }
  // brochure PDF e presentazione: si rifanno da sole a ogni pubblicazione (build), con i contenuti online
  function htmlBrochure(br) {
    if (!br || !br.file) return '<section class="gruppo brochure"><h2>Brochure e presentazione</h2><p class="intro-logo">La brochure si crea alla prossima pubblicazione: torna qui un paio di minuti dopo.</p></section>';
    var f = function (tipo) { return br.file.filter(function (x) { return x.tipo === tipo; })[0]; };
    var link = function (x) { return "/brochure/" + encodeURIComponent(x.file) + "?v=" + encodeURIComponent(br.creata); };
    var quando = ""; try { quando = new Date(br.creata).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }); } catch (e) {}
    var pdf = f("pdf"), tip = f("pdf-tipografia"), ppt = f("pptx"), font = f("font");
    var voce = function (x, formato, titolo, uso) {
      return x ? '<li><a href="' + link(x) + '" download="' + esc(x.file) + '"><span class="formato-file">' + formato + '</span><span class="file-testo"><b>' + titolo + '</b><small>' + uso + '</small></span><span class="file-scarica">' + pesoFile(x.byte) + '<br><u>Scarica</u></span></a></li>' : "";
    };
    var modifiche = numeroModifiche();
    // sul computer: testi e file a sinistra, anteprima della brochure grande a destra (resta ferma mentre si scorre)
    return '<section class="gruppo brochure"><div class="brochure-divisa"><div class="brochure-testi"><h2>Brochure e presentazione</h2>' +
      '<p class="intro-logo">Fatte con i testi, i lavori e le foto del sito. Si aggiornano da sole a ogni pubblicazione' + (quando ? ' (ultima: ' + esc(quando) + ')' : "") + '.' +
      (modifiche ? ' <b>Le modifiche non ancora pubblicate entreranno quando premi Pubblica.</b>' : "") + '</p>' +
      (pdf ? '<a class="btn secondario piccolo apri-brochure" href="' + link(pdf) + '" target="_blank" rel="noopener">Apri la brochure a tutto schermo</a>' : "") +
      '<h3>Brochure A4' + (pdf && pdf.pagine ? " · " + pdf.pagine + " pagine" : "") + '</h3><ul class="file-logo">' +
      voce(pdf, "PDF", "Brochure per email e stampa in ufficio", "Si manda per email o WhatsApp e si stampa su A4 con una stampante normale.") +
      voce(tip, "PDF", "Brochure per la tipografia", "Con 3 mm di abbondanza intorno: è quella da dare alla tipografia per la stampa professionale.") +
      '</ul><h3>Presentazione 16:9' + (ppt && ppt.slide ? " · " + ppt.slide + " slide" : "") + '</h3><ul class="file-logo">' +
      voce(ppt, "PPT", "Presentazione PowerPoint", "Una slide per argomento e una per ogni lavoro: da mostrare a un cliente, testi e foto si possono modificare.") +
      voce(font, "TTF", "Font Manrope per la presentazione", "Se le scritte in PowerPoint non sembrano quelle del sito, installa questo font (gratuito).") +
      '</ul><p class="nota-logo">Nella brochure vanno solo dati confermati: i numeri e i dati ancora da completare sul sito (anni, email, partita IVA…) restano fuori finché non li inserisci.</p></div>' +
      (pdf ? '<div class="brochure-anteprima"><iframe src="' + link(pdf) + '#view=Fit&pagemode=none" title="Anteprima della brochure" loading="lazy"></iframe></div>' : "") +
      '</div></section>';
  }
  function esportaLogo(v, t) {
    var riga = function (x) {
      return '<li><a href="' + linkLogo(x) + '" download="' + esc(x.file) + '"><span class="formato-file">' + esc(x.formato) + '</span>' +
        '<span class="file-testo"><b>' + esc(x.titolo) + '</b><small>' + esc(x.uso) + '</small></span><span class="file-scarica">' + pesoFile(x.byte) + '<br><u>Scarica</u></span></a></li>';
    };
    var gruppo = function (g, titolo) { var f = t.file.filter(function (x) { return x.gruppo === g; }); return f.length ? '<h3>' + titolo + '</h3><ul class="file-logo">' + f.map(riga).join("") + '</ul>' : ""; };
    var d = document.createElement("dialog");
    d.className = "finestra larga esporta-logo";
    d.innerHTML = '<form method="dialog"><h2>' + esc(v.nome) + '</h2><p class="sotto-titolo">' + esc(t.nome) + '</p>' +
      '<div class="logo-prova" style="background:' + esc(t.fondo) + '"><img src="' + linkLogo({ file: t.anteprima, v: t.file[0].v }) + '" alt=""></div>' +
      gruppo("web", "Per il web") + gruppo("stampa", "Per la stampa") +
      '<p class="nota-logo">Alla tipografia manda il <b>PDF</b>: se chiedono i colori, il grigio è #4B4B44 e il verde dell\'accento #93C7A1.</p>' +
      '<div class="finestra-azioni"><button value="no" class="btn secondario">Chiudi</button><a class="btn" href="' + linkLogo(t.zip) + '" download="' + esc(t.zip.file) + '">Scarica tutti questi formati (.zip, ' + pesoFile(t.zip.byte) + ')</a></div></form>';
    document.body.appendChild(d);
    d.addEventListener("close", function () { d.remove(); });
    d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
    d.showModal();
  }

  // ---------------------------------------------------------------- storico delle pubblicazioni
  function schermataStorico() {
    pagina(barra("Storico", "#lavori") + '<main class="contenuto">' + htmlCaricamento("Carico lo storico…") + '</main>'); avviaCaricamento();
    chiama("GET", "/api/storico").then(function (r) {
      if (r._stato === 401) return mostraAccesso();
      var main = $("main.contenuto"); if (!main) return;
      if (!r.voci) { main.innerHTML = '<div class="avviso errore"><p>' + esc(r.errore || "Storico non disponibile.") + '</p></div>'; return; }
      var data = function (d) { try { return new Date(d).toLocaleString("it-IT", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }); } catch (e) { return d; } };
      main.innerHTML = '<p style="margin:4px 0 16px;color:var(--testo-2);font-size:15px">Le pubblicazioni fatte dal pannello, dalla più recente.</p>' +
        (r.voci.length ? "" : '<p class="caricamento">Nessuna pubblicazione dal pannello, per ora.</p>') +
        r.voci.map(function (v) {
          var righe = v.messaggio.split("\n"), titolo = righe.shift().replace(/^Pannello:\s*/, "");
          var corpo = righe.join("\n").trim();
          return '<details class="storico-voce"><summary class="storico-testa"><b>' + esc(titolo) + '</b><span>' + esc(data(v.data)) + '</span></summary>' +
            (corpo ? '<div class="riepilogo">' + riepilogoHtml(testoInRiepilogo(corpo), false) + '</div>' : "") + '</details>';
        }).join("");
    }).catch(function () { var main = $("main.contenuto"); if (main) main.innerHTML = '<div class="avviso errore"><p>Connessione assente: lo storico non si può caricare.</p></div>'; });
  }

  // ---------------------------------------------------------------- foto: riduzione nel browser
  // ogni foto diventa un JPEG di qualità 82%, lato lungo al massimo "larghezza"
  function riduci(file, larghezza) {
    return new Promise(function (ok, ko) {
      var u = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, larghezza / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        ok(c.toDataURL("image/jpeg", 0.82).split(",")[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(u); ko(new Error("Formato della foto non supportato.")); };
      img.src = u;
    });
  }
  // percorso pubblico di una foto (nuova = dati locali, già online = /assets/...)
  function srcFoto(percorsoRepo) {
    var d = S.fotoNuove[percorsoRepo] || S.fotoMostra[percorsoRepo];
    if (d) return "data:image/jpeg;base64," + d;
    return "/" + percorsoRepo;
  }
  function timbro() { return Date.now().toString(36); }
  // carica una foto con le misure richieste; restituisce il percorso relativo principale
  // misure: [{larghezza, suffisso}] — il primo è la foto principale
  function caricaFoto(file, cartella, nome, misure) {
    var base = cartella + nome + "-" + timbro();
    return Promise.all(misure.map(function (m) { return riduci(file, m.larghezza); })).then(function (dati) {
      misure.forEach(function (m, i) { fotoMetti(base + (m.suffisso || "") + ".jpg", dati[i]); });
      return base + ".jpg";
    });
  }

  // ---------------------------------------------------------------- LAVORI: elenco
  function lavori() { return S.dati[F.lavori]; }
  // il blocco prima/dopo della home mostra il primo lavoro acceso che ha tutte e due le foto del confronto
  function lavoroPdHome(L) { return (L || lavori()).filter(function (l) { return l.visibile !== false && l.primaDopo && l.primaDopo.prima && l.primaDopo.dopo; })[0] || null; }
  function copertina(l) {
    var f = l.foto && l.foto[0];
    return f ? srcFoto("assets/lavori/" + f.file).replace("/assets/lavori/../", "/assets/") : "";
  }
  function schermataLavori() {
    var html = barra("Pannello") + schede("lavori") + '<div class="divisa con-schede">' +
      htmlAnteprima().replace("Anteprima di questa parte del sito", "I lavori sul sito") +
      '<main class="contenuto editor">' +
      '<p style="margin:4px 0 16px;color:var(--testo-2);font-size:15px">L\'ordine qui è l\'ordine sul sito: il primo è quello in evidenza. Trascina <span class="maniglia-esempio" aria-hidden="true">' + ICONA_MANIGLIA + '</span> per spostare un lavoro. Spegni un lavoro per toglierlo dal sito senza cancellarlo.</p>' +
      '<button class="btn largo" id="nuovo" style="margin-bottom:16px">+ Aggiungi un lavoro</button>' +
      '<div id="elenco-lavori"></div></main></div>';
    pagina(html);
    $("#nuovo").onclick = nuovoLavoro;
    // l'anteprima sta sotto le schede (che restano ferme in alto anche loro)
    var sch = $(".schede"); if (sch) document.documentElement.style.setProperty("--sopra-anteprima", Math.round(sch.getBoundingClientRect().bottom + window.scrollY) + "px");
    disegnaElencoLavori();
    collegaAnteprimaLavori();
  }
  // la lista dei lavori (si ridisegna da sola, senza ricaricare l'anteprima)
  var ICONA_MANIGLIA = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><g fill="currentColor"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></g></svg>';
  function disegnaElencoLavori(evidenzia) {
    var box = $("#elenco-lavori"); if (!box) return;
    var L = lavori(), pdHome = lavoroPdHome(L);
    var html = L.length ? "" : '<p class="vuoto">Nessun lavoro.</p>';
    L.forEach(function (l, i) {
      var c = copertina(l);
      html += '<div class="lavoro' + (l.visibile === false ? " spento" : "") + '" data-slug="' + esc(l.slug) + '">' +
        '<button type="button" class="maniglia" data-maniglia="' + i + '" aria-label="Sposta ' + esc(senzaTodo(l.titolo) || "lavoro") + ' (trascina, oppure usa le frecce della tastiera)">' + ICONA_MANIGLIA + '</button>' +
        '<a href="#lavoro/' + encodeURIComponent(l.slug) + '">' + (c ? '<img src="' + esc(c) + '" alt="" loading="lazy">' : '<span class="senza-foto"></span>') + '</a>' +
        '<a href="#lavoro/' + encodeURIComponent(l.slug) + '"><b>' + esc(senzaTodo(l.titolo) || "Lavoro senza titolo") + '</b>' +
        '<small>' + esc(senzaTodo(l.comune)) + (l.provincia ? " (" + esc(l.provincia) + ")" : "") + (l.anno ? ", " + esc(senzaTodo(l.anno)) : "") +
        (JSON.stringify(l).indexOf('"TODO-') >= 0 ? '<span class="etichetta-esempio">da completare</span>' : "") +
        (l === pdHome ? '<span class="etichetta-pd" title="Il confronto prima/dopo di questo lavoro si vede anche in home">Prima/dopo in home</span>' : "") + '</small></a>' +
        '<div class="lato"><label class="interruttore"><input type="checkbox" data-visibile="' + i + '"' + (l.visibile === false ? "" : " checked") + ' aria-label="Visibile sul sito"><span class="pista"></span></label>' +
        '<div class="frecce"><button class="icona" data-su="' + i + '" aria-label="Sposta su"' + (i === 0 ? " disabled" : "") + '>↑</button><button class="icona" data-giu="' + i + '" aria-label="Sposta giù"' + (i === L.length - 1 ? " disabled" : "") + '>↓</button></div></div>' +
        '</div>';
    });
    box.innerHTML = html;
    var cambiato = function (slug) { salvaBozza(); disegnaElencoLavori(slug); aggiornaGrigliaAnteprima(slug); };
    $$("[data-visibile]", box).forEach(function (c) { c.onchange = function () { var l = L[+c.dataset.visibile]; l.visibile = c.checked; cambiato(l.slug); }; });
    $$("[data-su]", box).forEach(function (b) { b.onclick = function () { var l = L[+b.dataset.su]; sposta(L, +b.dataset.su, -1); cambiato(l.slug); }; });
    $$("[data-giu]", box).forEach(function (b) { b.onclick = function () { var l = L[+b.dataset.giu]; sposta(L, +b.dataset.giu, 1); cambiato(l.slug); }; });
    $$("[data-maniglia]", box).forEach(function (m) {
      m.addEventListener("pointerdown", function (e) { iniziaTrascinamento(e, m.closest(".lavoro")); });
      // da tastiera: frecce su e giù spostano il lavoro
      m.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        var i = +m.dataset.maniglia, l = L[i], d = e.key === "ArrowUp" ? -1 : 1;
        if (i + d < 0 || i + d >= L.length) return;
        sposta(L, i, d); cambiato(l.slug);
        var nuova = $('.lavoro[data-slug="' + l.slug + '"] .maniglia', box); if (nuova) nuova.focus();
      });
    });
    segnaRigaEvidenziata();
    $$(".lavoro", box).forEach(function (r) {
      r.addEventListener("mouseenter", function () { if (!document.body.classList.contains("trascinando")) mostraCardAnteprima(r.dataset.slug); });
    });
  }

  // ---------------------------------------------------------------- LAVORI: trascinamento per riordinare
  // si prende la maniglia (dito o mouse), la riga segue il puntatore, le altre si spostano per farle posto;
  // l'anteprima del sito cambia mentre si trascina. Vicino ai bordi dello schermo la pagina scorre da sola.
  function iniziaTrascinamento(e, riga) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    var box = $("#elenco-lavori"), L = lavori();
    var righe = $$(".lavoro", box), da = righe.indexOf(riga);
    var r0 = riga.getBoundingClientRect(), passo = r0.height + 10; // altezza riga + spazio fra le righe
    var inizioY = e.clientY, scroll0 = window.scrollY, ora = da, ultimoY = e.clientY;
    var maniglia = e.currentTarget || e.target;
    try { maniglia.setPointerCapture(e.pointerId); } catch (er) {}
    riga.classList.add("trascinata"); document.body.classList.add("trascinando");
    var ordine = function (pos) { var o = L.slice(); var x = o.splice(da, 1)[0]; o.splice(pos, 0, x); return o; };
    var muovi = function (y) {
      ultimoY = y;
      var dy = y - inizioY + (window.scrollY - scroll0);
      riga.style.transform = "translateY(" + dy + "px)";
      var pos = Math.max(0, Math.min(righe.length - 1, da + Math.round(dy / passo)));
      if (pos === ora) return;
      ora = pos;
      righe.forEach(function (r, i) {
        if (i === da) return;
        var sposto = (da < pos && i > da && i <= pos) ? -passo : (da > pos && i < da && i >= pos) ? passo : 0;
        r.style.transform = sposto ? "translateY(" + sposto + "px)" : "";
      });
      aggiornaGrigliaAnteprima(riga.dataset.slug, ordine(pos));
    };
    // scorrimento automatico vicino ai bordi
    var scorri = null;
    var bordo = function () {
      var alto = (($(".anteprima") && window.innerWidth < 1000 && !document.body.classList.contains("senza-anteprima")) ? $(".anteprima").getBoundingClientRect().bottom : ($(".schede") ? $(".schede").getBoundingClientRect().bottom : 0));
      var basso = window.innerHeight - ($("#barra-pubblica") ? $("#barra-pubblica").getBoundingClientRect().height : 0);
      var v = ultimoY < alto + 50 ? -10 : ultimoY > basso - 50 ? 10 : 0;
      if (v) { window.scrollBy(0, v); muovi(ultimoY); }
      scorri = requestAnimationFrame(bordo);
    };
    scorri = requestAnimationFrame(bordo);
    var sposta2 = function (ev) { muovi(ev.clientY); };
    var fine = function () {
      cancelAnimationFrame(scorri);
      maniglia.removeEventListener("pointermove", sposta2); maniglia.removeEventListener("pointerup", fine); maniglia.removeEventListener("pointercancel", fine);
      document.body.classList.remove("trascinando");
      var slug = riga.dataset.slug;
      if (ora !== da) { S.dati[F.lavori] = ordine(ora); salvaBozza(); }
      disegnaElencoLavori(ora !== da ? slug : null);
      aggiornaGrigliaAnteprima(ora !== da ? slug : null);
    };
    maniglia.addEventListener("pointermove", sposta2);
    maniglia.addEventListener("pointerup", fine);
    maniglia.addEventListener("pointercancel", fine);
  }

  // ---------------------------------------------------------------- LAVORI: anteprima della griglia del sito
  // la sezione Lavori della home, ridisegnata con l'ordine e le accensioni della bozza:
  // i primi 6 si vedono subito, gli altri sono dietro "Mostra altri" (qui si vedono più chiari, dopo una riga)
  var MOSTRA_LAVORI = 6;
  function slugGruppo(g) { return g.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); }
  function gruppiDelLavoro(l) {
    var S2 = S.dati[F.servizi], out = [];
    (l.servizi || []).forEach(function (id) { var s = S2.filter(function (x) { return x.id === id; })[0]; if (s && s.gruppo && out.indexOf(s.gruppo) < 0) out.push(s.gruppo); });
    return out;
  }
  function cardAnteprima(l, i) {
    var f = (l.foto || [])[0], mq = pieno(l.superficieMq) ? migliaiaN(senzaTodo(l.superficieMq)) + " m²" : "";
    var mat = (l.materiali || [])[0] ? senzaTodo(l.materiali[0]) : "";
    if (mat) mat = mat[0].toLowerCase() + mat.slice(1);
    var riga2 = [mq, mat].filter(Boolean).join(", ");
    return '<a href="/lavori/' + esc(l.slug) + '/" data-slug="' + esc(l.slug) + '" class="' + (i === 0 ? "in-evidenza" : "") + (i >= MOSTRA_LAVORI ? " mc-oltre" : "") + '" data-gruppi="' + gruppiDelLavoro(l).map(slugGruppo).join(" ") + '">' +
      '<span class="foto">' + (f ? '<img src="' + esc(srcLavoro(f.file)) + '" alt="" width="900" height="600">' : '<span class="mc-senza-foto">Senza foto</span>') + '</span>' +
      '<div><h3>' + esc(senzaTodo(l.titolo) || "Lavoro senza titolo") + '</h3><small>' + esc(senzaTodo(l.comune) || "Comune") + ' (' + esc(l.provincia || "PR") + ')' + (pieno(l.anno) ? ", " + esc(senzaTodo(l.anno)) : "") + (riga2 ? "<br>" + esc(riga2) : "") + '</small></div></a>';
  }
  function aggiornaGrigliaAnteprima(evidenzia, ordine) {
    var d = docAnteprima(); if (!d) return;
    var griglia = d.querySelector(".griglia-lavori"); if (!griglia) return;
    var V = (ordine || lavori()).filter(function (l) { return l.visibile !== false; });
    var resto = V.length - MOSTRA_LAVORI;
    griglia.innerHTML = V.map(function (l, i) {
      return (i === MOSTRA_LAVORI ? '<p class="mc-separatore">Questi si vedono solo dopo aver toccato «' + (resto === 1 ? "Mostra un altro lavoro" : "Mostra altri " + resto + " lavori") + '»</p>' : "") + cardAnteprima(l, i);
    }).join("") || '<p class="mc-separatore">Nessun lavoro acceso: la sezione Lavori sul sito resta vuota.</p>';
    var altri = d.querySelector("[data-mostra-altri]");
    if (altri) { altri.hidden = resto <= 0; altri.textContent = resto === 1 ? "Mostra un altro lavoro" : "Mostra altri " + resto + " lavori"; }
    // filtri: i numeri cambiano con i lavori accesi
    var conta = {};
    V.forEach(function (l) { gruppiDelLavoro(l).forEach(function (g) { var k = slugGruppo(g); conta[k] = (conta[k] || 0) + 1; }); });
    var bottoni = d.querySelectorAll(".filtri [data-filtro]"), conNumero = 0;
    bottoni.forEach(function (b) { if (b.dataset.filtro !== "tutti" && conta[b.dataset.filtro]) conNumero++; });
    bottoni.forEach(function (b) {
      var n = b.dataset.filtro === "tutti" ? V.length : (conta[b.dataset.filtro] || 0), sp = b.querySelector("span");
      if (sp) sp.textContent = n;
      b.hidden = b.dataset.filtro !== "tutti" && (!n || conNumero < 2);
      b.setAttribute("aria-pressed", b.dataset.filtro === "tutti" ? "true" : "false");
    });
    // il prima/dopo della home è quello del primo lavoro acceso che ce l'ha
    var pdBox = d.querySelector(".pd-home");
    if (pdBox) {
      var pl = V.filter(function (l) { return l.primaDopo && l.primaDopo.prima && l.primaDopo.dopo; })[0];
      pdBox.hidden = !pl;
      pdBox.dataset.slug = pl ? pl.slug : "";
      if (pl) {
        var imgs = pdBox.querySelectorAll(".pd-area img");
        if (imgs[0]) { imgs[0].src = srcLavoro(pl.primaDopo.dopo); imgs[0].removeAttribute("srcset"); }
        if (imgs[1]) { imgs[1].src = srcLavoro(pl.primaDopo.prima); imgs[1].removeAttribute("srcset"); }
        var h3 = pdBox.querySelector(".pd-testo h3"); if (h3) h3.textContent = senzaTodo(pl.titolo) || "Lavoro senza titolo";
        var pp = pdBox.querySelector(".pd-testo p"), pt = pp && pp.querySelector(".pd-t");
        if (pp && pt) { while (pp.firstChild && pp.firstChild !== pt) pp.removeChild(pp.firstChild); pp.insertBefore(d.createTextNode((senzaTodo(pl.comune) || "Comune") + " (" + (pl.provincia || "PR") + ")" + (pieno(pl.anno) ? ", " + senzaTodo(pl.anno) : "") + ". "), pt); }
        var a = pdBox.querySelector(".pd-testo a"); if (a) a.setAttribute("href", "/lavori/" + pl.slug + "/");
      }
    }
    if (evidenzia) mostraCardAnteprima(evidenzia);
  }
  // il lavoro evidenziato in giallo nell'anteprima resta giallo anche nella lista, finché non se ne evidenzia un altro
  var lavoroEvidenziato = null;
  function mostraCardAnteprima(slug) {
    var d = docAnteprima(); if (!d) return;
    var c = d.querySelector('.griglia-lavori a[data-slug="' + slug + '"]');
    if (c) { mostraElemento(c); lavoroEvidenziato = slug; }
    else { if (ultimoEvidenziato) { ultimoEvidenziato.classList.remove("mc-evidenza"); ultimoEvidenziato = null; } lavoroEvidenziato = null; } // lavoro spento: non c'è sul sito
    segnaRigaEvidenziata();
  }
  function segnaRigaEvidenziata() {
    $$("#elenco-lavori .lavoro").forEach(function (r) { r.classList.toggle("evidenziato", !!lavoroEvidenziato && r.dataset.slug === lavoroEvidenziato); });
  }
  function collegaAnteprimaLavori() {
    anteprima = $("#anteprima-frame"); if (!anteprima) return;
    ultimoEvidenziato = null; lavoroEvidenziato = null;
    anteprima.addEventListener("load", function () {
      var d = docAnteprima(); if (!d) return;
      var st = d.createElement("style");
      st.textContent = "[data-rivela]{opacity:1!important;transform:none!important}" +
        ".mc-evidenza{outline:3px solid #ffc400!important;outline-offset:4px;border-radius:4px;box-shadow:0 0 0 9px rgba(255,196,0,.28)!important}" +
        ".griglia-lavori a{cursor:pointer}.griglia-lavori a.mc-oltre{opacity:.45}" +
        ".mc-separatore{grid-column:1/-1;margin:4px 0;padding:12px 0 0;border-top:2px dashed currentColor;color:inherit;opacity:.85;font:600 15px/1.4 system-ui,sans-serif}" +
        ".mc-senza-foto{display:grid;place-items:center;aspect-ratio:3/2;background:#e4e4de;border-radius:8px;color:#6b6b63;font:600 14px system-ui,sans-serif}" +
        ".pd-home{cursor:pointer}.pd-home:hover{outline:2px dashed #ffc400;outline-offset:6px;border-radius:6px}.pd-home .pd-area{pointer-events:none}" +
        ".filtri{pointer-events:none}[data-mostra-altri]{pointer-events:none}html{scroll-behavior:smooth}";
      d.head.appendChild(st);
      soloLaParte(d, "grigliaLavori");
      // toccando una card nell'anteprima si va al lavoro nella lista
      d.addEventListener("click", function (e) {
        var a = e.target.closest && e.target.closest("a, button"); if (a) { e.preventDefault(); e.stopPropagation(); }
        // il prima/dopo della home: si apre il lavoro che lo riempie
        var pdh = e.target.closest && e.target.closest(".pd-home");
        if (pdh && pdh.dataset.slug) { e.preventDefault(); e.stopPropagation(); location.hash = "lavoro/" + encodeURIComponent(pdh.dataset.slug); return; }
        var c = e.target.closest && e.target.closest(".griglia-lavori a[data-slug]"); if (!c) return;
        var r = $('#elenco-lavori .lavoro[data-slug="' + c.dataset.slug + '"]'); if (!r) return;
        r.scrollIntoView({ block: "center", behavior: "smooth" });
        mostraCardAnteprima(c.dataset.slug);
      }, true);
      aggiornaGrigliaAnteprima();
      // si parte dai filtri e dalle card (il titolo della sezione non cambia da qui)
      var s = d.querySelector(".strumenti-lavori"); if (s) d.defaultView.scrollTo(0, s.getBoundingClientRect().top + d.defaultView.scrollY - 16);
    });
    collegaFormatoAnteprima();
    var tutto = $("#anteprima-tutto");
    if (tutto) tutto.onclick = function () {
      var d = docAnteprima(); if (!d) return;
      var intero = d.documentElement.classList.toggle("mc-tutto");
      tutto.textContent = intero ? "Solo i lavori" : "Mostra tutto il sito";
      if (intero) { var s = d.getElementById("lavori"); if (s) s.scrollIntoView(); }
    };
    var chiudi = $("#anteprima-chiudi");
    if (chiudi) chiudi.onclick = function () { document.body.classList.toggle("senza-anteprima"); chiudi.textContent = document.body.classList.contains("senza-anteprima") ? "Mostra" : "Nascondi"; };
  }
  function sposta(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var x = arr[i]; arr[i] = arr[j]; arr[j] = x; }

  function nuovoLavoro() {
    var slug = "nuovo-" + timbro();
    var l = { slug: slug, titolo: "", comune: "", provincia: "", paese: "IT", anno: String(new Date().getFullYear()), tipologia: "", servizi: [], materiali: [], superficieMq: "", durataGiorni: "", descrizione: "", foto: [], visibile: true };
    lavori().unshift(l);
    S.nuovi[slug] = true; // l'indirizzo della pagina si decide dal titolo e dal comune finché non è pubblicato
    salvaBozza();
    location.hash = "lavoro/" + encodeURIComponent(slug);
  }

  // ---------------------------------------------------------------- LAVORI: anteprima della pagina del lavoro
  // Si carica una pagina lavoro già online come modello (stessa grafica) e se ne riscrive il contenuto con
  // i dati della scheda: ogni modifica si vede subito, anche per un lavoro nuovo non ancora pubblicato.
  function migliaiaN(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
  function pieno(x) { return String(senzaTodo(x) == null ? "" : senzaTodo(x)).trim() !== ""; }
  function htmlLavoro(l) {
    var nomeServizio = function (id) { var s = S.dati[F.servizi].filter(function (x) { return x.id === id; })[0]; return s ? s.nome : id; };
    var t = senzaTodo(l.titolo) || "Titolo del lavoro", co = senzaTodo(l.comune) || "Comune", pr = l.provincia || "PR";
    var voce = function (k, nome, val) { return '<div data-k="' + k + '"><dt>' + nome + '</dt><dd>' + val + '</dd></div>'; };
    var pd = l.primaDopo;
    var testi = S.dati[F.testi];
    return '<a class="torna" href="/#lavori">' + esc(testi.schedaLavoro.torna) + '</a>' +
      '<nav class="crumbs" aria-label="Percorso"><a href="/">Home</a> / <a href="/#lavori">Lavori</a> / ' + esc(t) + '</nav>' +
      '<h1 data-k="titolo">' + esc(t) + ' a ' + esc(co) + ' (' + esc(pr) + ')</h1>' +
      '<dl class="scheda">' +
      voce("comune", "Luogo", esc(co) + " (" + esc(pr) + "), " + (l.paese === "CH" ? "Svizzera" : "Italia")) +
      // come sul sito: un dato vuoto non lascia righe vuote
      (pieno(l.anno) ? voce("anno", "Anno", esc(senzaTodo(l.anno))) : "") +
      (pieno(l.tipologia) ? voce("tipologia", "Tipo di copertura", esc(senzaTodo(l.tipologia))) : "") +
      (pieno(l.superficieMq) ? voce("superficieMq", "Superficie", migliaiaN(senzaTodo(l.superficieMq)) + " m²") : "") +
      (pieno(l.durataGiorni) ? voce("durataGiorni", "Durata del cantiere", esc(senzaTodo(l.durataGiorni)) + " giorni") : "") +
      ((l.materiali || []).length ? voce("materiali", "Materiali", l.materiali.map(esc).join(", ")) : "") +
      '</dl>' +
      (pieno(l.descrizione) ? '<p class="testo" data-k="descrizione">' + esc(senzaTodo(l.descrizione)) + '</p>' : "") +
      (pd ? '<figure class="pd" style="--pos:50%" data-k="primaDopo"><div class="pd-area">' +
        (pd.dopo ? '<img src="' + esc(srcLavoro(pd.dopo)) + '" alt="">' : '<div style="aspect-ratio:3/2;background:#ddd"></div>') +
        (pd.prima ? '<img class="pd-prima" src="' + esc(srcLavoro(pd.prima)) + '" alt="">' : "") +
        '<span class="pd-l pd-l1">Prima</span><span class="pd-l pd-l2">Dopo</span><span class="pd-maniglia" aria-hidden="true"></span></div></figure>' : "") +
      ((l.servizi || []).length ? '<p data-k="servizi">Lavorazioni: ' + l.servizi.map(function (s) { return '<a href="/#' + esc(s) + '">' + esc(nomeServizio(s)) + '</a>'; }).join(", ") + '</p>' : "") +
      // senza prima/dopo (attivo nella scheda) la prima foto va in grande al suo posto, come sul sito
      (!pd && (l.foto || []).length ? '<figure class="foto-grande" data-k="foto"><img src="' + esc(srcLavoro(l.foto[0].file)) + '" alt=""><figcaption>' + esc(senzaTodo(l.foto[0].alt)) + '</figcaption></figure>' : "") +
      ((l.foto || []).slice(pd ? 0 : 1).length ? '<div class="gallery" data-k="foto">' + l.foto.slice(pd ? 0 : 1).map(function (f) {
        return '<figure><img src="' + esc(srcLavoro(f.file)) + '" alt="" width="800" height="600"><figcaption>' + esc(senzaTodo(f.alt)) + '</figcaption></figure>';
      }).join("") + '</div>' : "") +
      '<a class="btn" href="/#contatti">' + esc(testi.schedaLavoro.pulsante) + '</a>';
  }
  // pagina modello: quella del lavoro stesso se è già online, altrimenti un altro lavoro pubblicato
  function paginaModello(l) {
    var online = JSON.parse(S.orig[F.lavori]).filter(function (x) { return x.visibile !== false; });
    var stesso = online.filter(function (x) { return x.slug === l.slug; })[0];
    var m = stesso || online[0];
    return m ? "/lavori/" + encodeURIComponent(m.slug) + "/?anteprima" : null;
  }
  var CAMPO_DA_ANTEPRIMA = { titolo: "#c-titolo", comune: "#c-comune", anno: "#c-anno", tipologia: "#c-tipologia", superficieMq: "#c-superficieMq", durataGiorni: "#c-durataGiorni", materiali: "#c-mat", descrizione: "#c-descrizione", servizi: "[data-servizio]", foto: "#foto", primaDopo: "#pd-foto" };
  var ANTEPRIMA_DA_CAMPO = { titolo: "titolo", comune: "comune", provincia: "comune", paese: "comune", anno: "anno", tipologia: "tipologia", superficieMq: "superficieMq", durataGiorni: "durataGiorni", descrizione: "descrizione" };
  function collegaAnteprimaLavoro(l) {
    anteprima = $("#anteprima-frame"); if (!anteprima) return;
    var pronta = false;
    anteprima.addEventListener("load", function () {
      var d = docAnteprima(); if (!d) return;
      var st = d.createElement("style");
      st.textContent = ".mc-evidenza{outline:3px solid #ffc400!important;outline-offset:4px;border-radius:4px;box-shadow:0 0 0 9px rgba(255,196,0,.28)!important}[data-k]{cursor:pointer}[data-k]:hover{outline:2px dashed #ffc400;outline-offset:3px}footer,.su,.barra-mobile,.skip{display:none!important}@media (max-width:700px){.top{display:none!important}main.job{padding-top:4px}}";
      d.head.appendChild(st);
      d.addEventListener("click", function (e) {
        var k = e.target.closest && e.target.closest("[data-k]");
        e.preventDefault(); e.stopPropagation();
        if (!k || trascinato || e.target.closest(".pd-area")) return; // sul prima/dopo il tocco sposta la linea
        var campo = $(CAMPO_DA_ANTEPRIMA[k.dataset.k], app); if (!campo) return;
        campo.scrollIntoView({ block: "center", behavior: "smooth" });
        if (campo.focus) setTimeout(function () { campo.focus({ preventScroll: true }); }, 250);
      }, true);
      pronta = true;
      aggiornaLavoroAnteprima(l);
    });
    var tutto = $("#anteprima-tutto-box"); if (tutto) tutto.remove();
    var chiudi = $("#anteprima-chiudi");
    if (chiudi) chiudi.onclick = function () { document.body.classList.toggle("senza-anteprima"); chiudi.textContent = document.body.classList.contains("senza-anteprima") ? "Mostra" : "Nascondi"; };
    // ogni modifica nel pannello riscrive la pagina di anteprima
    // (sull'editor di questa scheda, che viene ricreato a ogni apertura: niente ascoltatori che restano appesi)
    var editor = $("main.editor", app);
    editor.addEventListener("input", function () { if (pronta) aggiornaLavoroAnteprima(l); });
    editor.addEventListener("change", function () { if (pronta) aggiornaLavoroAnteprima(l); });
    $$("[data-k]", app).forEach(function (el) {
      el.addEventListener("focus", function () { evidenziaLavoro(ANTEPRIMA_DA_CAMPO[el.dataset.k]); });
    });
    $("#c-mat").addEventListener("focus", function () { evidenziaLavoro("materiali"); });
  }
  function aggiornaLavoroAnteprima(l) {
    var d = docAnteprima(); if (!d) return;
    var main = d.querySelector("main"); if (!main) return;
    var evid = ultimoEvidenziato && ultimoEvidenziato.dataset ? ultimoEvidenziato.dataset.k : null;
    main.innerHTML = htmlLavoro(l);
    collegaPrimaDopoAnteprima(main);
    ultimoEvidenziato = null;
    if (evid) { var el = main.querySelector('[data-k="' + evid + '"]'); if (el) { el.classList.add("mc-evidenza"); ultimoEvidenziato = el; } }
  }
  // prima/dopo dell'anteprima: si trascina la linea (o si tocca un punto) come sul sito
  var trascinato = false;
  function collegaPrimaDopoAnteprima(main) {
    var pd = main.querySelector(".pd"), area = pd && pd.querySelector(".pd-area");
    if (!area) return;
    var giu = false, partenza = 0;
    var porta = function (e) {
      var r = area.getBoundingClientRect();
      pd.style.setProperty("--pos", Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)) + "%");
    };
    area.addEventListener("pointerdown", function (e) { giu = true; trascinato = false; partenza = e.clientX; area.setPointerCapture(e.pointerId); porta(e); });
    area.addEventListener("pointermove", function (e) { if (!giu) return; if (Math.abs(e.clientX - partenza) > 4) trascinato = true; porta(e); });
    var su = function () { giu = false; setTimeout(function () { trascinato = false; }, 0); };
    area.addEventListener("pointerup", su); area.addEventListener("pointercancel", su);
  }
  function evidenziaLavorazione(id) {
    var d = docAnteprima(); if (!d) return;
    var riga = d.querySelector('main [data-k="servizi"]');
    if (!riga) return; // nessuna lavorazione spuntata: la riga non c'è
    var voce = id ? riga.querySelector('a[href="/#' + id + '"]') : null;
    mostraElemento(voce || riga);
  }
  function evidenziaLavoro(k) {
    var d = docAnteprima(); if (!d || !k) return;
    var el = d.querySelector('main [data-k="' + k + '"]'); if (el) mostraElemento(el);
  }

  // ---------------------------------------------------------------- LAVORI: scheda
  function trovaLavoro(slug) { return lavori().filter(function (l) { return l.slug === slug; })[0]; }
  function schermataLavoro(slug) {
    var l = trovaLavoro(slug);
    if (!l) { location.hash = "lavori"; return; }
    var servizi = S.dati[F.servizi];
    var campo = function (k, etichetta, tipo, extra) {
      var v = l[k];
      return '<div class="campo"><label for="c-' + k + '">' + etichetta + (isTodo(v) ? '<span class="da-completare">da completare</span>' : "") + '</label>' +
        (tipo === "area" ? '<textarea id="c-' + k + '" data-k="' + k + '">' + esc(senzaTodo(v)) + '</textarea>'
          : '<input id="c-' + k + '" type="text" data-k="' + k + '" value="' + esc(senzaTodo(v)) + '"' + (extra || "") + '>') + '</div>';
    };
    var modello = paginaModello(l);
    var html = barra(senzaTodo(l.titolo) || "Nuovo lavoro", "#lavori") + '<div class="divisa">' +
      (modello ? htmlAnteprima().replace('src="/?anteprima"', 'src="' + modello + '"').replace("Anteprima di questa parte del sito", "Anteprima della pagina del lavoro") : "") +
      '<main class="contenuto editor">' +
      '<div class="gruppo"><label class="interruttore" style="font-size:16px;color:var(--testo);font-weight:700"><input type="checkbox" id="vis"' + (l.visibile === false ? "" : " checked") + '><span class="pista"></span>Visibile sul sito</label></div>' +
      '<div class="gruppo"><h2>Il lavoro</h2>' +
      campo("titolo", "Titolo", "testo", ' placeholder="Es. Rifacimento copertura capannone"') +
      '<div class="riga">' + campo("comune", "Comune", "testo") + campo("provincia", "Provincia", "testo", ' maxlength="2" autocapitalize="characters" placeholder="BG"') + '</div>' +
      '<div class="riga"><div class="campo"><label for="c-paese">Paese</label><select id="c-paese" data-k="paese"><option value="IT"' + (l.paese !== "CH" ? " selected" : "") + '>Italia</option><option value="CH"' + (l.paese === "CH" ? " selected" : "") + '>Svizzera</option></select></div>' +
      campo("anno", "Anno", "testo", ' inputmode="numeric" maxlength="4"') + '</div>' +
      campo("tipologia", "Tipo di copertura", "testo", ' placeholder="Es. Copertura industriale"') +
      '<div class="riga">' + campo("superficieMq", "Superficie (m²)", "testo", ' inputmode="numeric"') + campo("durataGiorni", "Durata (giorni)", "testo", ' inputmode="numeric"') + '</div>' +
      campo("descrizione", "Descrizione", "area") +
      '<small style="display:block;margin:-10px 0 4px;color:var(--testo-2);font-size:14px">Com\'era il tetto, cosa hai fatto, con quali materiali, com\'è andata. 4–6 frasi.</small>' +
      '</div>' +
      '<div class="gruppo"><h2>Materiali</h2><div class="campo"><label for="c-mat">Uno per riga</label><textarea id="c-mat" style="min-height:90px">' + esc((l.materiali || []).join("\n")) + '</textarea></div></div>' +
      '<div class="gruppo"><h2>Lavorazioni</h2><div class="spunte">' + servizi.map(function (s) {
        return '<label class="spunta"><input type="checkbox" data-servizio="' + esc(s.id) + '"' + ((l.servizi || []).indexOf(s.id) >= 0 ? " checked" : "") + '><span class="spunta-nome">' + esc(s.nome || "Senza nome") + '</span><span class="conta-spunta" data-conta="' + esc(s.id) + '">' + esc(testoConteggio(lavoriConServizio(s.id))) + '</span></label>';
      }).join("") + '</div><a class="link-sezione" href="#testi/servizi" data-vai-lavorazioni>Aggiungi, togli o rinomina le lavorazioni ›</a></div>' +
      '<div class="gruppo"><h2>Foto <small style="font-weight:500;color:var(--testo-2)">(massimo 6, la prima è la copertina)</small></h2><div class="foto-griglia" id="foto"></div></div>' +
      '<div class="gruppo"><h2>Prima e dopo</h2><label class="interruttore" style="font-size:16px;color:var(--testo)"><input type="checkbox" id="pd"' + (l.primaDopo ? " checked" : "") + '><span class="pista"></span>Mostra il confronto prima/dopo</label><p class="nota-pd" id="pd-nota" hidden></p><div id="pd-foto" style="margin-top:14px"></div></div>' +
      '<div class="piede-editor"><a class="btn secondario" href="#lavori">Fatto</a><button class="btn pericolo" id="elimina">Elimina questo lavoro</button></div>' +
      '</main></div>';
    pagina(html);
    if (modello) collegaAnteprimaLavoro(l);

    var aggiornaSlug = function () {
      if (!S.nuovi[l.slug]) return;
      var nuovo = slugify((senzaTodo(l.titolo) || "lavoro") + " " + (senzaTodo(l.comune) || ""));
      if (!nuovo) return;
      var s = nuovo, n = 2;
      while (lavori().some(function (x) { return x !== l && x.slug === s; })) s = nuovo + "-" + n++;
      if (s === l.slug) return;
      delete S.nuovi[l.slug]; l.slug = s; S.nuovi[s] = true;
      history.replaceState(null, "", "#lavoro/" + encodeURIComponent(s));
    };
    $$("[data-k]").forEach(function (el) {
      el.addEventListener("input", function () {
        var k = el.dataset.k, v = el.value;
        if (k === "provincia") { v = v.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2); if (el.value !== v) el.value = v; }
        if (k === "superficieMq" || k === "durataGiorni" || k === "anno") v = v.replace(/[^0-9]/g, "");
        l[k] = v;
        if (k === "titolo" || k === "comune") aggiornaSlug();
        salvaBozza();
      });
    });
    $("#c-mat").addEventListener("input", function (e) { l.materiali = e.target.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean); salvaBozza(); });
    $$("[data-servizio]").forEach(function (c) {
      c.onchange = function () {
        l.servizi = $$("[data-servizio]").filter(function (x) { return x.checked; }).map(function (x) { return x.dataset.servizio; }); salvaBozza();
        $$("[data-conta]").forEach(function (n) { n.textContent = testoConteggio(lavoriConServizio(n.dataset.conta)); });
        // nell'anteprima si evidenzia la riga "Lavorazioni" e, se spuntata, la voce appena toccata
        var id = c.dataset.servizio;
        setTimeout(function () { evidenziaLavorazione(c.checked ? id : null); }, 30);
      };
      c.addEventListener("focus", function () { evidenziaLavorazione(c.checked ? c.dataset.servizio : null); });
    });
    $$("[data-vai-lavorazioni]").forEach(function (a) {
      a.onclick = function (e) {
        e.preventDefault();
        var sez = SEZIONI.filter(function (s) { return s.id === "servizi"; })[0];
        var i = sez.campi.map(function (c) { return c.speciale; }).indexOf("servizi");
        campoDaAprire = { sez: "servizi", chiave: i + "|0|nome" };
        location.hash = "testi/servizi";
      };
    });
    $("#vis").onchange = function (e) { l.visibile = e.target.checked; salvaBozza(); };
    $("#elimina").onclick = function () {
      conferma({
        titolo: "Eliminare questo lavoro?",
        testo: "<b>" + esc(senzaTodo(l.titolo) || "Lavoro senza titolo") + "</b> verrà tolto dal sito insieme alle sue foto quando premi Pubblica.<br><br>Se vuoi solo nasconderlo per un po', spegni l'interruttore \"Visibile sul sito\": così lo puoi riaccendere quando vuoi.",
        conferma: "Elimina il lavoro", annulla: "Tienilo", pericolo: true,
      }).then(function (si) { if (si) eliminaLavoro(); });
    };
    var eliminaLavoro = function () {
      // le foto del lavoro (solo quelle nella cartella dei lavori, non le illustrazioni di esempio) si cancellano alla pubblicazione
      fotoDelLavoro(l).forEach(function (p) { if (!S.fotoNuove[p] && S.elimina.indexOf(p) < 0) S.elimina.push(p); });
      var L = lavori(); L.splice(L.indexOf(l), 1);
      delete S.nuovi[l.slug];
      salvaBozza();
      location.hash = "lavori";
    };
    disegnaFotoLavoro(l);
    disegnaPrimaDopo(l);
    aggiornaNotaPd(l);
    var ed = $("main.editor", app);
    ed.addEventListener("change", function () { aggiornaNotaPd(l); });
    $("#pd").onchange = function (e) {
      if (e.target.checked) l.primaDopo = { prima: "", dopo: "", alt: "La stessa copertura prima e dopo l'intervento" };
      else delete l.primaDopo;
      salvaBozza(); disegnaPrimaDopo(l);
    };
  }
  function fotoDelLavoro(l) {
    var p = (l.foto || []).map(function (f) { return f.file; });
    if (l.primaDopo) p.push(l.primaDopo.prima, l.primaDopo.dopo);
    return p.filter(function (f) { return f && f.indexOf("..") < 0; }).map(function (f) { return "assets/lavori/" + f; });
  }
  function srcLavoro(file) { return srcFoto("assets/lavori/" + file).replace("/assets/lavori/../", "/assets/"); }

  function disegnaFotoLavoro(l) {
    var box = $("#foto"); var foto = l.foto || (l.foto = []);
    var html = foto.map(function (f, i) {
      return '<figure><img src="' + esc(srcLavoro(f.file)) + '" alt="">' + (i === 0 ? '<figcaption>Copertina</figcaption>' : "") +
        '<div class="comandi-foto">' + (i > 0 ? '<button data-prima="' + i + '" aria-label="Metti prima">←</button>' : "") + '<button data-togli="' + i + '" aria-label="Togli foto">✕</button></div></figure>';
    }).join("");
    if (foto.length < 6) html += '<label class="aggiungi-foto"><input type="file" accept="image/*" multiple>+ Aggiungi foto</label>';
    box.innerHTML = html;
    var inp = $("input[type=file]", box);
    if (inp) inp.onchange = function () {
      var files = Array.prototype.slice.call(inp.files, 0, 6 - foto.length);
      if (inp.files.length > files.length) avviso("Ogni lavoro può avere al massimo 6 foto: ne aggiungo " + files.length + ".", "Troppe foto");
      box.classList.add("in-lavorazione");
      files.reduce(function (p, file) {
        return p.then(function () {
          return caricaFoto(file, "assets/lavori/", l.slug.replace(/^nuovo-/, "lavoro-"), [{ larghezza: 1600 }]).then(function (perc) {
            foto.push({ file: perc.replace("assets/lavori/", ""), alt: senzaTodo(l.titolo) || "Copertura" });
          });
        });
      }, Promise.resolve()).catch(function (e) { avviso(e.message, "Foto non caricata"); }).then(function () {
        box.classList.remove("in-lavorazione"); salvaBozza(); disegnaFotoLavoro(l); aggiornaLavoroAnteprima(l);
      });
    };
    $$("[data-togli]", box).forEach(function (b) {
      b.onclick = function () {
        var f = foto[+b.dataset.togli];
        var p = "assets/lavori/" + f.file;
        if (f.file.indexOf("..") < 0 && !S.fotoNuove[p] && S.elimina.indexOf(p) < 0) S.elimina.push(p);
        foto.splice(+b.dataset.togli, 1); salvaBozza(); disegnaFotoLavoro(l); aggiornaLavoroAnteprima(l);
      };
    });
    $$("[data-prima]", box).forEach(function (b) { b.onclick = function () { sposta(foto, +b.dataset.prima, -1); salvaBozza(); disegnaFotoLavoro(l); aggiornaLavoroAnteprima(l); }; });
  }
  // sotto l'interruttore del prima/dopo: dice se questo confronto è quello che si vede in home, e come farlo diventare
  function aggiornaNotaPd(l) {
    var p = $("#pd-nota"); if (!p) return;
    var h = lavoroPdHome(), t = "";
    if (!l.primaDopo) t = "";
    else if (l.visibile === false) t = "Il lavoro è spento: il confronto non si vede sul sito.";
    else if (!l.primaDopo.prima || !l.primaDopo.dopo) t = "Aggiungi tutte e due le foto: solo allora il confronto si vede sul sito.";
    else if (h === l) t = "Questo confronto si vede anche in home, perché è il primo lavoro acceso con il prima/dopo.";
    else if (h) t = "In home si vede il prima/dopo di \u201c" + (senzaTodo(h.titolo) || "un altro lavoro") + "\u201d: per mostrare questo, sposta il lavoro più in alto nella lista.";
    p.textContent = t; p.hidden = !t;
    p.classList.toggle("in-home", h === l);
  }
  function disegnaPrimaDopo(l) {
    aggiornaNotaPd(l);
    var box = $("#pd-foto");
    if (!l.primaDopo) { box.innerHTML = ""; return; }
    var pd = l.primaDopo;
    var una = function (k, nome) {
      return '<div class="campo"><span class="etichetta">' + nome + '</span><div class="foto-singola">' +
        (pd[k] ? '<img src="' + esc(srcLavoro(pd[k])) + '" alt="">' : '<span class="aggiungi-foto" style="width:120px">Nessuna</span>') +
        '<label class="btn secondario piccolo"><input type="file" accept="image/*" data-pd="' + k + '" hidden>' + (pd[k] ? "Cambia foto" : "Scegli foto") + '</label></div></div>';
    };
    box.innerHTML = una("prima", "Prima") + una("dopo", "Dopo") +
      '<small style="color:var(--testo-2);font-size:14px">Scatta le due foto dallo stesso punto e con la stessa inquadratura: sul sito si confrontano trascinando una linea.</small>';
    $$("[data-pd]", box).forEach(function (inp) {
      inp.onchange = function () {
        var k = inp.dataset.pd, file = inp.files[0]; if (!file) return;
        box.classList.add("in-lavorazione");
        caricaFoto(file, "assets/lavori/", l.slug.replace(/^nuovo-/, "lavoro-") + "-" + k, [{ larghezza: 1800 }]).then(function (perc) {
          var vecchia = pd[k] ? "assets/lavori/" + pd[k] : null;
          if (vecchia && pd[k].indexOf("..") < 0 && !S.fotoNuove[vecchia] && S.elimina.indexOf(vecchia) < 0) S.elimina.push(vecchia);
          pd[k] = perc.replace("assets/lavori/", "");
          salvaBozza();
        }).catch(function (e) { avviso(e.message, "Foto non caricata"); }).then(function () { box.classList.remove("in-lavorazione"); disegnaPrimaDopo(l); aggiornaLavoroAnteprima(l); });
      };
    });
  }

  // ---------------------------------------------------------------- TESTI E FOTO
  // Ogni sezione elenca i suoi campi: file, percorso nel file, etichetta, tipo.
  // tipi: testo, area, si (sì/no), elenco (righe di testo), lista (voci con sottocampi), foto
  var T = F.testi, C = F.config;
  // "sel" = dove si trova il testo nella pagina del sito (anteprima a fianco); "modo" = come si aggiorna:
  //   testo (predefinito), ultimo (solo l'ultimo pezzo di testo, es. h1 dopo la parola grande), grassetto (**…**),
  //   alt, img (src e srcset), sfondo (background-image), elenco (voci separate da ", " o " e "), punti (lista con grassetto)
  // "parte": cosa mostra l'anteprima di quella sezione (il resto del sito resta nascosto)
  var PARTI = {
    apertura: { mostra: [".top", ".hero"] },
    servizi: { mostra: [".top", "#servizi"], menu: true },
    lavori: { mostra: [".top", "#lavori"], menu: true },
    grigliaLavori: { mostra: ["#lavori"] },
    chi: { mostra: [".top", "#chi"], menu: true },
    zone: { mostra: [".top", "#zone"], nascondi: ["#faq"], menu: true },
    faq: { mostra: ["#zone"], nascondi: ["#zone > .wrap > .due-col:first-child"] },
    contatti: { mostra: [".top", "#contatti"], menu: true },
    altro: { mostra: [".top", ".hero", ".barra-mobile"] },
  };
  var SEZIONI = [
    { id: "apertura", nome: "Apertura", nota: "La prima schermata del sito", campi: [
      { f: T, p: "apertura.titoloEvidenza", l: "Titolo: prima parola (grande)", sel: ".hero h1 .h1-parola" },
      { f: T, p: "apertura.titoloResto", l: "Titolo: il resto", sel: ".hero h1", modo: "ultimo" },
      { f: T, p: "apertura.testo", l: "Testo", t: "area", sel: ".hero .lead" },
      { f: T, p: "apertura.pulsantePrincipale", l: "Pulsante verde", sel: ".hero .cta .btn:not(.contorno)" },
      { f: T, p: "apertura.pulsanteSecondario", l: "Pulsante con il bordo", sel: ".hero .cta .btn.contorno" },
      { f: T, p: "apertura.punti", l: "Punti sotto i pulsanti", t: "lista", voce: { testo: "" }, sel: ".hero .fatti li", modo: "punti", sotto: [{ p: "testo", l: "Testo" }, { p: "evidenza", l: "In grassetto", t: "si" }] },
      { f: T, p: "apertura.foto", l: "Foto di sfondo", t: "foto", rel: "assets/", cartella: "assets/foto/", nome: "apertura", misure: [{ larghezza: 2000 }], nota: "Meglio una foto orizzontale e scura: il testo bianco ci va sopra.", sel: ".hero-bg", modo: "sfondo" },
    ] },
    { id: "servizi", nome: "Servizi", nota: "Titolo, tre riquadri con foto, strati del tetto, elenco dei servizi", campi: [
      { f: T, p: "header.menu.servizi", l: "Voce nel menu in alto", sel: ".top .nav a[href='/#servizi']", nota: "Il nome di questa sezione nel menu del sito (si vede sul computer)." },
      { f: T, p: "servizi.titolo", l: "Titolo della sezione", sel: "#servizi .testata h2" },
      { f: T, p: "servizi.testo", l: "Testo", t: "area", sel: "#servizi .testata p" },
      { f: T, p: "servizi.ambiti", l: "I tre riquadri con foto", t: "lista", fissa: true, sel: "#servizi .ambito", sotto: [
        { p: "titolo", l: "Titolo", sel: "h3" }, { p: "testo", l: "Testo", t: "area", sel: "p" },
        { p: "foto", l: "Foto", t: "foto", rel: "assets/", cartella: "assets/foto/", nome: "ambito", misure: [{ larghezza: 1800 }, { larghezza: 900, suffisso: "-900" }], sel: "img", modo: "img" },
        { p: "alt", l: "Cosa si vede nella foto (per Google e per chi non vede)", sel: "img", modo: "alt" }] },
      { f: T, p: "servizi.notaImmagini", l: "Nota sotto le foto", nota: "Se le foto sono vere, puoi cancellare \"Immagini illustrative.\"", sel: "#servizi .nota-img" },
      { f: T, p: "servizi.stratiTitolo", l: "Strati del tetto: titolo", sel: "#servizi .strati-blocco h3" },
      { f: T, p: "servizi.stratiTesto", l: "Strati del tetto: testo", t: "area", sel: "#servizi .strati-blocco > div > p" },
      { f: T, p: "servizi.strati", l: "Nomi degli strati, dall'alto in basso", t: "elenco", fissa: true, sel: "#servizi .sezione .l" },
      { f: F.servizi, p: "", l: "Lavorazioni (elenco dei servizi)", t: "lista", speciale: "servizi", voce: { id: "", nome: "", breve: "", testo: "", gruppo: "" }, sel: "#servizi .elenco-servizi li",
        nota: "Sono anche le voci che spunti in ogni lavoro. Accanto a ognuna vedi quanti lavori la usano.",
        sotto: [{ p: "nome", l: "Nome", sel: "h4" }, { p: "breve", l: "Riga breve (sul sito)", sel: "p" }, { p: "testo", l: "Descrizione completa (per Google e motori AI: non si vede sulla pagina)", t: "area" },
          { p: "gruppo", l: "Gruppo nei filtri dei lavori", elencoValori: function () { return gruppiServizi(); }, nota: "I lavori in home si filtrano per gruppo. Scegline uno esistente o scrivine uno nuovo." }] },
    ] },
    { id: "lavori", nome: "Sezione lavori", nota: "Titolo e scritte della sezione (i lavori si gestiscono nella scheda Lavori)", campi: [
      { f: T, p: "header.menu.lavori", l: "Voce nel menu in alto", sel: ".top .nav a[href='/#lavori']", nota: "Il nome di questa sezione nel menu del sito (si vede sul computer)." },
      { f: T, p: "lavori.titolo", l: "Titolo", sel: "#lavori .testata h2" },
      { f: T, p: "lavori.primaDopoTesto", l: "Testo accanto al prima/dopo", t: "area", sel: "#lavori .pd-t", nota: "Vale per qualsiasi lavoro finisca in home: è il primo lavoro acceso con il prima/dopo, nell'ordine della scheda Lavori." },
      { f: T, p: "lavori.primaDopoLink", l: "Link accanto al prima/dopo", sel: "#lavori .pd-testo a" },
      { f: T, p: "lavori.mostraAltri", l: "Pulsante \"mostra altri\"", sel: "#lavori [data-mostra-altri]" },
    ] },
    { id: "chi", nome: "Il mio lavoro", nota: "Chi sei, la tua foto e i numeri", campi: [
      { f: T, p: "header.menu.chi", l: "Voce nel menu in alto", sel: ".top .nav a[href='/#chi']", nota: "Il nome di questa sezione nel menu del sito (si vede sul computer)." },
      { f: F.chi, p: "titolo", l: "Titolo", sel: "#chi h2" },
      { f: F.chi, p: "paragrafi", l: "Paragrafi", t: "elenco", area: true, nota: "Per il grassetto scrivi **così**.", sel: "#chi .chi > div > p", modo: "grassetto" },
      { f: F.chi, p: "fatti", l: "Numeri", t: "lista", voce: { valore: "", etichetta: "" }, sel: "#chi .chi-fatti > div", sotto: [{ p: "valore", l: "Numero (es. 15)", sel: "dt" }, { p: "etichetta", l: "Cosa indica (es. anni sulle coperture)", sel: "dd" }] },
      { f: F.chi, p: "foto", l: "Foto", t: "foto", rel: "assets/", cartella: "assets/foto/", nome: "marcello", misure: [{ larghezza: 1200 }, { larghezza: 700, suffisso: "-700" }], nota: "Sul sito si vede in un cerchio: meglio una foto verticale.", sel: "#chi .chi-foto img", modo: "img" },
      { f: F.chi, p: "fotoAlt", l: "Cosa si vede nella foto", sel: "#chi .chi-foto img", modo: "alt" },
    ] },
    { id: "zone", nome: "Zone", nota: "Regioni, cantoni e province", campi: [
      { f: T, p: "header.menu.zone", l: "Voce nel menu in alto", sel: ".top .nav a[href='/#zone']", nota: "Il nome di questa sezione nel menu del sito (si vede sul computer)." },
      { f: T, p: "zone.titolo", l: "Titolo", sel: "#zone .due-col:first-child h2" },
      { f: C, p: "zone.italia", l: "Regioni in Italia", t: "elenco", sel: "#zone .z-it", modo: "elenco" },
      { f: C, p: "zone.svizzera", l: "Cantoni in Svizzera", t: "elenco", sel: "#zone .z-ch", modo: "elenco", congiunzione: " e " },
      { f: T, p: "zone.base", l: "Frase sulla sede", t: "area", sel: "#zone .z-base" },
      { f: T, p: "zone.province", l: "Frase prima delle province", sel: "#zone .z-prov-t" },
      { f: C, p: "province", l: "Province dove lavori più spesso", t: "elenco", sel: "#zone .z-prov", modo: "elenco" },
    ] },
    { id: "faq", nome: "Domande frequenti", nota: "Aggiungi, correggi o togli domande", campi: [
      { f: T, p: "faq.titolo", l: "Titolo", sel: "#faq h2" },
      { f: F.faq, p: "", l: "Domande", t: "lista", voce: { d: "", r: "" }, sel: "#faq details", sotto: [{ p: "d", l: "Domanda", sel: "summary" }, { p: "r", l: "Risposta", t: "area", sel: "p", apri: true }] },
    ] },
    { id: "contatti", nome: "Contatti", nota: "Telefono, email, modulo", campi: [
      { f: T, p: "header.menu.contatti", l: "Voce nel menu in alto", sel: ".top .nav a[href='/#contatti']", nota: "Il nome di questa sezione nel menu del sito (si vede sul computer)." },
      { f: C, p: "telefono", l: "Telefono (come si legge)", tipoInput: "tel", sel: "#contatti .recapiti .tel" },
      { f: C, p: "whatsapp", l: "Numero WhatsApp (solo cifre, con 39 davanti)", tipoInput: "tel", sel: "#contatti .recapiti ul li:first-child a", modo: "nessuno" },
      { f: C, p: "email", l: "Email", tipoInput: "email", sel: "#contatti .recapiti a[href^='mailto']" },
      { f: T, p: "contatti.titolo", l: "Titolo", sel: "#contatti .testata h2" },
      { f: T, p: "contatti.testo", l: "Testo", t: "area", sel: "#contatti .testata p" },
      { f: T, p: "contatti.chiamare", l: "Titolo sopra il telefono", sel: "#contatti .recapiti h3" },
      { f: T, p: "contatti.invia", l: "Pulsante del modulo", sel: "#modulo button[type=submit]" },
      { f: T, p: "messaggioWhatsapp", l: "Messaggio già scritto su WhatsApp", t: "area", nota: "Non si vede sulla pagina: è il testo che compare quando si apre WhatsApp." },
    ] },
    { id: "altro", nome: "Altri testi", nota: "Header, barra in basso, titolo su Google", campi: [
      { f: T, p: "header.sottotitolo", l: "Scritta sotto il nome, in alto", sel: ".top .brand small" },
      { f: T, p: "header.pulsante", l: "Pulsante in alto", sel: ".top .azioni-top .btn" },
      { f: T, p: "barraMobile.whatsapp", l: "Barra in basso (telefono): WhatsApp", sel: ".barra-mobile .wa", modo: "ultimo", mobile: true, nota: "Si vede solo sul telefono: l'anteprima passa da sola al formato telefono." },
      { f: T, p: "barraMobile.preventivo", l: "Barra in basso (telefono): preventivo", sel: ".barra-mobile .prev", mobile: true },
      { f: T, p: "schedaLavoro.pulsante", l: "Pulsante in fondo a ogni lavoro", nota: "Si vede nelle pagine dei singoli lavori." },
      { f: T, p: "seo.titolo", l: "Titolo su Google", nota: "Massimo 60 caratteri: oltre, Google lo taglia. Non si vede sulla pagina." },
      { f: T, p: "seo.descrizione", l: "Descrizione su Google", t: "area", nota: "Massimo 155 caratteri. Non si vede sulla pagina." },
    ] },
  ];

  // ---------------------------------------------------------------- ANTEPRIMA: il sito vero a fianco
  // La pagina del sito è caricata in un riquadro (stesso indirizzo, quindi il pannello può toccarne il
  // contenuto): ogni modifica si vede subito, e toccando un campo la pagina scorre fino al punto e lo evidenzia.
  var anteprima = null; // iframe
  function docAnteprima() { try { return anteprima && anteprima.contentDocument && anteprima.contentDocument.readyState !== "loading" ? anteprima.contentDocument : null; } catch (e) { return null; } }
  function htmlAnteprima() {
    return '<aside class="anteprima" id="anteprima"><div class="anteprima-barra"><span>Anteprima di questa parte del sito</span><span><span class="formato solo-computer" id="anteprima-formato" role="group" aria-label="Formato dell\'anteprima">' +
      '<button type="button" data-formato="computer" aria-label="Vedi come su computer" title="Computer"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 20h8M12 16v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>' +
      '<button type="button" data-formato="telefono" aria-label="Vedi come su telefono" title="Telefono"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11 18.5h2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></span>' +
      '<span id="anteprima-tutto-box"><button type="button" class="link" id="anteprima-tutto">Mostra tutto il sito</button> · </span><button type="button" class="link" id="anteprima-chiudi">Nascondi</button></span></div>' +
      '<iframe src="/?anteprima" title="Anteprima del sito" id="anteprima-frame"></iframe></aside>';
  }
  function collegaAnteprima(sez) {
    anteprima = $("#anteprima-frame");
    if (!anteprima) return;
    anteprima.addEventListener("load", function () {
      var d = docAnteprima(); if (!d) return;
      // nell'anteprima tutto è già visibile (niente comparse allo scroll) e i link non portano via
      var st = d.createElement("style");
      st.textContent = "[data-mc]{cursor:pointer}[data-mc]:hover{outline:2px dashed #ffc400;outline-offset:3px}[data-rivela]{opacity:1!important;transform:none!important}.mc-evidenza{outline:3px solid #ffc400!important;outline-offset:4px;border-radius:4px;box-shadow:0 0 0 9px rgba(255,196,0,.28)!important;transition:outline-color .3s,box-shadow .3s}html{scroll-behavior:smooth}";
      d.head.appendChild(st);
      soloLaParte(d, sez.id);
      // toccando un testo nel sito si apre il suo campo nel pannello (anche se è in un'altra sezione)
      d.addEventListener("click", function (e) {
        var trovato = campoDalSito(e.target);
        if (trovato || e.target.closest("a, button, summary")) { e.preventDefault(); e.stopPropagation(); }
        if (trovato) apriCampo(trovato);
      }, true);
      segnaCliccabili(d);
      // se un campo era già selezionato prima che l'anteprima fosse pronta, si va subito a quel punto
      var attivo = document.activeElement;
      if (attivo && (attivo.dataset.campo || attivo.dataset.elenco)) mostraNellAnteprima(sez, attivo.dataset.campo || attivo.dataset.elenco, attivo.dataset.elenco ? +attivo.dataset.i : null);
      sez.campi.forEach(function (c, i) { aggiornaAnteprima(sez, String(i)); });
    });
    var tutto = $("#anteprima-tutto");
    if (tutto) tutto.onclick = function () {
      var d = docAnteprima(); if (!d) return;
      var intero = d.documentElement.classList.toggle("mc-tutto");
      tutto.textContent = intero ? "Solo questa parte" : "Mostra tutto il sito";
      $("#anteprima .anteprima-barra span").textContent = intero ? "Anteprima del sito" : "Anteprima di questa parte del sito";
      if (ultimoEvidenziato) mostraNellAnteprima(sez, null);
    };
    var chiudi = $("#anteprima-chiudi");
    if (chiudi) chiudi.onclick = function () { document.body.classList.toggle("senza-anteprima"); chiudi.textContent = document.body.classList.contains("senza-anteprima") ? "Mostra" : "Nascondi"; };
  }
  // nell'anteprima si vede solo la parte del sito che si sta modificando: niente da scorrere a vuoto
  function soloLaParte(d, id) {
    var parte = PARTI[id]; if (!parte) return;
    var P = "html:not(.mc-tutto) ", m = parte.mostra;
    var sezioni = m.filter(function (s) { return s !== ".top" && s !== ".barra-mobile"; });
    var nascondi = [P + "main>section" + sezioni.map(function (s) { return ":not(" + s + ")"; }).join(""), P + "footer", P + ".su", P + ".skip"];
    if (m.indexOf(".top") < 0) nascondi.push(P + ".top");
    if (m.indexOf(".barra-mobile") < 0) nascondi.push(P + ".barra-mobile");
    (parte.nascondi || []).forEach(function (s) { nascondi.push(P + s); });
    var st = d.createElement("style");
    st.textContent = nascondi.join(",") + "{display:none!important}" +
      (m.indexOf(".barra-mobile") >= 0 ? P + ".barra-mobile{transform:none!important}" : "") +
      // senza l'header sopra, l'apertura non deve più infilarsi sotto di lui
      (m.indexOf(".top") < 0 ? P + ".hero{margin-top:0!important}" : "") +
      P + "#zone{padding-top:48px!important}" +
      // il menu del sito sugli schermi stretti è nascosto: nelle sezioni che ne modificano una voce lo si mostra lo stesso
      (parte.menu ? "@media (max-width:980px){" + P + ".top .nav{display:flex!important;flex-wrap:wrap;gap:4px 14px;font-size:13px}" + P + ".top .wrap{flex-wrap:wrap;row-gap:6px;padding-bottom:8px}" + P + ".top .azioni-top{display:none!important}}" : "");
    d.head.appendChild(st);
    d.defaultView.scrollTo(0, 0);
  }
  function trovaNellAnteprima(sez, chiave) {
    var d = docAnteprima(); if (!d) return null;
    var parti = chiave.split("|"), c = sez.campi[+parti[0]];
    if (!c || !c.sel) return null;
    if (parti.length === 1) return { c: c, el: d.querySelector(c.sel), tutti: d.querySelectorAll(c.sel) };
    var voce = d.querySelectorAll(c.sel)[+parti[1]];
    var sub = c.sotto.filter(function (s) { return s.p === parti[2]; })[0];
    if (!voce || !sub) return { c: sub, el: voce || null };
    return { c: sub, el: sub.sel ? voce.querySelector(sub.sel) : voce, voce: voce };
  }
  function srcRel(c, v) { return v && !isTodo(v) ? srcFoto(c.rel + v) : ""; }
  function scriviNelSito(c, el, v) {
    if (!el || !c || c.modo === "nessuno") return;
    var testo = senzaTodo(v);
    var modo = c.modo || (c.t === "foto" ? "img" : "testo");
    if (modo === "testo") el.textContent = testo;
    else if (modo === "ultimo") { var n = el.lastChild; if (n && n.nodeType === 3) n.textContent = " " + testo; else el.appendChild(el.ownerDocument.createTextNode(" " + testo)); }
    else if (modo === "grassetto") el.innerHTML = esc(testo).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    else if (modo === "alt") el.setAttribute("alt", testo);
    else if (modo === "img") { var s = srcRel(c, v); if (s) { el.src = s; el.removeAttribute("srcset"); } }
    else if (modo === "sfondo") { var s2 = srcRel(c, v); if (s2) el.style.backgroundImage = "url('" + s2 + "')"; }
  }
  // porta la pagina del sito allo stato della bozza per un campo (e per le liste: stesso numero di voci)
  function aggiornaAnteprima(sez, chiave) {
    var d = docAnteprima(); if (!d) return;
    var parti = chiave.split("|"), c = sez.campi[+parti[0]];
    if (!c || !c.sel) return;
    var v = valore(c.f, c.p);
    if (parti.length > 1) { var r = trovaNellAnteprima(sez, chiave); if (r) scriviNelSito(r.c, r.el, v[+parti[1]][parti[2]]); return; }
    if (c.t === "elenco" && c.modo === "elenco") {
      var el = d.querySelector(c.sel); if (el) el.textContent = (v || []).map(senzaTodo).join(c.congiunzione ? ", " : ", ").replace(/, ([^,]*)$/, c.congiunzione ? c.congiunzione + "$1" : ", $1");
      return;
    }
    if (c.t === "elenco" || c.t === "lista") {
      var nodi = Array.prototype.slice.call(d.querySelectorAll(c.sel)), arr = v || [];
      // stesso numero di voci: si clona l'ultima o si tolgono quelle in più
      while (nodi.length < arr.length && nodi.length) { var nuovo = nodi[nodi.length - 1].cloneNode(true); nuovo.classList.remove("mc-evidenza"); nodi[nodi.length - 1].after(nuovo); nodi.push(nuovo); }
      while (nodi.length > arr.length) nodi.pop().remove();
      arr.forEach(function (x, i) {
        if (c.t === "elenco") return scriviNelSito(c, nodi[i], x);
        if (c.modo === "punti") { nodi[i].innerHTML = x.evidenza ? "<b>" + esc(senzaTodo(x.testo)) + "</b>" : esc(senzaTodo(x.testo)); return; }
        c.sotto.forEach(function (s) { if (s.sel !== undefined) scriviNelSito(s, s.sel ? nodi[i].querySelector(s.sel) : nodi[i], x[s.p]); });
      });
      return;
    }
    scriviNelSito(c, d.querySelector(c.sel), v);
  }
  // dal sito al pannello: quale campo (sezione, chiave, indice) corrisponde all'elemento toccato
  function campoDalSito(nodo) {
    var d = docAnteprima(); if (!d || !nodo || !nodo.closest) return null;
    var migliore = null, profondita = -1;
    var prova = function (el, risultato) {
      if (!el || !el.contains(nodo)) return;
      var p = 0, x = el; while (x) { p++; x = x.parentElement; }
      if (p > profondita) { profondita = p; migliore = risultato; }
    };
    SEZIONI.forEach(function (sez) {
      sez.campi.forEach(function (c, i) {
        if (!c.sel) return;
        var k = String(i);
        if (c.t === "lista") {
          Array.prototype.forEach.call(d.querySelectorAll(c.sel), function (voce, n) {
            if (c.modo === "punti") return prova(voce, { sez: sez.id, chiave: k + "|" + n + "|testo" });
            c.sotto.forEach(function (s) {
              if (s.sel === undefined || s.modo === "alt") return;
              prova(s.sel ? voce.querySelector(s.sel) : voce, { sez: sez.id, chiave: k + "|" + n + "|" + s.p });
            });
          });
        } else if (c.t === "elenco" && c.modo !== "elenco") {
          Array.prototype.forEach.call(d.querySelectorAll(c.sel), function (el, n) { prova(el, { sez: sez.id, elenco: k, i: n }); });
        } else if (c.t === "elenco") {
          prova(d.querySelector(c.sel), { sez: sez.id, elenco: k, i: 0 });
        } else if (c.modo !== "alt" && c.modo !== "nessuno") {
          prova(d.querySelector(c.sel), { sez: sez.id, chiave: k });
        }
      });
    });
    return migliore;
  }
  var campoDaAprire = null;
  function apriCampo(t) {
    var attuale = (location.hash.split("/")[1] || "");
    if (t.sez !== attuale) { campoDaAprire = t; location.hash = "testi/" + t.sez; return; }
    var el = t.elenco !== undefined ? $$('[data-elenco="' + t.elenco + '"]', app)[t.i] : $('[data-campo="' + t.chiave + '"]', app);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    setTimeout(function () { el.focus({ preventScroll: true }); if (el.select && el.type !== "file") { var n = el.value.length; try { el.setSelectionRange(n, n); } catch (e) {} } }, 250);
  }
  function segnaCliccabili(d) {
    SEZIONI.forEach(function (sez) {
      sez.campi.forEach(function (c) {
        if (!c.sel || c.modo === "alt" || c.modo === "nessuno") return;
        Array.prototype.forEach.call(d.querySelectorAll(c.sel), function (el) {
          if (c.t === "lista" && c.modo !== "punti") c.sotto.forEach(function (s) { var x = s.sel ? el.querySelector(s.sel) : null; if (x && s.modo !== "alt") x.setAttribute("data-mc", ""); });
          else el.setAttribute("data-mc", "");
        });
      });
    });
  }
  var ultimoEvidenziato = null;
  function mostraNellAnteprima(sez, chiave, indice) {
    if (chiave === null) { if (ultimoEvidenziato) { var u = ultimoEvidenziato; ultimoEvidenziato = null; u.classList.remove("mc-evidenza"); return mostraElemento(u); } return; }
    var r = trovaNellAnteprima(sez, chiave); if (!r) return;
    var el = r.el;
    if (r.tutti && indice != null) el = r.tutti[indice] || el;
    if (r.c && r.c.apri && r.voce) r.voce.open = true;
    if (!el) return;
    mostraElemento(el);
  }
  function mostraElemento(el) {
    // elementi nascosti (es. pulsante "mostra altri"): si evidenzia il contenitore
    var bersaglio = el.offsetParent || el.getClientRects().length ? el : (el.parentElement || el);
    // la barra in basso del telefono nel sito compare solo dopo lo scroll: per i suoi testi la si mostra
    var barraSito = bersaglio.closest && bersaglio.closest(".barra-mobile");
    if (barraSito) barraSito.classList.add("visibile");
    if (ultimoEvidenziato) ultimoEvidenziato.classList.remove("mc-evidenza");
    bersaglio.classList.add("mc-evidenza"); ultimoEvidenziato = bersaglio;
    // si fa scorrere solo la pagina dentro l'anteprima: scrollIntoView sposterebbe anche il pannello intorno
    var w = bersaglio.ownerDocument.defaultView, r = bersaglio.getBoundingClientRect();
    var y = r.top + w.scrollY - (w.innerHeight - Math.min(r.height, w.innerHeight)) / 2;
    if (Math.abs(r.top + r.height / 2 - w.innerHeight / 2) > 40) w.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
  }

  // ---------------------------------------------------------------- lavorazioni: conteggi e gruppi
  function lavoriConServizio(id) { return lavori().filter(function (l) { return (l.servizi || []).indexOf(id) >= 0; }).length; }
  function gruppiServizi() {
    var g = []; S.dati[F.servizi].forEach(function (s) { if (s.gruppo && g.indexOf(s.gruppo) < 0) g.push(s.gruppo); }); return g;
  }
  function testoConteggio(n) { return n === 0 ? "nessun lavoro" : n === 1 ? "1 lavoro" : n + " lavori"; }
  // l'identificativo di una lavorazione nuova nasce dal nome (serve per l'ancora #… del sito); quelle esistenti non cambiano
  function idServizio(voce) {
    if (voce.id && !S.nuovi["servizio:" + voce.id]) return;
    if (voce.id) delete S.nuovi["servizio:" + voce.id];
    var base = slugify(voce.nome || "") || "servizio", id = base, n = 2;
    while (S.dati[F.servizi].some(function (x) { return x !== voce && x.id === id; })) id = base + "-" + n++;
    var vecchio = voce.id;
    if (vecchio && vecchio !== id) lavori().forEach(function (l) { l.servizi = (l.servizi || []).map(function (x) { return x === vecchio ? id : x; }); });
    voce.id = id; S.nuovi["servizio:" + id] = true;
  }

  function schermataTesti() {
    pagina(barra("Pannello") + schede("testi") + '<main class="contenuto"><div class="sezioni">' +
      SEZIONI.map(function (s) { return '<a href="#testi/' + s.id + '"><div>' + esc(s.nome) + '<br><span>' + esc(s.nota) + '</span></div>›</a>'; }).join("") +
      '</div></main>');
  }

  // valore del campo (percorso vuoto = l'intero file)
  function valore(f, p) { return p ? leggi(S.dati[f], p) : S.dati[f]; }
  function imposta(f, p, v) { if (p) scrivi(S.dati[f], p, v); else S.dati[f] = v; }

  var progressivo = 0;
  function htmlCampo(c, v, chiave) {
    var id = "f" + (++progressivo);
    var etichetta = esc(c.l) + (isTodo(v) ? '<span class="da-completare">da completare</span>' : "");
    var nota = c.nota ? "<small>" + esc(c.nota) + "</small>" : "";
    var t = c.t || "testo";
    if (t === "area") return '<div class="campo"><label for="' + id + '">' + etichetta + '</label><textarea id="' + id + '" data-campo="' + chiave + '">' + esc(senzaTodo(v)) + '</textarea>' + nota + '</div>';
    if (t === "si") return '<div class="campo"><label class="interruttore" style="font-size:15px;color:var(--testo)"><input type="checkbox" data-campo="' + chiave + '"' + (v ? " checked" : "") + '><span class="pista"></span>' + esc(c.l) + '</label></div>';
    if (t === "foto") {
      var src = v && !isTodo(v) ? srcFoto(c.rel + v) : "";
      return '<div class="campo"><span class="etichetta">' + etichetta + '</span><div class="foto-singola">' +
        (src ? '<img src="' + esc(src) + '" alt="">' : '<span class="aggiungi-foto" style="width:120px">Nessuna</span>') +
        '<label class="btn secondario piccolo"><input type="file" accept="image/*" data-campo="' + chiave + '" hidden>' + (src ? "Cambia foto" : "Scegli foto") + '</label></div>' + nota + '</div>';
    }
    if (t === "elenco") {
      var righe = (v || []).map(function (x, i) {
        return '<div class="voce-lista">' + (c.area ? '<textarea data-elenco="' + chiave + '" data-i="' + i + '">' + esc(senzaTodo(x)) + '</textarea>' : '<input type="text" data-elenco="' + chiave + '" data-i="' + i + '" value="' + esc(senzaTodo(x)) + '">') +
          (c.fissa ? "" : '<div class="comandi"><button class="icona" data-l-su="' + chiave + '" data-i="' + i + '"' + (i === 0 ? " disabled" : "") + ' aria-label="Sposta su">↑</button><button class="icona" data-l-giu="' + chiave + '" data-i="' + i + '"' + (i === v.length - 1 ? " disabled" : "") + ' aria-label="Sposta giù">↓</button><button class="icona" data-l-togli="' + chiave + '" data-i="' + i + '" aria-label="Togli">✕</button></div>') + '</div>';
      }).join("");
      return '<div class="campo campo-elenco"><span class="etichetta">' + esc(c.l) + '</span>' + nota + righe + (c.fissa ? "" : '<button class="btn secondario piccolo" data-l-aggiungi="' + chiave + '">+ Aggiungi</button>') + '</div>';
    }
    if (t === "lista") {
      var voci = (v || []).map(function (voce, i) {
        var conta = c.speciale === "servizi" ? '<div class="conta-voce">' + esc(testoConteggio(lavoriConServizio(voce.id))) + '</div>' : "";
        return '<div class="voce-lista">' + conta + c.sotto.map(function (s) { return htmlCampo(s, voce[s.p], chiave + "|" + i + "|" + s.p); }).join("") +
          (c.fissa ? "" : '<div class="comandi"><button class="icona" data-l-su="' + chiave + '" data-i="' + i + '"' + (i === 0 ? " disabled" : "") + ' aria-label="Sposta su">↑</button><button class="icona" data-l-giu="' + chiave + '" data-i="' + i + '"' + (i === v.length - 1 ? " disabled" : "") + ' aria-label="Sposta giù">↓</button><button class="icona" data-l-togli="' + chiave + '" data-i="' + i + '" aria-label="Togli">✕</button></div>') + '</div>';
      }).join("");
      return '<div class="campo"><span class="etichetta">' + esc(c.l) + '</span>' + nota + voci + (c.fissa ? "" : '<button class="btn secondario piccolo" data-l-aggiungi="' + chiave + '">+ Aggiungi</button>') + '</div>';
    }
    var lista = c.elencoValori ? '<datalist id="' + id + '-l">' + c.elencoValori().map(function (x) { return '<option value="' + esc(x) + '">'; }).join("") + '</datalist>' : "";
    return '<div class="campo"><label for="' + id + '">' + etichetta + '</label><input id="' + id + '" type="' + (c.tipoInput || "text") + '" data-campo="' + chiave + '" value="' + esc(senzaTodo(v)) + '"' + (lista ? ' list="' + id + '-l"' : "") + '>' + lista + nota + '</div>';
  }

  var mantieniScroll = null; // dopo un cambio di struttura (voce aggiunta, foto) si resta allo stesso punto
  function schermataSezione(id) {
    var sez = SEZIONI.filter(function (s) { return s.id === id; })[0];
    if (!sez) { location.hash = "testi"; return; }
    progressivo = 0;
    // chiave di un campo: "indice del campo" oppure "indice|voce|sottocampo"
    var scroll = mantieniScroll === id ? window.scrollY : 0;
    var html = barra(sez.nome, "#testi") + '<div class="divisa">' + htmlAnteprima() + '<main class="contenuto editor"><div class="gruppo">' +
      sez.campi.map(function (c, i) { return htmlCampo(c, valore(c.f, c.p), String(i)); }).join("") +
      '</div><a class="btn secondario largo" href="#testi">Fatto</a></main></div>';
    pagina(html);
    if (scroll) window.scrollTo(0, scroll);
    mantieniScroll = null;
    collegaAnteprima(sez);
    if (campoDaAprire && campoDaAprire.sez === id) { var daAprire = campoDaAprire; campoDaAprire = null; setTimeout(function () { apriCampo(daAprire); }, 50); }
    // toccando un campo, la pagina del sito va a quel punto e lo evidenzia
    $$("[data-campo], [data-elenco]", app).forEach(function (el) {
      var chiave = el.dataset.campo || el.dataset.elenco;
      el.addEventListener("focus", function () {
        var c = sez.campi[+chiave.split("|")[0]];
        if (c && c.mobile) formatoAnteprima(true, true);           // es. barra in basso: esiste solo sul telefono
        else if (telefonoAutomatico) formatoAnteprima(false);       // si torna com'era prima
        // dopo il cambio di larghezza la pagina si ridispone: si aspetta un attimo prima di evidenziare
        setTimeout(function () { mostraNellAnteprima(sez, chiave, el.dataset.elenco ? +el.dataset.i : null); }, c && c.mobile ? 350 : 0);
      });
    });

    // risolve una chiave nel campo descritto e nel punto dove si scrive
    var risolvi = function (chiave) {
      var parti = chiave.split("|"), c = sez.campi[+parti[0]];
      if (parti.length === 1) return { c: c, get: function () { return valore(c.f, c.p); }, set: function (v) { imposta(c.f, c.p, v); } };
      var lista = valore(c.f, c.p), i = +parti[1], sub = c.sotto.filter(function (s) { return s.p === parti[2]; })[0];
      return { c: sub, get: function () { return lista[i][sub.p]; }, set: function (v) { lista[i][sub.p] = v; }, nomeFoto: (sub.nome || "foto") + "-" + (i + 1) };
    };
    $$("[data-campo]", app).forEach(function (el) {
      var r = risolvi(el.dataset.campo);
      if (el.type === "file") {
        el.onchange = function () {
          var file = el.files[0]; if (!file) return;
          var box = el.closest(".campo"); box.classList.add("in-lavorazione");
          caricaFoto(file, r.c.cartella, r.nomeFoto || r.c.nome, r.c.misure).then(function (perc) {
            r.set(perc.replace(r.c.rel, "")); salvaBozza(); mantieniScroll = id; schermataSezione(id);
          }).catch(function (e) { avviso(e.message, "Foto non caricata"); box.classList.remove("in-lavorazione"); });
        };
        return;
      }
      el.addEventListener(el.type === "checkbox" ? "change" : "input", function () {
        r.set(el.type === "checkbox" ? el.checked : el.value);
        var k = el.dataset.campo, base = k.split("|")[0];
        var campoBase = sez.campi[+base];
        if (campoBase.speciale === "servizi" && k.split("|")[2] === "nome") idServizio(valore(campoBase.f, campoBase.p)[+k.split("|")[1]]);
        salvaBozza();
        aggiornaAnteprima(sez, sez.campi[+base].modo === "punti" ? base : k);
      });
    });
    $$("[data-elenco]", app).forEach(function (el) {
      var r = risolvi(el.dataset.elenco);
      el.addEventListener("input", function () { var a = r.get(); a[+el.dataset.i] = el.value; salvaBozza(); aggiornaAnteprima(sez, el.dataset.elenco); });
    });
    var lista = function (attr, fn) {
      $$("[" + attr + "]", app).forEach(function (b) {
        b.onclick = function () { var r = risolvi(b.getAttribute(attr)); fn(r, +b.dataset.i); salvaBozza(); mantieniScroll = id; schermataSezione(id); };
      });
    };
    lista("data-l-su", function (r, i) { sposta(r.get(), i, -1); });
    lista("data-l-giu", function (r, i) { sposta(r.get(), i, 1); });
    $$("[data-l-togli]", app).forEach(function (b) {
      b.onclick = function () {
        var rr = risolvi(b.getAttribute("data-l-togli")), voce = rr.get()[+b.dataset.i];
        var servizio = rr.c.speciale === "servizi", n = servizio ? lavoriConServizio(voce.id) : 0;
        conferma(servizio ? {
          titolo: "Togliere la lavorazione \"" + (voce.nome || "senza nome") + "\"?",
          testo: n ? "La usano <b>" + esc(testoConteggio(n)) + "</b>: verrà tolta anche da " + (n === 1 ? "quel lavoro" : "quei lavori") + ". Sparisce dal sito quando premi Pubblica." : "Non la usa nessun lavoro. Sparisce dal sito quando premi Pubblica.",
          conferma: "Togli", pericolo: true,
        } : { titolo: "Togliere questa voce?", testo: "Sparisce dal sito quando premi Pubblica.", conferma: "Togli", pericolo: true }).then(function (si) {
          if (!si) return;
          if (servizio) lavori().forEach(function (l) { l.servizi = (l.servizi || []).filter(function (x) { return x !== voce.id; }); });
          rr.get().splice(+b.dataset.i, 1);
          salvaBozza(); mantieniScroll = id; schermataSezione(id);
        });
      };
    });
    lista("data-l-aggiungi", function (r) { var a = r.get(); a.push(r.c.voce ? copia(r.c.voce) : ""); });
  }

  avvia();
})();
