import { phaseLabel, enhancementCategoryLabel, PHASES } from "./factions.js";
import { effectiveModel, modLabel } from "./enhancements.js";
import { icon } from "./icons.js";
import { openModal, buildModelPopupContent, weaponTable } from "./modelview.js";
import { filterWeapons } from "./weaponoptions.js";
import { loadGamedata } from "./battleplans.js";
import { buildBattleplanDetail } from "./battleplanview.js";
import { openDamageCalculator } from "./damage.js";
import * as sharedb from "./sharedb.js";
import { abilityBodyHtml } from "./abilityview.js";
import { openArmyNotes } from "./armynotes.js";
import { openRulesSearch } from "./rulesbrowser.js";
import { listBlock } from "./gamelist.js";
import { normName, canonUnitName } from "./listimport.js";

// De naslag-menu's uit de topbar (battle tactics, spells, rules, enhancements, units,
// regiments, tegenstander, battleplan, schade) — gedeeld door de speelmodus en de set-up,
// zodat je in beide precies hetzelfde ziet.
//
// `game` mag null zijn (set-up zonder lopend potje): dan tellen alle units mee, komen
// je battle tactics uit de lijst en de seasonal rules uit het General's Handbook, en
// zijn de menu's die bij een potje horen (tegenstander, battleplan) niet beschikbaar.

// Rekenblad voor de schadecalculator buiten een potje: per leger, alleen deze sessie.
const scratch = new Map();

