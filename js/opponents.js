import { AOS_FACTIONS } from "./factions.js";
import * as sharedb from "./sharedb.js";
import { uid } from "./storage.js";
import { icon } from "./icons.js";
import { resolveList, normName } from "./listimport.js";
import { listBlock, fingerprint } from "./gamelist.js";
import { recomputeTotals, resultLabel } from "./scorecard.js";
import { illegalMark } from "./armyexport.js";

// Recente tegenstanders (Luc, 29-11-2026): een lijst zoals "Mijn legers", maar dan met alles
// waartegen je gespeeld hebt. Afgeleid uit het archief (`gameArchive`): één regel per
// tegenstander + faction + lijstversie, nieuwste eerst, met de geïmporteerde lijst erbij.
//
// Bekijken of bewerken maakt er een gewoon leger van in `data.opponentArmies` (niet tussen je
// eigen legers; syncs als lijst op id, zie LIST_KEYS in app.js). Dat leger wordt opgebouwd uit
// de geplakte lijst met de kaartjes uit de gedeelde database van nu, en daarna gebruiken de
// kijkversie (armyview.js) en de set-up het precies zoals een eigen leger. `sourceKey` koppelt
// het aan de archiefregel, zodat een tweede keer openen hetzelfde leger geeft.

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const fmtDate = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }); };

export function opponentEntries(data) {
  const out = new Map();
  const recs = [...(data.gameArchive || [])]
    .filter((r) => r && (r.opponent?.faction || r.opponentList))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  for (const r of recs) {
    const o = r.opponent || {};
    const list = r.opponentList || null;
    const faction = o.faction || list?.faction || "";
    const key = [norm(o.name), faction, list ? (list.fingerprint || fingerprint(list)) : ""].join("|");
    let e = out.get(key);
    if (!e) {
      e = { key, name: o.name || "Tegenstander", faction, subfaction: o.aor ? "" : (o.subfaction || list?.subfaction || ""), aor: o.aor || "", list, games: [], last: r.date };
      out.set(key, e);
    }
    e.games.push(r);
  }
  // Tegenstander-legers die er al zijn, maar waarvan de archiefregel weg is: niet laten verdwijnen.
  for (const a of data.opponentArmies || []) {
    if (a.sourceKey && out.has(a.sourceKey)) continue;
    out.set(a.sourceKey || a.id, { key: a.sourceKey || a.id, name: a.opponentName || a.name, faction: a.faction, subfaction: a.subfaction, aor: a.aor, list: a.importedList || null, games: [], last: a.createdAt || "", armyId: a.id });
  }
  return [...out.values()].sort((a, b) => String(b.last).localeCompare(String(a.last)));
}

const existingFor = (data, entry) => (data.opponentArmies || []).find((a) => (entry.armyId && a.id === entry.armyId) || (a.sourceKey && a.sourceKey === entry.key)) || null;

// Tegenstander-legers die vóór 29-11-2026 zijn opgebouwd uit een lijst met de samengevoegde groep
// "Regiment" (parser-bug) hebben al die units in één regiment. Op hun plek splitsen, zodat
// eigen aanpassingen blijven staan: binnen een regiment met meer dan één hero begint elke
// volgende hero (in volgorde van army.models) een nieuw regiment met zichzelf als leider.
// Eén keer per leger (`regimentsSplit`). Geeft true als er iets veranderde.
export function splitMergedRegiments(army) {
  if (!army?.opponentArmy || army.regimentsSplit) return false;
  army.regimentsSplit = true;
  if (!(army.importedList?.groups || []).some((g) => g.title === "Regiment")) return true;
  const isHero = (m) => /hero/i.test(m.type || "");
  const models = army.models || [];
  for (const reg of [...(army.regiments || [])]) {
    if (reg.ror) continue;
    const leden = models.filter((m) => m.regimentId === reg.id);
    // Het General's Regiment laten we staan: daar hoort één leider en kunnen extra heroes in zitten.
    if (leden.some((m) => m.isGeneral) || leden.filter(isHero).length < 2) continue;
    let rid = reg.id, heeftLeider = false;
    for (const m of leden) {
      if (isHero(m) && heeftLeider) {
        rid = uid();
        army.regiments.push({ id: rid });
        m.isLeader = true;
      } else if (isHero(m) && !heeftLeider) {
        m.isLeader = true; heeftLeider = true;
      } else {
        m.isLeader = false;
      }
      m.regimentId = rid;
    }
  }
  return true;
}

