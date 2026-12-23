import { isCoreActionKeyword, phaseLabel } from "./factions.js";

// Abilities leesbaar maken aan tafel. De teksten uit de database hebben een vaste
// vorm die we uit elkaar trekken en met kleur terugtonen:
//
//   [Once Per Turn (Army), Any Combat Phase]     ← wanneer mag dit
//   Declare: Pick an enemy unit …                ← wat kondig je aan
//   Effect: Roll a D3 …                          ← wat gebeurt er
//
// Wat we niet herkennen laten we ongemoeid staan: liever een gewone alinea dan
// een verkeerd opgeknipte regel.

// Timing die ook zónder blokhaken vooraan kan staan.
const TIMING_RE = new RegExp(
  "^(" +
  "passive|" +
  "once per (?:turn|battle)[^,\\n]*|" +
  "reaction:[^\\n]+|" +
  "(?:your|any|enemy) [a-z' ]*phase|" +
  "(?:start|end) of (?:any|your|the enemy|each)? ?(?:turn|battle ?round|round|phase)|" +
  "deployment phase|before the battle|during deployment|any turn|each turn" +
  ")\\s*[.:]?\\s*$", "i");

const BLOCK_RE = /(?:^|\n)[ \t]*(Declare|Effect|Used By|Cost|Keywords?)[ \t]*:[ \t]*/gi;

// Kleurconventie per soort timing: dezelfde fase krijgt overal dezelfde kleur,
// zodat je aan tafel op kleur kunt zoeken in plaats van op tekst.
export function timingClass(part) {
  const t = String(part || "").toLowerCase();
  if (/passive/.test(t)) return "t-passive";
  if (/reaction/.test(t)) return "t-reaction";
  if (/once per/.test(t)) return "t-limit";
  if (/hero phase/.test(t)) return "t-hero";
  if (/movement phase/.test(t)) return "t-move";
  if (/shooting phase/.test(t)) return "t-shoot";
  if (/charge phase/.test(t)) return "t-charge";
  if (/combat phase/.test(t)) return "t-combat";
  if (/deployment|before the battle/.test(t)) return "t-deploy";
  if (/start of|end of|turn|round/.test(t)) return "t-round";
  return "t-other";
}

// Haalt de timing en de Declare/Effect-blokken uit een beschrijving.
export function parseAbility(description) {
  let text = String(description || "").replace(/\r/g, "").trim();
  const timing = [];

  const bracket = /^\[([^\]]+)\]\s*/.exec(text);
  if (bracket) {
    for (const part of bracket[1].split(/,\s*(?![^()]*\))/)) {
      const p = part.trim();
      if (p) timing.push(p);
    }
    text = text.slice(bracket[0].length).trim();
  } else {
    // Zonder blokhaken: alleen de eerste regel, en alleen als hij er echt als
    // een timing uitziet (anders halen we zomaar een zin weg).
    const firstLine = text.split("\n")[0].trim();
    if (firstLine && firstLine.length <= 80 && TIMING_RE.test(firstLine)) {
      timing.push(firstLine.replace(/[.:]\s*$/, ""));
      text = text.slice(text.indexOf("\n") + 1 || text.length).trim();
    }
  }

  // Blokken (Declare/Effect/…). Alles vóór het eerste label blijft losse tekst.
  const blocks = [];
  let intro = text;
  const matches = [...text.matchAll(BLOCK_RE)];
  if (matches.length) {
    intro = text.slice(0, matches[0].index).trim();
    matches.forEach((m, i) => {
      const start = m.index + m[0].length;
      const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
      blocks.push({ label: m[1], text: text.slice(start, end).trim() });
    });
  }
  return { timing, intro, blocks };
}

// Getallen die je aan tafel zoekt — afstanden, dobbelstenen en rolresultaten —
// een eigen accent geven. Werkt op al-ge-escapete tekst.
function markNumbers(escaped) {
  return escaped
    .replace(/(\d+(?:\.\d+)?&quot;)/g, '<span class="ab-num">$1</span>')
    .replace(/\b(\d*D\d+(?:\s*[+-]\s*\d+)?)\b/g, '<span class="ab-num">$1</span>')
    .replace(/\b([2-6]\+)/g, '<span class="ab-num">$1</span>');
}

// Staat er geen timing in de tekst, dan vertellen de phase-velden van de ability
// hetzelfde — in dezelfde kleuren, zodat "wanneer" altijd bovenaan staat.
export function phaseChipsHtml(phases, esc) {
  const list = (phases || []).filter(Boolean);
  if (!list.length) return "";
  const cls = (key) => {
    const k = String(key).toLowerCase();
    if (k.includes("hero")) return "t-hero";
    if (k.includes("movement")) return "t-move";
    if (k.includes("shooting")) return "t-shoot";
    if (k.includes("charge")) return "t-charge";
    if (k.includes("combat")) return "t-combat";
    if (k.includes("deployment")) return "t-deploy";
    return "t-round";
  };
  return `<div class="ab-timing">${list
    .map((p) => `<span class="tchip ${cls(p)}">${esc(phaseLabel(p))}</span>`)
    .join("")}</div>`;
}

export function timingHtml(timing, esc) {
  if (!timing.length) return "";
  return `<div class="ab-timing">${timing
    .map((t) => `<span class="tchip ${timingClass(t)}">${esc(t)}</span>`)
    .join("")}</div>`;
}

// Regels die als opsomming bedoeld zijn ("1 Glyph of Shyish: …", "• …", "- …").
// Die zetten we als lijst met de nummer/bullet in de marge, zodat een lange
// effect-tekst leest als een tabel in plaats van als een muur.
const LIST_RE = /^\s*(?:([0-9]{1,2})\s*[.):]?|[•\-*‣])\s+(.+)$/;

