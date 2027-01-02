import * as store from "./storage.js";
import * as backend from "./backend.js";
import * as sharedb from "./sharedb.js";
import { AOS_FACTIONS } from "./factions.js";
import { renderSetup } from "./setup.js";
import { renderCompanion } from "./companion.js";
import { renderDatabase } from "./database.js";
import { renderArchive } from "./archive.js";
import { renderTournament } from "./tournament.js";
import { renderTeamGames, reconcileTeamEvents, repairTeamLists } from "./teamgames.js";
import { REPO_URL } from "./armynotes.js";
import { renderStats } from "./stats.js";
import { icon } from "./icons.js";
import { openModal } from "./modelview.js";
import { armyTotalsHtml } from "./armystats.js";
import { openAllBattleplansModal } from "./battleplanview.js";
import { loadDbUpdates, dbUpdatesBanner, renderDbUpdates } from "./dbupdates.js";
import { renderArmyView } from "./armyview.js";
import { illegalMark } from "./armyexport.js";
import { renderOpponents, opponentEntries } from "./opponents.js";
import { renderInspiration } from "./inspiration.js";
import { liveRef, locate, mergeLive, mergeItemGames, sameGame, flatten, setPath } from "./livegame.js";
import { openPlayChooser, plannedList, plannedCard, closePlanned } from "./planned.js";

const app = document.getElementById("app");

// Eenvoudige router-state
const state = {
  screen: "login", // login | home | admin | setup | companion
  user: null,      // { name, isAdmin }
  data: null,      // { armies, modelLibrary }
  armyId: null,
};

// ---------- Adres per pagina (Luc 19-12-2026) ----------
// Elke pagina staat in de hash van de url, bijv. `#/setup?armyId=…&setupReturn=home`. Bij
// verversen opent de app daardoor dezelfde pagina weer, en de terugknop (browser, Android)
// gaat naar de vorige pagina. Een hash in plaats van een pad, zodat GitHub Pages en de Pi geen
// server-instellingen nodig hebben. Alleen de keuzes die bij navigate() horen staan erin;
// wat een scherm intern onthoudt (gekozen tab, open kaartje) niet.
const SCREENS = ["home", "admin", "armyview", "opponents", "inspiration", "setup", "companion", "database",
  "archive", "stats", "dbupdates", "tournament", "teamgames"];