// Dezelfde fout in de opgeslagen lijsten zelf (`rec.opponentList`, `army.importedList`): de groep
// "Regiment" opdelen in "Regiment 1", "Regiment 2", … Een momentopname weet niet welke unit een
// hero is, dus dat zoeken we op in de faction-database. Elke hero begint een nieuw regiment als
// het huidige al een hero heeft. Alleen als de database geladen is (anders blijft het staan en
// proberen we het een volgende keer).
const isLegacySnap = (snap) => (snap?.groups || []).some((g) => g.title === "Regiment");
function splitSnapshotGroups(snap, isHero) {
  const out = [];
  let n = 0;
  for (const g of snap.groups) {
    if (g.title !== "Regiment") { out.push(g); continue; }
    let cur = null;
    for (const u of g.units || []) {
      if (!cur || (isHero(u.name) && cur.units.some((x) => isHero(x.name)))) { cur = { title: `Regiment ${++n}`, units: [] }; out.push(cur); }
      cur.units.push(u);
    }
  }
  snap.groups = out;
}
export async function repairLegacyLists(data) {
  // Eerst de legers zelf (die herkennen een oud leger aan de groep "Regiment" in importedList).
  for (const a of data.opponentArmies || []) splitMergedRegiments(a);
  // Een geplakte lijst draagt niet altijd zelf de faction (lijsten waarvan de faction-regel niet
  // herkend werd); dan die van het potje of het leger.
  const snaps = [
    ...(data.gameArchive || []).map((r) => [r.opponentList, r.opponent?.faction]),
    ...(data.opponentArmies || []).map((a) => [a.importedList, a.faction]),
  ].filter(([s]) => isLegacySnap(s));
  if (!snaps.length) return 0;
  const heroes = new Map(); // faction → Set(genormaliseerde namen van heroes)
  let fixed = 0;
  for (const [snap, fac] of snaps) {
    const f = snap.faction || fac;
    if (!f) continue;
    if (!heroes.has(f)) {
      try {
        const { db } = await sharedb.loadFactionDb(f);
        heroes.set(f, new Set((db.models || []).filter((m) => /hero/i.test(m.type || "")).flatMap((m) => [normName(m.name), normName(String(m.name).split(",")[0])])));
      } catch { heroes.set(f, null); }
    }
    const set = heroes.get(f);
    if (!set || !set.size) continue;
    splitSnapshotGroups(snap, (name) => set.has(normName(name)) || set.has(normName(String(name).split(",")[0])));
    fixed++;
  }
  return fixed;
}

// Het tegenstander-leger bij een regel: bestaand, of nu opgebouwd uit de geplakte lijst.
export async function opponentArmyFor(data, entry) {
  data.opponentArmies = data.opponentArmies || [];
  const bestaand = existingFor(data, entry);
  if (bestaand) { splitMergedRegiments(bestaand); return bestaand; }

  const army = await buildArmyFromList(entry.list, {
    opponentArmy: true, sourceKey: entry.key, opponentName: entry.name,
    name: entry.list?.army || `Leger van ${entry.name}`,
    faction: entry.faction, subfaction: entry.subfaction, aor: entry.aor,
  });
  data.opponentArmies.push(army);
  return army;
}

