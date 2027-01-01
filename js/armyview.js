import { phaseLabel } from "./factions.js";
import { findArmy } from "./storage.js";
import { icon } from "./icons.js";
import { buildModelPopupContent } from "./modelview.js";
import { abilityBodyHtml } from "./abilityview.js";
import { createArmyMenus } from "./armymenus.js";
import { armyTotalsHtml } from "./armystats.js";
import { buildListSnapshot, listBlock } from "./gamelist.js";
import { armyPoints, POINTS_LIMIT, showExport, armyIssues, illegalMark } from "./armyexport.js";
import { copyToMyArmies } from "./opponents.js";
import { openPlayChooser } from "./planned.js";

// Kijkversie van een leger (Luc, 29-11-2026): tik op een legerkaartje op het startscherm (of
// "Bekijken" bij een recente tegenstander) en je ziet de lijst, de army rules en alle
// warscrolls, zonder iets per ongeluk te veranderen. Bovenin dezelfde naslagknoppen als de
// set-up (zonder potje) plus Exporteren, Set-up/Bewerken en (eigen leger) Spelen.
// Een tegenstander-leger (`army.opponentArmy`, zie opponents.js) toont ook zijn geïmporteerde lijst.

export function renderArmyView(ctx) {
  const { state, app, navigate, saveData, el, esc } = ctx;
  const army = findArmy(state.data, state.armyId);
  if (!army) return navigate("home");
  const opp = !!army.opponentArmy;
  const insp = !!army.inspiration;
  const vreemd = opp || insp; // niet een van je eigen legers
  const terug = state.viewReturn || (opp ? "opponents" : insp ? "inspiration" : "home");
  const terugLabel = { opponents: "Tegenstanders", inspiration: "Inspiratielijsten" }[terug] || "Mijn legers";

  const menus = createArmyMenus({ army, game: null, el, esc, saveData, onChange: () => navigate("armyview") });
  const header = el(`<div class="topbar">
    <span class="title">${icon("book", 18)} ${opp ? "Leger tegenstander" : insp ? "Inspiratielijst" : "Leger bekijken"}</span>
    <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
      ${menus.buttonsHtml()}
      <button class="small" id="btn-export">${icon("share")} Exporteren</button>
      <button class="small" id="btn-back">${icon("back")} ${terugLabel}</button>
    </div>
  </div>`);
  menus.wireButtons(header);
  header.querySelector("#btn-export").addEventListener("click", () => showExport(army, { el }));
  header.querySelector("#btn-back").addEventListener("click", () => navigate(terug));
  app.appendChild(header);

  // --- Kop ---
  const formation = army.aor || army.subfaction;
  const lores = [["Spell lore", army.spellLore], ["Prayer lore", army.prayerLore], ["Manifestation lore", army.manifestationLore]].filter(([, l]) => l?.name);
  const kop = el(`<div class="card">
    <h2>${esc(army.name || "(naamloos)")}${illegalMark(army)}</h2>
    ${opp ? `<div class="subtitle">${icon("shield", 12)} Tegenstander: ${esc(army.opponentName || "")}</div>` : ""}
    ${insp && army.source ? `<div class="subtitle">${icon("flag", 12)} ${esc(army.source)}</div>` : ""}
    <div class="subtitle">${esc(army.faction)}${formation ? " — " + esc(formation) + (army.aor ? " (Army of Renown)" : "") : ""}</div>
    <div class="subtitle">${armyPoints(army)}/${POINTS_LIMIT} punten · ${armyTotalsHtml(army, esc)}</div>
    ${armyIssues(army).length ? `<div class="subtitle illegal-text"><span class="illegal-mark" style="margin:0 4px 0 0">!</span>Niet legaal: ${armyIssues(army).map(esc).join(" · ")}</div>` : ""}
    ${lores.length ? `<div class="subtitle">${lores.map(([k, l]) => `${esc(k)}: ${esc(l.name)}`).join(" · ")}</div>` : ""}
    ${(army.battleTactics || []).length ? `<div class="subtitle">Battle tactics: ${army.battleTactics.map(esc).join(", ")}</div>` : ""}
    <div class="btnrow">
      ${vreemd ? "" : `<button class="primary" data-act="play">${icon("play")} Spelen</button>`}
      <button data-act="edit">${icon("edit")} ${vreemd ? "Bewerken" : "Set-up"}</button>
      ${vreemd ? `<button data-act="copy" title="Kopie bij je eigen legers zetten">${icon("copy")} Naar mijn legers</button>` : ""}
    </div>
  </div>`);
  kop.querySelector('[data-act="play"]')?.addEventListener("click", () => openPlayChooser(army, { state, el, esc, navigate, saveData }));
  kop.querySelector('[data-act="copy"]')?.addEventListener("click", () => {
    const mijn = copyToMyArmies(state.data, army);
    saveData();
    navigate("setup", { armyId: mijn.id, setupReturn: "home" });
  });
  kop.querySelector('[data-act="edit"]').addEventListener("click", () => navigate("setup", { armyId: army.id, setupReturn: "armyview" }));
  app.appendChild(kop);

  if (vreemd && (army.unresolved || []).length) {
    app.appendChild(el(`<div class="warn">Niet in de ${esc(army.faction)}-database gevonden: ${army.unresolved.map(esc).join(", ")}. Voeg die zo nodig toe via Bewerken.</div>`));
  }

  // --- Lijst (en bij een tegenstander: de lijst zoals hij geplakt is) ---
  const lijst = el(`<div class="card"><h3>${icon("list")} Lijst</h3></div>`);
  lijst.appendChild(listBlock(buildListSnapshot(army), { el, esc }));
  if (vreemd && army.importedList) {
    const det = el(`<details class="type-group"><summary>${icon("import")} Geïmporteerde lijst (zoals geplakt)</summary></details>`);
    det.appendChild(listBlock(army.importedList, { el, esc }));
    lijst.appendChild(det);
  }
  app.appendChild(lijst);

  // --- Army rules ---
  const rules = el(`<div class="card"><h3>${icon("book")} Army rules</h3></div>`);
  const addRules = (title, list) => {
    if (!list?.length) return;
    const det = el(`<details class="type-group" open><summary>${esc(title)} <span class="count">(${list.length})</span></summary></details>`);
    for (const r of list) {
      const phases = (r.phases || []).map((p) => esc(phaseLabel(p))).filter(Boolean).join(" · ");
      det.appendChild(el(`<div class="ability faction">
        <span class="aname">${esc(r.name)}</span>
        ${r.oncePerBattle ? '<span class="chip tag">Once per battle</span>' : ""}
        ${phases ? `<div class="subtitle">${phases}</div>` : ""}
        ${abilityBodyHtml(r, esc)}
      </div>`));
    }
    rules.appendChild(det);
  };
  addRules(army.aor ? `Army of Renown — ${army.aor}` : "Battle traits", army.factionRules);
  addRules(`Battle formation${army.subfaction ? " — " + army.subfaction : ""}`, army.subfactionRules);
  if (rules.children.length === 1) rules.appendChild(el(`<p class="empty">Geen army rules in dit leger.</p>`));
  app.appendChild(rules);

  // --- Warscrolls: elk kaartje één keer, inklapbaar; de inhoud pas bij openen opgebouwd ---
  const seen = new Set();
  const uniek = (army.models || []).filter((m) => { const k = m.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  const ws = el(`<div class="card"><h3>${icon("layers")} Warscrolls <span class="count">(${uniek.length})</span></h3></div>`);
  if (!uniek.length) ws.appendChild(el(`<p class="empty">Nog geen units in dit leger.</p>`));
  for (const m of uniek) {
    const n = army.models.filter((x) => x.name.toLowerCase() === m.name.toLowerCase()).length;
    const bits = [m.type, n > 1 ? `${n}×` : "", m.reinforced ? "Reinforced" : "", m.isGeneral ? "General" : "", ...(m.enhancements || []).map((e) => e.name)].filter(Boolean);
    const det = el(`<details class="type-group armyview-ws"><summary><strong>${esc(m.name)}</strong> <span class="subtitle">${bits.map(esc).join(" · ")}</span></summary></details>`);
    det.addEventListener("toggle", () => {
      if (det.open && det.children.length === 1) det.appendChild(buildModelPopupContent(m, { el, esc, army }));
    }, { passive: true });
    ws.appendChild(det);
  }
  app.appendChild(ws);
}
