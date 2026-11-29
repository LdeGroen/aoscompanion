// Een geëxporteerde legerlijst (tekst) inlezen en koppelen aan de database.
// Bedoeld om de lijst van je tegenstander in één keer in te voeren in plaats van
// kaartje voor kaartje aan te klikken.
//
// De parser is bewust tolerant: onze eigen export (setup.js → buildExportText) is
// de maat, maar lijsten uit de officiële app of van een forum zien er net anders
// uit (hoofdletters, andere bullets, regels die wij niet kennen). Wat we niet
// begrijpen slaan we over en melden we — er wordt niets geraden.

// Opgeheven facties → hun opvolger, zodat een oudere lijst nog herkend wordt.
const FACTION_ALIASES = { Fyreslayers: "Khazalite Holds" };

const SECTIONS = [
  [/^general'?s\s+regiment\b/i, "General's Regiment"],
  [/^regiments?\s+of\s+renown\b/i, "Regiment of Renown"],
  [/^regiment\s*\d*\b/i, "Regiment"],
  [/^auxiliary\s+units?\b/i, "Auxiliary Units"],
  [/^faction\s+terrain\b/i, "Faction Terrain"],
  // Niet "Manifestation Lore - …": dat is een lore-regel, geen sectiekop.
  [/^manifestations?\b(?!\s+lore\b)/i, "Manifestations"],
  [/^terrain\b/i, "Faction Terrain"],
];

// Regels die over de lijst als geheel gaan en dus geen unit zijn.
const META = [
  /^drops\s*[:\-]/i,
  /^army\s+(faction|subfaction|type)\s*[:\-]/i,
  /^(total\s+)?points\s*[:\-]/i,
  /^battle\s+tactic/i,
  /^general'?s\s+handbook\b/i,
  /^grand\s+alliance\s+\w+$/i, // los; met "|" erachter staat ook de faction erin (zie hieronder)
  /^(spell|prayer|manifestation)\s+lore\s*[:\-]/i,
  /^lore\s+of\b/i,
  /^created\s+with\b/i,
  /^gemaakt\s+met\b/i,
  /^\d+\s*\/\s*\d+\s*(pts|points)?$/i,
];

const isBullet = (line) => /^[•\-\*•‣▪·]\s*/.test(line);
const stripBullet = (line) => line.replace(/^[•\-\*•‣▪·]\s*/, "").trim();
// Onze export zet de punten achter een enhancement, lore of battle formation: "Hammer Throw (20)".
// De officiële app schrijft "Endrineers Guild Expeditionary Force (20 Points)".
const stripPoints = (s) => String(s || "").replace(/\s*\(\d+(\s*(pts|points?))?\)\s*$/i, "").trim();

// De officiële app schrijft SoA-units als "Scourge of Aqshy: Null-Khemist"; in onze database
// heten ze "Null-Khemist (Scourge of Aqshy)" (zie CLAUDE.md, SoA).
export function canonUnitName(name) {
  const s = String(name || "").trim();
  const m = /^scourge\s+of\s+(\w+)\s*[:\-–]\s*(.+)$/i.exec(s);
  if (!m) return s;
  const realm = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
  return `${m[2].trim()} (Scourge of ${realm})`;
}

// "Blazing Onslaught and Siege of Ashes" is twee kaarten, maar "Intercept and Recover" is er één:
// een stuk van één woord hoort bij zijn buur. Komma's scheiden altijd.
function splitTactics(s) {
  const out = [];
  for (const piece of String(s || "").split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
    const chunks = [];
    let cur = "";
    for (const p of piece.split(/\s+(?:and|&)\s+/i)) {
      const single = !/\s/.test(p);
      if (single) { cur = cur ? `${cur} and ${p}` : p; if (cur.includes(" and ")) { chunks.push(cur); cur = ""; } continue; }
      if (cur) { chunks.push(`${cur} and ${p}`); cur = ""; } else chunks.push(p);
    }
    if (cur) { if (chunks.length) chunks[chunks.length - 1] += ` and ${cur}`; else chunks.push(cur); }
    out.push(...chunks);
  }
  return out;
}

// Namen vergelijken: hoofdletters, aanhalingstekens en dubbele spaties negeren.
export function normName(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[‘’`']/g, "'")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
// Korte vorm: alles vóór de komma ("Dexcessa, the Talon of Slaanesh" → "dexcessa")
const shortName = (s) => normName(String(s || "").split(",")[0]);

export function parseListText(text, { factions = {} } = {}) {
  const out = {
    armyName: "", points: 0, faction: "", subfaction: "", drops: 0,
    lores: { spell: "", prayer: "", manifestation: "" },
    battleTactics: [],
    ror: [],        // {name, points}: de kop van een Regiment of Renown; de leden staan in units
    units: [],      // {name, points, bullets[], general, reinforced, group}
    ignored: [],    // regels die we niet thuis konden brengen
  };
  const lines = String(text || "").split(/\r?\n/);
  const factionNames = Object.keys(factions);
  const matchFaction = (txt) => {
    const alias = Object.keys(FACTION_ALIASES).find((a) => normName(a) === normName(txt));
    const faction = factionNames.find((f) => normName(f) === normName(alias ? FACTION_ALIASES[alias] : txt));
    if (faction) return { faction };
    const owner = factionNames.find((f) => (factions[f] || []).some((sf) => normName(sf) === normName(txt)));
    return owner ? { owner, subfaction: factions[owner].find((sf) => normName(sf) === normName(txt)) } : {};
  };
  const rorMember = (name, head) =>
    out.units.push({ name: canonUnitName(name), points: 0, bullets: [], general: false, reinforced: false, group, ror: head });
  let group = "";
  let current = null;
  let seenSection = false;
  let regNo = 0;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    // Bullet → hoort bij de vorige unit
    if (isBullet(line)) {
      const b = stripPoints(stripBullet(line));
      if (!current) { out.ignored.push(line); continue; }
      // Onze eigen export zet de leden van een RoR als bullets onder de RoR-kop.
      if (current.rorHead) { if (/[a-z0-9]/i.test(b)) rorMember(b, current.rorHead); continue; }
      if (/^general$/i.test(b)) { current.general = true; continue; }
      if (/^reinforced$/i.test(b)) { current.reinforced = true; continue; }
      if (!/[a-z0-9]/i.test(b)) continue; // lege opsommingsregels als "--" of "----"
      current.bullets.push(b);
      continue;
    }

    // Kopjes van secties
    // Elk regiment krijgt een eigen groep ("Regiment 1", "Regiment 2", …): met één vaste naam
    // "Regiment" vielen alle regiments na het General's Regiment samen in één groep.
    const sec = SECTIONS.find(([re]) => re.test(line));
    if (sec) { group = sec[1] === "Regiment" ? `Regiment ${++regNo}` : sec[1]; seenSection = true; current = null; continue; }

    // Eerste regel: "Naam 1970/2000 pts"
    const head = /^(.*?)\s+(\d+)\s*\/\s*(\d+)\s*(pts|points)?$/i.exec(line);
    if (head && !out.armyName) {
      out.armyName = head[1].trim();
      out.points = Number(head[2]);
      continue;
    }

    // Meta-regels
    const lore = /^(spell|prayer|manifestation)\s+lore\s*[:\-]\s*(.+)$/i.exec(line);
    if (lore) { out.lores[lore[1].toLowerCase()] = stripPoints(lore[2]); continue; }
    const drops = /^drops\s*[:\-]\s*(\d+)/i.exec(line);
    if (drops) { out.drops = Number(drops[1]); continue; }
    const bt = /^battle\s+tactics?(?:\s+cards?)?\s*[:\-]\s*(.+)$/i.exec(line);
    if (bt) { out.battleTactics = splitTactics(bt[1]); continue; }
    if (META.some((re) => re.test(line))) continue;

    // Faction / subfaction (alleen vóór de eerste sectie, daar staan ze)
    if (!seenSection) {
      // Officiële app: "Grand Alliance Order | Kharadron Overlords | Endrineers Guild … (20 Points)".
      if (line.includes("|")) {
        let hit = false;
        for (const part of line.split("|").map((x) => stripPoints(x)).filter(Boolean)) {
          const r = matchFaction(part);
          if (r.faction) { out.faction = out.faction || r.faction; hit = true; }
          if (r.subfaction) { out.subfaction = r.subfaction; out.faction = out.faction || r.owner; hit = true; }
          if (/^grand\s+alliance\b/i.test(part)) hit = true;
        }
        if (hit) continue;
      }
      const kaal = stripPoints(line);
      const alias = Object.keys(FACTION_ALIASES).find((a) => normName(a) === normName(kaal));
      const fac = factionNames.find((f) => normName(f) === normName(alias ? FACTION_ALIASES[alias] : kaal));
      if (fac) { out.faction = fac; continue; }
      const subOwner = factionNames.find((f) => (factions[f] || []).some((sf) => normName(sf) === normName(kaal)));
      if (subOwner) {
        out.subfaction = (factions[subOwner] || []).find((sf) => normName(sf) === normName(kaal));
        if (!out.faction) out.faction = subOwner;
        continue;
      }
      if (!out.armyName) { out.armyName = line; continue; } // de eerste losse regel is de legernaam
    }

    // Unit: "Naam (150)" of, binnen een sectie, een kale naam
    const unit = /^(.*?)\s*\((\d+)\)\s*$/.exec(line);
    // Regiment of Renown: de regel mét punten is het regiment zelf, de kale regels (of bullets)
    // eronder zijn de leden. Anders stond Gotrek er twee keer in.
    if (group === "Regiment of Renown" && unit) {
      const head = { name: unit[1].trim(), points: Number(unit[2]) };
      out.ror.push(head);
      current = { rorHead: head };
      continue;
    }
    if (group === "Regiment of Renown" && current?.rorHead && /[a-z]/i.test(line)) { rorMember(line, current.rorHead); continue; }
    if (unit) {
      current = { name: canonUnitName(unit[1]), points: Number(unit[2]), bullets: [], general: false, reinforced: false, group };
      out.units.push(current);
      continue;
    }
    if (seenSection && /[a-z]/i.test(line)) {
      current = { name: canonUnitName(line.replace(/\s*\(.*\)$/, "")), points: 0, bullets: [], general: false, reinforced: false, group };
      out.units.push(current);
      continue;
    }
    out.ignored.push(line);
  }
  return out;
}

// Gevonden units en enhancements koppelen aan de database van die faction.
// Geeft per unit terug wat er gevonden is, zodat de gebruiker het kan nakijken
// vóór er iets wordt toegevoegd.
export function resolveList(parsed, { models = [], enhancements = [] } = {}) {
  const byName = new Map();
  for (const m of models) {
    byName.set(normName(m.name), m);
    if (!byName.has(shortName(m.name))) byName.set(shortName(m.name), m);
  }
  const findModel = (name) => {
    const n = canonUnitName(name); // ook oude lijsten met "Scourge of Aqshy: …" vinden
    return byName.get(normName(n)) || byName.get(shortName(n)) || null;
  };

  const enhByName = new Map();
  for (const e of enhancements) enhByName.set(normName(e.name), e);
  const findEnh = (name) => enhByName.get(normName(name)) || null;

  const matched = [];   // {entry, model, enhancements[], unknownBullets[]}
  const unknown = [];   // units die niet in de database staan
  for (const u of parsed.units) {
    // Een Regiment of Renown-kopregel is zelf geen kaartje; die units staan eronder.
    const model = findModel(u.name);
    if (!model) { unknown.push(u); continue; }
    const enhs = [], rest = [];
    for (const b of u.bullets) {
      const e = findEnh(b);
      if (e) enhs.push(e); else rest.push(b);
    }
    matched.push({ entry: u, model, enhancements: enhs, unknownBullets: rest });
  }
  return { matched, unknown };
}
