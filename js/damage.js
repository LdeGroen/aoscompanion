import { effectiveModel } from "./enhancements.js";
import { filterWeapons } from "./weaponoptions.js";
import { openModal } from "./modelview.js";
import { weaponDamage, num } from "./damagemath.js";
import { weaponAbilities } from "./modelview.js";
import { icon } from "./icons.js";
import { loadFactionDb } from "./sharedb.js";
import { AOS_FACTIONS } from "./factions.js";

// Gemiddelde-schadecalculator in drie standen (`s.mode`):
//  - "mine": één van je eigen units tegen een unit van je tegenstander (of zelf save/ward);
//  - "opp":  een unit van je tegenstander tegen één van jouw units;
//  - "free": een unit uit elke army in de database tegen een unit uit elke army.
// Save, ward en health komen uit het gekozen doelwit, dus die hoef je niet op te zoeken.
//
// Buffs staan **per wapen** (`s.buffs[wapensleutel]`): een charge-bonus geldt vaak
// wel voor je klauwen en niet voor je boog. Met "overnemen voor alle wapens" zet je
// ze alsnog in één klik gelijk. Aanpassingen bij het doelwit gelden logischerwijs
// wél voor alles.
//
// Het rekenwerk zit in damagemath.js; hier staat alleen de bediening. Keuzes blijven
// binnen een potje bewaard (`game.dmgCalc`).

const STEPPERS = [
  ["hitBonus", "to hit", -2, 3],
  ["woundBonus", "to wound", -2, 3],
  ["rendBonus", "rend", 0, 3],
  ["damageBonus", "damage", 0, 4],
  ["attacksBonus", "attacks", 0, 6],
];

const REROLLS = [["none", "geen"], ["ones", "1-en"], ["fails", "alles"]];
const CRITS = [["none", "geen"], ["hits2", "2 hits"], ["autowound", "auto-wound"], ["mortal", "mortal"]];
const MODES = [["mine", "Jij → tegenstander"], ["opp", "Tegenstander → jij"], ["free", "Vrij: alle armies"]];

const fmt = (n, dec = 2) => (Number.isFinite(n) ? n.toFixed(dec).replace(".", ",") : "–");

const emptyBuffs = () => ({
  hitBonus: 0, woundBonus: 0, rendBonus: 0, damageBonus: 0, attacksBonus: 0,
  rerollHits: "none", rerollWounds: "none", crit: "none",
});

const buffCount = (b) =>
  STEPPERS.filter(([k]) => b[k] !== 0).length +
  (b.rerollHits !== "none" ? 1 : 0) + (b.rerollWounds !== "none" ? 1 : 0) + (b.crit !== "none" ? 1 : 0);

function defaults() {
  return {
    mode: "mine",
    attackerId: "",    // mine: id van je eigen unit
    targetName: "",    // mine: naam van de tegenstander-unit ("" = zelf invullen)
    oppAttacker: "",   // opp: naam van de tegenstander-unit
    myTargetId: "",    // opp: id van je eigen unit ("" = zelf invullen)
    freeA: { faction: "", unit: "" }, // free: aanvaller
    freeT: { faction: "", unit: "" }, // free: doelwit (unit "" = zelf invullen)
    manualSave: "4+",
    manualWard: "",
    scope: "both",   // ranged | melee | both
    off: {},         // wapensleutel -> uitgezet (true); standaard staat alles aan
    counts: {},      // stand|unit|wapensleutel -> aantal modellen (alleen als je het zelf aanpast)
    reinf: {},       // stand|unit -> reinforced (tegenstander/vrij)
    champOff: {},    // stand|unit -> true = champion niet meerekenen (bijv. gesneuveld)
    buffs: {},       // wapensleutel -> buffs
    saveMod: 0, rerollSaves: "none", noSave: false, wardOverride: "",
  };
}

// Unitgrootte: `modelCount` uit Sigdex (ontbreekt → 1), reinforced verdubbelt.
const unitSize = (m) => (parseInt(m?.modelCount) || 1) * (m?.reinforced ? 2 : 1);