// Een leger opbouwen uit een lijst-momentopname (snapshotFromParsedList) met de kaartjes uit de
// huidige database. Gedeeld door tegenstanders en inspiratielijsten (inspiration.js).
// meta: velden voor het leger (name, faction, subfaction, aor, en markeringen als opponentArmy).
export async function buildArmyFromList(list, meta = {}) {
  const army = {
    id: uid(), createdAt: new Date().toISOString(), ...meta,
    name: meta.name || list?.army || "Geïmporteerd leger",
    faction: meta.faction || list?.faction || Object.keys(AOS_FACTIONS)[0],
    subfaction: meta.aor ? "" : (meta.subfaction || list?.subfaction || ""), aor: meta.aor || "",
    models: [], regiments: [], enhancements: [], battleTactics: [...(list?.battleTactics || [])],
    spellLore: null, manifestationLore: null, prayerLore: null,
    factionRules: [], subfactionRules: [], subfactionPoints: 0,
    importedList: list || null, unresolved: [], dbDefaultsLoaded: true, regimentsSplit: true,
  };

  let db = null, uni = { models: [], lores: [] }, aor = null, rorList = [];
  try { db = (await sharedb.loadFactionDb(army.faction)).db; } catch { /* offline zonder cache: leeg leger */ }
  try { uni = (await sharedb.loadUniversalDb()).db; } catch { /* zonder universal verder */ }
  try {
    rorList = (await sharedb.loadSharedBlob("regimentsofrenown", (raw) => (raw && Array.isArray(raw.list)) ? raw : { list: [] })).db.list;
  } catch { /* zonder RoR-lijst: leden gewoon in de faction-database zoeken */ }
  if (army.aor) {
    try {
      const { db: aorDb } = await sharedb.loadSharedBlob("armiesofrenown", (raw) => (raw && Array.isArray(raw.list)) ? raw : { list: [] });
      aor = aorDb.list.find((a) => a.faction === army.faction && norm(a.name) === norm(army.aor)) || null;
    } catch { /* zonder AoR-lijst verder */ }
  }

  if (db) {
    // Rules zoals de set-up ze zet bij het kiezen van faction / formation / Army of Renown.
    army.factionRules = JSON.parse(JSON.stringify(aor ? (aor.rules || []) : (db.factionRules || [])));
    const sub = !aor && army.subfaction ? db.subfactions?.[army.subfaction] : null;
    if (sub) { army.subfactionRules = JSON.parse(JSON.stringify(sub.rules || [])); army.subfactionPoints = parseInt(sub.points) || 0; }

    // Lores op naam (AoR-lores bij een Army of Renown; manifestation ook uit universal).
    const lores = [...(aor ? (aor.lores || []) : (db.lores || [])), ...(uni.lores || []).map((l) => ({ ...l, universal: true }))];
    for (const [k, veld] of [["spell", "spellLore"], ["prayer", "prayerLore"], ["manifestation", "manifestationLore"]]) {
      const naam = list?.lores?.[k];
      const l = naam && lores.find((x) => x.kind === k && norm(x.name) === norm(naam));
      if (!l) continue;
      const c = JSON.parse(JSON.stringify(l)); delete c.id; delete c.addedBy;
      army[veld] = c;
    }

    // Units: per groep van de lijst. "Regiment" → regiment met de eerste hero als leider.
    const pool = [...(db.models || []), ...(uni.models || [])];
    const enhPool = [...(aor?.enhancements || []), ...(db.enhancements || []), ...(uni.enhancements || [])];
    const groups = list?.groups?.length ? list.groups : [{ title: "Units", units: list?.units || [] }];
    for (const g of groups) {
      const units = g.units || [];
      // Regiment of Renown: zoals addRoR in de set-up, met de leden uit de RoR-database (Gotrek staat
      // in geen enkele faction-database). Oude lijsten hebben geen g.ror: daar staat de RoR-kop als
      // eerste "unit" in de groep.
      if (/renown/i.test(g.title)) {
        const naam = g.ror?.name || units.find((u) => rorList.some((r) => norm(r.name) === norm(u.name)))?.name || "";
        const r = naam && rorList.find((x) => norm(x.name) === norm(naam));
        if (r) {
          const rid = uid();
          army.regiments.push({ id: rid, ror: { name: r.name, points: r.points, abilities: JSON.parse(JSON.stringify(r.abilities || [])) } });
          for (const ru of r.units || []) {
            for (let i = 0; i < (parseInt(ru.count) || 1); i++) {
              const c = JSON.parse(JSON.stringify(ru.model || { name: ru.name, type: "" }));
              c.id = uid(); c.type = c.type || ""; c.ward = c.ward || ""; c.enhancements = [];
              delete c.enhancementIds; delete c.addedBy;
              Object.assign(c, { regimentId: rid, isLeader: false, inRoR: true, reinforced: false, isGeneral: false });
              army.models.push(c);
            }
          }
          continue;
        }
        if (g.ror?.name) army.unresolved.push(g.ror.name);
      }
      const { matched, unknown } = resolveList({ units: units.map((u) => ({ name: u.name, bullets: [...(u.enhancements || [])], __u: u })) }, { models: pool, enhancements: enhPool });
      army.unresolved.push(...unknown.map((u) => u.name));
      const isReg = /regiment/i.test(g.title) && !/renown/i.test(g.title);
      // Lijsten van vóór 29-11-2026 hebben alle regiments na het General's Regiment in één groep
      // "Regiment" (parser-bug). Daar begint elke hero een nieuw regiment: in een export staat de
      // leider altijd bovenaan zijn regiment.
      const samengevoegd = g.title === "Regiment";
      let rid = isReg ? uid() : "";
      if (isReg) army.regiments.push({ id: rid });
      let leader = false;
      for (const m of matched) {
        if (samengevoegd && leader && /hero/i.test(m.model.type || "")) {
          rid = uid(); army.regiments.push({ id: rid }); leader = false;
        }
        const u = m.entry.__u || {};
        const c = JSON.parse(JSON.stringify(m.model));
        c.id = uid(); c.type = c.type || ""; c.ward = c.ward || "";
        delete c.enhancementIds; delete c.addedBy; delete c.fromLore; delete c.fromTerrain;
        c.reinforced = !!u.reinforced; c.isGeneral = !!u.general; c.inRoR = false;
        c.enhancements = m.enhancements.map((e) => { const x = JSON.parse(JSON.stringify(e)); delete x.addedBy; return x; });
        c.regimentId = rid;
        c.isLeader = false;
        if (isReg && !leader && /hero/i.test(c.type)) { c.isLeader = true; leader = true; }
        army.models.push(c);
      }
    }
    // Manifestaties van de gekozen manifestation lore, net als in de set-up.
    const ml = army.manifestationLore;
    const normManif = (s) => String(s || "").toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]/g, "");
    for (const entryL of ml?.entries || []) {
      const src = pool.find((m) => m.type === "Manifestation" && normManif(m.name) === normManif(String(entryL.name).replace(/^summon\s+/i, "")));
      if (!src) continue;
      const mc = JSON.parse(JSON.stringify(src)); mc.id = uid(); mc.enhancements = []; delete mc.enhancementIds; delete mc.addedBy; mc.fromLore = true;
      army.models.push(mc);
    }
  }
  return army;
}