// Tekst met alinea's en opsommingen. Werkt op de ruwe (nog niet ge-escapete) tekst
// en escapet zelf, zodat de opmaak nooit uit de data kan komen.
// **vet** (zo markeert Sigdex begrippen in de core rules). Werkt op al ge-escapete tekst.
// ^^Fight^^ = keyword (Sigdex), in kleinkapitaal zoals op de kaartjes.
const strong = (escaped) => escaped
  .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*\*/g, "")
  .replace(/\^\^(.+?)\^\^/g, '<span class="kw-inline">$1</span>').replace(/\^\^/g, "");
export function richText(text, esc) {
  // Sigdex zet opsommingen vaak midden in de lopende tekst ("…otherwise. • Pick an
  // enemy unit… • If the target…"). Elk • begint een eigen regel, zodat het
  // hieronder als ingesprongen lijst wordt opgemaakt in plaats van als één alinea.
  const lines = String(text || "").replace(/[ \t]*•[ \t]*/g, "\n• ").split("\n");
  const out = [];
  let list = null;

  const flush = () => { if (list) { out.push(`<ul class="ab-list">${list.join("")}</ul>`); list = null; } };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const m = LIST_RE.exec(line);
    if (m) {
      // "1 Glyph of Ghur: Add 1 to…" → het deel vóór de dubbele punt is de kop
      const rest = m[2];
      const split = /^([^:]{1,44}):\s*(.+)$/.exec(rest);
      const marker = m[1] ? `<span class="ab-li-n">${esc(m[1])}</span>` : `<span class="ab-li-n">•</span>`;
      const body = split
        ? `<strong>${esc(split[1].replace(/\*\*/g, ""))}</strong> ${strong(markNumbers(esc(split[2].replace(/^\*\*\s*/, ""))))}`
        : strong(markNumbers(esc(rest)));
      list = list || [];
      list.push(`<li>${marker}<span>${body}</span></li>`);
      continue;
    }
    flush();
    out.push(`<p>${strong(markNumbers(esc(line)))}</p>`);
  }
  flush();
  return out.join("");
}

// Lange teksten inklappen met een lees-meer. Bewust zonder JavaScript (checkbox +
// label), zodat elke plek die deze HTML als string invoegt het gratis meekrijgt.
let clampId = 0;
const LONG = 280; // tekens waarboven we inklappen
function maybeClamp(html, plain, esc, clamp = true) {
  if (!clamp || String(plain || "").length <= LONG) return `<div class="ab-text">${html}</div>`;
  const id = `abmore${++clampId}`;
  return `<div class="ab-long">
    <input type="checkbox" class="ab-more" id="${id}" />
    <div class="ab-text ab-clamp">${html}</div>
    <label class="ab-more-btn" for="${id}"></label>
  </div>`;
}

// Chips voor de abilities van een unit (en zijn enhancements) die command points kosten:
// "Locus of Slaanesh 1 CP". Voor in lijsten (roster, unit-kiezer), zodat je het ziet
// zodra je een unit of enhancement toevoegt, zonder de warscroll te openen.
export function cpAbilitiesHtml(m, esc) {
  const list = [...(m?.abilities || []), ...(m?.enhancements || [])]
    .filter((a) => (parseInt(a.cpCost) || 0) > 0);
  if (!list.length) return "";
  return `<span class="cp-list">${list.map((a) =>
    `<span class="tchip t-cp" title="${esc(a.name)} kost ${parseInt(a.cpCost)} command point${parseInt(a.cpCost) === 1 ? "" : "s"}">${esc(a.name)} · ${parseInt(a.cpCost)} CP</span>`).join("")}</span>`;
}

// De hele body van een ability: timing, blokken, keywords. De kop (naam, knoppen)
// blijft van de aanroeper, want die verschilt per scherm.
export function abilityBodyHtml(ab, esc, { keywords = true, phases = true, clamp = true } = {}) {
  const { timing, intro, blocks } = parseAbility(ab?.description);
  const parts = [];
  // Kost de ability command points, dan staat dat vooraan tussen de timing — dat wil je
  // weten vóór je hem plant, niet pas onderaan tussen de keywords.
  const cp = parseInt(ab?.cpCost) || 0;
  const cpChip = cp ? `<span class="tchip t-cp" title="Kost ${cp} command point${cp === 1 ? "" : "s"}">${cp} CP</span>` : "";
  let timingRow = timing.length ? timingHtml(timing, esc) : (phases ? phaseChipsHtml(ab?.phases, esc) : "");
  if (cpChip) timingRow = timingRow ? timingRow.replace('<div class="ab-timing">', `<div class="ab-timing">${cpChip}`) : `<div class="ab-timing">${cpChip}</div>`;
  parts.push(timingRow);
  if (intro) parts.push(maybeClamp(richText(intro, esc), intro, esc, clamp));
  for (const b of blocks) {
    const kind = b.label.toLowerCase().replace(/\s+/g, "-");
    parts.push(`<div class="ab-block ${kind}">
      <span class="ab-label">${esc(b.label)}</span>
      ${maybeClamp(richText(b.text, esc), b.text, esc, clamp)}
    </div>`);
  }
  if (keywords) {
    const chips = (ab?.keywords || []).map(
      (k) => `<span class="chip kw${isCoreActionKeyword(k) ? " core" : ""}">${esc(k)}</span>`
    );
    if (chips.length) parts.push(`<div class="chips ability-tags">${chips.join("")}</div>`);
  }
  return parts.filter(Boolean).join("");
}
