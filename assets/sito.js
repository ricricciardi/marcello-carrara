// Comportamenti del sito. Senza JavaScript la pagina resta completa e leggibile.
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // ---------- header: cambia vetro (chiaro/scuro) in base alla sezione sotto ----------
  var top = $(".top");
  if (top) {
    // si guarda quale blocco della pagina sta subito sotto il bordo dell'header, con le sole misure
    // (non con elementFromPoint, che durante le dissolvenze tra sezioni non vede la pagina)
    var blocchi = $$(".hero, main > section, footer");
    var temaSotto = function () {
      var y = top.getBoundingClientRect().bottom + 1;
      for (var i = 0; i < blocchi.length; i++) {
        var r = blocchi[i].getBoundingClientRect();
        // scuro solo sopra sezioni scure, apertura e footer; ovunque altro il fondo della pagina è bianco
        if (r.top <= y && r.bottom > y) return blocchi[i].matches(".scuro, .hero, footer") ? "scuro" : "chiaro";
      }
      return "chiaro";
    };
    var aggiorna = function () {
      top.classList.toggle("su-chiaro", temaSotto() === "chiaro");
    };
    window.addEventListener("scroll", aggiorna, { passive: true });
    window.addEventListener("resize", aggiorna);
    aggiorna();
  }

  // ---------- torna su: compare dopo una schermata e mezza, riporta all'inizio ----------
  // ---------- spostamenti dentro la pagina: salto e comparsa, invece dello scroll ----------
  // Menu, bottoni verso #contatti, logo e "torna su" non fanno scorrere la pagina: si salta alla
  // destinazione (che parte dal bordo alto, sotto l'header) e, dopo una brevissima pausa, il suo
  // contenuto compare come all'apertura del sito: le sezioni salgono e appaiono, nell'apertura
  // titolo, testo e bottoni rientrano in sequenza (la foto di sfondo resta ferma: ripartire
  // dall'ingrandimento la farebbe allargare di colpo).
  // Stesso comportamento su tutti i browser. Con "riduci movimento": solo il salto.
  var fermoTutto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var PAUSA = 140; // ms fra il salto e l'inizio della comparsa: la pagina si ferma, poi si muove
  var attesaComparsa = null;
  var vaiA = function (dest, hash) {
    var testata = $(".top");
    if (testata) testata.classList.add("subito"); // l'header cambia colore di colpo, insieme al salto
    // la sezione parte dal bordo alto; se però non ha margine interno sopra il titolo (come "Dove
    // lavoro", che continua la sezione precedente) si lascia lo spazio dell'header più un respiro
    var spazio = 0;
    if (dest) {
      var padSopra = parseFloat(getComputedStyle(dest).paddingTop) || 0;
      var altoTestata = testata ? testata.getBoundingClientRect().height : 0;
      spazio = Math.max(0, altoTestata + 48 - padSopra);
      window.scrollTo(0, Math.round(dest.getBoundingClientRect().top + window.scrollY - spazio));
    }
    else window.scrollTo(0, 0);
    window.dispatchEvent(new Event("scroll"));
    if (hash !== undefined) history.pushState(null, "", hash || location.pathname + location.search);
    if (dest) { if (!dest.hasAttribute("tabindex")) dest.setAttribute("tabindex", "-1"); dest.focus({ preventScroll: true }); }
    if (typeof allinea === "function") allinea();
    requestAnimationFrame(function () { if (testata) testata.classList.remove("subito"); });
    if (fermoTutto) return;

    // cosa ricompare: gli elementi con comparsa visibili sullo schermo e, se si è in cima, l'apertura
    var visibili = $$("[data-rivela]").filter(function (el) {
      var r = el.getBoundingClientRect(); return r.top < window.innerHeight && r.bottom > 0;
    });
    var hero = $(".hero"), heroVisibile = hero && hero.getBoundingClientRect().bottom > 0;
    var heroTesti = heroVisibile ? $$(".hero h1, .hero .lead, .hero .cta, .hero .fatti") : [];
    // subito nascosti, senza transizione
    clearTimeout(attesaComparsa);
    visibili.forEach(function (el) { el.style.transition = "none"; el.classList.remove("visto"); });
    heroTesti.forEach(function (el) { el.style.animation = "none"; el.style.opacity = "0"; });
    document.body.getBoundingClientRect();
    visibili.forEach(function (el) { el.style.transition = ""; });
    // dopo la pausa ripartono
    attesaComparsa = setTimeout(function () {
      requestAnimationFrame(function () {
        visibili.forEach(function (el) { el.classList.add("visto"); });
        heroTesti.forEach(function (el) { el.style.animation = ""; el.style.opacity = ""; });
      });
    }, PAUSA);
  };
  var inCima = function () { vaiA(null, ""); };
  var suHome = location.pathname === "/" || location.pathname === "/index.html";
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var h = a.getAttribute("href"), m = h.match(/^\/?#(.+)$/);
    if (!m || (h[0] === "/" && !suHome)) return;
    var dest = document.getElementById(m[1]);
    if (!dest) return;
    e.preventDefault(); vaiA(dest, "#" + m[1]);
  });
  var su = $(".su");
  if (su) {
    var aggiornaSu = function () { su.classList.toggle("visibile", window.scrollY > window.innerHeight * 1.5); };
    window.addEventListener("scroll", aggiornaSu, { passive: true }); aggiornaSu();
    su.addEventListener("click", function (e) {
      e.preventDefault(); inCima(); su.blur();
    });
  }
  // il logo, sulla home, fa lo stesso: scorre fino in cima invece di ricaricare la pagina
  // (dalle pagine dei lavori resta un normale link alla home)
  var marchio = $(".brand");
  if (marchio && (location.pathname === "/" || location.pathname === "/index.html")) {
    marchio.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
      e.preventDefault(); inCima();
      if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    });
  }

  // ---------- barra mobile: compare dopo lo scroll ----------
  var barra = $(".barra-mobile");
  if (barra) {
    var cta = $(".hero .cta");
    var mostra = function (si) { barra.classList.toggle("visibile", si); };
    if (cta && "IntersectionObserver" in window) {
      // visibile quando i bottoni dell'apertura sono usciti dallo schermo verso l'alto
      new IntersectionObserver(function (v) { mostra(!v[0].isIntersecting && v[0].boundingClientRect.top < 0); }).observe(cta);
    } else {
      var controlla = function () { mostra(window.scrollY > 200); };
      window.addEventListener("scroll", controlla, { passive: true }); controlla();
    }
  }

  // ---------- logo: animazione all'apertura, al passaggio del mouse e, ogni tanto, il sobbalzo elastico (senza caduta dall'alto) ----------
  var logo = $(".logo-anim");
  var fermo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (logo && !fermo) {
    var riavvia = function (classe) {
      logo.classList.remove("anima", "pulsa");
      void logo.getBoundingClientRect();
      logo.classList.add(classe);
    };
    // a fine animazione si tolgono le classi: nessuno strato grafico resta attivo sul logo
    logo.addEventListener("animationend", function (e) {
      if (e.animationName === "lg-rimbalzo") logo.classList.remove("anima", "pulsa");
    });
    riavvia("anima");
    var occupato = false, libera = function (ms) { occupato = true; setTimeout(function () { occupato = false; }, ms); };
    libera(2000);
    var brand = logo.closest(".brand");
    if (brand) brand.addEventListener("mouseenter", function () { if (!occupato) { riavvia("anima"); libera(2000); } });
    // mentre si naviga: un rimbalzo del solo accento ogni 9-14 secondi, mai a pagina nascosta
    var prossimo = function () {
      setTimeout(function () {
        if (!document.hidden && !occupato) { riavvia("pulsa"); libera(2000); }
        prossimo();
      }, 9000 + Math.random() * 5000);
    };
    prossimo();
  }

  var muove = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- effetti legati allo scroll: un unico ciclo, valori ammorbiditi ----------
  // Ogni effetto calcola un "obiettivo" dalla posizione di scroll; il valore mostrato lo insegue
  // con un'andatura morbida (circa un terzo di secondo per arrivarci), così il movimento non salta
  // anche quando il dito scorre veloce. L'altezza dello schermo si legge solo quando cambia la
  // larghezza (rotazione): su mobile la barra dell'indirizzo che compare e sparisce non sposta più niente.
  var vh = window.innerHeight, larghezza = window.innerWidth;
  window.addEventListener("resize", function () {
    if (window.innerWidth !== larghezza) { larghezza = window.innerWidth; vh = window.innerHeight; sveglia(); }
  });
  var effetti = [], inCorsa = false, ultimo = 0;
  var passo = function (t) {
    var dt = Math.min(64, ultimo ? t - ultimo : 16); ultimo = t;
    var k = 1 - Math.exp(-dt / 130); // quota di strada percorsa in questo fotogramma (costante di tempo 130 ms)
    var ancora = false;
    effetti.forEach(function (f) {
      var obiettivo = f.obiettivo();
      if (obiettivo === null) return;
      if (f.v === undefined) f.v = obiettivo;
      f.v += (obiettivo - f.v) * k;
      if (Math.abs(obiettivo - f.v) < f.soglia) f.v = obiettivo; else ancora = true;
      if (f.v !== f.mostrato) { f.mostrato = f.v; f.applica(f.v); }
    });
    if (ancora) requestAnimationFrame(passo); else { inCorsa = false; ultimo = 0; }
  };
  var sveglia = function () { if (!inCorsa && effetti.length) { inCorsa = true; requestAnimationFrame(passo); } };
  var effetto = function (obiettivo, applica, soglia) {
    var f = { obiettivo: obiettivo, applica: applica, soglia: soglia || 0.002 };
    f.v = obiettivo(); if (f.v !== null) { f.mostrato = f.v; applica(f.v); }
    effetti.push(f);
  };
  if (muove) window.addEventListener("scroll", sveglia, { passive: true });
  var allinea = function () {
    effetti.forEach(function (f) { var o = f.obiettivo(); if (o !== null) { f.v = f.mostrato = o; f.applica(o); } });
  };

  // stratigrafia: gli strati si compattano mentre la sezione sale; su mobile su un tratto più lungo
  var sez = $(".sezione");
  if (sez && muove) {
    effetto(function () {
      var r = sez.getBoundingClientRect(), stretto = larghezza <= 700;
      var inizio = stretto ? 0.85 : 0.6, tratto = stretto ? 0.7 : 0.45;
      var p = Math.max(0, Math.min(1, (vh * inizio - r.top) / (vh * tratto)));
      return 1 - Math.pow(1 - p, 2);
    }, function (p) { sez.style.setProperty("--p", p.toFixed(3)); });
  }

  // ---------- comparsa allo scroll (una volta sola) ----------
  var daRivelare = $$("[data-rivela]");
  if (!muove || !("IntersectionObserver" in window)) daRivelare.forEach(function (el) { el.classList.add("visto"); });
  else {
    var oss = new IntersectionObserver(function (voci) {
      voci.forEach(function (v) { if (v.isIntersecting) { v.target.classList.add("visto"); oss.unobserve(v.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    daRivelare.forEach(function (el) { oss.observe(el); });
  }

  // foto di Marcello nel cerchio: scorre dall'alto verso il basso mentre la sezione attraversa lo schermo
  var chiImg = $(".chi-foto img:not([src$='.svg'])");
  if (chiImg && muove) {
    effetto(function () {
      var r = chiImg.parentNode.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return null;
      var p = Math.max(0, Math.min(1, (vh - r.top) / (vh + r.height))); // 0 entra dal basso, 1 esce in alto
      return -20 * (1 - p); // 20% dell'altezza della foto, circa metà del cerchio
    }, function (y) { chiImg.style.setProperty("--cy", y.toFixed(2)); }, 0.02);
  }

  // parallasse dentro le foto degli ambiti: la foto scorre più lenta della cornice (meno su mobile)
  $$("[data-parallasse]").forEach(function (img) {
    if (!muove) return;
    effetto(function () {
      var r = img.parentNode.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return null;
      var p = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2); // -1 .. 1
      return p * (larghezza <= 700 ? -14 : -22);
    }, function (y) { img.style.setProperty("--py", y.toFixed(1) + "px"); }, 0.05);
  });

  // ---------- QR code del contatto: si apre grande a tutto schermo ----------
  var qrApri = $("[data-qr-apri]"), qrDialogo = $(".qr-grande");
  if (qrApri && qrDialogo && qrDialogo.showModal) {
    qrApri.addEventListener("click", function () { qrDialogo.showModal(); });
    $("[data-qr-chiudi]", qrDialogo).addEventListener("click", function () { qrDialogo.close(); });
    qrDialogo.addEventListener("click", function (e) { if (e.target === qrDialogo) qrDialogo.close(); });
  }

  // ---------- lavori: filtri per gruppo di lavorazione e "mostra altri" ----------
  var griglia = $(".griglia-lavori");
  if (griglia) {
    var card = $$("a", griglia), vuoto = $(".nessuno"), altri = $("[data-mostra-altri]");
    var limite = parseInt(griglia.dataset.mostra || "6", 10), aperto = false, servizio = "tutti";
    var applica = function () {
      var trovati = card.filter(function (c) {
        return (servizio === "tutti" || (c.dataset.gruppi || "").split(" ").indexOf(servizio) >= 0);
      });
      card.forEach(function (c) { c.hidden = true; c.classList.remove("in-evidenza"); });
      trovati.forEach(function (c, i) { c.hidden = !aperto && i >= limite; if (i === 0) c.classList.add("in-evidenza"); });
      if (vuoto) vuoto.hidden = trovati.length > 0;
      if (altri) {
        var resto = trovati.length - limite;
        altri.hidden = aperto || resto <= 0;
        altri.textContent = resto === 1 ? "Mostra un altro lavoro" : "Mostra altri " + resto + " lavori";
      }
    };
    // riposizionamento fluido (tecnica FLIP): si misura dove sono le caselle, si applica il filtro,
    // poi ogni casella rimasta parte dalla vecchia posizione e scivola nella nuova; quelle che
    // cambiano misura (la prima diventa grande o torna piccola) e quelle nuove entrano in dissolvenza.
    var fluido = !window.matchMedia("(prefers-reduced-motion: reduce)").matches && "animate" in griglia;
    var conMovimento = function (cambia) {
      if (!fluido) { cambia(); return; }
      var prima = new Map();
      card.forEach(function (c) { if (!c.hidden) prima.set(c, c.getBoundingClientRect()); });
      cambia();
      var nuove = 0;
      card.forEach(function (c) {
        if (c.hidden) return;
        c.getAnimations().forEach(function (a) { a.cancel(); });
        var p = prima.get(c), d = c.getBoundingClientRect(), curva = "cubic-bezier(.2,.7,.2,1)";
        if (p && Math.abs(p.width - d.width) < 2 && Math.abs(p.height - d.height) < 2) {
          var dx = p.left - d.left, dy = p.top - d.top;
          if (Math.abs(dx) > 1 || Math.abs(dy) > 1)
            c.animate([{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "none" }], { duration: 520, easing: curva });
        } else {
          c.animate([{ opacity: 0, transform: "translateY(18px) scale(.97)" }, { opacity: 1, transform: "none" }],
            { duration: 480, delay: 60 + nuove * 45, easing: curva, fill: "backwards" });
          nuove++;
        }
      });
    };
    // dopo un filtro la pagina scorre con calma fino a mettere i filtri appena sotto l'header,
    // così si vedono i lavori trovati; se sono già lì non si muove niente
    var scorrendo = null;
    var portaAiLavori = function () {
      var testata = $(".top"), sotto = (testata ? testata.getBoundingClientRect().bottom : 0) + 16;
      var da = window.scrollY, a = Math.max(0, Math.round(filtri.getBoundingClientRect().top + da - sotto));
      if (Math.abs(a - da) < 12) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { window.scrollTo(0, a); return; }
      cancelAnimationFrame(scorrendo);
      var durata = Math.min(900, 450 + Math.abs(a - da) * 0.4), t0 = null;
      var passo = function (t) {
        if (t0 === null) t0 = t;
        var k = Math.min(1, (t - t0) / durata), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        window.scrollTo(0, Math.round(da + (a - da) * e));
        if (k < 1) scorrendo = requestAnimationFrame(passo);
      };
      scorrendo = requestAnimationFrame(passo);
      // se la persona tocca o usa la rotella, lo scroll automatico si ferma
      var ferma = function () { cancelAnimationFrame(scorrendo); window.removeEventListener("wheel", ferma); window.removeEventListener("touchstart", ferma); };
      window.addEventListener("wheel", ferma, { passive: true, once: true });
      window.addEventListener("touchstart", ferma, { passive: true, once: true });
    };
    var filtri = $(".filtri");
    if (filtri) filtri.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b || b.getAttribute("aria-pressed") === "true") return;
      $$("button", filtri).forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      servizio = b.dataset.filtro; aperto = false; conMovimento(applica);
      portaAiLavori();
    });
    if (altri) altri.addEventListener("click", function () {
      aperto = true; var primo = card.filter(function (c) { return c.hidden === false; }).length;
      conMovimento(applica); var nuovo = card.filter(function (c) { return !c.hidden; })[primo]; if (nuovo) nuovo.focus();
    });
    applica();
  }

  // ---------- prima / dopo ----------
  // suggerimento: ogni volta che un prima/dopo entra nello schermo la linea va a sinistra, a destra e torna al centro.
  // Si interrompe appena il visitatore lo tocca; riparte dalla posizione in cui si trova.
  if (muove && "IntersectionObserver" in window) {
    $$(".pd").forEach(function (pd) {
      var r = $("input[type=range]", pd), anima = null, tocco = false;
      pd.addEventListener("pointerdown", function () { tocco = true; if (anima) cancelAnimationFrame(anima); });
      pd.addEventListener("pointerup", function () { tocco = false; });
      var muovi = function () {
        if (tocco) return;
        var da = parseFloat(r.value) || 50, punti = [da, 28, 72, 50], t0 = null, dur = 1800;
        var passo = function (t) {
          if (tocco) return; if (!t0) t0 = t;
          var k = Math.min(1, (t - t0) / dur), seg = Math.min(2, Math.floor(k * 3)), f = k * 3 - seg;
          f = f < .5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
          var val = punti[seg] + (punti[seg + 1] - punti[seg]) * f;
          r.value = val; pd.style.setProperty("--pos", val + "%");
          anima = k < 1 ? requestAnimationFrame(passo) : null;
        };
        anima = requestAnimationFrame(passo);
      };
      var attesa = null;
      new IntersectionObserver(function (v) {
        if (v[0].isIntersecting) attesa = setTimeout(muovi, 400);
        else { clearTimeout(attesa); if (anima) { cancelAnimationFrame(anima); anima = null; } }
      }, { threshold: 0.5 }).observe(pd);
    });
  }

  $$(".pd").forEach(function (pd) {
    var r = $("input[type=range]", pd), area = $(".pd-area", pd), trascina = false;
    var imposta = function (v) { v = Math.max(0, Math.min(100, v)); r.value = v; pd.style.setProperty("--pos", v + "%"); };
    var daPuntatore = function (e) { var b = area.getBoundingClientRect(); imposta(Math.round((e.clientX - b.left) / b.width * 1000) / 10); };
    r.addEventListener("input", function () { imposta(+r.value); });
    // si trascina anche direttamente sull'immagine
    area.addEventListener("pointerdown", function (e) { e.preventDefault(); trascina = true; area.setPointerCapture(e.pointerId); daPuntatore(e); });
    area.addEventListener("pointermove", function (e) { if (trascina) daPuntatore(e); });
    area.addEventListener("pointerup", function () { trascina = false; });
    area.addEventListener("pointercancel", function () { trascina = false; });
  });

  // ---------- modulo di contatto ----------
  var form = $("#modulo");
  if (!form) return;
  var endpoint = form.dataset.endpoint || "", whatsapp = form.dataset.whatsapp || "";

  function errore(el, msg) {
    var box = el.closest(".campo, .consenso, .pieno");
    var e = box && $(".errore", box);
    if (!e && box && msg) { e = document.createElement("p"); e.className = "errore"; box.appendChild(e); }
    if (e) e.textContent = msg || "";
    el.setAttribute("aria-invalid", msg ? "true" : "false");
  }
  function valida() {
    var primo = null;
    $$("input[required], textarea[required]", form).forEach(function (el) {
      var msg = "";
      if (el.type === "checkbox" && !el.checked) msg = "Serve il consenso per poterti ricontattare.";
      else if (el.type !== "checkbox" && !el.value.trim()) msg = "Campo obbligatorio.";
      else if (el.type === "tel" && el.value.replace(/\D/g, "").length < 6) msg = "Controlla il numero di telefono.";
      errore(el, msg); if (msg && !primo) primo = el;
    });
    if (primo) primo.focus();
    return !primo;
  }
  form.addEventListener("input", function (e) { if (e.target.getAttribute("aria-invalid") === "true") errore(e.target, ""); });
  form.addEventListener("change", function (e) { if (e.target.type === "checkbox" && e.target.checked) errore(e.target, ""); });

  function val(n) { var el = $("[name=" + n + "]", form); return el ? el.value.trim() : ""; }
  function messaggioWA() {
    return "Buongiorno Marcello, ti contatto dal tuo sito web: vorrei un sopralluogo.\nNome: " + val("nome") + "\nTelefono: " + val("telefono") +
      "\nTetto a: " + val("comune") + (val("messaggio") ? "\n" + val("messaggio") : "");
  }
  function apriWA() { window.open("https://wa.me/" + whatsapp + "?text=" + encodeURIComponent(messaggioWA()), "_blank", "noopener"); }
  var wa = $("[data-whatsapp-invio]", form);
  if (wa) wa.addEventListener("click", function (e) { e.preventDefault(); apriWA(); });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!valida()) return;
    if (val("sito_web")) return; // compilato da un bot
    if (!endpoint) { apriWA(); return; } // modulo non ancora collegato
    var esito = $(".esito-invio", form.parentNode), btn = $("button[type=submit]", form);
    var fd = new FormData();
    ["nome", "telefono", "comune", "messaggio"].forEach(function (n) { fd.append(n, val(n)); });
    fd.append("privacy", "si");
    btn.disabled = true; btn.textContent = "Invio in corso…";
    fetch(endpoint, { method: "POST", body: fd, headers: { Accept: "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); })
      .then(function () {
        form.hidden = true; esito.hidden = false;
        esito.innerHTML = "<h3>Richiesta inviata</h3><p>Marcello ti richiama al numero che hai indicato per fissare il sopralluogo.</p>";
        esito.focus();
      })
      .catch(function () {
        btn.disabled = false; btn.textContent = "Invia la richiesta"; esito.hidden = false;
        esito.innerHTML = "<h3>La richiesta non è partita</h3><p>Controlla la connessione e riprova, oppure chiamami o scrivimi su WhatsApp: trovi i recapiti in questa sezione.</p>";
      });
  });
})();