export function createArmyMenus({ army, game = null, el, esc, saveData = () => {}, onChange = () => {}, findUniversalManifest = null }) {
  const eff = (m) => effectiveModel(army, m);
  const wizLevel = (m) => parseInt(eff(m).model.wizardLevel) || 0;
  const prsLevel = (m) => parseInt(eff(m).model.priestLevel) || 0;
  const isActive = (m) => !game
    || ((m.type !== "Manifestation" || !!game.summoned?.[m.id]) && !game.disabled?.[m.id]);
  const activeModels = () => army.models.filter(isActive);

  // Zonder lopend potje laden we de universal manifestations zelf (voor klikbare lore-namen).
  let universal = null;
  const findManifest = (name) => findUniversalManifest
    ? findUniversalManifest(name)
    : (universal || []).find((m) => m.name.toLowerCase() === String(name || "").toLowerCase());
  const ensureUniversal = async () => {
    if (findUniversalManifest || universal || !army.manifestationLore?.universal) return;
    try { universal = (await sharedb.loadUniversalDb()).db.models.filter((m) => m.type === "Manifestation"); } catch { universal = []; }
  };

  function showModelPopup(m) {
    const extraTag = isActive(m) ? "" : (m.type === "Manifestation" ? "Niet gesummend" : "Uit de battle");
    openModal(buildModelPopupContent(m, { el, esc, army, extraTag }), el);
  }
  // Maakt een rij/kaart klikbaar om de model-popup te openen
  // (klikken op een knop erin blijft gewoon de knop bedienen).
  function makeClickable(node, m) {
    node.classList.add("clickable");
    node.addEventListener("click", (e) => {
      if (e.target.closest("button, input, label, .checkline")) return;
      showModelPopup(m);
    });
    return node;
  }

  // Detail-popup van één enhancement (naam, categorie, stat-mods, tekst).
  function enhDetail(enh) {
    const mods = (enh.statMods || []).map(modLabel).join(", ");
    return el(`<div>
      <h2>${icon("star")} ${esc(enh.name)}</h2>
      <p class="subtitle">${esc(enhancementCategoryLabel(enh.category))}</p>
      ${mods ? `<div class="subtitle">Stats: ${esc(mods)}</div>` : ""}
      <div style="margin-top:8px">${abilityBodyHtml(enh, esc)}</div>
    </div>`);
  }

  // Popup met de opvolgende stappen van een battle tactic.
  function showTacticSteps(t) {
    if (!t) return;
    const steps = t.steps || [];
    const wrap = el(`<div><h2>${esc(t.name)}</h2><div data-body></div></div>`);
    const body = wrap.querySelector("[data-body]");
    // Deployment-ability (bijv. Hideout / Fugitive): geen eigen stap, maar wel belangrijk om in te zien.
    for (const ab of t.abilities || []) {
      body.appendChild(el(`<div class="ability faction"><span class="aname">${esc(ab.name)}</span>${(ab.phases || []).includes("deployment") ? ' <span class="chip tag">Deployment</span>' : ""}${abilityBodyHtml(ab, esc)}</div>`));
    }
    if (!steps.length) body.appendChild(el(`<p class="empty">Geen stappen ingevoerd voor deze battle tactic (te bewerken in de database).</p>`));
    steps.forEach((s, i) => {
      const hasLabel = s.name && !/^stap\s*\d*$/i.test(s.name.trim());
      const heading = hasLabel ? esc(s.name) : `Stap ${i + 1}`;
      body.appendChild(el(`<div class="card inner"><div class="card-header"><h3>${heading}</h3></div>${s.description ? abilityBodyHtml({ description: s.description }, esc, { keywords: false, phases: false }) : ""}</div>`));
    });
    openModal(wrap, el);
  }

  // Jouw battle tactics (boven) en, in een potje, die van de tegenstander.
  async function showTacticsMenu() {
    let own = game?.tactics;
    if (!game) {
      let all = [];
      try { all = (await loadGamedata()).db.tactics || []; } catch { /* offline: alleen namen */ }
      own = (army.battleTactics || []).map((n) => all.find((t) => t.name === n) || { name: n });
    }
    const wrap = el(`<div><h2>${icon("flag")} Battle tactics</h2><div data-body></div></div>`);
    const body = wrap.querySelector("[data-body]");
    const section = (title, list, hint) => {
      body.appendChild(el(`<h3 style="margin-top:10px">${esc(title)}</h3>`));
      if (!list || !list.length) { body.appendChild(el(`<p class="empty">${hint}</p>`)); return; }
      for (const t of list) {
        const row = el(`<div class="card inner clickable" style="margin:4px 0"><div class="card-header"><strong>${esc(t.name)}</strong><span class="subtitle">stappen ›</span></div></div>`);
        row.addEventListener("click", () => showTacticSteps(t));
        body.appendChild(row);
      }
    };
    section("Jouw battle tactics", own, game ? "Geen battle tactics." : "Nog geen battle tactic cards gekozen — dat doe je in de set-up.");
    if (game) section(`Battle tactics van ${game.opponent?.name || "de tegenstander"}`, game.enemyTactics, "Geen battle tactics.");
    openModal(wrap, el);
  }

  function loreCard(title, lore, valuePrefix, linkManifests = false) {
    const card = el(`<div class="card inner"><h3>${title}: ${esc(lore.name)}</h3><div data-entries></div></div>`);
    const entries = card.querySelector("[data-entries]");
    for (const entry of lore.entries || []) {
      if (!entry.name && !entry.description) continue;
      const manif = linkManifests ? findManifest(entry.name) : null;
      const row = el(`<div class="lore-entry">
        <div class="lore-head">
          <strong class="${manif ? "lore-link" : ""}">${esc(entry.name)}</strong>
          ${entry.value ? `<span class="lval">${valuePrefix} ${esc(entry.value)}</span>` : ""}
        </div>
        ${abilityBodyHtml({ description: entry.description, keywords: entry.keywords }, esc, { phases: false })}
      </div>`);
      if (manif) row.querySelector("strong").addEventListener("click", () => openModal(buildModelPopupContent(manif, { el, esc }), el));
      entries.appendChild(row);
    }
    return card;
  }

  // Spell-/prayer-/manifestation lore + de spells van je models. Ook gebruikt in de hero phase.
  function renderLoresDisplay(target) {
    const hasWizard = army.models.some((m) => wizLevel(m) > 0);
    const hasPriest = army.models.some((m) => prsLevel(m) > 0);
    if (hasWizard && army.spellLore) target.appendChild(loreCard("Spell lore", army.spellLore, "Cast"));
    const spellModels = activeModels().filter((m) => (m.abilities || []).some((a) => a.isSpell));
    if (spellModels.length) {
      const card = el(`<div class="card inner"><h3>Spells van je models</h3><div data-entries></div></div>`);
      const entries = card.querySelector("[data-entries]");
      for (const m of spellModels) {
        for (const ab of m.abilities.filter((a) => a.isSpell)) {
          const row = el(`<div class="lore-entry">
            <div class="owner">${esc(m.name)}</div>
            <div class="lore-head"><strong>${esc(ab.name)}</strong> <span class="lval">Cast ${esc(ab.castingValue || "?")}</span></div>
            ${abilityBodyHtml(ab, esc, { phases: false })}
          </div>`);
          makeClickable(row, m);
          entries.appendChild(row);
        }
      }
      target.appendChild(card);
    }
    // Geen wizard-eis: een gekozen manifestation lore kan ook via een enhancement als Spell in a
    // Bottle komen (de set-up bewaakt wanneer je er een mag kiezen).
    if (army.manifestationLore) target.appendChild(loreCard("Manifestation lore", army.manifestationLore, "Cast", army.manifestationLore.universal));
    if (hasPriest && army.prayerLore) target.appendChild(loreCard("Prayer lore", army.prayerLore, "Chant"));
  }

  async function showSpellsMenu() {
    await ensureUniversal();
    const wrap = el(`<div><h2>${icon("zap")} Spells & lores</h2><div data-body></div></div>`);
    const body = wrap.querySelector("[data-body]");
    renderLoresDisplay(body);
    if (!body.children.length) {
      body.appendChild(el(`<p class="empty">Geen spell-, prayer- of manifestation lore in dit leger (of geen wizards/priests). Kies een lore in de set-up.</p>`));
    }
    openModal(wrap, el);
  }

  // Faction-, subfaction- en seasonal rules.
  async function showRulesMenu() {
    let seasonal = game?.seasonalRules;
    if (!game) { try { seasonal = (await loadGamedata()).db.seasonalRules || []; } catch { seasonal = []; } }
    const wrap = el(`<div><h2>${icon("book")} Rules</h2><div data-body></div></div>`);
    const body = wrap.querySelector("[data-body]");
    const addRules = (title, rules) => {
      if (!rules?.length) return;
      body.appendChild(el(`<h3>${esc(title)}</h3>`));
      for (const r of rules) {
        const phases = (r.phases || []).map((p) => esc(phaseLabel(p))).filter(Boolean).join(" · ");
        body.appendChild(el(`<div class="ability faction">
          <span class="aname">${esc(r.name)}</span>
          ${r.oncePerBattle ? '<span class="chip tag">Once per battle</span>' : ""}
          ${phases ? `<div class="subtitle">${phases}</div>` : ""}
          ${abilityBodyHtml(r, esc)}
        </div>`));
      }
    };
    addRules("Faction rules", army.factionRules);
    addRules(`Subfaction rules${army.subfaction ? " — " + army.subfaction : ""}`, army.subfactionRules);
    addRules("Seasonal rules", seasonal);
    if (!body.children.length) {
      body.appendChild(el(`<p class="empty">Geen faction- of subfaction rules in dit leger. Kies een faction/subfaction in de set-up.</p>`));
    }
    openModal(wrap, el);
  }

  // Alle enhancements op je models, gegroepeerd per model.
  function showEnhancementsMenu() {
    const wrap = el(`<div><h2>${icon("star")} Enhancements</h2><div data-body></div></div>`);
    const body = wrap.querySelector("[data-body]");
    for (const m of activeModels()) {
      const enhs = eff(m).enhancements;
      if (!enhs.length) continue;
      const card = el(`<div class="card inner"><div class="card-header clickable"><strong>${esc(m.name)}</strong></div><div data-entries></div></div>`);
      makeClickable(card.querySelector(".card-header"), m);
      const entries = card.querySelector("[data-entries]");
      for (const enh of enhs) {
        const mods = (enh.statMods || []).map(modLabel).join(", ");
        entries.appendChild(el(`<div class="ability enhancement">
          <span class="aname">${esc(enh.name)}</span> <span class="asrc">— ${esc(enhancementCategoryLabel(enh.category))}</span>
          ${mods ? `<div class="subtitle">Stats: ${esc(mods)}</div>` : ""}
          ${abilityBodyHtml(enh, esc)}
        </div>`));
      }
      body.appendChild(card);
    }
    if (!body.children.length) {
      body.appendChild(el(`<p class="empty">Geen enhancements op je models. Ken ze toe in de set-up.</p>`));
    }
    openModal(wrap, el);
  }

  // Alle abilities van het leger die aan `match` voldoen, gegroepeerd naar herkomst:
  // battle traits/AoR, formation, warscrolls (één keer per warscroll), enhancements, lores en
  // (met `game: true`) seasonal rules, battleplan- en battle tactic-abilities.
  // Geeft [{title, items: [{ab, owners: [model], from?}]}].
  function collectAll(match, models, { game: withGame = false, lores: withLores = true } = {}) {
    // Oude/rommelige data: een rules-veld kan een object zijn i.p.v. een lijst (zie asList in setup.js).
    const L = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : []);
    const groups = [];
    const add = (title, list) => { if (list.length) groups.push({ title, items: list }); };
    add(army.aor ? `Army of Renown — ${army.aor}` : "Battle traits", L(army.factionRules).filter(match).map((ab) => ({ ab, owners: [] })));
    add(`Battle formation${army.subfaction ? " — " + army.subfaction : ""}`, L(army.subfactionRules).filter(match).map((ab) => ({ ab, owners: [] })));
    if (withGame) {
      add("Seasonal rules", L(seasonalCache).filter(match).map((ab) => ({ ab, owners: [] })));
      if (game?.battleplan) add(`Battleplan — ${game.battleplan.name}`, L(game.battleplan.abilities).filter(match).map((ab) => ({ ab, owners: [] })));
      const tact = [];
      for (const t of L(game?.tactics)) for (const ab of L(t.abilities)) if (match(ab)) tact.push({ ab, owners: [], from: `Battle tactic: ${t.name}` });
      for (const t of L(game?.enemyTactics)) for (const ab of L(t.abilities)) if (match(ab)) tact.push({ ab, owners: [], from: `Battle tactic (tegenstander): ${t.name}` });
      add("Battle tactics", tact);
    }
    // Warscrolls: dezelfde ability van meerdere units van één warscroll maar één keer tonen.
    const byKey = new Map();
    for (const m of models) {
      for (const ab of L(eff(m).model.abilities)) {
        if (!match(ab)) continue;
        const key = `${m.name}|${ab.name}`;
        if (byKey.has(key)) byKey.get(key).owners.push(m);
        else byKey.set(key, { ab, owners: [m] });
      }
    }
    add("Warscrolls", [...byKey.values()]);
    const enh = [];
    for (const m of models) for (const e of L(eff(m).enhancements)) if (match(e)) enh.push({ ab: e, owners: [m] });
    add("Enhancements", enh);
    const lores = [];
    const hasWizard = army.models.some((m) => wizLevel(m) > 0), hasPriest = army.models.some((m) => prsLevel(m) > 0);
    for (const k of withLores ? ["spellLore", "prayerLore", "manifestationLore"] : []) {
      if ((k === "spellLore" && !hasWizard) || (k === "prayerLore" && !hasPriest)) continue;
      for (const e of L(army[k]?.entries)) if (match(e)) lores.push({ ab: (e.keywords || []).length ? e : { ...e, keywords: [k === "prayerLore" ? "Prayer" : "Spell"] }, owners: [], from: army[k].name });
    }
    add("Lores", lores);
    return groups;
  }
  const hasKw = (ab, kw) => (ab?.keywords || []).some((k) => String(k).toLowerCase() === kw.toLowerCase());
  const collectKeyword = (kw, models) => collectAll((ab) => hasKw(ab, kw), models);
  // Welke keyword-knoppen er zijn. Alleen zichtbaar als het leger zulke abilities heeft.
  const KEYWORD_MENUS = [{ id: "temptations", keyword: "Temptation", label: "Temptations", icon: "heart" }];
  const keywordMenus = () => KEYWORD_MENUS.filter((k) => collectKeyword(k.keyword, army.models).length);

  // Seasonal rules: in een potje uit de game, anders uit het General's Handbook (async geladen).
  let seasonalCache = game?.seasonalRules || null;
  const ensureSeasonal = async () => {
    if (seasonalCache) return;
    try { seasonalCache = (await loadGamedata()).db.seasonalRules || []; } catch { seasonalCache = []; }
  };

  // Speelvolgorde (deployment → start of battle round → start of turn → hero → … → end of turn).
  const PHASE_ORDER = [
    { key: "deployment", label: "Deployment", short: "Deployment" },
    { key: "startOfRound", label: "Start of Battle Round", short: "Start round" },
    ...PHASES.map((p) => ({ key: p.key, label: p.label, short: p.label.replace(/ Phase$/, "").replace(/^(Start|End) of Turn$/, (_, a) => `${a} turn`) })),
  ];
  // Navigatiebalk met een knop per phase-kop in `body`; plakt bovenaan tijdens het scrollen.
  function fillPhaseNav(nav, body) {
    nav.innerHTML = "";
    for (const h of body.querySelectorAll("h3.phase-head")) {
      const b = el(`<button class="chip">${esc(h.dataset.short || h.textContent)}</button>`);
      b.addEventListener("click", () => {
        h.scrollIntoView({ behavior: "smooth", block: "start" });
        for (const x of nav.children) x.classList.toggle("active", x === b);
      });
      nav.appendChild(b);
    }
    nav.hidden = nav.children.length < 2;
  }
  const phaseType = (key) => String(key).replace(/^(own|enemy)-/, "");
  const isPassive = (ab) => /^\s*\[passive\]/i.test(ab?.description || "");
  // Phases van een ability; zonder phases-veld (lore-spells) afgeleid uit de timing tussen blokhaken.
  function phasesOf(ab) {
    if (ab?.phases?.length) return ab.phases;
    const t = (/^\s*\[([^\]]+)\]/.exec(ab?.description || "") || [])[1] || "";
    const out = [];
    if (/deployment/i.test(t)) out.push("deployment");
    if (/start of (the )?battle round/i.test(t)) out.push("startOfRound");
    const sides = (who) => (/^your$/i.test(who) ? ["own"] : /^enemy$/i.test(who) ? ["enemy"] : ["own", "enemy"]);
    for (const m of t.matchAll(/\b(your|enemy|any)\s+(hero|movement|shooting|charge|combat)\s+phase/gi)) {
      for (const sd of sides(m[1])) out.push(`${sd}-${m[2].toLowerCase()}`);
    }
    for (const m of t.matchAll(/\b(start|end) of (your|any|the enemy|enemy)?\s*turn/gi)) {
      const who = (m[2] || "any").replace(/^the /i, "");
      for (const sd of sides(who)) out.push(`${sd}-${m[1].toLowerCase()}`);
    }
    // Spells en prayers zonder timing: die doe je in je eigen hero phase.
    if (!out.length && (ab?.isSpell || (ab?.keywords || []).some((k) => /^(spell|prayer)$/i.test(k)))) out.push("own-hero");
    return out;
  }

  // Eén ability-kaartje met de herkomst erboven (unitnaam of "Battle trait"); unit → klikbaar.
  function sourcedCard({ ab, owners, from, source }) {
    const names = [...new Set(owners.map((m) => m.name))];
    const extra = owners.length > names.length ? ` (${owners.length}×)` : "";
    const who = names.length ? `${names.join(", ")}${extra}` : (from || source.replace(/^Battle traits$/, "Battle trait").replace(/^Seasonal rules$/, "Seasonal rule"));
    const node = el(`<div class="ability ${owners.length ? "" : "faction"}">
      <div class="owner">${esc(who)}</div>
      <span class="aname">${esc(ab.name)}</span>${from && names.length ? ` <span class="asrc">— ${esc(from)}</span>` : ""}
      ${ab.oncePerBattle ? ' <span class="chip tag">Once per battle</span>' : ""}
      ${ab.value ? ` <span class="chip tag">${(ab.keywords || []).some((k) => /prayer/i.test(k)) ? "Chant" : "Cast"} ${esc(ab.value)}</span>` : ""}
      ${abilityBodyHtml(ab, esc)}
    </div>`);
    if (owners.length) makeClickable(node, owners[0]);
    return node;
  }

  // Items onder phase-koppen in speelvolgorde. side: "all" | "own" | "enemy".
  function drawByPhase(body, items, side = "all") {
    const fits = (p) => side === "all" || !/^(own|enemy)-/.test(p) || p.startsWith(side + "-");
    const known = new Set(PHASE_ORDER.map((p) => p.key));
    for (const ph of PHASE_ORDER) {
      const inPhase = items.filter((it) => phasesOf(it.ab).some((p) => phaseType(p) === ph.key && fits(p)));
      if (!inPhase.length) continue;
      body.appendChild(el(`<h3 class="phase-head" data-short="${esc(ph.short)}">${esc(ph.label)}</h3>`));
      for (const it of inPhase) body.appendChild(sourcedCard(it));
    }
    if (side === "all") {
      const rest = items.filter((it) => !phasesOf(it.ab).some((p) => known.has(phaseType(p))));
      if (rest.length) {
        body.appendChild(el(`<h3 class="phase-head" data-short="Zonder phase">Zonder vaste phase</h3>`));
        for (const it of rest) body.appendChild(sourcedCard(it));
      }
    }
  }

  function showKeywordMenu(k) {
    const groups = collectKeyword(k.keyword, activeModels());
    const wrap = el(`<div><h2>${icon(k.icon)} ${esc(k.label)}</h2>
      <p class="subtitle">Alle abilities met het keyword ${esc(k.keyword)} in dit leger${game ? " (units die nog meedoen)" : ""}, per phase in de volgorde van het spel.</p>
      <div class="phase-nav" data-nav></div>
      <div data-body></div></div>`);
    const body = wrap.querySelector("[data-body]");
    drawByPhase(body, groups.flatMap((g) => g.items.map((it) => ({ ...it, source: g.title }))));
    fillPhaseNav(wrap.querySelector("[data-nav]"), body);
    if (!body.children.length) body.appendChild(el(`<p class="empty">Geen ${esc(k.label.toLowerCase())} (meer) beschikbaar.</p>`));
    openModal(wrap, el);
  }

  // Alle abilities van het leger per phase (Luc 24-12-2026). Abilities met een eigen keyword-knop
  // (Temptations) staan daar en niet hier; passives staan apart onderaan.
  async function showPhasesMenu() {
    await ensureSeasonal();
    const own = new Set(keywordMenus().map((k) => k.keyword.toLowerCase()));
    // Spells en prayers (lores én spells van models) staan onder de Spells-knop.
    const isSpellLike = (ab) => ab?.isSpell || (ab?.keywords || []).some((k) => /^(spell|prayer)$/i.test(k));
    const notOwnButton = (ab) => !isSpellLike(ab) && !(ab?.keywords || []).some((kw) => own.has(String(kw).toLowerCase()));
    const groups = collectAll(notOwnButton, activeModels(), { game: true, lores: false });
    const all = groups.flatMap((g) => g.items.map((it) => ({ ...it, source: g.title })));
    const active = all.filter((it) => !isPassive(it.ab));
    const passives = all.filter((it) => isPassive(it.ab));
    const skipped = ["Spells", ...KEYWORD_MENUS.filter((k) => own.has(k.keyword.toLowerCase())).map((k) => k.label)];
    let side = "all";
    const wrap = el(`<div><h2>${icon("list")} Abilities per phase</h2>
      <p class="subtitle">Alles van je leger${game ? " (units die nog meedoen)" : ""} in de volgorde van het spel.${` ${esc(skipped.join(" en "))} staan onder hun eigen knop.`}</p>
      <div class="chips phase-side">
        <button class="chip active" data-side="all">Alles</button>
        <button class="chip" data-side="own">Mijn beurt</button>
        <button class="chip" data-side="enemy">Beurt tegenstander</button>
      </div>
      <div class="phase-nav" data-nav></div>
      <div data-body></div></div>`);
    const body = wrap.querySelector("[data-body]");
    const draw = () => {
      body.innerHTML = "";
      drawByPhase(body, active, side);
      if (passives.length) {
        body.appendChild(el(`<h3 class="phase-head" data-short="Passive">Passive (altijd actief)</h3>`));
        for (const it of passives) body.appendChild(sourcedCard(it));
      }
      if (!body.children.length) body.appendChild(el(`<p class="empty">Geen abilities gevonden in dit leger.</p>`));
      fillPhaseNav(wrap.querySelector("[data-nav]"), body);
    };
    for (const b of wrap.querySelectorAll("[data-side]")) b.addEventListener("click", () => {
      side = b.dataset.side;
      for (const x of wrap.querySelectorAll("[data-side]")) x.classList.toggle("active", x === b);
      draw();
    });
    draw();
    openModal(wrap, el);
  }

  // Alle models in één lijst — klik voor de popup. In een potje kun je een unit
  // ook uit/aan zetten zodat hij uit de battle verdwijnt of weer meedoet.
  function showUnitsMenu() {
    const wrap = el(`<div>
      <h2>Units</h2>
      <p class="subtitle">${game
        ? "Klik op een unit voor alle informatie. Zet een unit uit (bijv. gesneuveld) om hem uit alle overzichten te halen; aanzetten brengt hem terug."
        : "Klik op een unit voor alle informatie."}</p>
      <div data-list></div>
    </div>`);
    const list = wrap.querySelector("[data-list]");
    const draw = () => {
      list.innerHTML = "";
      if (!army.models.length) list.appendChild(el(`<p class="empty">Geen models in dit leger.</p>`));
      for (const m of army.models) {
        const isManif = m.type === "Manifestation";
        const active = isActive(m);
        const row = el(`<div class="card-header" style="padding:8px 0;border-bottom:1px dashed var(--border);${active ? "" : "opacity:0.55"}">
          <span><strong>${esc(m.name)}</strong>${m.type ? ` <span class="chip tag">${esc(m.type)}</span>` : ""}</span>
          ${game ? `<button class="small ${active ? "" : "danger"}"></button>` : ""}
        </div>`);
        const btn = row.querySelector("button");
        if (btn) {
          btn.innerHTML = isManif
            ? (active ? `${icon("skull")} Destroyed` : `${icon("zap")} Summon`)
            : (active ? `${icon("check")} In battle` : `${icon("undo")} Zet terug`);
          btn.addEventListener("click", () => {
            if (isManif) {
              if (game.summoned[m.id]) delete game.summoned[m.id];
              else { game.summoned[m.id] = true; delete game.disabled[m.id]; }
            } else {
              if (game.disabled[m.id]) delete game.disabled[m.id];
              else game.disabled[m.id] = true;
            }
            saveData();
            draw();
            onChange();
          });
        }
        makeClickable(row, m);
        list.appendChild(row);
      }
    };
    draw();
    openModal(wrap, el);
  }

  // Snel overzicht van welke units in welk regiment zitten.
  function showRegimentsMenu() {
    const wrap = el(`<div><h2>${icon("layers")} Regiments</h2>
      <p class="subtitle">Wie zit in welk regiment. Klik op een unit voor het kaartje.</p>
      <div data-body></div></div>`);
    const body = wrap.querySelector("[data-body]");
    const regs = army.regiments || [];
    const unitRow = (m, leader = false) => {
      const row = el(`<div class="card-header clickable" style="padding:6px 0;border-bottom:1px dashed var(--border)">
        <span>${leader ? icon("star") + " " : ""}<strong>${esc(m.name)}</strong>${m.isGeneral ? ' <span class="chip tag">★ General</span>' : ""}${m.reinforced ? ' <span class="chip tag">Reinforced</span>' : ""}</span>
        <span class="subtitle">${esc(m.type || "")}</span>
      </div>`);
      makeClickable(row, m);
      return row;
    };
    const regCard = (title, models, titleIcon = "") => {
      const card = el(`<div class="card inner"><h3>${titleIcon}${esc(title)}</h3><div data-u></div></div>`);
      const u = card.querySelector("[data-u]");
      if (!models.length) u.appendChild(el(`<p class="empty">Leeg.</p>`));
      for (const [m, isL] of models) u.appendChild(unitRow(m, isL));
      body.appendChild(card);
    };
    const general = army.models.find((m) => m.isGeneral);
    const generalRid = general ? general.regimentId : null;
    const ordered = regs.filter((r) => !r.ror)
      .sort((a, b) => (a.id === generalRid ? -1 : 0) - (b.id === generalRid ? -1 : 0));
    for (const reg of ordered) {
      const inReg = army.models.filter((m) => m.regimentId === reg.id);
      const leader = inReg.find((m) => m.isLeader);
      const rest = inReg.filter((m) => !m.isLeader);
      regCard(leader ? leader.name : "Regiment zonder leider", [
        ...(leader ? [[leader, true]] : []),
        ...rest.map((m) => [m, false]),
      ]);
    }
    for (const reg of regs.filter((r) => r.ror)) {
      const inReg = army.models.filter((m) => m.regimentId === reg.id);
      regCard(reg.ror?.name || "Regiment of Renown", inReg.map((m) => [m, false]), icon("star") + " ");
    }
    const aux = army.models.filter((m) => !m.regimentId && !m.isLeader && m.type !== "Faction terrain" && m.type !== "Manifestation" && !m.fromTerrain);
    if (aux.length) regCard("Auxiliary units", aux.map((m) => [m, false]));
    const terrain = army.models.filter((m) => m.type === "Faction terrain" || m.fromTerrain);
    if (terrain.length) regCard("Faction terrain", terrain.map((m) => [m, false]));
    if (!body.children.length) {
      body.appendChild(el(`<p class="empty">Geen regiments ingedeeld. Deel je leger in bij de set-up.</p>`));
    }
    openModal(wrap, el);
  }

  // Het kaartje, de twist en hoe je scoort in het battleplan van dit potje.
  function showBattleplanMenu() {
    const bp = game?.battleplan;
    const wrap = el(`<div><h2>${icon("map")} Battleplan${bp ? " — " + esc(bp.name) : ""}</h2><div data-body></div></div>`);
    const body = wrap.querySelector("[data-body]");
    if (!bp) body.appendChild(el(`<p class="empty">Geen battleplan gekozen voor dit potje. Dat doe je in de battle set-up (bij een nieuw potje).</p>`));
    else body.appendChild(buildBattleplanDetail(bp, { el, esc }));
    openModal(wrap, el);
  }

  // Naam/faction van de tegenstander, de kaartjes van zijn models en zijn rules.
  function showOpponentMenu() {
    const o = game?.opponent || {};
    const wrap = el(`<div>
      <h2>${esc(o.name || "Tegenstander")}</h2>
      ${o.faction ? `<p class="subtitle">${esc(o.faction)}${o.aor ? " — Army of Renown: " + esc(o.aor) : o.subfaction ? " — " + esc(o.subfaction) : ""}</p>` : ""}
      ${o.faction ? `<button class="small" data-notes>${icon("book")} Notities over ${esc(o.faction)}</button>` : ""}
      <div class="chips" style="margin:10px 0 4px">
        <button class="small" data-view="cards">${icon("list")} Kaartjes</button>
        <button class="small" data-view="list">${icon("layers")} Lijst</button>
      </div>
      <div data-list></div>
    </div>`);
    wrap.querySelector("[data-notes]")?.addEventListener("click", () => openArmyNotes(o.faction, { el, esc, archetype: o.archetype || undefined }));
    const list = wrap.querySelector("[data-list]");
    const models = o.models || [];
    // Twee weergaven (Luc 01-01-2027), keuze onthouden per apparaat: de kaartjes (units met
    // save en enhancements) of de lijst zoals hij geplakt is (regiments, punten, drops), met
    // klikbare warscrolls. De rules staan in beide eronder.
    let view = localStorage.getItem("aoscomp_opp_view") === "list" ? "list" : "cards";
    const drawView = () => {
      list.innerHTML = "";
      for (const b of wrap.querySelectorAll("[data-view]")) b.classList.toggle("primary", b.dataset.view === view);
      if (view === "list") drawListView(); else drawCardsView();
    };
    for (const b of wrap.querySelectorAll("[data-view]")) b.addEventListener("click", () => {
      view = b.dataset.view;
      localStorage.setItem("aoscomp_opp_view", view);
      drawView();
    });
    // Eerst de kaartjes van dit potje (met enhancements), anders het kaartje uit de faction- of
    // universal-database, zodat ook een niet toegevoegde unit of terrein klikbaar is.
    let dbModels = [];
    const findOppModel = (u) => {
      const name = canonUnitName(u.name);
      const pre = (s) => normName(String(s).split(",")[0]);
      for (const pool of [models, dbModels]) {
        const hit = pool.find((m) => normName(m.name) === normName(name)) || pool.find((m) => pre(m.name) === pre(name));
        if (hit) return hit;
      }
      return null;
    };
    if (o.faction && o.list) {
      Promise.allSettled([sharedb.loadFactionDb(o.faction), sharedb.loadUniversalDb()]).then((rs) => {
        dbModels = rs.flatMap((r) => (Array.isArray(r.value?.db?.models) ? r.value.db.models : []));
        if (view === "list" && dbModels.length) drawView();
      });
    }
    const drawListView = () => {
      if (!o.list) {
        list.appendChild(el(`<p class="empty">Geen lijst van je tegenstander. Plak zijn lijst in de battle set-up (Lijst plakken), dan zie je hier de regiments en de punten.</p>`));
        return;
      }
      list.appendChild(listBlock(o.list, { el, esc, findModel: findOppModel, onModel: (m) => openModal(buildModelPopupContent(m, { el, esc }), el) }));
    };
    const drawCardsView = () => {
      if (!models.length) {
        list.appendChild(el(`<p class="empty">Geen models toegevoegd voor je tegenstander. Dat doe je in de battle set-up (bij een nieuw potje).</p>`));
      }
      for (const m of models) {
        const row = el(`<div class="card-header clickable" style="padding:8px 0 6px">
          <span><strong>${esc(m.name)}</strong>${m.type ? ` <span class="chip tag">${esc(m.type)}</span>` : ""}</span>
          <span class="subtitle">Save ${esc(m.save)}${m.ward ? " · Ward " + esc(m.ward) : ""}</span>
        </div>`);
        row.addEventListener("click", () => openModal(buildModelPopupContent(m, { el, esc }), el));
        list.appendChild(row);
        const enhs = m.enhancements || [];
        const enhWrap = el(`<div class="chips" style="padding:0 0 8px;border-bottom:1px dashed var(--border);margin-bottom:2px"></div>`);
        for (const enh of enhs) {
          const chip = el(`<span class="chip tag clickable">${icon("star")} ${esc(enh.name)}</span>`);
          chip.addEventListener("click", () => openModal(enhDetail(enh), el));
          enhWrap.appendChild(chip);
        }
        if (enhs.length) list.appendChild(enhWrap);
        else row.style.borderBottom = "1px dashed var(--border)";
      }
    };
    drawView();
    const ruleCards = (target, title, rules) => {
      if (!rules?.length) return;
      target.appendChild(el(`<h3>${esc(title)}</h3>`));
      for (const r of rules) {
        target.appendChild(el(`<div class="ability faction">
          <span class="aname">${esc(r.name)}</span>
          ${r.oncePerBattle ? ' <span class="chip tag">Once per battle</span>' : ""}
          ${abilityBodyHtml(r, esc)}
        </div>`));
      }
    };
    if (o.aorData) {
      // Army of Renown: diens battle traits vervangen de gewone faction rules (vastgelegd
      // in de battle set-up, dus ook offline beschikbaar).
      const box = el(`<div></div>`);
      ruleCards(box, `Army of Renown — ${o.aorData.name}`, o.aorData.rules);
      if (!box.children.length) box.appendChild(el(`<p class="empty">Geen regels bekend voor ${esc(o.aorData.name)}.</p>`));
      wrap.appendChild(box);
    } else if (o.faction) {
      const rulesWrap = el(`<div><p class="empty">Rules laden…</p></div>`);
      wrap.appendChild(rulesWrap);
      sharedb.loadFactionDb(o.faction)
        .then(({ db }) => {
          rulesWrap.innerHTML = "";
          const addRules = (title, rules) => ruleCards(rulesWrap, title, rules);
          addRules("Faction rules", db.factionRules);
          if (o.subfaction) addRules(`Subfaction rules — ${o.subfaction}`, db.subfactions?.[o.subfaction]?.rules);
          if (!rulesWrap.children.length) rulesWrap.appendChild(el(`<p class="empty">Geen rules in de ${esc(o.faction)}-database.</p>`));
        })
        .catch(() => {
          rulesWrap.innerHTML = "";
          rulesWrap.appendChild(el(`<p class="empty">Rules konden niet geladen worden (offline?).</p>`));
        });
    }
    openModal(wrap, el);
  }

  // Schadecalculator. In een potje bewaard op de game; daarbuiten een rekenblad zonder
  // tegenstander-kaartjes (save en ward vul je dan zelf in).
  function openDamage() {
    if (game) return openDamageCalculator({ army, game, el, esc, saveData });
    if (!scratch.has(army.id)) scratch.set(army.id, { opponent: { models: [] } });
    openDamageCalculator({ army, game: scratch.get(army.id), el, esc, saveData: () => {} });
  }

  // Alle knoppen op een rij, in dezelfde volgorde als de speelmodus. `extra` (html)
  // komt vooraan (bijv. de score-modus-schakelaar). Tegenstander en battleplan alleen in een potje.
  // Movement / Shooting / Combat (Luc 31-12-2026): per actieve unit de move-characteristic,
  // de ranged- of de melee-profielen, met enhancements en gekozen wapenopties verwerkt.
  const unitModels = (m) => {
    const n = parseInt(m.modelCount) || 0;
    return n ? n * (m.reinforced ? 2 : 1) : 0;
  };
  function showStatMenu(kind) {
    const titles = { move: "Movement", shooting: "Shooting", combat: "Combat" };
    const wrap = el(`<div><h2>${titles[kind]}</h2><div data-list></div></div>`);
    const list = wrap.querySelector("[data-list]");
    const units = activeModels().filter((m) => m.type !== "Faction terrain" || kind !== "move");
    // Aantal models als gewone tekst onder de naam (een chip brak op mobiel letter voor letter af).
    const sizeText = (m) => {
      const n = unitModels(m);
      return m.type === "Manifestation" ? "" : `${n ? `${n} model${n === 1 ? "" : "len"}` : "1+ models"}${m.reinforced ? " · reinforced" : ""}`;
    };
    if (kind === "move") {
      const rows = units.map((m) => ({ m, M: eff(m).model, ch: eff(m).changed })).filter((x) => x.M.move !== undefined && x.M.move !== "");
      rows.sort((a, b) => (parseFloat(b.M.move) || 0) - (parseFloat(a.M.move) || 0));
      if (!rows.length) list.appendChild(el(`<p class="empty">Geen units met een move-characteristic.</p>`));
      for (const { m, M, ch } of rows) {
        const row = el(`<div class="move-row">
          <div class="move-name"><strong>${esc(m.name)}</strong>${sizeText(m) ? `<div class="subtitle">${sizeText(m)}</div>` : ""}</div>
          <div class="move-val">${M.fly ? '<span class="chip tag">Fly</span>' : ""}<span class="move-num">${esc(String(M.move))}"${ch?.has?.("move") ? " ✦" : ""}</span></div>
        </div>`);
        makeClickable(row, m);
        list.appendChild(row);
      }
    } else {
      const field = kind === "shooting" ? "rangedAttacks" : "meleeAttacks";
      let any = false;
      for (const m of units) {
        const ws = filterWeapons(eff(m).model[field] || [], m);
        if (!ws.length) continue;
        any = true;
        const card = el(`<div class="card inner"><strong>${esc(m.name)}</strong>${sizeText(m) ? `<div class="subtitle">${sizeText(m)}</div>` : ""}</div>`);
        card.appendChild(weaponTable(ws, el, esc, null, kind === "shooting" ? "ranged" : "melee"));
        makeClickable(card, m);
        list.appendChild(card);
      }
      if (!any) list.appendChild(el(`<p class="empty">Geen units met ${kind === "shooting" ? "ranged" : "melee"} weapons.</p>`));
      else list.insertBefore(el(`<p class="subtitle">Attacks per model. Klik op een unit voor de hele warscroll.</p>`), list.firstChild);
    }
    openModal(wrap, el);
  }

  function buttonsHtml() {
    return `${game ? `<button class="small" data-menu="opponent">${icon("shield")} Tegenstander</button>` : ""}
      <button class="small" data-menu="damage">${icon("dice")} Schade</button>
      ${game ? `<button class="small" data-menu="battleplan">${icon("map")} Battleplan</button>` : ""}
      <button class="small" data-menu="tactics">${icon("flag")} Battle tactics</button>
      <button class="small" data-menu="spells">${icon("zap")} Spells</button>
      <button class="small" data-menu="rules">${icon("book")} Rules</button>
      <button class="small" data-menu="phases" title="Alle abilities van je leger per phase">${icon("list")} Per phase</button>
      <button class="small" data-menu="move" title="Move-characteristic van al je units">${icon("chevron")} Movement</button>
      <button class="small" data-menu="shooting" title="Ranged weapons van al je units">${icon("zap")} Shooting</button>
      <button class="small" data-menu="combat" title="Melee weapons van al je units">${icon("sword")} Combat</button>
      <button class="small" data-menu="rulesearch" title="Zoek in de core rules, het General's Handbook en de FAQ">${icon("search")} Regels zoeken</button>
      <button class="small" data-menu="enh">${icon("star")} Enhancements</button>
      ${keywordMenus().map((k) => `<button class="small" data-menu="kw:${k.id}">${icon(k.icon)} ${esc(k.label)}</button>`).join("")}
      <button class="small" data-menu="units">${icon("users")} Units</button>
      <button class="small" data-menu="regiments">${icon("layers")} Regiments</button>`;
  }
  const ACTIONS = {
    opponent: showOpponentMenu, damage: openDamage, battleplan: showBattleplanMenu,
    tactics: showTacticsMenu, spells: showSpellsMenu, rules: showRulesMenu,
    enh: showEnhancementsMenu, units: showUnitsMenu, regiments: showRegimentsMenu,
    rulesearch: () => openRulesSearch({ el, esc }),
    phases: showPhasesMenu,
    move: () => showStatMenu("move"), shooting: () => showStatMenu("shooting"), combat: () => showStatMenu("combat"),
  };
  function wireButtons(root) {
    for (const b of root.querySelectorAll("[data-menu]")) {
      const id = b.dataset.menu;
      const kw = id.startsWith("kw:") && KEYWORD_MENUS.find((k) => k.id === id.slice(3));
      b.addEventListener("click", () => (kw ? showKeywordMenu(kw) : ACTIONS[id]()));
    }
  }

  return {
    buttonsHtml, wireButtons, makeClickable, loreCard, showModelPopup, showTacticSteps, enhDetail, renderLoresDisplay,
    showTacticsMenu, showSpellsMenu, showRulesMenu, showEnhancementsMenu, showUnitsMenu, showRegimentsMenu,
    showBattleplanMenu, showOpponentMenu, openDamage, showKeywordMenu, showPhasesMenu,
  };
}
