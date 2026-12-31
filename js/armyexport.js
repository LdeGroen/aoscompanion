import { loadoutSummary } from "./weaponoptions.js";
import { openModal } from "./modelview.js";
import { icon } from "./icons.js";

// Lijst exporteren als tekst (zelfde formaat dat "Lijst plakken" weer inleest). Gedeeld door de
// set-up en de kijkversie van een leger (armyview.js).

export const POINTS_LIMIT = 2000;
const FREE_TYPES = new Set(["Manifestation", "Faction terrain"]);
const enhPoints = (m) => (m.enhancements || []).reduce((s, e) => s + (parseInt(e.points) || 0), 0);
// RoR-units tellen niet los mee (de RoR heeft een vaste prijs op het regiment); manifestaties zijn gratis.
const pointsOf = (m) => (m.type === "Manifestation" || m.inRoR) ? 0 : ((parseInt(m.points) || 0) * (m.reinforced ? 2 : 1) + enhPoints(m));

export function armyPoints(army) {
  const models = army.models || [];
  const ror = (army.regiments || []).reduce((s, r) => s + (r.ror ? (parseInt(r.ror.points) || 0) : 0), 0);
  const lores = ["spellLore", "manifestationLore", "prayerLore"].reduce((s, k) => s + (parseInt(army[k]?.points) || 0), 0);
  return models.reduce((s, m) => s + pointsOf(m), 0) + ror + (parseInt(army.subfactionPoints) || 0) + lores;
}

// Wat een leger niet-legaal maakt, te zien zonder de database (punten staan als kopie op het
// leger en worden na een puntenupdate door ko-import/update-army-points.mjs bijgetrokken).
// Leeg leger = nog in opbouw, geen melding.
export function armyIssues(army) {
  const models = army?.models || [];
  if (!models.length) return [];
  const w = [];
  const p = armyPoints(army);
  if (p > POINTS_LIMIT) w.push(`${p}/${POINTS_LIMIT} punten`);
  const legends = models.filter((m) => m.legends);
  if (legends.length) w.push(`Warhammer Legends: ${[...new Set(legends.map((m) => m.name))].join(", ")}`);
  const uniq = {};
  for (const m of models) if (m.unique) uniq[m.name] = (uniq[m.name] || 0) + 1;
  for (const [n, c] of Object.entries(uniq)) if (c > 1) w.push(`${n} (unique) ${c}×`);
  return w;
}
const escAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
// Rood uitroepteken achter de legernaam; de reden staat in de tooltip.
export function illegalMark(army) {
  const w = armyIssues(army);
  return w.length ? ` <span class="illegal-mark" title="Niet legaal: ${escAttr(w.join("; "))}">!</span>` : "";
}
// Voor <option>-teksten (geen HTML).
export const illegalSuffix = (army) => (armyIssues(army).length ? " (!)" : "");

function dropCount(army) {
  const aux = (army.models || []).filter((m) => !m.regimentId && !m.isLeader && !FREE_TYPES.has(m.type) && !m.fromTerrain).length;
  return (army.regiments || []).length + aux; // elk regiment + RoR = 1 drop
}

// Punten apart zichtbaar: de unit met alleen zijn eigen punten, een enhancement (of lore,
// formation) die punten kost met zijn eigen bedrag erachter. Het totaal bovenaan telt alles.
const ptsSuffix = (p) => ((parseInt(p) || 0) > 0 ? ` (${parseInt(p)})` : "");
function unitExportLines(m) {
  const out = [`${m.name} (${Math.max(0, pointsOf(m) - enhPoints(m))})`];
  if (m.isGeneral) out.push(" • General");
  if (m.reinforced) out.push(" • Reinforced");
  for (const e of (m.enhancements || [])) out.push(` • ${e.name}${ptsSuffix(e.points)}`);
  const wl = loadoutSummary(m);
  if (wl) out.push(` • ${wl}`);
  return out;
}

