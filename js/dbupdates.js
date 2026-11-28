// Database-updates (Luc, 28-11-2026): de Pi vergelijkt elke nacht de gedeelde database met Sigdex
// (ko-import/dbsync.mjs). Kleine wijzigingen gaan automatisch; grote wachten op Lucs akkoord.
//   blob `dbupdates`         {lastCheck, lastChange, sigdex, lastError?, log:[…], pending:[…]}  (schrijft de Pi)
//   blob `dbupdates-akkoord` {decisions: {<pending-id>: "ja"|"nee"}}                          (schrijft de admin)
//   blob `factionlist`       {extra: {<faction>: {formations, alliance}}}  nieuwe factions buiten AOS_FACTIONS
import * as backend from "./backend.js";
import { icon } from "./icons.js";
import { AOS_FACTIONS } from "./factions.js";

const SEEN_KEY = "aoscomp_dbupdates_seen";
let cache = null;

const dag = (iso) => (iso ? new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }) : "–");
const tijd = (iso) => (iso ? new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "–");
const seenKey = (user) => `${SEEN_KEY}_${String(user || "").toLowerCase()}`;
const getSeen = (user) => { try { return localStorage.getItem(seenKey(user)) || ""; } catch { return ""; } };
const setSeen = (user, iso) => { try { localStorage.setItem(seenKey(user), iso || ""); } catch { /* geen opslag */ } };

// Bij het inloggen: status ophalen en nieuwe factions toevoegen aan AOS_FACTIONS.
export async function loadDbUpdates() {
  if (!backend.hasBackend()) return null;
  try {
    const [status, lijst] = await Promise.all([backend.getShared("dbupdates"), backend.getShared("factionlist")]);
    for (const [naam, info] of Object.entries(lijst?.extra || {})) if (!AOS_FACTIONS[naam]) AOS_FACTIONS[naam] = info.formations || [];
    cache = status || null;
  } catch (e) {
    console.warn("Database-updates niet geladen:", e.message);
  }
  return cache;
}

// Balk op het startscherm: nieuw sinds het laatste bezoek, of (admin) iets wacht op akkoord.
export function dbUpdatesBanner(state, { el, esc, navigate }) {
  if (!cache) return null;
  const wacht = state.user.isAdmin ? (cache.pending || []).filter((p) => p.status === "wacht").length : 0;
  const nieuw = cache.lastChange && cache.lastChange > getSeen(state.user.name) ? (cache.log || []).filter((l) => l.date > getSeen(state.user.name)) : [];
  if (!wacht && !nieuw.length) return null;
  const tekst = [
    nieuw.length ? `Database bijgewerkt (${dag(nieuw[0].date)}): ${esc([...new Set(nieuw.flatMap((l) => Object.keys(l.factions || {})))].slice(0, 4).join(", ") || nieuw[0].title)}` : "",
    wacht ? `${wacht} ${wacht === 1 ? "wijziging wacht" : "wijzigingen wachten"} op je akkoord` : "",
  ].filter(Boolean).join(" · ");
  const bar = el(`<div class="db-banner"><span>${icon("refresh")} ${tekst}</span><button class="small">Bekijken</button></div>`);
  bar.querySelector("button").addEventListener("click", () => navigate("dbupdates"));
  return bar;
}

