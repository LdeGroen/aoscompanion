import { icon } from "./icons.js";
import { openModal } from "./modelview.js";
import { uid } from "./storage.js";

// Geplande potjes (Luc, 01-01-2027): via "Spelen" kun je meteen beginnen of een potje
// inplannen (datum, tegenstander, notitie). Een gepland potje is een volledige companion-game
// die je al kunt openen en voorbereiden (tegenstander, lijst plakken, battleplan, tactics, zelfs
// de eerste ronde bekijken): alles blijft op het potje bewaard tot je het speelt.
//
// `data.plannedGames = [{id, armyId, date (YYYY-MM-DD), opponentName, note, createdAt, game,
// done, removed}]` (in LIST_KEYS, synct per potje). Spelen gaat via
// `state.tournamentRef = {kind: "planned", pid}`; companion gebruikt dan het potje als game-host.
// Afgerond of verwijderd = markering (`done`/`removed`, game leeg) in plaats van weghalen: zo
// kan een ander apparaat met een oude kopie het potje niet terugzetten.

export const isOpen = (p) => p && !p.done && !p.removed;

export function plannedList(data, armyId) {
  return (data.plannedGames || [])
    .filter((p) => isOpen(p) && (!armyId || p.armyId === armyId))
    .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.createdAt || 0) - (b.createdAt || 0));
}

export function plannedContext(data, ref) {
  if (!ref || ref.kind !== "planned") return null;
  const p = (data.plannedGames || []).find((x) => x.id === ref.pid);
  return isOpen(p) ? p : null;
}

// Potje klaar of weg: markering zetten en de spelstatus opruimen.
export function closePlanned(p, how = "done") {
  if (!p) return;
  p[how] = true;
  p.game = null;
  p.closedAt = Date.now();
}

const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function dateLabel(iso) {
  if (!iso) return "Geen datum";
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((date - today) / 86400000);
  const txt = date.toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" });
  if (diff === 0) return `Vandaag (${txt})`;
  if (diff === 1) return `Morgen (${txt})`;
  if (diff === -1) return `Gisteren (${txt})`;
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

export function statusLabel(p) {
  const g = p.game;
  if (!g) return "Nog niet voorbereid";
  switch (g.stage) {
    case "battleSetup": return "Battle set-up";
    case "deployment": return "Deployment";
    case "gameOver": return "Afgelopen";
    default: return `Battleround ${g.round || 1}`;
  }
}

function plannedTitle(p, esc) {
  const opp = p.game?.opponent?.name || p.opponentName;
  const fac = p.game?.opponent?.faction;
  return `vs ${opp ? esc(opp) : "onbekende tegenstander"}${fac ? ` <span class="subtitle">(${esc(fac)})</span>` : ""}`;
}

// Eén regel/kaartje voor een gepland potje (kiezer en startscherm).
export function plannedCard(p, { data, el, esc, onOpen, onRemove, showArmy }) {
  const army = (data.armies || []).find((a) => a.id === p.armyId);
  const card = el(`<div class="card inner planned-card">
    <div class="card-header"><div>
      <h3>${icon("calendar", 16)} ${esc(dateLabel(p.date))}</h3>
      <div>${plannedTitle(p, esc)}</div>
      ${showArmy ? `<div class="subtitle">Met ${esc(army?.name || "(leger verwijderd)")}</div>` : ""}
      ${p.note ? `<div class="subtitle">${esc(p.note)}</div>` : ""}
    </div><span class="chip tag">${esc(statusLabel(p))}</span></div>
    <div class="btnrow">
      <button class="primary small" data-open>${icon("play")} ${p.game ? "Verder" : "Openen"}</button>
      <button class="danger small" data-del>${icon("trash")} Verwijderen</button>
    </div>
  </div>`);
  card.querySelector("[data-open]").addEventListener("click", () => onOpen(p));
  card.querySelector("[data-del]").addEventListener("click", () => {
    if (confirm(`Gepland potje van ${dateLabel(p.date).toLowerCase()} verwijderen?${p.game ? " Wat je al hebt voorbereid, is dan weg." : ""}`)) onRemove(p);
  });
  return card;
}

// De keuze achter "Spelen": meteen beginnen (of verder met het lopende potje), een gepland potje
// openen of een nieuw potje inplannen.
export function openPlayChooser(army, { state, el, esc, navigate, saveData }) {
  const wrap = el(`<div><h2>${icon("play")} Spelen met ${esc(army.name || "(naamloos)")}</h2><div data-body></div></div>`);
  const overlay = openModal(wrap, el);
  const close = () => overlay.remove();
  const body = wrap.querySelector("[data-body]");
  const openPlanned = (p) => { close(); navigate("companion", { armyId: p.armyId, tournamentRef: { kind: "planned", pid: p.id } }); };

  const drawMain = () => {
    body.innerHTML = "";
    const g = army.game;
    const now = el(`<button class="primary bigbtn">${icon("play")} ${g ? `Verder met het lopende potje (${esc(statusLabel({ game: g }).toLowerCase())})` : "Nu beginnen"}</button>`);
    now.addEventListener("click", () => { close(); navigate("companion", { armyId: army.id, tournamentRef: null }); });
    body.appendChild(now);
    const plan = el(`<button class="bigbtn">${icon("calendar")} Potje inplannen</button>`);
    plan.addEventListener("click", drawPlanForm);
    body.appendChild(plan);

    const list = plannedList(state.data, army.id);
    if (list.length) {
      body.appendChild(el(`<h3 style="margin-top:14px">Geplande potjes</h3>`));
      for (const p of list) {
        body.appendChild(plannedCard(p, {
          data: state.data, el, esc, onOpen: openPlanned,
          onRemove: (x) => { closePlanned(x, "removed"); saveData(); drawMain(); },
        }));
      }
    }
  };

  const drawPlanForm = () => {
    body.innerHTML = "";
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    const form = el(`<div>
      <label>Datum</label>
      <input type="date" data-date value="${isoDate(tomorrow)}">
      <label>Tegenstander (mag leeg)</label>
      <input type="text" data-opp placeholder="Naam van je tegenstander">
      <label>Notitie (mag leeg)</label>
      <input type="text" data-note placeholder="Bijv. clubavond, oefenpotje voor het GT">
      <p class="subtitle">Na het inplannen kun je het potje al openen en helemaal voorbereiden: faction en lijst van je tegenstander, battleplan, battle tactics. Alles blijft bewaard tot je gaat spelen.</p>
      <div class="btnrow">
        <button class="primary" data-go>${icon("play")} Inplannen en voorbereiden</button>
        <button data-save>${icon("check")} Alleen inplannen</button>
        <button class="small" data-cancel>${icon("back")} Terug</button>
      </div>
    </div>`);
    body.appendChild(form);
    const make = () => {
      const p = {
        id: uid(),
        armyId: army.id,
        date: form.querySelector("[data-date]").value || "",
        opponentName: form.querySelector("[data-opp]").value.trim(),
        note: form.querySelector("[data-note]").value.trim(),
        createdAt: Date.now(),
        game: null,
      };
      state.data.plannedGames = state.data.plannedGames || [];
      state.data.plannedGames.push(p);
      saveData();
      return p;
    };
    form.querySelector("[data-go]").addEventListener("click", () => openPlanned(make()));
    form.querySelector("[data-save]").addEventListener("click", () => { make(); drawMain(); });
    form.querySelector("[data-cancel]").addEventListener("click", drawMain);
  };

  drawMain();
}