const ROUTE_KEYS = ["armyId", "setupReturn", "viewReturn", "dbReturn", "dbUpdatesReturn", "tournamentOpenId", "teamOpenId", "tournamentRef", "dbFaction", "dbAoR", "dbMode", "dbRules"];
// Welke van die keuzes bij welk scherm in de url horen (de rest blijft wel in `state`).
const SCREEN_KEYS = {
  setup: ["armyId", "setupReturn"], armyview: ["armyId", "viewReturn"],
  companion: ["armyId", "tournamentRef", "teamOpenId"], database: ["armyId", "dbReturn", "dbFaction", "dbAoR", "dbMode", "dbRules"],
  dbupdates: ["dbUpdatesReturn"], tournament: ["tournamentOpenId"], teamgames: ["teamOpenId"],
};
function routeHash() {
  if (!SCREENS.includes(state.screen)) return "";
  const q = new URLSearchParams();
  for (const k of SCREEN_KEYS[state.screen] || []) {
    const v = state[k];
    if (v === null || v === undefined || v === "") continue;
    q.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  const qs = q.toString();
  return `#/${state.screen}${qs ? "?" + qs : ""}`;
}
function parseRoute(hash) {
  const m = /^#\/([a-z]+)(?:\?(.*))?$/i.exec(hash || "");
  if (!m || !SCREENS.includes(m[1])) return null;
  const opts = {};
  for (const [k, v] of new URLSearchParams(m[2] || "")) {
    if (!ROUTE_KEYS.includes(k)) continue;
    if (k === "tournamentRef") { try { opts[k] = JSON.parse(v); } catch { /* kapotte link */ } } else opts[k] = v;
  }
  return { screen: m[1], opts };
}
// Bestaat wat de link noemt nog? Anders naar het startscherm (bijv. een verwijderd leger).
function routeValid(r) {
  if (r.screen === "admin" && !state.user?.isAdmin) return false;
  if (["setup", "armyview", "companion"].includes(r.screen) && !store.findArmy(state.data, r.opts.armyId)) return false;
  return true;
}
function syncUrl(replace) {
  const hash = routeHash();
  const url = hash || location.pathname + location.search;
  if ((location.hash || "") === hash) return;
  history[replace ? "replaceState" : "pushState"](null, "", url);
}
// De pagina waar de app mee geopend werd (lezen vóór de login hem overschrijft).
let initialRoute = parseRoute(location.hash);

export function navigate(screen, opts = {}, { replace = false } = {}) {
  Object.assign(state, opts, { screen });
  syncUrl(replace || screen === "login");
  render();
}

// Terug/vooruit in de browser of op Android: de pagina uit de url tekenen.
window.addEventListener("popstate", () => {
  if (!state.user) return;
  const r = parseRoute(location.hash);
  for (const m of document.querySelectorAll(".modal-overlay")) m.remove();
  if (state.screen === "companion" || state.screen === "setup") saveData();
  for (const k of ROUTE_KEYS) state[k] = null;
  if (r && routeValid(r)) { Object.assign(state, r.opts, { screen: r.screen }); render(); }
  else navigate("home", {}, { replace: true });
});

export function saveData() {
  store.saveUserData(state.user.name, state.data);
  // Met backend: ook (debounced) naar de server syncen
  if (backend.hasBackend() && backend.getToken()) {
    backend.pushData(state.data);
  }
}

// ---------- Samenvoegen in plaats van overschrijven ----------
// Voegt lijsten samen op id: alles wat op de server staat maar hier niet, komt
// erbij. Gevolg: iets wat je op één apparaat verwijdert kan via een ander apparaat
// terugkomen. Dat is bewust — data terugkrijgen is erger dan een dubbele regel.
//
// Bij hetzelfde id kijken we naar `syncBase`: de versie die dit apparaat het laatst
// van de server kreeg (of erheen stuurde). Is het item hier sindsdien niet veranderd,
// maar op de server wel, dan wint de server. Anders wint de lokale versie (dat is wat
// je op je scherm hebt aangepast). Zonder die basis wonnen lokale kopieën altijd, en
// draaide een apparaat met oude gegevens elke serverupdate van een leger terug —
// zo verdwenen op 08-10-2026 de modelaantallen uit 6 legers.
const LIST_KEYS = ["armies", "gameArchive", "tournaments", "teamEvents", "modelLibrary", "opponentArmies", "inspirationArmies", "plannedGames"];
let syncBase = null; // { [lijst]: Map(id → JSON) }
function rememberBase(data) {
  syncBase = {};
  for (const key of LIST_KEYS) {
    syncBase[key] = new Map((data?.[key] || []).filter((x) => x && x.id).map((x) => [x.id, JSON.stringify(x)]));
  }
}
backend.setPushHandler((pushed) => rememberBase(pushed));

function mergeLists(local, remote, base = null, key = "") {
  const remoteById = new Map((remote || []).filter((x) => x && x.id).map((x) => [x.id, x]));
  let replaced = 0;
  const out = (local || []).map((item) => {
    const r = item && item.id ? remoteById.get(item.id) : null;
    const b = r && base ? base.get(item.id) : undefined;
    if (b === undefined) return item;
    const rj = JSON.stringify(r);
    if (rj === b) return item;
    if (JSON.stringify(item) === b) { replaced++; return r; }
    // Aan beide kanten veranderd: lokaal blijft, met de live-velden van de schaakklok erin.
    if (key && mergeItemGames(key, item, r, JSON.parse(b))) replaced++;
    return item;
  });
  const have = new Set(out.map((x) => x && x.id).filter(Boolean));
  for (const item of remote || []) {
    if (item && item.id && !have.has(item.id)) { out.push(item); have.add(item.id); }
  }
  return { list: out, replaced };
}

// Twee versies van hetzelfde toernooi: de slots slot-voor-slot bijwerken, want
// "deze game is gespeeld" is informatie die nooit mag verdwijnen. Een apparaat dat
// het toernooi nog als onbegonnen kende, zette anders alle rondes terug op open —
// precies wat er op 13-09-2026 gebeurde.
function mergeTournament(local, remote) {
  let changed = false;
  const slots = [...(local.games || [])];
  for (const rg of remote.games || []) {
    const lg = slots.find((x) => x.id === rg.id);
    if (!lg) { slots.push(rg); changed = true; continue; }
    if (!lg.archivedId && rg.archivedId) { lg.archivedId = rg.archivedId; changed = true; }
    if (!lg.done && rg.done) { lg.done = true; changed = true; }
    if (!lg.game && rg.game) { lg.game = rg.game; changed = true; }
    if (!lg.battleplanId && rg.battleplanId) {
      lg.battleplanId = rg.battleplanId;
      lg.battleplanName = rg.battleplanName || "";
      changed = true;
    }
  }
  local.games = slots;
  if (!local.list && remote.list) { local.list = remote.list; changed = true; }
  return changed;
}

function mergeRemoteData(remote) {
  if (!remote || !state.data) return false;
  let changed = false;
  for (const key of LIST_KEYS) {
    const { list, replaced } = mergeLists(state.data[key], remote[key], syncBase?.[key], key);
    if (replaced || list.length !== (state.data[key] || []).length) changed = true;
    state.data[key] = list;
  }
  // Toernooien die beide kanten kennen alsnog inhoudelijk samenvoegen
  for (const rt of remote.tournaments || []) {
    const lt = (state.data.tournaments || []).find((x) => x.id === rt.id);
    if (lt && mergeTournament(lt, rt)) changed = true;
  }
  if (reconcileTournaments(state.data)) changed = true;
  if (reconcileTeamEvents(state.data)) changed = true;
  // Wat er nu op de server staat is de nieuwe basis; wat hier afwijkt is een eigen
  // wijziging en gaat met de push hieronder mee.
  rememberBase(remote);
  if (changed) {
    store.saveUserData(state.user.name, state.data);
    backend.pushData(state.data); // nu op basis van de nieuwe serverversie
  }
  return changed;
}

// De server weigert een push die op een verouderde versie is gebaseerd en stuurt
// de actuele data mee. Dan voegen we samen en tekenen we opnieuw, zodat je nooit
// zonder waarschuwing games of legers kwijtraakt.
backend.setConflictHandler((remote) => {
  const changed = mergeRemoteData(remote);
  console.warn("Sync-conflict opgelost; serverdata samengevoegd.", { changed });
  // Dit antwoord kwam op een push van ons: die wijziging staat nog niet op de server.
  if (!changed && state.data) backend.pushData(state.data);
  if (changed) renderInPlace();
});

// Opnieuw tekenen zonder de scrollpositie kwijt te raken (wijziging van een ander apparaat).
function renderInPlace() {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
}

// ---------- Schaakklok (livegame.js) ----------
// Zolang een potje open staat, halen we elke paar seconden de live-velden op die de schaakklok
// aanpast en nemen we over wat daar veranderd is. Licht verzoek: alleen dit potje, niet alle data.
const LIVE_MS = 2500;
let liveSeen = { ref: "", version: null };
let liveBusy = false;
let liveRedraw = false; // overgenomen, maar nog niet getekend (er stond een invoerveld open)
function redrawCompanion() {
  const a = document.activeElement;
  if (a && app.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.type !== "checkbox") { liveRedraw = true; return; }
  liveRedraw = false;
  state.redrawGame?.();
}
async function liveTick() {
  if (state.screen !== "companion" || document.hidden || !state.user || !state.data || !backend.hasBackend() || !backend.getToken()) return;
  if (liveRedraw) redrawCompanion();
  if (liveBusy || backend.isPushing()) return;
  if (backend.isDirty()) { backend.pushData(state.data); return; }
  const ref = liveRef(state.armyId, state.tournamentRef);
  if (liveSeen.ref !== ref) liveSeen = { ref, version: null };
  const seq = backend.getPushSeq();
  const userName = state.user.name;
  liveBusy = true;
  try {
    const res = await backend.getLive(ref, liveSeen.version || backend.getBaseUpdatedAt());
    if (res.serverNow) state.serverOffset = res.serverNow - Date.now(); // voor de schaakklok bij het archiveren
    // Intussen zelf iets gepusht, uitgelogd of een ander potje geopend: dit antwoord is verouderd.
    if (res.unchanged || seq !== backend.getPushSeq() || state.user?.name !== userName || state.screen !== "companion"
      || ref !== liveRef(state.armyId, state.tournamentRef)) return;
    liveSeen.version = res.updatedAt;
    const at = locate(ref);
    const game = at.find((state.data[at.key] || []).find((x) => x?.id === at.id));
    const baseMap = syncBase?.[at.key];
    const baseItem = baseMap?.get(at.id) ? JSON.parse(baseMap.get(at.id)) : null;
    const baseGame = at.find(baseItem);
    if (!sameGame(game, res.live) || !sameGame(game, baseGame)) return;
    const changed = mergeLive(game, res.live, baseGame);
    // De live-stand van de server is nu de basis. Zit onze versie alleen live-patches achter,
    // dan zijn we weer bij en hoeft de volgende push niet te botsen.
    const next = flatten(res.live), old = flatten(baseGame);
    for (const p of new Set([...Object.keys(next), ...Object.keys(old)])) setPath(baseGame, p, next[p]);
    baseMap.set(at.id, JSON.stringify(baseItem));
    if ((res.chain || []).includes(backend.getBaseUpdatedAt())) backend.markBase(res.updatedAt);
    if (!changed.length) return;
    store.saveUserData(state.user.name, state.data);
    if (game.stage === "gameOver" || changed.some((p) => p !== "clock")) redrawCompanion();
  } catch { /* geen netwerk of oude backend: volgende keer weer */ } finally {
    liveBusy = false;
  }
}
setInterval(liveTick, LIVE_MS);

async function login(name, isAdmin) {
  state.user = { name, isAdmin };
  state.data = store.getUserData(name);
  // Met backend: serverdata is leidend (en wordt lokaal gecachet)
  if (backend.hasBackend() && backend.getToken()) {
    try {
      const remote = await backend.fetchData();
      if (remote) {
        state.data = remote;
        store.saveUserData(name, remote);
        rememberBase(remote);
      } else if (state.data.armies.length) {
        // Eerste keer online met bestaande lokale data: upload die
        backend.pushData(state.data);
      }
    } catch (e) {
      console.warn("Backend niet bereikbaar, lokale data wordt gebruikt:", e.message);
    }
  }
  migrateUserData(state.data);
  store.setSession(name, isAdmin);
  // Na verversen of via een link: terug naar die pagina; anders het startscherm.
  const r = initialRoute;
  initialRoute = null; // alleen bij het openen van de app; na uit- en inloggen gewoon naar home
  if (r && routeValid(r)) navigate(r.screen, r.opts, { replace: true });
  else navigate("home", {}, { replace: true });
  // Database-updates en nieuwe factions op de achtergrond; de balk verschijnt zodra ze binnen zijn.
  loadDbUpdates().then((s) => { if (s && state.screen === "home") render(); });
}

// Toernooi-slots en archief weer op één lijn brengen. Een gearchiveerde game die
// zijn koppeling kwijt is (bijv. door een sync-conflict) wordt teruggevonden via
// tournamentId + gameLabel; wijst een slot naar een record dat niet meer bestaat,
// dan staat die ronde weer open. Draait bij elke login, dus de app repareert
// zichzelf zonder dat er iets handmatig hoeft te gebeuren.
export function reconcileTournaments(data) {
  if (!data) return false;
  const archive = data.gameArchive || [];
  let changed = false;
  for (const t of data.tournaments || []) {
    for (const g of t.games || []) {
      if (g.archivedId) {
        if (archive.some((r) => r.id === g.archivedId)) {
          if (!g.done) { g.done = true; changed = true; }
          continue;
        }
        // Het record is verwijderd → deze ronde staat weer open
        g.archivedId = null;
        if (g.done) { g.done = false; changed = true; }
      }
      const rec = archive.find((r) => r.tournamentId === t.id && r.gameLabel && r.gameLabel === g.name);
      if (rec) {
        g.archivedId = rec.id;
        if (!g.done) g.done = true;
        changed = true;
      }
    }
  }
  return changed;
}

// Naamcorrecties in de gedeelde data doorvoeren in bestaande legers/records,
// zodat een hernoemde battle tactic z'n koppeling niet verliest.
const TACTIC_RENAMES = { "Seige of Ashes": "Siege of Ashes" };
function migrateUserData(data) {
  if (!data) return;
  const fix = (n) => TACTIC_RENAMES[n] || n;
  let changed = false;
  const fixList = (list) => {
    for (const t of list || []) {
      if (t && typeof t === "object" && t.name && fix(t.name) !== t.name) { t.name = fix(t.name); changed = true; }
    }
  };
  for (const army of data.armies || []) {
    if (Array.isArray(army.battleTactics)) {
      army.battleTactics = army.battleTactics.map((n) => { if (fix(n) !== n) changed = true; return fix(n); });
    }
    fixList(army.game?.tactics);
    fixList(army.game?.enemyTactics);
  }
  for (const rec of data.gameArchive || []) { fixList(rec.tactics); fixList(rec.enemyTactics); }
  if (reconcileTournaments(data)) changed = true;
  if (reconcileTeamEvents(data)) changed = true;
  if (repairTeamLists(data)) changed = true;
  for (const t of data.tournaments || []) for (const g of t.games || []) { fixList(g.game?.tactics); fixList(g.game?.enemyTactics); }
  for (const p of data.plannedGames || []) { fixList(p.game?.tactics); fixList(p.game?.enemyTactics); }
  if (changed) saveData();
}

function logout() {
  store.clearSession();
  backend.logout();
  state.user = null;
  state.data = null;
  navigate("login");
}

// Het token is ongeldig geworden (de superadmin heeft alle tokens vernieuwd). Een gewone
// gebruiker logt gewoon opnieuw in met zijn naam en merkt niets; de superadmin heeft een
// wachtwoord nodig en gaat terug naar het inlogscherm.
backend.setAuthLostHandler(async () => {
  if (!state.user) return null;
  // Na uitloggen herladen: een scherm dat nog aan het laden was (set-up, database) zou
  // zich anders opnieuw tekenen zonder ingelogde gebruiker.
  const opnieuwInloggen = () => { logout(); location.reload(); return null; };
  if (state.user.isAdmin) {
    alert("Je inlogtoken is vernieuwd. Log opnieuw in met je wachtwoord.");
    return opnieuwInloggen();
  }
  try {
    const res = await backend.login(state.user.name);
    return res.token;
  } catch {
    return opnieuwInloggen();
  }
});

// ---------- Helpers ----------
export function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- Screens ----------
function render() {
  app.innerHTML = "";
  window.scrollTo(0, 0);
  switch (state.screen) {
    case "login": return renderLogin();
    case "home": return renderHome();
    case "admin": return renderAdmin();
    case "armyview": return renderArmyView({ state, app, navigate, saveData, el, esc });
    case "opponents": return renderOpponents({ state, app, navigate, saveData, el, esc });
    case "inspiration": return renderInspiration({ state, app, navigate, saveData, el, esc });
    case "setup": return renderSetup({ state, app, navigate, saveData, el, esc });
    case "companion": return renderCompanion({ state, app, navigate, saveData, el, esc });
    // De database kiest zelf een faction/AoR zonder navigate(); die zet hij met replaceUrl in de url.
    case "database": return renderDatabase({ state, app, navigate, saveData, el, esc, replaceUrl: () => syncUrl(true) });
    case "archive": return renderArchive({ state, app, navigate, saveData, el, esc });
    case "stats": return renderStats({ state, app, navigate, saveData, el, esc });
    case "dbupdates": return renderDbUpdates({ state, app, navigate, saveData, el, esc });
    case "tournament": return renderTournament({ state, app, navigate, saveData, el, esc });
    case "teamgames": return renderTeamGames({ state, app, navigate, saveData, el, esc });
  }
}

function renderLogin() {
  const wrap = el(`<div class="login-wrap">
    <h1>${icon("sword", 22)} AoS Companion</h1>
    <p class="subtitle" style="text-align:center">Voer je naam in om bij je legers te komen.</p>
    <div class="card">
      <label>Naam</label>
      <input type="text" id="login-name" autocomplete="off" />
      <div id="pw-block" style="display:none">
        <label>Wachtwoord</label>
        <input type="password" id="login-pw" />
      </div>
      <p id="login-err" style="color:var(--red);min-height:1.2em;font-size:0.9rem"></p>
      <button class="primary bigbtn" id="login-btn">Inloggen</button>
    </div>
  </div>`);
  app.appendChild(wrap);

  const nameInput = wrap.querySelector("#login-name");
  const pwBlock = wrap.querySelector("#pw-block");
  const pwInput = wrap.querySelector("#login-pw");
  const err = wrap.querySelector("#login-err");

  const isAdminName = () => nameInput.value.trim().toLowerCase() === store.SUPERADMIN.name.toLowerCase();
  nameInput.addEventListener("input", () => {
    pwBlock.style.display = isAdminName() ? "block" : "none";
  });

  const doLogin = async () => {
    const name = nameInput.value.trim();
    if (!name) { err.textContent = "Vul je naam in."; return; }

    // Met backend: de server bepaalt of naam/wachtwoord klopt
    if (backend.hasBackend()) {
      err.textContent = "Bezig met inloggen…";
      try {
        const result = await backend.login(name, isAdminName() ? pwInput.value : undefined);
        await login(name, result.isAdmin);
      } catch (e) {
        err.textContent = e.message === "Failed to fetch"
          ? "Backend niet bereikbaar. Controleer je internetverbinding."
          : e.message;
      }
      return;
    }

    // Zonder backend: lokale accounts. Het admin-wachtwoord staat per apparaat in
    // localStorage; is het nog niet ingesteld, dan mag de eerste login (stel het
    // daarna in via Accountbeheer).
    if (isAdminName()) {
      const localPw = store.getLocalAdminPassword();
      if (localPw && pwInput.value !== localPw) { err.textContent = "Onjuist wachtwoord."; return; }
      await login(store.SUPERADMIN.name, true);
      return;
    }
    const account = store.findAccount(name);
    if (!account) { err.textContent = "Geen account gevonden met deze naam."; return; }
    await login(account.name, false);
  };
  wrap.querySelector("#login-btn").addEventListener("click", doLogin);
  wrap.addEventListener("keydown", (e) => { if (e.key === "Enter") doLogin(); });
  nameInput.focus();
}

// ---------- Groepen op het startscherm ----------
// Een groep is niets meer dan een naam op het leger (`army.group`); hij bestaat zolang er
// een leger in zit. Welke groepen ingeklapt zijn is een apparaat-voorkeur (synct niet).
const GROUPS_CLOSED_KEY = "aoscomp_home_groups_closed";
const armyGroups = () => [...new Set(state.data.armies.map((a) => a.group).filter(Boolean))]
  .sort((a, b) => a.localeCompare(b, "nl"));
function closedGroups() {
  try { return JSON.parse(localStorage.getItem(GROUPS_CLOSED_KEY)) || []; } catch { return []; }
}
function setGroupClosed(name, isClosed) {
  const list = closedGroups().filter((g) => g !== name);
  if (isClosed) list.push(name);
  try { localStorage.setItem(GROUPS_CLOSED_KEY, JSON.stringify(list)); } catch { /* geen opslag: dan maar open */ }
}

// Popup om een leger in een (nieuwe of bestaande) groep te zetten of eruit te halen.
function openGroupPicker(army) {
  const wrap = el(`<div>
    <h2>${icon("folder")} Groep voor ${esc(army.name || "dit leger")}</h2>
    <div data-list></div>
    <label style="margin-top:10px">Nieuwe groep</label>
    <div style="display:flex;gap:6px"><input type="text" placeholder="Bijv. Ogor Mawtribes" style="flex:1" />
      <button class="primary" data-act="new">${icon("plus")} Maak</button></div>
  </div>`);
  const overlay = openModal(wrap, el);
  const close = () => overlay.remove();
  const choose = (name) => {
    if (name) army.group = name; else delete army.group;
    saveData();
    close();
    render();
  };
  const list = overlay.querySelector("[data-list]");
  for (const g of armyGroups()) {
    const b = el(`<button class="${army.group === g ? "primary" : ""}" style="display:block;width:100%;text-align:left;margin:4px 0">${icon("folder")} ${esc(g)}${army.group === g ? " (huidig)" : ""}</button>`);
    b.addEventListener("click", () => choose(g));
    list.appendChild(b);
  }
  if (army.group) {
    const b = el(`<button class="small" style="margin:4px 0">${icon("undo")} Uit de groep halen</button>`);
    b.addEventListener("click", () => choose(""));
    list.appendChild(b);
  }
  if (!list.children.length) list.appendChild(el(`<p class="empty">Nog geen groepen. Maak er hieronder een.</p>`));
  const input = overlay.querySelector("input");
  const make = () => { const n = input.value.trim(); if (n) choose(n); };
  overlay.querySelector('[data-act="new"]').addEventListener("click", make);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") make(); });
  input.focus();
}

function renderHome() {
  state.setupReturn = null; state.viewReturn = null;
  const header = el(`<div class="topbar">
    <span class="title">${icon("sword", 18)} AoS Companion</span>
    <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
      <button class="small" id="btn-tournament">${icon("trophy")} Toernooi</button>
      <button class="small" id="btn-teams">${icon("users")} Team games</button>
      <button class="small" id="btn-repo">${icon("book")} Army Repository</button>
      <button class="small" id="btn-archive">${icon("flag")} Archief</button>
      <button class="small" id="btn-stats">${icon("chart")} Statistieken</button>
      <button class="small" id="btn-db">${icon("book")} Database</button>
      <button class="small" id="btn-bps">${icon("map")} Battleplans</button>
      ${state.user.isAdmin ? `<button class="small" id="btn-admin">${icon("users")} Accounts</button>` : ""}
      <button class="small" id="btn-logout">${icon("logout")} ${esc(state.user.name)}</button>
    </div>
  </div>`);
  app.appendChild(header);
  header.querySelector("#btn-logout").addEventListener("click", logout);
  header.querySelector("#btn-db").addEventListener("click", () => navigate("database", { armyId: null, dbReturn: "home" }));
  header.querySelector("#btn-bps").addEventListener("click", () => openAllBattleplansModal({ el, esc }));
  header.querySelector("#btn-archive").addEventListener("click", () => navigate("archive"));
  header.querySelector("#btn-stats").addEventListener("click", () => navigate("stats"));
  header.querySelector("#btn-tournament").addEventListener("click", () => navigate("tournament", { tournamentOpenId: null }));
  header.querySelector("#btn-teams").addEventListener("click", () => navigate("teamgames", { teamOpenId: null }));
  header.querySelector("#btn-repo").addEventListener("click", () => window.open(REPO_URL, "_blank", "noopener"));
  if (state.user.isAdmin) header.querySelector("#btn-admin").addEventListener("click", () => navigate("admin"));

  const dbBanner = dbUpdatesBanner(state, { el, esc, navigate: (s) => navigate(s, { dbUpdatesReturn: "home" }) });
  if (dbBanner) app.appendChild(dbBanner);

  // Andere lijsten (bovenaan, Luc 29-11-2026): recente tegenstanders (opponents.js, uit het
  // archief) en inspiratielijsten (inspiration.js, zelf geplakt).
  const nOpp = opponentEntries(state.data).length;
  const nInsp = (state.data.inspirationArmies || []).length;
  const andere = el(`<div class="home-lists">
    <button class="bigbtn" data-go="opponents">${icon("shield")} Recente tegenstanders${nOpp ? ` (${nOpp})` : ""}</button>
    <button class="bigbtn" data-go="inspiration">${icon("star")} Inspiratielijsten${nInsp ? ` (${nInsp})` : ""}</button>
  </div>`);
  for (const b of andere.querySelectorAll("[data-go]")) b.addEventListener("click", () => navigate(b.dataset.go));
  app.appendChild(andere);

  // Geplande potjes (planned.js): boven de legers, op datum.
  const planned = plannedList(state.data).filter((p) => state.data.armies.some((a) => a.id === p.armyId));
  if (planned.length) {
    app.appendChild(el(`<h2>${icon("calendar", 18)} Geplande potjes</h2>`));
    for (const p of planned) {
      app.appendChild(plannedCard(p, {
        data: state.data, el, esc, showArmy: true,
        onOpen: (x) => navigate("companion", { armyId: x.armyId, tournamentRef: { kind: "planned", pid: x.id } }),
        onRemove: (x) => { closePlanned(x, "removed"); saveData(); render(); },
      }));
    }
  }

  app.appendChild(el(`<h2>Mijn legers</h2>`));

  if (!state.data.armies.length) {
    app.appendChild(el(`<p class="empty">Nog geen legers. Maak je eerste leger aan!</p>`));
  }

  // Favorieten staan bovenaan (in hun eigen blok, niet nog eens in hun groep); daaronder
  // de groepen (`army.group`, uitklapbaar) en als laatste de legers zonder groep.
  // Favoriet en groep staan op het leger zelf en syncen dus mee.
  const armyCard = (army) => {
    const card = el(`<div class="card clickable army-card" title="Bekijken: lijst, army rules en warscrolls">
      <div class="card-header">
        <div>
          <h3>${esc(army.name || "(naamloos)")}${illegalMark(army)}</h3>
          <div class="subtitle">${esc(army.faction)}${army.subfaction ? " — " + esc(army.subfaction) : ""}${army.favorite && army.group ? ` · ${icon("folder", 12)} ${esc(army.group)}` : ""}</div>
          <div class="subtitle">${armyTotalsHtml(army, esc)}</div>
        </div>
        <button class="small fav-btn ${army.favorite ? "on" : ""}" data-act="fav" title="${army.favorite ? "Geen favoriet meer" : "Favoriet maken"}">${icon("star")}</button>
      </div>
      <div class="btnrow">
        <button class="primary" data-act="play">${icon("play")} Spelen</button>
        <button data-act="edit">${icon("edit")} Set-up</button>
        <button class="small" data-act="group">${icon("folder")} Groep</button>
        <button class="danger small" data-act="del">${icon("trash")} Verwijderen</button>
      </div>
    </div>`);
    // Tik op het kaartje zelf (niet op een knop) → kijkversie.
    card.addEventListener("click", (e) => { if (!e.target.closest("button")) navigate("armyview", { armyId: army.id, viewReturn: "home" }); });
    card.querySelector('[data-act="play"]').addEventListener("click", () => openPlayChooser(army, { state, el, esc, navigate, saveData }));
    card.querySelector('[data-act="edit"]').addEventListener("click", () => navigate("setup", { armyId: army.id }));
    card.querySelector('[data-act="fav"]').addEventListener("click", () => {
      if (army.favorite) delete army.favorite; else army.favorite = true;
      saveData();
      render();
    });
    card.querySelector('[data-act="group"]').addEventListener("click", () => openGroupPicker(army));
    card.querySelector('[data-act="del"]').addEventListener("click", () => {
      if (confirm(`Leger "${army.name}" verwijderen?`)) {
        state.data.armies = state.data.armies.filter((a) => a.id !== army.id);
        saveData();
        render();
      }
    });
    return card;
  };

  const armies = state.data.armies;
  const favs = armies.filter((a) => a.favorite);
  const rest = armies.filter((a) => !a.favorite);
  const groups = armyGroups();
  const closed = closedGroups();

  if (favs.length) {
    app.appendChild(el(`<h3 class="home-section">${icon("star")} Favorieten</h3>`));
    for (const a of favs) app.appendChild(armyCard(a));
  }
  for (const g of groups) {
    const inGroup = rest.filter((a) => a.group === g);
    const favCount = favs.filter((a) => a.group === g).length;
    const det = el(`<details class="type-group army-group" ${closed.includes(g) ? "" : "open"}>
      <summary>${icon("folder")} ${esc(g)} <span class="count">(${inGroup.length + favCount}${favCount ? `, waarvan ${favCount} bij favorieten` : ""})</span>
        <button class="small" data-act="rename" title="Groep hernoemen">${icon("edit")}</button></summary>
    </details>`);
    det.addEventListener("toggle", () => setGroupClosed(g, !det.open));
    det.querySelector('[data-act="rename"]').addEventListener("click", (e) => {
      e.preventDefault();
      const name = prompt("Nieuwe naam voor deze groep (leeg = groep opheffen, de legers blijven bestaan):", g);
      if (name === null) return;
      for (const a of armies) if (a.group === g) { if (name.trim()) a.group = name.trim(); else delete a.group; }
      if (closedGroups().includes(g)) { setGroupClosed(g, false); if (name.trim()) setGroupClosed(name.trim(), true); }
      saveData();
      render();
    });
    if (!inGroup.length) det.appendChild(el(`<p class="empty">Alle legers van deze groep staan bij de favorieten.</p>`));
    for (const a of inGroup) det.appendChild(armyCard(a));
    app.appendChild(det);
  }
  const loose = rest.filter((a) => !a.group);
  if (loose.length && (favs.length || groups.length)) app.appendChild(el(`<h3 class="home-section">Overige legers</h3>`));
  for (const a of loose) app.appendChild(armyCard(a));

  const newBtn = el(`<button class="primary bigbtn">${icon("plus")} Nieuw leger</button>`);
  newBtn.addEventListener("click", () => {
    const army = {
      id: store.uid(),
      name: "",
      faction: Object.keys(AOS_FACTIONS)[0],
      subfaction: "",
      models: [],
      enhancements: [],
      spellLore: null,
      manifestationLore: null,
      prayerLore: null,
      factionRules: [],
      subfactionRules: [],
    };
    state.data.armies.push(army);
    saveData();
    navigate("setup", { armyId: army.id });
  });
  app.appendChild(newBtn);
}

function renderAdmin() {
  const header = el(`<div class="topbar">
    <span class="title">Accountbeheer</span>
    <button class="small" id="btn-back">${icon("back")} Terug</button>
  </div>`);
  header.querySelector("#btn-back").addEventListener("click", () => navigate("home"));
  app.appendChild(header);

  const card = el(`<div class="card">
    <h3>Nieuw account</h3>
    <label>Naam</label>
    <input type="text" id="acc-name" autocomplete="off" />
    <label>Wachtwoord</label>
    <input type="text" id="acc-pw" autocomplete="off" />
    <p id="acc-err" style="color:var(--red);min-height:1.2em;font-size:0.9rem"></p>
    <button class="primary" id="acc-add">Account aanmaken</button>
    <p class="subtitle" style="margin-top:10px">${backend.hasBackend()
      ? "Accounts staan op de server: ze werken op ieder apparaat en data synct automatisch."
      : "Let op: accounts en legerdata staan lokaal op het apparaat (localStorage). Een account dat je hier aanmaakt bestaat alleen op dit apparaat."}</p>
  </div>`);
  app.appendChild(card);

  // Superadmin-wachtwoord wijzigen (server hasht het; lokaal staat het in localStorage).
  const pwCard = el(`<div class="card">
    <h3>Mijn superadmin-wachtwoord wijzigen</h3>
    <label>Nieuw wachtwoord (min. 6 tekens)</label>
    <input type="password" id="sa-pw1" autocomplete="new-password" />
    <label>Herhaal nieuw wachtwoord</label>
    <input type="password" id="sa-pw2" autocomplete="new-password" />
    <p id="sa-err" style="color:var(--red);min-height:1.2em;font-size:0.9rem"></p>
    <button class="primary" id="sa-save">Wachtwoord wijzigen</button>
    <p class="subtitle" style="margin-top:10px">${backend.hasBackend()
      ? "Het wachtwoord wordt versleuteld op de server opgeslagen — het staat nergens in de app-code."
      : "Zonder backend wordt het wachtwoord op dit apparaat opgeslagen (lokale modus)."}</p>
  </div>`);
  app.appendChild(pwCard);
  pwCard.querySelector("#sa-save").addEventListener("click", async () => {
    const pw1 = pwCard.querySelector("#sa-pw1").value;
    const pw2 = pwCard.querySelector("#sa-pw2").value;
    const e = pwCard.querySelector("#sa-err");
    if (pw1.length < 6) { e.textContent = "Wachtwoord moet minstens 6 tekens zijn."; return; }
    if (pw1 !== pw2) { e.textContent = "De wachtwoorden komen niet overeen."; return; }
    try {
      if (backend.hasBackend()) await backend.setAdminPassword(pw1);
      else store.setLocalAdminPassword(pw1);
      e.textContent = "";
      pwCard.querySelector("#sa-pw1").value = "";
      pwCard.querySelector("#sa-pw2").value = "";
      alert("Je superadmin-wachtwoord is gewijzigd. Gebruik het de volgende keer dat je inlogt.");
    } catch (err) {
      e.textContent = "Wijzigen mislukt: " + err.message;
    }
  });

  // Inlogtokens vernieuwen: nodig als ze ergens uitgelekt zijn. Gewone gebruikers merken
  // er niets van (de app logt ze met hun naam opnieuw in); op andere apparaten waar jij als
  // superadmin bent ingelogd, moet je opnieuw je wachtwoord invoeren.
  if (backend.hasBackend()) {
    const tokCard = el(`<div class="card">
      <h3>Inlogtokens vernieuwen</h3>
      <p class="subtitle">Geeft alle AoS-accounts en jouw superadmin-account een nieuw inlogtoken; de oude werken daarna niet meer. Gebruik dit als tokens ergens zichtbaar zijn geworden. Spelers merken er niets van; op je andere apparaten log je opnieuw in met je wachtwoord. De D&amp;D-app blijft ongemoeid.</p>
      <button class="danger" id="tok-rotate">${icon("refresh")} Alle tokens vernieuwen</button>
      <p class="subtitle" id="tok-msg"></p>
    </div>`);
    app.appendChild(tokCard);
    tokCard.querySelector("#tok-rotate").addEventListener("click", async () => {
      if (!confirm("Alle inlogtokens van AoS Companion vernieuwen? Op je andere apparaten moet je daarna opnieuw inloggen met je wachtwoord.")) return;
      const msg = tokCard.querySelector("#tok-msg");
      try {
        const n = await backend.rotateTokens();
        msg.textContent = `Klaar: ${n} account${n === 1 ? "" : "s"} plus jouw superadmin-account hebben een nieuw token.`;
      } catch (err) {
        msg.textContent = "Vernieuwen mislukt: " + err.message;
      }
    });
  }

  const list = el(`<div class="card"><h3>Bestaande accounts</h3><div id="acc-list"></div></div>`);
  app.appendChild(list);

  const normEditors = (raw) => (raw && Array.isArray(raw.editors)) ? raw : { editors: [] };
  let editors = []; // namen die de database mogen bewerken

  const refreshList = async () => {
    const target = list.querySelector("#acc-list");
    target.innerHTML = "";
    let accounts;
    try {
      accounts = backend.hasBackend() ? await backend.listAccounts() : store.getAccounts();
    } catch (e) {
      target.appendChild(el(`<p class="empty" style="color:var(--red)">Accounts ophalen mislukt: ${esc(e.message)}</p>`));
      return;
    }
    try {
      editors = (await sharedb.loadSharedBlob("dbeditors", normEditors)).db.editors;
    } catch {
      editors = [];
    }
    if (!accounts.length) target.appendChild(el(`<p class="empty">Nog geen accounts.</p>`));
    for (const a of accounts) {
      const isSuper = a.name.toLowerCase() === store.SUPERADMIN.name.toLowerCase();
      const canDb = isSuper || editors.includes(a.name);
      const row = el(`<div style="padding:6px 0;border-bottom:1px dashed var(--border)">
        <div class="card-header">
          <span>${esc(a.name)} <span class="subtitle">(ww: ${esc(a.password)})</span></span>
          <button class="danger small">${icon("trash")} Verwijderen</button>
        </div>
        <label class="checkline" style="margin-top:4px"><input type="checkbox" ${canDb ? "checked" : ""} ${isSuper ? "disabled" : ""}/> <span>Mag de database bewerken${isSuper ? " (superadmin, altijd)" : ""}</span></label>
      </div>`);
      row.querySelector("button.danger").addEventListener("click", async () => {
        if (!confirm(`Account "${a.name}" en alle bijbehorende legers verwijderen?`)) return;
        try {
          if (backend.hasBackend()) await backend.deleteAccount(a.name);
          else store.deleteAccount(a.name);
          refreshList();
        } catch (e) {
          alert("Verwijderen mislukt: " + e.message);
        }
      });
      const cb = row.querySelector('input[type="checkbox"]');
      if (!isSuper) cb.addEventListener("change", async () => {
        editors = cb.checked ? [...new Set([...editors, a.name])] : editors.filter((n) => n !== a.name);
        try {
          await sharedb.saveSharedBlob("dbeditors", { editors });
        } catch (e) {
          alert("Opslaan mislukt: " + e.message);
          cb.checked = !cb.checked;
        }
      });
      target.appendChild(row);
    }
  };
  refreshList();

  card.querySelector("#acc-add").addEventListener("click", async () => {
    const name = card.querySelector("#acc-name").value.trim();
    const pw = card.querySelector("#acc-pw").value.trim();
    const err = card.querySelector("#acc-err");
    if (!name || !pw) { err.textContent = "Vul naam en wachtwoord in."; return; }
    try {
      if (backend.hasBackend()) await backend.createAccount(name, pw);
      else store.addAccount(name, pw);
      err.textContent = "";
      card.querySelector("#acc-name").value = "";
      card.querySelector("#acc-pw").value = "";
      refreshList();
    } catch (e) {
      err.textContent = e.message;
    }
  });
}

// ---------- Init ----------
// Service worker: laat de app offline opstarten (zie sw.js)
if ("serviceWorker" in navigator) {
  // updateViaCache: "none" — ook sw.js zelf nooit uit de HTTP-cache halen, anders
  // blijft een oude service worker (en daarmee een oude app) hangen.
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch((e) =>
    console.warn("Service worker registreren mislukt:", e.message)
  );
}

// Terug op de voorgrond (Android-app of browsertabblad): serverdata opnieuw
// ophalen. Een app die uren op de achtergrond stond werkt anders verder met een
// verouderd geheugen — precies zo kan er data verdwijnen zodra hij weer opslaat.
let resyncing = false;
async function resyncFromServer() {
  if (resyncing || !state.user || !backend.hasBackend() || !backend.getToken()) return;
  resyncing = true;
  try {
    const before = backend.getBaseUpdatedAt();
    const remote = await backend.fetchData();
    if (remote && backend.getBaseUpdatedAt() !== before && mergeRemoteData(remote)) render();
  } catch (e) {
    console.warn("Hersynchroniseren mislukt:", e.message);
  } finally {
    resyncing = false;
  }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) resyncFromServer(); });

const session = store.getSession();
if (session) {
  login(session.name, session.isAdmin);
} else {
  render();
}
