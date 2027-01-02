// Live-velden van een potje: wat de schaakklok (schaakklok.lucdegroen.nl) tegelijk met deze app
// aanpast — score, command points, fury/rage, battleround, battle tactics en de klok zelf.
// Alles gaat per veld (driewegvergelijking tegen de laatst bekende serverstand), zodat een tik op
// de klok en een vinkje in de Companion elkaar niet overschrijven. Puur, zonder DOM.
// De serverkant (en de lijst met toegestane velden) staat in appsync/live.mjs.

const list = (x) => (Array.isArray(x) ? x : []);
const slotsOf = (ev) => (ev?.kind === "scrim" ? list(ev.games) : list(ev?.rounds));

// De ref waaronder de klok een potje kent.
export function liveRef(armyId, tref) {
  if (!tref) return `army:${armyId}`;
  if (tref.kind === "planned") return `planned:${tref.pid}`;
  if (tref.kind === "team") return `team:${tref.eid}:${tref.gid}`;
  return `tournament:${tref.tid}:${tref.gid}`;
}

// Waar een potje woont: [lijst in de userdata, id van het item, het potje binnen dat item].
export function locate(ref) {
  const [kind, a, b] = ref.split(":");
  const key = { army: "armies", planned: "plannedGames", tournament: "tournaments", team: "teamEvents" }[kind];
  return { key, id: a, find: (item) => gamesIn(key, item).find(([id]) => id === (b || ""))?.[1] || null };
}

// Alle potjes binnen één item van een lijst: [[slot-id, game], …].
export function gamesIn(key, item) {
  if (!item) return [];
  if (key === "armies" || key === "plannedGames") return item.game ? [["", item.game]] : [];
  const slots = key === "tournaments" ? list(item.games) : key === "teamEvents" ? slotsOf(item) : [];
  return slots.filter((s) => s?.game).map((s) => [s.id, s.game]);
}

const PLAIN = ["cp", "enemyCp", "round", "stage", "turnIndex", "phaseIndex", "firstTurn", "endBonusOwner"];
const MAPS = ["fury", "enemyFury", "firstTurnByRound", "underdog", "liferoot"];

// {pad: waarde} van alle live-velden; lijsten en de klok als één waarde.
export function flatten(game) {
  const out = {};
  if (!game) return out;
  for (const k of PLAIN) if (game[k] !== undefined) out[k] = game[k];
  for (const k of MAPS) for (const [f, v] of Object.entries(game[k] || {})) out[`${k}.${f}`] = v;
  for (const side of ["player", "enemy"]) {
    for (const [r, slot] of Object.entries(game.scores?.[side] || {})) {
      for (const [opt, v] of Object.entries(slot || {})) if (v) out[`scores.${side}.${r}.${opt}`] = true;
    }
  }
  for (const k of ["tactics", "enemyTactics"]) list(game[k]).forEach((t, i) => { out[`${k}.${i}.scoredRounds`] = list(t?.scoredRounds); });
  if (game.clock) out.clock = game.clock;
  return out;
}

export function setPath(game, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  let o = game;
  for (const k of keys) {
    if (!o[k] || typeof o[k] !== "object") {
      if (/^(tactics|enemyTactics)\.\d/.test(path)) return; // tactic die hier niet bestaat
      o[k] = {};
    }
    o = o[k];
  }
  if (value === undefined) delete o[last];
  else o[last] = value && typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value;
}

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
// Plek in het spelverloop: één geheel, anders krijg je ronde 3 met de phase van ronde 2.
const FLOW = ["round", "stage", "turnIndex", "phaseIndex"];

// Zet in `local` wat de server sinds `base` veranderde en hier niet veranderd is. Geeft de
// aangepaste paden terug (leeg = niets veranderd).
export function mergeLive(local, remote, base) {
  const L = flatten(local), R = flatten(remote), B = flatten(base);
  const flowLocal = FLOW.some((k) => !same(L[k], B[k]));
  const changed = [];
  for (const path of new Set([...Object.keys(L), ...Object.keys(R), ...Object.keys(B)])) {
    if (same(R[path], B[path]) || same(L[path], R[path])) continue;
    if (FLOW.includes(path) ? flowLocal : !same(L[path], B[path])) continue;
    if (path === "round") { local.usedCommands = {}; local.activeBuffs = {}; }
    setPath(local, path, R[path]);
    changed.push(path);
  }
  return changed;
}

// Zelfde potje? Een nieuw potje met hetzelfde leger heeft een ander id.
export const sameGame = (a, b) => !!a && !!b && (a.id || "") === (b.id || "");

// Twee versies van hetzelfde item (leger, gepland potje, toernooi, team-event) die allebei
// veranderd zijn: de lokale versie blijft staan, maar de live-velden van de server komen erin.
export function mergeItemGames(key, local, remote, base) {
  let n = 0;
  const R = new Map(gamesIn(key, remote)), B = new Map(gamesIn(key, base));
  for (const [id, game] of gamesIn(key, local)) {
    if (sameGame(game, R.get(id)) && sameGame(game, B.get(id))) n += mergeLive(game, R.get(id), B.get(id)).length;
  }
  return n;
}
