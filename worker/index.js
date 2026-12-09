// Pannello di Marcello: API sul Worker Cloudflare.
// Il sito resta statico (cartella dist/, servita come "assets"); il Worker risponde solo a /api/*.
//
//   POST /api/entra      { password }             → cookie di sessione (30 giorni)
//   POST /api/esci                                → cancella il cookie
//   GET  /api/contenuti                           → file di contenuto attuali da GitHub + commit di partenza
//   POST /api/pubblica   { base, file, immagini, elimina } → un solo commit su GitHub; Cloudflare ripubblica
//
// Segreti (Cloudflare › progetto › Settings › Variables and Secrets):
//   PASSWORD_PANNELLO  la password di Marcello
//   CHIAVE_SESSIONE    stringa casuale lunga, firma i cookie
//   GITHUB_TOKEN       token GitHub con permesso di scrittura sui contenuti del solo repository del sito
// Variabili (wrangler.jsonc › vars): GITHUB_REPO, GITHUB_RAMO, GITHUB_API (solo per le prove locali)

const FILE_CONTENUTI = [
  "content/lavori.json",
  "content/testi.json",
  "content/chi.json",
  "content/faq.json",
  "content/servizi.json",
  "site.config.json",
];
// percorsi in cui il pannello può scrivere o cancellare foto
const CARTELLE_FOTO = ["assets/lavori/", "assets/foto/"];
const DURATA_SESSIONE = 30 * 24 * 3600; // secondi
const MAX_FOTO_BYTE = 6 * 1024 * 1024; // una foto già ridotta nel browser pesa ~300 KB: 6 MB è un tetto di sicurezza
const MAX_FOTO_PER_PUBBLICAZIONE = 60;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      return await api(req, env, url);
    } catch (e) {
      return json({ errore: "Errore del server: " + (e && e.message ? e.message : String(e)) }, 500);
    }
  },
};

async function api(req, env, url) {
  const p = url.pathname;
  if (req.method === "POST" && !sicura(req)) return json({ errore: "Richiesta non valida." }, 400);

  if (p === "/api/entra" && req.method === "POST") return entra(req, env);
  if (p === "/api/esci" && req.method === "POST") return json({ ok: true }, 200, { "Set-Cookie": cookie("", 0) });

  if (!(await sessioneValida(req, env))) return json({ errore: "Accesso scaduto: entra di nuovo." }, 401);
  if (p === "/api/contenuti" && req.method === "GET") return contenuti(env);
  if (p === "/api/pubblica" && req.method === "POST") return pubblica(req, env);
  if (p === "/api/storico" && req.method === "GET") return storico(env);
  return json({ errore: "Indirizzo sconosciuto." }, 404);
}

// ---------- accesso ----------
// le richieste che cambiano qualcosa arrivano solo dal pannello: JSON e intestazione propria
// (insieme al cookie SameSite=Strict bastano contro i siti che provano a inviare richieste al posto di Marcello)
function sicura(req) {
  return (req.headers.get("content-type") || "").startsWith("application/json") && req.headers.get("x-pannello") === "1";
}

async function entra(req, env) {
  if (!env.PASSWORD_PANNELLO || !env.CHIAVE_SESSIONE) return json({ errore: "Pannello non ancora configurato (manca la password)." }, 503);
  // massimo 5 tentativi al minuto per indirizzo, se il limitatore è configurato
  if (env.LIMITE_ACCESSI) {
    const ip = req.headers.get("cf-connecting-ip") || "sconosciuto";
    const { success } = await env.LIMITE_ACCESSI.limit({ key: ip });
    if (!success) return json({ errore: "Troppi tentativi. Riprova tra un minuto." }, 429);
  }
  const { password } = await req.json().catch(() => ({}));
  if (typeof password !== "string" || !(await uguali(password, env.PASSWORD_PANNELLO, env.CHIAVE_SESSIONE))) {
    return json({ errore: "Password sbagliata." }, 401);
  }
  const scade = Math.floor(Date.now() / 1000) + DURATA_SESSIONE;
  const firma = await hmac(env.CHIAVE_SESSIONE, "sessione:" + scade);
  return json({ ok: true }, 200, { "Set-Cookie": cookie(`${scade}.${firma}`, DURATA_SESSIONE) });
}