// Een kopie bij je eigen legers (Luc, 29-11-2026): vanuit een tegenstander of inspiratielijst.
// Alles nieuw (id's van leger, regiments en units), zonder de markeringen van de bron.
export function copyToMyArmies(data, src) {
  const a = JSON.parse(JSON.stringify(src));
  for (const k of ["opponentArmy", "inspiration", "sourceKey", "opponentName", "importedList", "unresolved", "regimentsSplit", "source", "createdAt", "game", "favorite", "group"]) delete a[k];
  a.id = uid();
  const rids = new Map();
  a.regiments = (a.regiments || []).map((r) => { const id = uid(); rids.set(r.id, id); return { ...r, id }; });
  for (const m of a.models || []) { m.id = uid(); if (m.regimentId) m.regimentId = rids.get(m.regimentId) || ""; }
  a.dbDefaultsLoaded = true;
  data.armies = data.armies || [];
  data.armies.push(a);
  return a;
}

export function renderOpponents(ctx) {
  const { state, app, navigate, saveData, el, esc } = ctx;
  const header = el(`<div class="topbar">
    <span class="title">${icon("shield", 18)} Recente tegenstanders</span>
    <button class="small" id="btn-back">${icon("back")} Mijn legers</button>
  </div>`);
  header.querySelector("#btn-back").addEventListener("click", () => navigate("home"));
  app.appendChild(header);

  const entries = opponentEntries(state.data);
  app.appendChild(el(`<p class="subtitle">Alles waartegen je gespeeld hebt, nieuwste eerst (uit je archief). Bekijk of bewerk het leger van je tegenstander; dat wordt opgebouwd uit de geplakte lijst.</p>`));
  if (!entries.length) {
    app.appendChild(el(`<p class="empty">Nog geen gespeelde potjes in je archief.</p>`));
    return;
  }

  const open = async (entry, scherm, knop) => {
    knop.disabled = true;
    const oud = knop.innerHTML;
    knop.innerHTML = `${icon("refresh")} Laden…`;
    try {
      const army = await opponentArmyFor(state.data, entry);
      saveData();
      navigate(scherm, { armyId: army.id, viewReturn: "opponents", setupReturn: scherm === "setup" ? "opponents" : "armyview" });
    } catch (e) {
      knop.disabled = false; knop.innerHTML = oud;
      alert("Leger opbouwen mislukt: " + e.message);
    }
  };

  for (const e of entries) {
    const games = e.games.map((r) => { try { return resultLabel(r.totals ? r : recomputeTotals({ ...r })); } catch { return null; } }).filter(Boolean);
    const w = games.filter((x) => x.win === true).length, l = games.filter((x) => x.win === false).length, d = games.length - w - l;
    const army = existingFor(state.data, e);
    const formation = e.aor || e.subfaction;
    const card = el(`<div class="card">
      <div class="card-header">
        <div>
          <h3>${esc(e.name)}${army ? illegalMark(army) : ""}${e.list?.army ? ` <span class="subtitle">— ${esc(e.list.army)}</span>` : ""}</h3>
          <div class="subtitle">${esc(e.faction || "faction onbekend")}${formation ? " — " + esc(formation) : ""}${e.list?.points ? ` · ${e.list.points} punten` : ""}</div>
          <div class="subtitle">${e.games.length ? `${e.games.length} potje${e.games.length === 1 ? "" : "s"} (${w}W ${l}L${d ? ` ${d}D` : ""}) · laatst ${esc(fmtDate(e.last))}` : "niet meer in het archief"}${army ? ` · ${icon("edit", 12)} eigen versie` : ""}</div>
        </div>
      </div>
      <div data-list></div>
      <div class="btnrow">
        <button class="primary" data-act="view">${icon("book")} Bekijken</button>
        <button data-act="edit">${icon("edit")} Bewerken</button>
        <button data-act="copy" title="Kopie bij je eigen legers zetten">${icon("copy")} Naar mijn legers</button>
        ${army && e.games.length ? `<button class="small danger" data-act="reset" title="Je aanpassingen weggooien; bij openen wordt het leger opnieuw uit de lijst opgebouwd">${icon("undo")} Opnieuw opbouwen</button>` : ""}
      </div>
    </div>`);
    const lijst = card.querySelector("[data-list]");
    if (e.list) {
      const det = el(`<details class="type-group" open><summary>${icon("import")} Geïmporteerde lijst <span class="count">(${(e.list.units || []).length} units)</span></summary></details>`);
      det.appendChild(listBlock(e.list, { el, esc }));
      lijst.appendChild(det);
    } else {
      lijst.appendChild(el(`<p class="subtitle">Geen lijst geïmporteerd bij dit potje — plak hem later in het archief, of bouw het leger zelf op via Bewerken.</p>`));
    }
    card.querySelector('[data-act="view"]').addEventListener("click", (ev) => open(e, "armyview", ev.currentTarget));
    card.querySelector('[data-act="edit"]').addEventListener("click", (ev) => open(e, "setup", ev.currentTarget));
    card.querySelector('[data-act="copy"]').addEventListener("click", async (ev) => {
      const knop = ev.currentTarget;
      knop.disabled = true;
      try {
        const src = await opponentArmyFor(state.data, e);
        const mijn = copyToMyArmies(state.data, src);
        saveData();
        navigate("setup", { armyId: mijn.id, setupReturn: "home" });
      } catch (err) { knop.disabled = false; alert("Kopiëren mislukt: " + err.message); }
    });
    card.querySelector('[data-act="reset"]')?.addEventListener("click", () => {
      if (!confirm(`Je aanpassingen aan het leger van ${e.name} weggooien? Het wordt bij openen opnieuw uit de lijst opgebouwd.`)) return;
      state.data.opponentArmies = (state.data.opponentArmies || []).filter((a) => a.id !== army.id);
      saveData();
      navigate("opponents");
    });
    app.appendChild(card);
  }

  // Oude lijsten met samengevoegde regiments: op de achtergrond repareren en opnieuw tekenen.
  if (entries.some((e) => isLegacySnap(e.list))) {
    repairLegacyLists(state.data).then((n) => {
      if (!n) return;
      saveData();
      if (state.screen === "opponents") navigate("opponents");
    }).catch(() => { /* volgende keer opnieuw */ });
  }
}