// Champion (Advanced Rules, Command Models 1.0): +1 Attacks op de wapens van elke champion in de
// unit. Aantal: 1, of bij "CHAMPION (1/10)" 1 per 10 models. Companion-wapens (het rijdier) alleen
// als de unit een BEAST is. Bron: de vlag `champion` op het kaartje of het keyword.
const CHAMP_KW = /^champion(?:\s*\((\d+)\s*\/\s*(\d+)\))?$/i;
export function championCount(m, models) {
  const kw = (m?.keywords || []).map((k) => CHAMP_KW.exec(String(k).trim())).find(Boolean);
  if (!m?.champion && !kw) return 0;
  if (kw?.[1]) return Math.max(1, Math.floor(models / Number(kw[2])) * Number(kw[1]));
  return 1;
}
const isBeastUnit = (m) => m?.type === "Beast" || (m?.keywords || []).some((k) => /^beast$/i.test(String(k).trim()));
const isCompanionWeapon = (w) => weaponAbilities(w.bonuses).some((b) => /^companion\b/i.test(b));

// Faction-databases voor de vrije stand; één keer per sessie geladen (offline uit de cache).
const factionCache = new Map();
function factionModels(faction) {
  if (!faction) return Promise.resolve([]);
  if (!factionCache.has(faction)) {
    factionCache.set(faction, loadFactionDb(faction)
      .then(({ db }) => (db.models || [])
        .filter((m) => (m.rangedAttacks || []).length || (m.meleeAttacks || []).length || m.save)
        .sort((a, b) => a.name.localeCompare(b.name)))
      .catch((e) => { factionCache.delete(faction); throw e; }));
  }
  return factionCache.get(faction);
}