export function buildExportText(army) {
  const models = army.models || [], regiments = army.regiments || [];
  const L = [];
  L.push(`${army.name || "(naamloos)"} ${armyPoints(army)}/${POINTS_LIMIT} pts`);
  L.push("");
  if (army.faction) L.push(army.faction);
  const formation = army.aor || army.subfaction;
  if (formation) L.push(`${formation}${army.aor ? "" : ptsSuffix(army.subfactionPoints)}`);
  L.push(`Drops: ${dropCount(army)}`);
  if (army.spellLore?.name) L.push(`Spell Lore - ${army.spellLore.name}${ptsSuffix(army.spellLore.points)}`);
  if (army.prayerLore?.name) L.push(`Prayer Lore - ${army.prayerLore.name}${ptsSuffix(army.prayerLore.points)}`);
  if (army.manifestationLore?.name) L.push(`Manifestation Lore - ${army.manifestationLore.name}${ptsSuffix(army.manifestationLore.points)}`);
  if ((army.battleTactics || []).length) { L.push(""); L.push(`Battle Tactic Cards: ${army.battleTactics.join(", ")}`); }

  // Regiments: generals regiment eerst, daarna genummerd
  const generalRid = (models.find((m) => m.isGeneral) || {}).regimentId;
  const regs = regiments.filter((r) => !r.ror).sort((a, b) => (a.id === generalRid ? -1 : 0) - (b.id === generalRid ? -1 : 0));
  let regNo = 0;
  for (const reg of regs) {
    L.push("");
    L.push(reg.id === generalRid ? "General's Regiment" : `Regiment ${++regNo}`);
    const inReg = models.filter((m) => m.regimentId === reg.id);
    const ordered = [...inReg.filter((m) => m.isLeader), ...inReg.filter((m) => !m.isLeader)];
    for (const m of ordered) L.push(...unitExportLines(m));
  }
  // Auxiliary units
  const aux = models.filter((m) => !m.regimentId && !m.isLeader && !FREE_TYPES.has(m.type) && !m.fromTerrain);
  if (aux.length) { L.push(""); L.push("Auxiliary Units"); for (const m of aux) L.push(...unitExportLines(m)); }
  // Regiments of Renown
  for (const reg of regiments.filter((r) => r.ror)) {
    L.push(""); L.push("Regiment of Renown");
    L.push(`${reg.ror.name} (${parseInt(reg.ror.points) || 0})`);
    for (const m of models.filter((x) => x.regimentId === reg.id)) L.push(` • ${m.name}`);
  }
  // Faction terrain
  const terrain = models.filter((m) => m.type === "Faction terrain");
  if (terrain.length) { L.push(""); L.push("Faction Terrain"); for (const t of terrain) L.push(pointsOf(t) > 0 ? `${t.name} (${pointsOf(t)})` : t.name); }
  return L.join("\n");
}

export function showExport(army, { el }) {
  const text = buildExportText(army);
  const wrap = el(`<div><h2>${icon("copy")} Lijst exporteren</h2>
    <p class="subtitle">Kopieer de tekst en plak hem waar je wilt.</p>
    <textarea readonly style="width:100%;min-height:320px;font-family:monospace;font-size:0.8rem;white-space:pre"></textarea>
    <div class="btnrow"></div></div>`);
  const ta = wrap.querySelector("textarea"); ta.value = text;
  openModal(wrap, el);
  const copyBtn = el(`<button class="primary bigbtn">${icon("copy")} Kopieer naar klembord</button>`);
  copyBtn.addEventListener("click", async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { ta.focus(); ta.select(); try { ok = document.execCommand("copy"); } catch {} }
    copyBtn.innerHTML = ok ? `${icon("check")} Gekopieerd!` : `${icon("copy")} Kopiëren mislukt — selecteer handmatig`;
    setTimeout(() => { copyBtn.innerHTML = `${icon("copy")} Kopieer naar klembord`; }, 2000);
  });
  wrap.querySelector(".btnrow").appendChild(copyBtn);
}
