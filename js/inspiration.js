import { AOS_FACTIONS } from "./factions.js";
import * as sharedb from "./sharedb.js";
import { icon } from "./icons.js";
import { openModal } from "./modelview.js";
import { parseListText } from "./listimport.js";
import { listBlock, snapshotFromParsedList } from "./gamelist.js";
import { buildArmyFromList, copyToMyArmies } from "./opponents.js";
import { illegalMark } from "./armyexport.js";

// Inspiratielijsten (Luc, 29-11-2026): lijsten die je ergens ziet (toernooi, forum) plakken en
// bewaren. Zelfde verwerking als bij tegenstanders: `buildArmyFromList` maakt er een leger van
// met de kaartjes uit de database. Opgeslagen in `data.inspirationArmies` (in LIST_KEYS, synct
// mee; níét bij je eigen legers) met `inspiration: true`, `source` (vrije notitie) en
// `importedList`. Kijkversie en set-up werken zoals bij elk leger; "Naar mijn legers" kopieert.

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const fmtDate = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }); };

function openImport({ state, saveData, navigate, el, esc }) {
  const factions = Object.keys(AOS_FACTIONS);
  const wrap = el(`<div><h2>${icon("import")} Inspiratielijst plakken</h2>
    <p class="subtitle">Plak een geëxporteerde lijst. De app zoekt de kaartjes en enhancements erbij; wat hij niet herkent, meldt hij.</p>
    <label>Bron of notitie <span class="subtitle">(optioneel)</span></label>
    <input type="text" data-source placeholder="bijv. Toernooi Utrecht, 1e plaats, speler Bram" />
    <label>Lijst</label>
    <textarea data-text style="min-height:200px;font-family:monospace;font-size:0.8rem" placeholder="Plak hier de lijst…"></textarea>
    <label>Army <span class="subtitle">(alleen nodig als de lijst hem niet noemt)</span></label>
    <select data-faction><option value="">— uit de lijst —</option>${factions.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join("")}</select>
    <p data-msg class="subtitle"></p>
    <div class="btnrow"><button class="primary" data-save>${icon("check")} Inlezen en opslaan</button></div>
  </div>`);
  const overlay = openModal(wrap, el);
  const msg = wrap.querySelector("[data-msg]");
  const knop = wrap.querySelector("[data-save]");
  knop.addEventListener("click", async () => {
    const text = wrap.querySelector("[data-text]").value;
    if (!text.trim()) { msg.textContent = "Plak eerst een lijst."; return; }
    const parsed = parseListText(text, { factions: AOS_FACTIONS });
    const faction = parsed.faction || wrap.querySelector("[data-faction]").value;
    if (!faction) { msg.textContent = "Geen army herkend in de lijst. Kies hieronder de army."; return; }
    if (!parsed.units.length) { msg.textContent = "Geen units herkend in deze tekst."; return; }
    knop.disabled = true; msg.textContent = "Kaartjes opzoeken…";
    try {
      const list = snapshotFromParsedList(parsed);
      list.faction = faction;
      // Army of Renown: de export zet de AoR-naam op de plek van de battle formation.
      let aor = "";
      try {
        const { db } = await sharedb.loadSharedBlob("armiesofrenown", (raw) => (raw && Array.isArray(raw.list)) ? raw : { list: [] });
        const regels = new Set(text.split(/\r?\n/).map((l) => norm(l.replace(/\s*\(\d+\)\s*$/, ""))).filter(Boolean));
        aor = db.list.find((a) => a.faction === faction && regels.has(norm(a.name)))?.name || "";
      } catch { /* zonder AoR-lijst verder */ }
      if (aor) list.formation = aor;
      const army = await buildArmyFromList(list, {
        inspiration: true, source: wrap.querySelector("[data-source]").value.trim(),
        name: parsed.armyName || `${faction}-lijst`, faction, subfaction: parsed.subfaction, aor,
      });
      state.data.inspirationArmies = state.data.inspirationArmies || [];
      state.data.inspirationArmies.push(army);
      saveData();
      overlay.remove();
      navigate("inspiration");
    } catch (e) {
      knop.disabled = false; msg.textContent = "Opslaan mislukt: " + e.message;
    }
  });
}

export function renderInspiration(ctx) {
  const { state, app, navigate, saveData, el, esc } = ctx;
  const header = el(`<div class="topbar">
    <span class="title">${icon("star", 18)} Inspiratielijsten</span>
    <button class="small" id="btn-back">${icon("back")} Mijn legers</button>
  </div>`);
  header.querySelector("#btn-back").addEventListener("click", () => navigate("home"));
  app.appendChild(header);
  app.appendChild(el(`<p class="subtitle">Lijsten die je ergens zag en wilt bewaren. Plak een lijst; de app bouwt er een leger van dat je kunt bekijken, bewerken of naar je eigen legers kunt kopiëren.</p>`));

  const add = el(`<button class="primary bigbtn">${icon("import")} Lijst plakken</button>`);
  add.addEventListener("click", () => openImport(ctx));
  app.appendChild(add);

  const lijst = [...(state.data.inspirationArmies || [])].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  if (!lijst.length) app.appendChild(el(`<p class="empty">Nog geen inspiratielijsten.</p>`));
  for (const a of lijst) {
    const formation = a.aor || a.subfaction;
    const card = el(`<div class="card">
      <h3>${esc(a.name || "(naamloos)")}${illegalMark(a)}</h3>
      ${a.source ? `<div class="subtitle">${icon("flag", 12)} ${esc(a.source)}</div>` : ""}
      <div class="subtitle">${esc(a.faction)}${formation ? " — " + esc(formation) : ""}${a.importedList?.points ? ` · ${a.importedList.points} punten` : ""} · bewaard ${esc(fmtDate(a.createdAt))}</div>
      ${(a.unresolved || []).length ? `<div class="subtitle" style="color:var(--red)">Niet in de database: ${a.unresolved.map(esc).join(", ")}</div>` : ""}
      <div data-list></div>
      <div class="btnrow">
        <button class="primary" data-act="view">${icon("book")} Bekijken</button>
        <button data-act="edit">${icon("edit")} Bewerken</button>
        <button data-act="copy" title="Kopie bij je eigen legers zetten">${icon("copy")} Naar mijn legers</button>
        <button class="small danger" data-act="del">${icon("trash")} Verwijderen</button>
      </div>
    </div>`);
    if (a.importedList) {
      const det = el(`<details class="type-group" open><summary>${icon("import")} Geïmporteerde lijst <span class="count">(${(a.importedList.units || []).length} units)</span></summary></details>`);
      det.appendChild(listBlock(a.importedList, { el, esc }));
      card.querySelector("[data-list]").appendChild(det);
    }
    card.querySelector('[data-act="view"]').addEventListener("click", () => navigate("armyview", { armyId: a.id, viewReturn: "inspiration" }));
    card.querySelector('[data-act="edit"]').addEventListener("click", () => navigate("setup", { armyId: a.id, setupReturn: "inspiration" }));
    card.querySelector('[data-act="copy"]').addEventListener("click", () => {
      const mijn = copyToMyArmies(state.data, a);
      saveData();
      navigate("setup", { armyId: mijn.id, setupReturn: "home" });
    });
    card.querySelector('[data-act="del"]').addEventListener("click", () => {
      if (!confirm(`Inspiratielijst "${a.name}" verwijderen?`)) return;
      state.data.inspirationArmies = state.data.inspirationArmies.filter((x) => x.id !== a.id);
      saveData();
      navigate("inspiration");
    });
    app.appendChild(card);
  }
}