export function openDamageCalculator({ army, game, el, esc, saveData }) {
  game.dmgCalc = { ...defaults(), ...(game.dmgCalc || {}) };
  const s = game.dmgCalc;
  s.buffs = s.buffs || {};
  s.counts = s.counts || {};
  s.reinf = s.reinf || {};
  s.champOff = s.champOff || {};
  s.freeA = s.freeA || { faction: "", unit: "" };
  s.freeT = s.freeT || { faction: "", unit: "" };

  const myModels = army.models || [];
  const enemies = game.opponent?.models || [];
  const factions = Object.keys(AOS_FACTIONS);
  // "Tegenstander → jij" alleen als er tegenstander-kaartjes zijn; zonder eigen units alleen vrij.
  const modes = MODES.filter(([k]) => k === "free" || (myModels.length && (k === "mine" || enemies.length)));
  if (!modes.some(([k]) => k === s.mode)) s.mode = modes[0][0];
  if (!factions.includes(s.freeA.faction)) s.freeA = { faction: factions.includes(army.faction) ? army.faction : factions[0], unit: "" };
  if (!factions.includes(s.freeT.faction)) {
    const f = game.opponent?.faction;
    s.freeT = { faction: factions.includes(f) ? f : s.freeA.faction, unit: "" };
  }
  let freeAModels = [], freeTModels = [];

  const wrap = el(`<div class="dmg">
    <h2>${icon("dice", 20)} Gemiddelde schade</h2>
    <p class="subtitle">Kies wie aanvalt en het doelwit; save en ward komen uit dat doelwit.</p>
    <div class="chips" data-mode></div>

    <div data-afac><label>Army van de aanvaller</label><select data-afacsel></select></div>
    <label data-alabel>Aanvaller</label>
    <select data-attacker></select>
    <div class="chips" data-attinfo></div>

    <div data-tfac><label>Army van het doelwit</label><select data-tfacsel></select></div>
    <label>Doelwit</label>
    <select data-target></select>
    <div data-manual style="display:none">
      <div class="dmg-row">
        <span><label>Save</label><select data-save></select></span>
        <span><label>Ward</label><select data-ward></select></span>
      </div>
    </div>
    <div class="chips" data-targetinfo></div>

    <label>Wat telt mee</label>
    <div class="chips" data-scope></div>
    <div data-weapons></div>

    <details class="type-group" data-def>
      <summary>Aanpassingen bij het doelwit <span class="count" data-defcount></span></summary>
      <div data-defbody></div>
    </details>

    <div data-result></div>
  </div>`);

  // ---------- keuzelijsten ----------
  const attackerSel = wrap.querySelector("[data-attacker]");
  const targetSel = wrap.querySelector("[data-target]");
  const afacSel = wrap.querySelector("[data-afacsel]");
  const tfacSel = wrap.querySelector("[data-tfacsel]");
  for (const f of factions) {
    afacSel.appendChild(el(`<option value="${esc(f)}"${f === s.freeA.faction ? " selected" : ""}>${esc(f)}</option>`));
    tfacSel.appendChild(el(`<option value="${esc(f)}"${f === s.freeT.faction ? " selected" : ""}>${esc(f)}</option>`));
  }
  const saveSel = wrap.querySelector("[data-save]");
  for (const v of ["2+", "3+", "4+", "5+", "6+", ""]) {
    saveSel.appendChild(el(`<option value="${v}"${v === s.manualSave ? " selected" : ""}>${v || "geen save"}</option>`));
  }
  const wardSel = wrap.querySelector("[data-ward]");
  for (const v of ["", "4+", "5+", "6+"]) {
    wardSel.appendChild(el(`<option value="${v}"${v === s.manualWard ? " selected" : ""}>${v || "geen ward"}</option>`));
  }

  // Per stand: welke lijst, de sleutel van een unit, waar de keuze staat en of het een eigen
  // unit is (dan met enhancements verwerkt). Een doelwit mag ook "zelf invullen" zijn.
  const own = (m) => effectiveModel(army, m).model;
  const plain = (m) => m;
  function side(which) {
    const att = which === "a";
    if (s.mode === "mine") return att
      ? { list: myModels, key: (m) => m.id, get: () => s.attackerId, set: (v) => { s.attackerId = v; }, eff: own, manual: false }
      : { list: enemies, key: (m) => m.name, get: () => s.targetName, set: (v) => { s.targetName = v; }, eff: plain, manual: true };
    if (s.mode === "opp") return att
      ? { list: enemies, key: (m) => m.name, get: () => s.oppAttacker, set: (v) => { s.oppAttacker = v; }, eff: plain, manual: false }
      : { list: myModels, key: (m) => m.id, get: () => s.myTargetId, set: (v) => { s.myTargetId = v; }, eff: own, manual: true };
    const o = att ? s.freeA : s.freeT;
    return { list: att ? freeAModels : freeTModels, key: (m) => m.name, get: () => o.unit, set: (v) => { o.unit = v; }, eff: plain, manual: !att };
  }
  const pick = (which) => { const sd = side(which); return sd.list.find((m) => sd.key(m) === sd.get()) || null; };

  function fillSelect(sel, which) {
    const sd = side(which);
    // Keuze die niet (meer) in de lijst staat → eerste unit, of "zelf invullen" bij een doelwit.
    if (sd.get() && !sd.list.some((m) => sd.key(m) === sd.get())) sd.set("");
    if (!sd.manual && !sd.get() && sd.list.length) sd.set(sd.key(sd.list[0]));
    sel.innerHTML = "";
    if (sd.manual) sel.appendChild(el(`<option value=""${sd.get() ? "" : " selected"}>— zelf save/ward invullen —</option>`));
    else if (!sd.list.length) sel.appendChild(el(`<option value="">— geen units —</option>`));
    for (const m of sd.list) {
      const k = sd.key(m);
      sel.appendChild(el(`<option value="${esc(k)}"${k === sd.get() ? " selected" : ""}>${esc(m.name)}</option>`));
    }
  }

  const attacker = () => pick("a");
  const targetModel = () => { const m = pick("t"); return m ? side("t").eff(m) : null; };
  const target = () => {
    const t = targetModel();
    return t ? { save: t.save, ward: t.ward, health: t.health, name: t.name }
             : { save: s.manualSave, ward: s.manualWard, health: 0, name: "doelwit" };
  };

  // Wapens van de gekozen unit, met enhancements verwerkt (eigen units) en weapon-options gefilterd.
  function weapons() {
    const m = attacker();
    if (!m) return [];
    const M = side("a").eff(m);
    const ranged = filterWeapons(M.rangedAttacks || [], m).map((w) => ({ ...w, kind: "ranged" }));
    const melee = filterWeapons(M.meleeAttacks || [], m).map((w) => ({ ...w, kind: "melee" }));
    // Gekozen optiewapens (`count` uit de loadout) vervangen het basiswapen van dezelfde soort:
    // het basiswapen telt dan voor de rest van de unit ("1 op 5 ruilt zijn hamer voor een grandhammer").
    for (const lijst of [ranged, melee]) {
      const opt = lijst.filter((w) => w.count).reduce((a, w) => a + Number(w.count), 0);
      if (opt) for (const w of lijst) if (!w.count) w.rest = opt;
    }
    return s.scope === "ranged" ? ranged : s.scope === "melee" ? melee : [...ranged, ...melee];
  }
  const keyOf = (w) => w.kind + "|" + w.name;
  const isOn = (w) => !s.off[keyOf(w)];
  // Reinforced: bij een eigen unit uit je lijst; bij de tegenstander en in de vrije stand een
  // vinkje (`s.reinf[stand|unit]`), standaard wat het kaartje zegt.
  const reinfKey = () => `${s.mode}|${attacker()?.name || ""}`;
  const isReinforced = () => {
    const m = attacker();
    if (!m) return false;
    if (s.mode === "mine") return !!m.reinforced;
    return s.reinf[reinfKey()] ?? !!m.reinforced;
  };
  // Aantal modellen per unit+wapen; standaard de unitgrootte (bij een optiewapen het gekozen aantal).
  const countKey = (w) => `${s.mode}|${attacker()?.name || ""}|${keyOf(w)}`;
  const countOf = (w) => Math.max(1, Number(s.counts[countKey(w)]) || Number(w.count) || (unitSize({ ...attacker(), reinforced: isReinforced() }) - (w.rest || 0)));
  // Champions in de gekozen unit (0 = geen of uitgezet). Ze dragen het basiswapen, niet een optiewapen.
  const champions = () => {
    const m = attacker();
    if (!m || s.champOff[reinfKey()]) return 0;
    return championCount(m, unitSize({ ...m, reinforced: isReinforced() }));
  };
  const champExtra = (w) => {
    if (w.count) return 0;
    if (isCompanionWeapon(w) && !isBeastUnit(attacker())) return 0;
    return Math.min(champions(), countOf(w));
  };
  // Let op: het bestaande object wordt aangevuld, niet vervangen. De steppers en
  // chips houden een verwijzing naar dít object vast; zetten we er een kopie voor
  // in de plaats, dan schrijven ze in een losgeraakt object en verandert er niets.
  const buffsOf = (w) => {
    const k = keyOf(w);
    if (!s.buffs[k]) s.buffs[k] = emptyBuffs();
    else for (const [key, val] of Object.entries(emptyBuffs())) {
      if (s.buffs[k][key] === undefined) s.buffs[k][key] = val;
    }
    return s.buffs[k];
  };

  const persist = () => { try { saveData && saveData(); } catch { /* niet kritiek */ } };

  // ---------- bouwstenen ----------
  function stepper(obj, key, label, min, max, onChange) {
    const box = el(`<span class="dmg-step">
      <button class="small" data-m>−</button>
      <span class="v" data-v></span>
      <span class="k">${esc(label)}</span>
      <button class="small" data-p>+</button>
    </span>`);
    const paint = () => { box.querySelector("[data-v]").textContent = (obj[key] > 0 ? "+" : "") + obj[key]; };
    paint();
    box.querySelector("[data-m]").addEventListener("click", () => { obj[key] = Math.max(min, obj[key] - 1); paint(); onChange(); });
    box.querySelector("[data-p]").addEventListener("click", () => { obj[key] = Math.min(max, obj[key] + 1); paint(); onChange(); });
    return box;
  }

  function picker(obj, key, label, options, onChange) {
    const box = el(`<span class="dmg-pick"><span class="k">${esc(label)}</span><span class="chips" data-opts></span></span>`);
    const opts = box.querySelector("[data-opts]");
    for (const [value, text] of options) {
      const chip = el(`<button class="chip${obj[key] === value ? " active" : ""}">${esc(text)}</button>`);
      chip.addEventListener("click", () => {
        obj[key] = value;
        opts.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        onChange();
      });
      opts.appendChild(chip);
    }
    return box;
  }

  // ---------- tekenen ----------
  const scopeBox = wrap.querySelector("[data-scope]");
  for (const [key, label] of [["ranged", "Shooting"], ["melee", "Combat"], ["both", "Allebei"]]) {
    const chip = el(`<button class="chip${s.scope === key ? " active" : ""}">${esc(label)}</button>`);
    chip.addEventListener("click", () => {
      s.scope = key;
      scopeBox.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      drawWeapons();
      recalc();
    });
    scopeBox.appendChild(chip);
  }

  const weaponBox = wrap.querySelector("[data-weapons]");
  function drawWeapons() {
    weaponBox.innerHTML = "";
    const list = weapons();
    if (!list.length) {
      weaponBox.appendChild(el(`<p class="empty">Deze unit heeft geen ${s.scope === "ranged" ? "ranged attacks" : s.scope === "melee" ? "melee attacks" : "wapens"}.</p>`));
      return;
    }
    for (const w of list) {
      const key = keyOf(w);
      const b = buffsOf(w);
      const row = el(`<div class="dmg-weapon">
        <div class="dmg-weapon-top">
          <label class="dmg-check">
            <input type="checkbox"${isOn(w) ? " checked" : ""} />
            <span>
              <strong>${esc(w.name)}</strong>
              <span class="chip tag">${w.kind === "ranged" ? "shooting" : "combat"}</span>
              <div class="subtitle">${esc(w.attacks)} attacks · ${esc(w.toHit)} hit · ${esc(w.toWound)} wound · rend ${esc(String(w.rend ?? 0))} · ${esc(w.damage)} damage</div>
            </span>
          </label>
          <span class="dmg-count">×<input type="number" min="1" max="60" value="${countOf(w)}" /> modellen</span>
        </div>
        <details class="type-group dmg-buffs">
          <summary>Buffs op dit wapen <span class="count" data-bc></span></summary>
          <div data-bb></div>
        </details>
      </div>`);

      row.querySelector('input[type="checkbox"]').addEventListener("change", (e) => {
        if (e.currentTarget.checked) delete s.off[key]; else s.off[key] = true;
        recalc();
      });
      row.querySelector('input[type="number"]').addEventListener("input", (e) => {
        s.counts[countKey(w)] = Math.max(1, Number(e.currentTarget.value) || 1);
        recalc();
      });

      const bc = row.querySelector("[data-bc]");
      const paintCount = () => { bc.textContent = buffCount(b) ? `(${buffCount(b)} aan)` : ""; };
      paintCount();
      const onChange = () => { paintCount(); recalc(); };

      const bb = row.querySelector("[data-bb]");
      const steps = el(`<div class="dmg-steps"></div>`);
      for (const [k, label, min, max] of STEPPERS) steps.appendChild(stepper(b, k, label, min, max, onChange));
      bb.appendChild(steps);
      bb.appendChild(picker(b, "rerollHits", "Hits herwerpen", REROLLS, onChange));
      bb.appendChild(picker(b, "rerollWounds", "Wounds herwerpen", REROLLS, onChange));
      bb.appendChild(picker(b, "crit", "Critical hits (ongewijzigde 6)", CRITS, onChange));
      const copyBtn = el(`<button class="small">${icon("copy")} Overnemen voor alle wapens</button>`);
      copyBtn.addEventListener("click", () => {
        for (const other of weapons()) s.buffs[keyOf(other)] = { ...b };
        drawWeapons();
        recalc();
      });
      bb.appendChild(el(`<div class="btnrow"></div>`)).appendChild(copyBtn);

      weaponBox.appendChild(row);
    }
  }

  const defBody = wrap.querySelector("[data-defbody]");
  const defSteps = el(`<div class="dmg-steps"></div>`);
  defSteps.appendChild(stepper(s, "saveMod", "save van het doelwit", -2, 2, () => recalc()));
  defBody.appendChild(defSteps);
  defBody.appendChild(picker(s, "rerollSaves", "Doelwit herwerpt saves", REROLLS, () => recalc()));
  defBody.appendChild(picker(s, "wardOverride", "Ward overschrijven",
    [["", "uit het kaartje"], ["6+", "6+"], ["5+", "5+"], ["4+", "4+"]], () => recalc()));
  const noSave = el(`<label class="dmg-check"><input type="checkbox"${s.noSave ? " checked" : ""} /><span>Doelwit mag geen save gooien</span></label>`);
  noSave.querySelector("input").addEventListener("change", (e) => { s.noSave = e.currentTarget.checked; recalc(); });
  defBody.appendChild(noSave);

  const manualBox = wrap.querySelector("[data-manual]");
  const infoBox = wrap.querySelector("[data-targetinfo]");
  const resultBox = wrap.querySelector("[data-result]");

  function drawTargetInfo() {
    const t = target();
    manualBox.style.display = targetModel() ? "none" : "";
    infoBox.innerHTML = "";
    if (targetModel()) {
      infoBox.appendChild(el(`<span class="chip tag">Save ${esc(t.save || "geen")}</span>`));
      infoBox.appendChild(el(`<span class="chip tag">Ward ${esc(t.ward || "geen")}</span>`));
      if (t.health) infoBox.appendChild(el(`<span class="chip tag">Health ${esc(String(t.health))}</span>`));
    }
    const defs = (s.saveMod !== 0 ? 1 : 0) + (s.rerollSaves !== "none" ? 1 : 0) + (s.noSave ? 1 : 0) + (s.wardOverride ? 1 : 0);
    wrap.querySelector("[data-defcount]").textContent = defs ? `(${defs} aan)` : "";
  }

  function recalc() {
    drawTargetInfo();
    persist();

    const t = target();
    const list = weapons().filter(isOn);
    const rows = list.map((w) => ({
      w,
      r: weaponDamage(w, t, {
        ...buffsOf(w),
        models: countOf(w),
        extraAttacks: champExtra(w),
        saveMod: s.saveMod,
        rerollSaves: s.rerollSaves,
        noSave: s.noSave,
        wardOverride: s.wardOverride,
      }),
    }));
    const total = rows.reduce((a, x) => a + (x.r.unknown ? 0 : x.r.damage), 0);
    const unknown = rows.filter((x) => x.r.unknown);
    const health = num(t.health);
    const kills = health > 0 ? total / health : 0;

    resultBox.innerHTML = "";
    if (!rows.length) {
      resultBox.appendChild(el(`<p class="empty">Vink minstens één wapen aan.</p>`));
      return;
    }
    resultBox.appendChild(el(`<div class="dmg-total">
      <span class="v">${fmt(total, 1)}</span>
      <span class="k">gemiddelde schade op ${esc(t.name)}</span>
      ${health > 0 ? `<span class="sub">≈ ${fmt(kills, 1)} model${kills >= 2 ? "len" : ""} (health ${health})</span>` : ""}
    </div>`));

    const table = el(`<table class="statgrid">
      <thead><tr><th>Wapen</th><th class="num">Attacks</th><th class="num">Hits</th><th class="num">Wounds</th><th class="num">Door de save</th><th class="num">Schade</th></tr></thead>
      <tbody></tbody>
    </table>`);
    const tb = table.querySelector("tbody");
    for (const { w, r } of rows) {
      if (r.unknown) {
        tb.appendChild(el(`<tr><td>${esc(w.name)}</td><td class="num" colspan="5">staat als tekst op het kaartje — niet te berekenen</td></tr>`));
        continue;
      }
      const b = buffsOf(w);
      tb.appendChild(el(`<tr>
        <td>${esc(w.name)}${countOf(w) > 1 ? ` <span class="subtitle">×${countOf(w)}</span>` : ""}${champExtra(w) ? ` <span class="subtitle">+${champExtra(w)} champion</span>` : ""}${buffCount(b) ? ` <span class="chip tag">${buffCount(b)} buff${buffCount(b) === 1 ? "" : "s"}</span>` : ""}</td>
        <td class="num">${fmt(r.attacks, 1)}</td>
        <td class="num">${fmt(r.hits)}</td>
        <td class="num">${fmt(r.wounds)}</td>
        <td class="num">${fmt(r.unsaved)}</td>
        <td class="num"><strong>${fmt(r.damage)}</strong></td>
      </tr>`));
    }
    resultBox.appendChild(table);
    if (unknown.length) {
      resultBox.appendChild(el(`<p class="subtitle">${unknown.length} wapen(s) hebben een damage- of wound-waarde die naar een ability verwijst; die tellen niet mee.</p>`));
    }
    const mortal = rows.reduce((a, x) => a + (x.r.mortalDamage || 0), 0);
    if (mortal > 0.001) {
      resultBox.appendChild(el(`<p class="subtitle">Waarvan ${fmt(mortal)} uit critical hits (mortal damage).</p>`));
    }
  }

  // Unitgrootte + reinforced van de aanvaller. Eigen unit: uit je lijst (alleen tonen);
  // tegenstander/vrij: vinkje als de unit reinforced mag. Omzetten wist de handmatige aantallen
  // van die unit, zodat ze de nieuwe unitgrootte volgen.
  const attInfo = wrap.querySelector("[data-attinfo]");
  function drawAttackerInfo() {
    attInfo.innerHTML = "";
    const m = attacker();
    if (!m) return;
    const n = unitSize({ ...m, reinforced: isReinforced() });
    attInfo.appendChild(el(`<span class="chip tag">${n} model${n === 1 ? "" : "len"}${parseInt(m.modelCount) ? "" : " (grootte onbekend)"}</span>`));
    const nc = championCount(m, n);
    if (nc) {
      const cb = el(`<label class="dmg-check" title="Champion: +1 attack op elk wapen van de champion. Uitvinken als hij gesneuveld is."><input type="checkbox"${s.champOff[reinfKey()] ? "" : " checked"} /><span>${nc > 1 ? `${nc} champions` : "Champion"} (+1 attack)</span></label>`);
      cb.querySelector("input").addEventListener("change", (e) => {
        if (e.currentTarget.checked) delete s.champOff[reinfKey()]; else s.champOff[reinfKey()] = true;
        recalc();
      });
      attInfo.appendChild(cb);
    }
    if (s.mode === "mine") {
      if (m.reinforced) attInfo.appendChild(el(`<span class="chip tag">Reinforced</span>`));
      return;
    }
    if (!m.reinforceable && !m.reinforced) return;
    const box = el(`<label class="dmg-check"><input type="checkbox"${isReinforced() ? " checked" : ""} /><span>Reinforced</span></label>`);
    box.querySelector("input").addEventListener("change", (e) => {
      s.reinf[reinfKey()] = e.currentTarget.checked;
      const pre = reinfKey() + "|";
      for (const k of Object.keys(s.counts)) if (k.startsWith(pre)) delete s.counts[k];
      drawAll();
    });
    attInfo.appendChild(box);
  }

  // Stand kiezen
  const modeBox = wrap.querySelector("[data-mode]");
  for (const [key, label] of modes) {
    const chip = el(`<button class="chip${s.mode === key ? " active" : ""}">${esc(label)}</button>`);
    chip.addEventListener("click", async () => {
      s.mode = key;
      modeBox.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      if (key === "free") await loadFree();
      drawAll();
    });
    modeBox.appendChild(chip);
  }
  if (modes.length < 2) modeBox.style.display = "none";

  // Vrije stand: faction-databases laden.
  async function loadFree(which = "both") {
    const zet = (sel, txt) => { sel.innerHTML = ""; sel.appendChild(el(`<option value="">${txt}</option>`)); };
    try {
      if (which !== "t") { zet(attackerSel, "laden…"); freeAModels = await factionModels(s.freeA.faction); }
      if (which !== "a") { zet(targetSel, "laden…"); freeTModels = await factionModels(s.freeT.faction); }
    } catch {
      if (which !== "t") freeAModels = [];
      if (which !== "a") freeTModels = [];
    }
  }

  function drawAll() {
    const free = s.mode === "free";
    wrap.querySelector("[data-afac]").style.display = free ? "" : "none";
    wrap.querySelector("[data-tfac]").style.display = free ? "" : "none";
    wrap.querySelector("[data-alabel]").textContent = s.mode === "mine" ? "Jouw unit" : s.mode === "opp" ? "Unit van je tegenstander" : "Aanvaller";
    fillSelect(attackerSel, "a");
    fillSelect(targetSel, "t");
    drawAttackerInfo();
    drawWeapons();
    recalc();
  }

  attackerSel.addEventListener("change", (e) => { side("a").set(e.currentTarget.value); drawAll(); });
  targetSel.addEventListener("change", (e) => { side("t").set(e.currentTarget.value); recalc(); });
  afacSel.addEventListener("change", async (e) => { s.freeA = { faction: e.currentTarget.value, unit: "" }; await loadFree("a"); drawAll(); });
  tfacSel.addEventListener("change", async (e) => { s.freeT = { faction: e.currentTarget.value, unit: "" }; await loadFree("t"); drawAll(); });
  saveSel.addEventListener("change", (e) => { s.manualSave = e.currentTarget.value; recalc(); });
  wardSel.addEventListener("change", (e) => { s.manualWard = e.currentTarget.value; recalc(); });

  openModal(wrap, el);
  if (s.mode === "free") loadFree().then(drawAll); else drawAll();
}
