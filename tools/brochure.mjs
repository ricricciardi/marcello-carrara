// Brochure PDF (A4 verticale) e presentazione PowerPoint (16:9) con i contenuti del sito.
// Si creano a ogni build, quindi a ogni pubblicazione dal pannello: sono sempre uguali al sito online.
// Le librerie sono copiate in tools/vendor (la build non installa nulla); i font sono Manrope statici.
//
// Regola dei segnaposto: come in llms.txt, nella brochure vanno solo dati confermati. Le frasi e i
// numeri con "TODO-" si saltano (email, partita IVA, via, anni di esperienza...), non si stampano.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

export async function creaBrochure({ ROOT, DIST, C, T, CHI, SERVIZI, LAVORI, vcard, qrcode }) {
  const req = createRequire(path.join(ROOT, "tools/vendor/x.js"));
  const { PDFDocument, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = req("pdf-lib");
  const fontkit = req("@pdf-lib/fontkit");
  const PptxGenJS = req("pptxgenjs");
  const JSZip = req("jszip");

  // ---------- dati, senza segnaposto ----------
  const isTodo = (s) => typeof s === "string" && s.startsWith("TODO-");
  const clean = (s) => (isTodo(s) ? s.slice(5) : s == null ? "" : String(s));
  const certo = (s) => (isTodo(s) || s == null ? "" : String(s).trim());
  const soloCerto = (t) => String(t || "").split(/(?<=\.)\s+/).filter((f) => !f.includes("TODO-")).join(" ");
  const migliaia = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const minuscola = (t) => (t ? t[0].toLowerCase() + t.slice(1) : "");
  const dominio = certo(C.dominio).replace(/\/$/, "");
  const sito = dominio.replace(/^https?:\/\//, "");
  const tel = clean(C.telefono);
  const email = certo(C.email);
  const nomeServizio = (id) => (SERVIZI.find((s) => s.id === id) || {}).nome || id;
  const luogo = (l) => `${clean(l.comune)} (${clean(l.provincia)})${certo(l.anno) ? ", " + certo(l.anno) : ""}`;
  const dettagli = (l) => [certo(l.superficieMq) ? migliaia(certo(l.superficieMq)) + " m²" : "", minuscola(certo((l.materiali || [])[0]))].filter(Boolean).join(", ");
  // file di una foto del sito: assets/lavori/<file>, con "../" verso le altre cartelle di assets
  const fotoFile = (rel) => path.join(ROOT, "assets", path.normalize(rel));
  const fotoLavoro = (f) => fotoFile("lavori/" + f);
  // la versione grande di una foto, se c'è (es. capannone-900.jpg -> capannone.jpg)
  const grande = (file) => { const g = file.replace(/-900(\.jpe?g)$/i, "$1"); return g !== file && fs.existsSync(g) ? g : file; };
  const esiste = (f) => { try { return fs.statSync(f).isFile() && /\.jpe?g$/i.test(f); } catch { return false; } };
  const fotoApertura = [T.apertura.foto, T.apertura.fotoProvvisoria].filter((x) => x && !isTodo(x)).map((x) => fotoFile(x)).find(esiste);
  const conPD = LAVORI.find((l) => l.primaDopo && l.primaDopo.prima && l.primaDopo.dopo && esiste(fotoLavoro(l.primaDopo.prima)) && esiste(fotoLavoro(l.primaDopo.dopo)));
  const fatti = (CHI.fatti || []).filter((f) => !isTodo(f.valore) && !String(f.valore).includes("TODO-"));
  const paragrafi = (CHI.paragrafi || []).map(soloCerto).filter(Boolean);
  const fotoMarcello = [CHI.foto].filter(Boolean).map((x) => path.join(ROOT, "assets", x)).find(esiste);

  const COL = { grigio: "#4b4b44", grigio2: "#3f3f39", verde: "#93c7a1", verdeScuro: "#6fa47e", testo: "#4b4b44", testo2: "#66665e", chiaro2: "#c8c8c0", fondo: "#f5f5f2", linea: "#e2e2dc", bianco: "#ffffff" };
  const R = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
  // pdf-lib legge i byte dall'inizio della memoria del file: da Node 24 i file piccoli arrivano come pezzo di
  // un blocco condiviso (byteOffset diverso da 0) e la foto sembrerebbe rotta ("SOI not found in JPEG").
  // Una copia parte sempre da zero.
  const leggi = (f) => new Uint8Array(fs.readFileSync(f));
  const fontFile = (n) => leggi(path.join(ROOT, "tools/brochure", `Manrope-${n}.ttf`));
  const logo = (nome) => leggi(path.join(ROOT, "assets/logo", nome));

  // QR del contatto: moduli a puntini, come sul sito (correzione d'errore Q)
  const qr = qrcode(0, "Q"); qr.addData(vcard(), "Byte"); qr.make();
  const NQ = qr.getModuleCount();
  const occhio = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= NQ - 7) || (r >= NQ - 7 && c < 7);

  // ================================================================ PDF A4
  async function pdf({ abbondanza = 0 } = {}) {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    doc.setTitle("Marcello Carrara – Coperture e impermeabilizzazioni");
    doc.setAuthor("Marcello Carrara"); doc.setSubject(clean(C.slogan)); doc.setCreator(sito); doc.setProducer(sito);
    doc.setKeywords(["impermeabilizzazione", "coperture", "capannoni", "guaine", "PVC", "TPO", "Bergamo", "Nord Italia", "Svizzera"]);
    doc.setLanguage("it-IT");
    const F = { r: await doc.embedFont(fontFile("Regular"), { subset: true }), s: await doc.embedFont(fontFile("SemiBold"), { subset: true }), b: await doc.embedFont(fontFile("ExtraBold"), { subset: true }) };
    const cacheImg = new Map();
    const img = async (file) => { if (!cacheImg.has(file)) cacheImg.set(file, file.endsWith(".png") ? await doc.embedPng(leggi(file)) : await doc.embedJpg(leggi(file))); return cacheImg.get(file); };
    const logoImg = async (nome) => { const k = "logo:" + nome; if (!cacheImg.has(k)) cacheImg.set(k, await doc.embedPng(logo(nome))); return cacheImg.get(k); };

    const B = abbondanza; // pt in più su ogni lato (3 mm = 8.5 pt) per la tipografia
    const W = 595.28, H = 841.89, M = 48; // A4 e margini
    let pagina, numero = 0;
    const nuova = () => { pagina = doc.addPage([W + 2 * B, H + 2 * B]); if (B) pagina.setTrimBox(B, B, W, H); numero++; return pagina; };
    // coordinate dall'alto a sinistra della pagina rifilata
    const Y = (y) => H + B - y, X = (x) => x + B;
    const rett = (x, y, w, h, colore, al = 1) => pagina.drawRectangle({ x: X(x), y: Y(y + h), width: w, height: h, color: R(colore), opacity: al });
    // rettangolo che arriva al bordo della carta: con l'abbondanza si allarga oltre il rifilo
    const alBordo = (x, y, w, h) => { const sx = x <= 0 ? B : 0, sy = y <= 0 ? B : 0, ex = x + w >= W ? B : 0, ey = y + h >= H ? B : 0; return [x - sx, y - sy, w + sx + ex, h + sy + ey]; };
    const fondoPieno = (x, y, w, h, colore) => { const [a, b, c, d] = alBordo(x, y, w, h); rett(a, b, c, d, colore); };
    // foto ritagliata a riempire il riquadro (come object-fit: cover)
    const foto = async (file, x, y, w, h, { bordo = false } = {}) => {
      if (bordo) [x, y, w, h] = alBordo(x, y, w, h);
      const im = await img(file); const s = Math.max(w / im.width, h / im.height);
      const dw = im.width * s, dh = im.height * s;
      pagina.pushOperators(pushGraphicsState(), rectangle(X(x), Y(y + h), w, h), clip(), endPath());
      pagina.drawImage(im, { x: X(x) - (dw - w) / 2, y: Y(y + h) - (dh - h) / 2, width: dw, height: dh });
      pagina.pushOperators(popGraphicsState());
    };
    const testo = (t, x, y, { f = F.r, size = 10.5, colore = COL.testo } = {}) => pagina.drawText(t, { x: X(x), y: Y(y), size, font: f, color: R(colore) });
    const larghezza = (t, f, size) => f.widthOfTextAtSize(t, size);
    // testo a capo nella larghezza data; **grassetto** come sul sito. Restituisce la y sotto l'ultima riga.
    const paragrafo = (t, x, y, w, { size = 10.5, lh = 1.55, colore = COL.testo, f = F.r, fb = F.b, max = 99 } = {}) => {
      const parole = [];
      String(t).split(/(\*\*[^*]+\*\*)/).forEach((pezzo) => {
        const g = /^\*\*.*\*\*$/.test(pezzo), s = g ? pezzo.slice(2, -2) : pezzo;
        s.split(/(\s+)/).forEach((p) => { if (p && !/^\s+$/.test(p)) parole.push({ p, f: g ? fb : f }); else if (p) parole.push({ spazio: true }); });
      });
      const righe = []; let riga = [], lw = 0;
      const sp = larghezza(" ", f, size);
      parole.forEach((x) => {
        if (x.spazio) { if (riga.length) riga.push(x); return; }
        const pw = larghezza(x.p, x.f, size), spazio = riga.length && riga[riga.length - 1].spazio ? sp : 0;
        if (riga.length && lw + spazio + pw > w) { while (riga.length && riga[riga.length - 1].spazio) riga.pop(); righe.push(riga); riga = []; lw = 0; }
        else if (spazio) lw += sp;
        if (!riga.length) riga = [];
        riga.push(x); lw += pw;
      });
      if (riga.length) righe.push(riga);
      righe.slice(0, max).forEach((r, i) => {
        let cx = x; const by = y + size + i * size * lh;
        r.forEach((p) => { if (p.spazio) { cx += sp; return; } testo(p.p, cx, by, { f: p.f, size, colore }); cx += larghezza(p.p, p.f, size); });
      });
      return y + Math.min(righe.length, max) * size * lh;
    };
    const titoloSezione = (t, y, { colore = COL.testo, size = 24 } = {}) => paragrafo(t, M, y, W - 2 * M, { size, lh: 1.15, f: F.b, fb: F.b, colore });
    const piede = async () => {
      rett(M, H - 46, W - 2 * M, 0.8, COL.linea);
      const lg = await logoImg("MC-chiaro-web.png"); const h = 16, w = lg.width * h / lg.height;
      pagina.drawImage(lg, { x: X(M), y: Y(H - 24), width: w, height: h });
      testo("Marcello Carrara · Coperture e impermeabilizzazioni", M + w + 8, H - 29, { f: F.s, size: 8.5, colore: COL.testo2 });
      const destra = [tel, sito].filter(Boolean).join("   ·   ") + "   ·   " + numero;
      testo(destra, W - M - larghezza(destra, F.r, 8.5), H - 29, { size: 8.5, colore: COL.testo2 });
    };
    const qrVettoriale = (x, y, lato, scuro = COL.grigio) => {
      const m = lato / NQ;
      for (let r = 0; r < NQ; r++) for (let c = 0; c < NQ; c++) {
        if (!qr.isDark(r, c) || occhio(r, c)) continue;
        pagina.drawCircle({ x: X(x + (c + 0.5) * m), y: Y(y + (r + 0.5) * m), size: m * 0.46, color: R(scuro) });
      }
      [[0, 0], [0, NQ - 7], [NQ - 7, 0]].forEach(([r, c]) => {
        const ox = x + c * m, oy = y + r * m;
        pagina.drawRectangle({ x: X(ox + 0.5 * m), y: Y(oy + 6.5 * m), width: 6 * m, height: 6 * m, borderColor: R(scuro), borderWidth: m, color: undefined });
        rett(ox + 2 * m, oy + 2 * m, 3 * m, 3 * m, scuro);
      });
    };

    // ---- 1. copertina
    nuova();
    const altFoto = 470;
    if (fotoApertura) await foto(grande(fotoApertura), 0, 0, W, altFoto, { bordo: true }); else fondoPieno(0, 0, W, altFoto, COL.grigio2);
    fondoPieno(0, altFoto, W, H - altFoto, COL.grigio);
    rett(0, altFoto, W, 5, COL.verde);
    {
      const lg = await logoImg("MC-Marcello-Carrara-coperture-scuro-web.png"); const w = 250, h = lg.height * w / lg.width;
      pagina.drawImage(lg, { x: X(M - 4), y: Y(altFoto + 40 + h), width: w, height: h });
      let y = altFoto + 40 + h + 34;
      y = paragrafo(clean(T.apertura.titoloEvidenza), M, y, W - 2 * M, { size: 34, lh: 1.1, f: F.b, fb: F.b, colore: COL.verde });
      y = paragrafo(clean(T.apertura.titoloResto), M, y, W - 2 * M, { size: 26, lh: 1.15, f: F.b, fb: F.b, colore: COL.bianco });
      y = paragrafo(soloCerto(T.apertura.testo), M, y + 14, W - 2 * M - 40, { size: 11.5, lh: 1.55, colore: COL.chiaro2 });
      const punti = (T.apertura.punti || []).map((p) => certo(p.testo)).filter(Boolean);
      let px = M; const py = H - 54;
      rett(M, py - 22, W - 2 * M, 0.8, "#6b6b62");
      punti.forEach((p, i) => { testo(p, px, py, { f: i === 0 ? F.b : F.s, size: 9.5, colore: i === 0 ? COL.bianco : COL.chiaro2 }); px += larghezza(p, i === 0 ? F.b : F.s, 9.5) + 22; });
    }

    // ---- 2. il mio lavoro
    nuova();
    let y = M + 6;
    y = titoloSezione(clean(CHI.titolo || "Il mio lavoro"), y) + 18;
    const colFoto = 190;
    if (fotoMarcello) await foto(fotoMarcello, M, y, colFoto, 250);
    let ty = y - 2; const tx = fotoMarcello ? M + colFoto + 24 : M, tw = W - M - tx;
    paragrafi.forEach((p) => { ty = paragrafo(p, tx, ty, tw, { size: 10.5, lh: 1.6 }) + 10; });
    y = Math.max(y + 250, ty) + (fatti.length >= 2 ? 30 : 10);
    if (fatti.length >= 2) {
      const cw = (W - 2 * M) / fatti.length;
      rett(M, y, W - 2 * M, 0.8, COL.linea); y += 22;
      fatti.forEach((f, i) => {
        testo(clean(f.valore), M + i * cw, y + 22, { f: F.b, size: 22, colore: COL.testo });
        paragrafo(clean(f.etichetta), M + i * cw, y + 30, cw - 14, { size: 9, lh: 1.35, colore: COL.testo2 });
      });
      y += 80;
    }
    // zone, sulla stessa pagina: dove lavora è parte di "chi è"
    y += 10;
    fondoPieno(0, y, W, H - 60 - y, COL.fondo);
    let zy = y + 28;
    zy = paragrafo(clean(T.zone.titolo), M, zy, W - 2 * M, { size: 18, lh: 1.2, f: F.b, fb: F.b }) + 8;
    zy = paragrafo(clean(T.zone.base), M, zy, W - 2 * M, { size: 10.5, colore: COL.testo2 }) + 12;
    const meta = (W - 2 * M - 24) / 2;
    let ya = paragrafo("**Italia** " + (C.zone.italia || []).join(", "), M, zy, meta, { size: 10, lh: 1.5 });
    ya = Math.max(ya, paragrafo("**" + clean(T.zone.inSvizzera).replace(/:$/, "") + "** " + (C.zone.svizzera || []).join(", "), M + meta + 24, zy, meta, { size: 10, lh: 1.5 }));
    paragrafo("**" + clean(T.zone.province).replace(/:$/, "") + "** " + (C.province || []).join(", "), M, ya + 10, W - 2 * M, { size: 10, lh: 1.5, colore: COL.testo });
    await piede();

    // ---- 3. servizi
    nuova();
    y = M + 6;
    y = titoloSezione(clean(T.servizi.titolo), y) + 10;
    y = paragrafo(soloCerto(T.servizi.testo), M, y, W - 2 * M - 40, { size: 11, colore: COL.testo2 }) + 20;
    const amb = (T.servizi.ambiti || []).filter((a) => a.foto && esiste(fotoFile(a.foto)));
    if (amb.length) {
      const gap = 16, cw = (W - 2 * M - gap * (amb.length - 1)) / amb.length, ch = cw * 2 / 3;
      let hmax = 0;
      for (let i = 0; i < amb.length; i++) {
        const a = amb[i], ax = M + i * (cw + gap);
        await foto(fotoFile(a.foto), ax, y, cw, ch);
        let ay = paragrafo(clean(a.titolo), ax, y + ch + 10, cw, { size: 11.5, lh: 1.25, f: F.b, fb: F.b });
        ay = paragrafo(soloCerto(a.testo), ax, ay + 4, cw, { size: 9.5, lh: 1.5, colore: COL.testo2 });
        hmax = Math.max(hmax, ay);
      }
      y = hmax + 26;
    }
    rett(M, y, W - 2 * M, 0.8, COL.linea); y += 20;
    y = paragrafo("Le lavorazioni", M, y, W - 2 * M, { size: 15, lh: 1.2, f: F.b, fb: F.b }) + 10;
    {
      const gap = 24, cw = (W - 2 * M - gap) / 2, meta = Math.ceil(SERVIZI.length / 2);
      let yl = y, yr = y;
      SERVIZI.forEach((s, i) => {
        const sx = i < meta ? M : M + cw + gap, sy = i < meta ? yl : yr;
        let ny = paragrafo(clean(s.nome), sx, sy, cw, { size: 10, lh: 1.3, f: F.b, fb: F.b });
        ny = paragrafo(soloCerto(s.breve), sx, ny + 1, cw, { size: 9, lh: 1.45, colore: COL.testo2 }) + 9;
        if (i < meta) yl = ny; else yr = ny;
      });
    }
    await piede();

    // ---- 4+. lavori: prima/dopo in evidenza, poi tutti i lavori accesi, 6 per pagina
    const card = async (l, x, y, w) => {
      const h = w * 2 / 3, f = (l.foto || []).map((x) => fotoLavoro(x.file)).find(esiste);
      if (f) await foto(f, x, y, w, h); else rett(x, y, w, h, COL.linea);
      let cy = paragrafo(clean(l.titolo), x, y + h + 8, w, { size: 9.5, lh: 1.25, f: F.b, fb: F.b, max: 2 });
      cy = paragrafo(luogo(l), x, cy + 2, w, { size: 8, lh: 1.4, colore: COL.testo2 });
      const d = dettagli(l); if (d) cy = paragrafo(d, x, cy, w, { size: 8, lh: 1.4, colore: COL.testo2, max: 2 });
      return cy;
    };
    const COLONNE = 3, gap = 16, cw = (W - 2 * M - gap * (COLONNE - 1)) / COLONNE, altCard = cw * 2 / 3 + 66;
    let daFare = LAVORI.slice(), prima = true;
    while (daFare.length) {
      nuova();
      y = M + 6;
      if (prima) {
        y = titoloSezione(clean(T.lavori.titolo), y) + 8;
        y = paragrafo(`${LAVORI.length} ${LAVORI.length === 1 ? "lavoro" : "lavori"} in Nord Italia e Svizzera.`, M, y, W - 2 * M, { size: 10.5, colore: COL.testo2 }) + 16;
        if (conPD) {
          const pw = (W - 2 * M - 10) / 2, ph = pw * 0.58;
          for (const [i, k] of [[0, "prima"], [1, "dopo"]].map((x) => x)) {
            const px = M + i * (pw + 10);
            await foto(fotoLavoro(conPD.primaDopo[k]), px, y, pw, ph);
            const et = k === "prima" ? "Prima" : "Dopo", ew = larghezza(et, F.b, 9) + 14;
            rett(px + 8, y + ph - 26, ew, 18, COL.grigio, 0.85);
            testo(et, px + 15, y + ph - 13.5, { f: F.b, size: 9, colore: COL.bianco });
          }
          y += ph + 10;
          y = paragrafo(`**${clean(conPD.titolo)}** — ${luogo(conPD)}`, M, y, W - 2 * M, { size: 10, lh: 1.45, colore: COL.testo2 }) + 22;
        }
        prima = false;
      } else y += 4;
      const righe = Math.max(1, Math.floor((H - 70 - y) / (altCard + 14)));
      const qui = daFare.splice(0, righe * COLONNE);
      for (let i = 0; i < qui.length; i++) await card(qui[i], M + (i % COLONNE) * (cw + gap), y + Math.floor(i / COLONNE) * (altCard + 14), cw);
      await piede();
    }

    // ---- ultima: contatti
    nuova();
    fondoPieno(0, 0, W, H, COL.grigio);
    {
      const lg = await logoImg("MC-scuro-web.png"); const h = 70, w = lg.width * h / lg.height;
      pagina.drawImage(lg, { x: X(M), y: Y(M + 20 + h), width: w, height: h });
      let y = M + 20 + h + 40;
      y = paragrafo(clean(T.contatti.titolo), M, y, W - 2 * M, { size: 30, lh: 1.12, f: F.b, fb: F.b, colore: COL.bianco }) + 12;
      y = paragrafo("Chiamami o scrivimi su WhatsApp: vengo a vedere il tetto, ti dico cosa serve e ti preparo il preventivo. Il sopralluogo è gratuito e senza impegno.", M, y, W - 2 * M - 60, { size: 12, lh: 1.55, colore: COL.chiaro2 }) + 30;
      const righe = [["Telefono e WhatsApp", tel], email ? ["Email", email] : null, sito ? ["Sito", sito] : null, ["Sede", `${C.sede.frazione}, ${C.sede.comune} (${C.sede.provincia})`]].filter(Boolean);
      const yRecapiti = y;
      // QR su un riquadro bianco, accanto ai recapiti; i recapiti lunghi (un dominio) si rimpiccioliscono per non finirci sotto
      const lato = 150, qx = W - M - lato - 14, qy = yRecapiti + 4, spazio = qx - 14 - 16 - M;
      righe.forEach(([k, v]) => {
        const size = Math.min(17, spazio / larghezza(v, F.b, 1));
        testo(k, M, y, { f: F.s, size: 9.5, colore: COL.chiaro2 }); testo(v, M, y + 22, { f: F.b, size, colore: COL.bianco }); y += 50;
      });
      rett(qx - 14, qy - 14, lato + 28, lato + 28, COL.bianco);
      qrVettoriale(qx, qy, lato, COL.grigio);
      const nota = "Inquadra per salvare il contatto";
      testo(nota, qx + lato / 2 - larghezza(nota, F.s, 9) / 2, qy + lato + 34, { f: F.s, size: 9, colore: COL.chiaro2 });
      rett(M, H - 60, W - 2 * M, 0.8, "#6b6b62");
      const pie = [clean(C.nomeAttivita), certo(C.partitaIva) ? "P. IVA " + certo(C.partitaIva) : ""].filter(Boolean).join(" · ");
      testo(pie, M, H - 38, { size: 8.5, colore: COL.chiaro2 });
    }
    return { byte: await doc.save({ useObjectStreams: true }), pagine: numero };
  }

  // ================================================================ PowerPoint 16:9
  async function pptx() {
    const p = new PptxGenJS();
    p.layout = "LAYOUT_WIDE"; // 13,33 x 7,5 pollici
    p.author = "Marcello Carrara"; p.company = clean(C.nomeAttivita); p.title = "Marcello Carrara – Coperture e impermeabilizzazioni";
    const FONT = "Manrope", W = 13.333, H = 7.5, M = 0.6;
    const hexp = (h) => h.slice(1).toUpperCase();
    const dati = (file) => "data:image/" + (file.endsWith(".png") ? "png" : "jpeg") + ";base64," + fs.readFileSync(file).toString("base64");
    const runs = (t, opz = {}) => String(t).split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((x) => /^\*\*.*\*\*$/.test(x) ? { text: x.slice(2, -2), options: { ...opz, bold: true } } : { text: x, options: opz });
    const base = { fontFace: FONT, color: hexp(COL.testo), margin: 0, valign: "top" };
    const fotoCover = (s, file, x, y, w, h) => s.addImage({ data: dati(file), x, y, w, h, sizing: { type: "cover", w, h } });
    const logoSlide = (s, scuro) => { s.addImage({ data: dati(path.join(ROOT, "assets/logo", scuro ? "MC-scuro-web.png" : "MC-chiaro-web.png")), x: W - M - 0.5, y: H - 0.62, w: 0.5, h: 0.45 }); };
    const titolo = (s, t, opz = {}) => s.addText(t, { ...base, x: M, y: 0.5, w: W - 2 * M, h: 0.8, fontSize: 30, bold: true, ...opz });

    // copertina
    {
      const s = p.addSlide(); s.background = { color: hexp(COL.grigio) };
      if (fotoApertura) fotoCover(s, grande(fotoApertura), 5.6, 0, W - 5.6, H);
      s.addShape(p.ShapeType.rect, { x: 5.6, y: 0, w: 0.08, h: H, fill: { color: hexp(COL.verde) }, line: { color: hexp(COL.verde), width: 0 } });
      s.addImage({ data: dati(path.join(ROOT, "assets/logo/MC-Marcello-Carrara-coperture-scuro-web.png")), x: M, y: 0.6, w: 3.6, h: 3.6 * 342 / 1600 });
      s.addText([{ text: clean(T.apertura.titoloEvidenza) + "\n", options: { color: hexp(COL.verde), fontSize: 29 } }, { text: clean(T.apertura.titoloResto), options: { color: "FFFFFF", fontSize: 25 } }], { ...base, x: M, y: 2.1, w: 4.8, h: 2.6, bold: true, lineSpacingMultiple: 1.05 });
      s.addText(soloCerto(T.apertura.testo), { ...base, x: M, y: 4.85, w: 4.6, h: 1.4, fontSize: 13, color: hexp(COL.chiaro2), lineSpacingMultiple: 1.25 });
      s.addText((T.apertura.punti || []).map((x) => certo(x.testo)).filter(Boolean).join("   ·   "), { ...base, x: M, y: H - 0.75, w: 5, h: 0.4, fontSize: 10, color: hexp(COL.chiaro2), bold: true });
    }
    // il mio lavoro
    {
      const s = p.addSlide(); s.background = { color: "FFFFFF" };
      titolo(s, clean(CHI.titolo || "Il mio lavoro"));
      if (fotoMarcello) fotoCover(s, fotoMarcello, W - M - 4.2, 0.5, 4.2, H - 1.3);
      const blocchi = []; paragrafi.forEach((t, i) => { runs(t, { fontSize: 14, breakLine: false }).forEach((r) => blocchi.push(r)); if (i < paragrafi.length - 1) blocchi.push({ text: "\n\n", options: { fontSize: 8 } }); });
      s.addText(blocchi, { ...base, x: M, y: 1.45, w: W - 2 * M - 4.6, h: 3.9, fontSize: 14, color: hexp(COL.testo), lineSpacingMultiple: 1.25 });
      if (fatti.length >= 2) {
        const cw = (W - 2 * M - 4.6) / fatti.length;
        fatti.forEach((f, i) => {
          s.addText(clean(f.valore), { ...base, x: M + i * cw, y: 5.55, w: cw - 0.2, h: 0.6, fontSize: 28, bold: true });
          s.addText(clean(f.etichetta), { ...base, x: M + i * cw, y: 6.15, w: cw - 0.2, h: 0.7, fontSize: 11, color: hexp(COL.testo2) });
        });
      }
      logoSlide(s, false);
    }
    // servizi: ambiti
    {
      const s = p.addSlide(); s.background = { color: "FFFFFF" };
      titolo(s, clean(T.servizi.titolo));
      s.addText(soloCerto(T.servizi.testo), { ...base, x: M, y: 1.3, w: W - 2 * M - 2, h: 0.7, fontSize: 14, color: hexp(COL.testo2) });
      const amb = (T.servizi.ambiti || []).filter((a) => a.foto && esiste(fotoFile(a.foto)));
      const gap = 0.35, cw = (W - 2 * M - gap * (amb.length - 1)) / Math.max(1, amb.length), ch = cw * 2 / 3;
      amb.forEach((a, i) => {
        const x = M + i * (cw + gap);
        fotoCover(s, grande(fotoFile(a.foto)), x, 2.2, cw, ch);
        s.addText(clean(a.titolo), { ...base, x, y: 2.3 + ch, w: cw, h: 0.45, fontSize: 15, bold: true });
        s.addText(soloCerto(a.testo), { ...base, x, y: 2.8 + ch, w: cw, h: 1.2, fontSize: 11.5, color: hexp(COL.testo2), lineSpacingMultiple: 1.2 });
      });
      logoSlide(s, false);
    }
    // lavorazioni
    {
      const s = p.addSlide(); s.background = { color: hexp(COL.fondo) };
      titolo(s, "Le lavorazioni");
      const meta = Math.ceil(SERVIZI.length / 2), cw = (W - 2 * M - 0.5) / 2;
      [SERVIZI.slice(0, meta), SERVIZI.slice(meta)].forEach((col, c) => {
        const t = []; col.forEach((x, i) => { t.push({ text: clean(x.nome), options: { bold: true, fontSize: 15, breakLine: true } }); t.push({ text: soloCerto(x.breve), options: { fontSize: 12, color: hexp(COL.testo2), breakLine: true, paraSpaceAfter: 9 } }); });
        s.addText(t, { ...base, x: M + c * (cw + 0.5), y: 1.45, w: cw, h: H - 2.2, lineSpacingMultiple: 1.1 });
      });
      logoSlide(s, false);
    }
    // prima e dopo
    if (conPD) {
      const s = p.addSlide(); s.background = { color: hexp(COL.grigio) };
      titolo(s, "Prima e dopo", { color: "FFFFFF" });
      const pw = (W - 2 * M - 0.3) / 2, ph = Math.min(pw * 2 / 3, H - 2.6);
      ["prima", "dopo"].forEach((k, i) => {
        const x = M + i * (pw + 0.3);
        fotoCover(s, grande(fotoLavoro(conPD.primaDopo[k])), x, 1.45, pw, ph);
        s.addText(k === "prima" ? "Prima" : "Dopo", { ...base, x: x + 0.2, y: 1.45 + ph - 0.55, w: 0.95, h: 0.38, fontSize: 12, bold: true, color: "FFFFFF", fill: { color: hexp(COL.grigio) }, align: "center", valign: "middle" });
      });
      s.addText(`${clean(conPD.titolo)} — ${luogo(conPD)}`, { ...base, x: M, y: 1.6 + ph, w: W - 2 * M, h: 0.5, fontSize: 13, color: hexp(COL.chiaro2) });
      logoSlide(s, true);
    }
    // un lavoro per slide
    LAVORI.forEach((l) => {
      const s = p.addSlide(); s.background = { color: "FFFFFF" };
      const f = (l.foto || []).map((x) => fotoLavoro(x.file)).find(esiste);
      const fw = 7.6;
      if (f) fotoCover(s, grande(f), 0, 0, fw, H); else s.addShape(p.ShapeType.rect, { x: 0, y: 0, w: fw, h: H, fill: { color: hexp(COL.linea) }, line: { width: 0, color: hexp(COL.linea) } });
      const x = fw + 0.5, w = W - x - M;
      s.addText(clean(l.titolo), { ...base, x, y: 0.6, w, h: 1.4, fontSize: 24, bold: true, lineSpacingMultiple: 1.05 });
      s.addText(luogo(l), { ...base, x, y: 2.05, w, h: 0.4, fontSize: 13, color: hexp(COL.testo2) });
      const righe = [["Tipo di copertura", certo(l.tipologia)], ["Superficie", certo(l.superficieMq) ? migliaia(certo(l.superficieMq)) + " m²" : ""], ["Durata del cantiere", certo(l.durataGiorni) ? certo(l.durataGiorni) + " giorni" : ""], ["Materiali", (l.materiali || []).map(certo).filter(Boolean).join(", ")], ["Lavorazioni", (l.servizi || []).map(nomeServizio).join(", ")]].filter((r) => r[1]);
      const t = []; righe.forEach(([k, v]) => { t.push({ text: k, options: { fontSize: 10, color: hexp(COL.testo2), breakLine: true } }); t.push({ text: v, options: { fontSize: 13, bold: true, breakLine: true, paraSpaceAfter: 8 } }); });
      s.addText(t, { ...base, x, y: 2.65, w, h: 3.1, lineSpacingMultiple: 1.05 });
      const desc = soloCerto(l.descrizione);
      if (desc && !/Lavoro di esempio/i.test(desc)) s.addText(desc, { ...base, x, y: 5.75, w, h: 1.2, fontSize: 11, color: hexp(COL.testo2), lineSpacingMultiple: 1.2 });
      logoSlide(s, false);
    });
    // dove lavoro
    {
      const s = p.addSlide(); s.background = { color: hexp(COL.fondo) };
      titolo(s, clean(T.zone.titolo));
      s.addText(clean(T.zone.base), { ...base, x: M, y: 1.35, w: W - 2 * M, h: 0.5, fontSize: 15, color: hexp(COL.testo2) });
      const cw = (W - 2 * M - 0.5) / 2;
      s.addText([{ text: "Italia", options: { bold: true, fontSize: 16, breakLine: true } }, { text: (C.zone.italia || []).join(", "), options: { fontSize: 14 } }], { ...base, x: M, y: 2.2, w: cw, h: 1.6, lineSpacingMultiple: 1.2 });
      s.addText([{ text: "Svizzera", options: { bold: true, fontSize: 16, breakLine: true } }, { text: (C.zone.svizzera || []).join(", "), options: { fontSize: 14 } }], { ...base, x: M + cw + 0.5, y: 2.2, w: cw, h: 1.6, lineSpacingMultiple: 1.2 });
      s.addText([{ text: clean(T.zone.province).replace(/:$/, ""), options: { bold: true, fontSize: 16, breakLine: true } }, { text: (C.province || []).join(", "), options: { fontSize: 14 } }], { ...base, x: M, y: 4.1, w: W - 2 * M, h: 2, lineSpacingMultiple: 1.2 });
      logoSlide(s, false);
    }
    // contatti
    {
      const s = p.addSlide(); s.background = { color: hexp(COL.grigio) };
      s.addImage({ data: dati(path.join(ROOT, "assets/logo/MC-scuro-web.png")), x: M, y: 0.6, w: 1.3, h: 1.3 * 1438 / 1600 });
      s.addText(clean(T.contatti.titolo), { ...base, x: M, y: 2.0, w: 7.6, h: 1.4, fontSize: 32, bold: true, color: "FFFFFF", lineSpacingMultiple: 1.05 });
      const righe = [["Telefono e WhatsApp", tel], email ? ["Email", email] : null, sito ? ["Sito", sito] : null, ["Sede", `${C.sede.frazione}, ${C.sede.comune} (${C.sede.provincia})`]].filter(Boolean);
      const t = []; righe.forEach(([k, v]) => { t.push({ text: k, options: { fontSize: 11, color: hexp(COL.chiaro2), breakLine: true } }); t.push({ text: v, options: { fontSize: 18, bold: true, color: "FFFFFF", breakLine: true, paraSpaceAfter: 10 } }); });
      s.addText(t, { ...base, x: M, y: 3.6, w: 7.6, h: 3.4 });
      s.addShape(p.ShapeType.rect, { x: W - M - 3.2, y: 2.0, w: 3.2, h: 3.2, fill: { color: "FFFFFF" }, line: { color: "FFFFFF", width: 0 } });
      s.addImage({ data: "data:image/png;base64," + pngQr(COL.grigio).toString("base64"), x: W - M - 2.95, y: 2.25, w: 2.7, h: 2.7 });
      s.addText("Inquadra per salvare il contatto", { ...base, x: W - M - 3.2, y: 5.35, w: 3.2, h: 0.4, fontSize: 11, color: hexp(COL.chiaro2), align: "center" });
    }
    return p.write({ outputType: "nodebuffer", compression: true });
  }

  // QR in PNG (per PowerPoint), senza librerie: un PNG a 2 colori scritto a mano
  function pngQr(scuroHex) {
    const zlib = createRequire(import.meta.url)("node:zlib");
    const m = 24, bordo = 0, n = NQ * m + bordo * 2;
    const px = Buffer.alloc((n * 4 + 1) * n, 0);
    const sc = [parseInt(scuroHex.slice(1, 3), 16), parseInt(scuroHex.slice(3, 5), 16), parseInt(scuroHex.slice(5, 7), 16)];
    const metti = (x, y) => { const o = y * (n * 4 + 1) + 1 + x * 4; px[o] = sc[0]; px[o + 1] = sc[1]; px[o + 2] = sc[2]; px[o + 3] = 255; };
    for (let r = 0; r < NQ; r++) for (let c = 0; c < NQ; c++) {
      if (!qr.isDark(r, c)) continue;
      const eye = occhio(r, c), cx = c * m + m / 2, cy = r * m + m / 2;
      for (let y = r * m; y < (r + 1) * m; y++) for (let x = c * m; x < (c + 1) * m; x++) {
        if (eye || (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= (m * 0.46) ** 2) metti(x, y);
      }
    }
    const crc = (b) => { let c, t = []; for (let k = 0; k < 256; k++) { c = k; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[k] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
    const blocco = (tipo, dati) => { const l = Buffer.alloc(4); l.writeUInt32BE(dati.length); const td = Buffer.concat([Buffer.from(tipo), dati]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), blocco("IHDR", ihdr), blocco("IDAT", zlib.deflateSync(px, { level: 9 })), blocco("IEND", Buffer.alloc(0))]);
  }

  // ================================================================ scrittura
  const cartella = path.join(DIST, "brochure"); fs.mkdirSync(cartella, { recursive: true });
  const out = { creata: new Date().toISOString(), file: [] };
  const scrivi = (nome, dati, info) => { fs.writeFileSync(path.join(cartella, nome), dati); out.file.push({ file: nome, byte: dati.length, ...info }); };
  const leggera = await pdf(); scrivi("Brochure-MC-Marcello-Carrara.pdf", Buffer.from(leggera.byte), { tipo: "pdf", pagine: leggera.pagine });
  const tipo = await pdf({ abbondanza: 8.504 }); scrivi("Brochure-MC-Marcello-Carrara-tipografia.pdf", Buffer.from(tipo.byte), { tipo: "pdf-tipografia", pagine: tipo.pagine });
  scrivi("Presentazione-MC-Marcello-Carrara.pptx", await pptx(), { tipo: "pptx", slide: 6 + LAVORI.length + (conPD ? 1 : 0) });
  // il font del PowerPoint, per chi non l'ha sul computer
  const z = new JSZip();
  ["Regular", "SemiBold", "ExtraBold"].forEach((n) => z.file(`Manrope-${n}.ttf`, fontFile(n)));
  z.file("OFL.txt", fs.readFileSync(path.join(ROOT, "tools/brochure/OFL-manrope.txt")));
  scrivi("Font-Manrope.zip", await z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }), { tipo: "font" });
  fs.writeFileSync(path.join(cartella, "brochure.json"), JSON.stringify(out, null, 1));
  return out;
}