function cookie(valore, maxAge) {
  return `mc_sessione=${valore}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

async function sessioneValida(req, env) {
  if (!env.CHIAVE_SESSIONE) return false;
  const m = (req.headers.get("cookie") || "").match(/(?:^|;\s*)mc_sessione=(\d+)\.([A-Za-z0-9_-]+)/);
  if (!m) return false;
  if (Number(m[1]) < Date.now() / 1000) return false;
  return (await hmac(env.CHIAVE_SESSIONE, "sessione:" + m[1])) === m[2];
}

async function hmac(chiave, testo) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(chiave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(testo));
  return btoa(String.fromCharCode(...new Uint8Array(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
// confronto a tempo costante: si confrontano le firme, non le password
async function uguali(a, b, chiave) {
  const [x, y] = await Promise.all([hmac(chiave, "pw:" + a), hmac(chiave, "pw:" + b)]);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.min(x.length, y.length); i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

// ---------- GitHub ----------
function gh(env) {
  const base = (env.GITHUB_API || "https://api.github.com") + "/repos/" + env.GITHUB_REPO;
  const call = async (metodo, percorso, corpo) => {
    const r = await fetch(base + percorso, {
      method: metodo,
      headers: {
        Authorization: "Bearer " + env.GITHUB_TOKEN,
        Accept: "application/vnd.github+json",
        "User-Agent": "pannello-marcello-carrara",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(corpo ? { "Content-Type": "application/json" } : {}),
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const t = await r.text();
    if (!r.ok) {
      const e = new Error(`GitHub ${metodo} ${percorso}: ${r.status} ${t.slice(0, 200)}`);
      e.stato = r.status;
      throw e;
    }
    return t ? JSON.parse(t) : null;
  };
  return call;
}
const ramo = (env) => env.GITHUB_RAMO || "main";

async function contenuti(env) {
  const g = gh(env);
  const ref = await g("GET", `/git/ref/heads/${ramo(env)}`);
  const head = ref.object.sha;
  const file = {};
  await Promise.all(FILE_CONTENUTI.map(async (f) => {
    const r = await g("GET", `/contents/${f}?ref=${head}`);
    file[f] = decodificaB64(r.content);
  }));
  return json({ base: head, file });
}

async function pubblica(req, env) {
  const corpo = await req.json().catch(() => null);
  if (!corpo || typeof corpo.base !== "string") return json({ errore: "Richiesta non valida." }, 400);
  const nuoviFile = corpo.file || {};
  const immagini = corpo.immagini || [];
  const elimina = corpo.elimina || [];

  // solo percorsi previsti
  for (const f of Object.keys(nuoviFile)) {
    if (!FILE_CONTENUTI.includes(f)) return json({ errore: "File non modificabile: " + f }, 400);
    try { JSON.parse(nuoviFile[f]); } catch { return json({ errore: "Contenuto non valido in " + f }, 400); }
  }
  const fotoOk = (p) => typeof p === "string" && CARTELLE_FOTO.some((c) => p.startsWith(c)) && /^[a-z0-9/_.-]+\.jpg$/.test(p) && !p.includes("..");
  if (immagini.length > MAX_FOTO_PER_PUBBLICAZIONE) return json({ errore: "Troppe foto in una volta." }, 400);
  for (const im of immagini) {
    if (!fotoOk(im.percorso) || typeof im.dati !== "string") return json({ errore: "Foto non valida: " + im.percorso }, 400);
    if (im.dati.length * 0.75 > MAX_FOTO_BYTE) return json({ errore: "Foto troppo grande: " + im.percorso }, 400);
  }
  for (const p of elimina) if (!fotoOk(p)) return json({ errore: "Non si può eliminare: " + p }, 400);
  if (!Object.keys(nuoviFile).length && !immagini.length && !elimina.length) return json({ errore: "Niente da pubblicare." }, 400);

  const g = gh(env);
  const ref = await g("GET", `/git/ref/heads/${ramo(env)}`);
  const head = ref.object.sha;
  // se nel frattempo i contenuti sono cambiati (per esempio Riccardo ha pubblicato dal computer), non si
  // sovrascrive niente: il pannello avvisa e la bozza resta sul telefono
  if (head !== corpo.base) return json({ errore: "Il sito è stato aggiornato da un'altra parte mentre lavoravi.", conflitto: true }, 409);

  const commit = await g("GET", `/git/commits/${head}`);
  const tree = [];
  for (const [f, testo] of Object.entries(nuoviFile)) tree.push({ path: f, mode: "100644", type: "blob", content: testo });
  for (const im of immagini) {
    const blob = await g("POST", "/git/blobs", { content: im.dati, encoding: "base64" });
    tree.push({ path: im.percorso, mode: "100644", type: "blob", sha: blob.sha });
  }
  // si cancellano solo file che esistono davvero (GitHub rifiuta di togliere un file inesistente)
  for (const p of elimina) {
    try { await g("GET", `/contents/${p}?ref=${head}`); tree.push({ path: p, mode: "100644", type: "blob", sha: null }); }
    catch (e) { if (e.stato !== 404) throw e; }
  }
  const nuovoTree = await g("POST", "/git/trees", { base_tree: commit.tree.sha, tree });
  // messaggio del salvataggio: prima riga breve, poi il riepilogo delle modifiche (diventa lo storico)
  let messaggio = "Pannello: aggiornamento";
  if (typeof corpo.messaggio === "string" && corpo.messaggio.trim()) {
    const [titolo, ...resto] = corpo.messaggio.trim().split("\n");
    messaggio = ("Pannello: " + titolo.replace(/^Pannello:\s*/, "")).slice(0, 200) + (resto.length ? "\n\n" + resto.join("\n").trim().slice(0, 6000) : "");
  }
  const nuovo = await g("POST", "/git/commits", { message: messaggio, tree: nuovoTree.sha, parents: [head] });
  try {
    await g("PATCH", `/git/refs/heads/${ramo(env)}`, { sha: nuovo.sha, force: false });
  } catch (e) {
    if (e.stato === 422) return json({ errore: "Il sito è stato aggiornato da un'altra parte mentre pubblicavi.", conflitto: true }, 409);
    throw e;
  }
  return json({ ok: true, base: nuovo.sha });
}

// ---------- storico: le ultime pubblicazioni, lette dai salvataggi su GitHub ----------
async function storico(env) {
  const g = gh(env);
  // solo le pubblicazioni fatte dal pannello (gli aggiornamenti tecnici del sito non compaiono)
  const lista = await g("GET", `/commits?sha=${ramo(env)}&per_page=100`);
  return json({
    voci: lista
      // il pannello scrive "Pannello: N modifiche" (o "Pannello: aggiornamento"); i vecchi salvataggi "Aggiornamento dal pannello"
      .filter((c) => /^Pannello: (\d+ modific[ah]e?|1 modifica|aggiornamento)\s*(\n|$)/.test(c.commit.message) || /^Aggiornamento dal pannello/.test(c.commit.message))
      .slice(0, 40)
      .map((c) => ({ sha: c.sha, data: c.commit.author && c.commit.author.date, messaggio: c.commit.message })),
  });
}

// ---------- utilità ----------
function decodificaB64(s) {
  const bin = atob(s.replace(/\n/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
function json(dati, stato = 200, extra = {}) {
  return new Response(JSON.stringify(dati), {
    status: stato,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...extra },
  });
}