export function renderDbUpdates(ctx) {
  const { state, app, navigate, el, esc } = ctx;
  const isAdmin = !!state.user.isAdmin;
  const header = el(`<div class="topbar">
    <span class="title">${icon("refresh", 18)} Database-updates</span>
    <button class="small" id="back">${icon("back")} Terug</button>
  </div>`);
  header.querySelector("#back").addEventListener("click", () => navigate(state.dbUpdatesReturn || "home"));
  app.appendChild(header);
  const body = el(`<div><p class="subtitle">Laden…</p></div>`);
  app.appendChild(body);

  let akkoord = { decisions: {} };
  const teken = () => {
    body.innerHTML = "";
    const s = cache || { log: [], pending: [] };
    body.appendChild(el(`<p class="subtitle">Elke nacht vergelijkt de server de database met Sigdex. Kleine wijzigingen (punten, teksten,
      stats, wapens, keywords, nieuwe units en regels voor bestaande legers) gaan automatisch; grote (nieuw battletome, nieuwe
      faction) wachten op ${isAdmin ? "jouw akkoord" : "akkoord van de beheerder"}. Opgeslagen legers worden meteen mee bijgewerkt.</p>`));
    body.appendChild(el(`<p class="subtitle">Laatste controle: <b>${tijd(s.lastCheck)}</b>${s.sigdex?.bsdata ? ` · Sigdex-data ${esc(String(s.sigdex.bsdata).slice(0, 7))}` : ""}</p>`));
    if (s.lastError && (!s.lastCheck || s.lastError.date >= s.lastCheck)) {
      body.appendChild(el(`<div class="card db-error">${icon("zap")} Laatste controle mislukt (${tijd(s.lastError.date)}): ${esc(s.lastError.message)}</div>`));
    }

    const open = (s.pending || []).filter((p) => ["wacht", "bezig", "mislukt", "handwerk"].includes(p.status));
    body.appendChild(el(`<h3>${icon("flag")} Wacht op akkoord</h3>`));
    if (!open.length) body.appendChild(el(`<p class="empty">Niets.</p>`));
    for (const p of open) {
      const besluit = akkoord.decisions?.[p.id];
      const chip = p.status === "bezig" ? "Wordt uitgevoerd…" : p.status === "mislukt" ? "Mislukt" : p.status === "handwerk" ? "Handwerk" : besluit === "ja" ? "Goedgekeurd — volgt binnen 5 min" : besluit === "nee" ? "Afgewezen" : "Wacht";
      const card = el(`<div class="card db-pending ${p.status}">
        <div class="card-header"><div><h3>${esc(p.title)}</h3><div class="subtitle">${dag(p.created)}</div></div>
        <span class="chip tag ${p.status === "mislukt" ? "dim" : ""}">${esc(chip)}</span></div>
        ${p.status === "handwerk" ? `<p class="subtitle">Dit kan niet automatisch (BSData is offline, of de wijziging vraagt een keuze). Vraag Claude om het door te voeren.</p>` : ""}
        ${p.error ? `<p class="subtitle">Fout: ${esc(p.error)}</p>` : ""}
        ${p.detail?.length ? `<details><summary>Details (${p.detail.length} regels)</summary><div class="db-detail">${p.detail.map((l) => `<div${/^—/.test(l) ? ' class="kop"' : ""}>${esc(l)}</div>`).join("")}</div></details>` : ""}
      </div>`);
      if (isAdmin && ((p.status === "wacht" && !besluit) || p.status === "handwerk" || p.status === "mislukt")) {
        const knoppen = el(`<div class="btnrow"></div>`);
        if (p.status === "wacht") knoppen.appendChild(el(`<button class="primary small" data-b="ja">${icon("check")} Doorvoeren</button>`));
        knoppen.appendChild(el(`<button class="small" data-b="nee">${p.status === "wacht" ? "Afwijzen" : "Verbergen"}</button>`));
        knoppen.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => besluiten(p, b.dataset.b)));
        card.appendChild(knoppen);
      }
      body.appendChild(card);
    }

    body.appendChild(el(`<h3>${icon("list")} Logboek</h3>`));
    const log = s.log || [];
    if (!log.length) body.appendChild(el(`<p class="empty">Nog geen wijzigingen doorgevoerd.</p>`));
    for (const l of log) {
      const facties = Object.entries(l.factions || {});
      body.appendChild(el(`<div class="card db-log">
        <div class="card-header"><div><h3>${esc(l.title)}</h3><div class="subtitle">${tijd(l.date)} · ${l.kind === "auto" ? "automatisch" : "na akkoord"}</div></div></div>
        ${facties.map(([f, regels]) => `<div class="db-fac"><b>${esc(f)}</b>${regels.map((r) => `<div>${esc(r)}</div>`).join("")}</div>`).join("")}
        ${(l.lines || []).map((r) => `<div class="subtitle">${esc(r)}</div>`).join("")}
      </div>`));
    }
    const done = (s.pending || []).filter((p) => ["uitgevoerd", "afgewezen"].includes(p.status));
    if (done.length) {
      body.appendChild(el(`<details class="type-group"><summary>Afgehandeld (${done.length})</summary>${done.map((p) => `<div class="subtitle">${dag(p.done)} · ${esc(p.status)} · ${esc(p.title)}</div>`).join("")}</details>`));
    }
    if (s.lastChange) setSeen(state.user.name, s.lastChange);
  };

  async function besluiten(p, b) {
    if (b === "ja" && !confirm(`"${p.title}" doorvoeren?\n\nDe oude regels worden eerst gearchiveerd en er komt een back-up; opgeslagen legers worden mee bijgewerkt.`)) return;
    try {
      const cur = (await backend.getShared("dbupdates-akkoord")) || { decisions: {} };
      cur.decisions = { ...(cur.decisions || {}), [p.id]: b };
      await backend.setShared("dbupdates-akkoord", cur);
      akkoord = cur;
      teken();
    } catch (e) {
      alert("Opslaan mislukt: " + e.message);
    }
  }

  (async () => {
    await loadDbUpdates();
    try { akkoord = (await backend.getShared("dbupdates-akkoord")) || { decisions: {} }; } catch { /* alleen tonen */ }
    teken();
  })();
}
