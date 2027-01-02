import { buildScoreSummary, buildExportButtons, resultLabel, recomputeTotals, fmtClock } from "./scorecard.js";
import { icon } from "./icons.js";
import { listBlock, diffBlock, diffLists, hasChanges, buildListSnapshot, snapshotFromParsedList } from "./gamelist.js";
import { parseListText } from "./listimport.js";
import { AOS_FACTIONS } from "./factions.js";
import { loadRulesIndex, rulesSectionEl, rulesOf, editionName, ghbName, sourcesForGame, hasOldRules } from "./rulesarchive.js";

// Maand van een game als "2026-11" (lokale tijd); "0000-00" zonder geldige datum.
const monthKey = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "0000-00" : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const monthName = (key, short = false) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("nl-NL", short ? { month: "short" } : { month: "long", year: "numeric" });
};
const wdl = (set) => ({
  w: set.filter((r) => r.totals.player > r.totals.enemy).length,
  d: set.filter((r) => r.totals.player === r.totals.enemy).length,
  l: set.filter((r) => r.totals.player < r.totals.enemy).length,
});
// Soort game: toernooi, teamtoernooi / scrimdag, of los.
const kindOf = (r) => r.teamEventId
  ? { kind: "team", icon: r.teamEventKind === "scrim" ? "users" : "trophy", label: r.teamEventKind === "scrim" ? "Scrimdag" : "Teamtoernooi", name: r.teamEventName || "" }
  : r.tournamentId
    ? { kind: "tournament", icon: "trophy", label: "Toernooi", name: r.tournamentName || "" }
    : { kind: "casual", icon: "sword", label: "Losse game", name: "" };

// Archief: afgeronde games (scorekaarten) teruglezen, delen, bewerken of verwijderen.
// Records staan in state.data.gameArchive en syncen mee met de userdata.
export function renderArchive(ctx) {
  const { state, app, navigate, saveData, el, esc } = ctx;
  state.data.gameArchive = state.data.gameArchive || [];
  let detail = null; // record dat open staat
  let editRec = null; // werkkopie tijdens bewerken (null = niet in bewerkmodus)
  let editMeta = false; // basisgegevens (datum, tegenstander, leger) bewerken
  let view = "games";   // "games" (chronologische lijst) | "timeline" (per maand + toernooien)
  let jumpMonth = null; // na een tik in de tijdlijn: naar deze maand ("2026-11") in de lijst
  // Regelarchief (editie, GHB-seizoen, oude regels): laadt op de achtergrond.
  let rulesIdx = null;
  loadRulesIndex().then((i) => { rulesIdx = i; if (!editRec && !editMeta) draw(); });

  const fmtDate = (iso) => {
    const d = new Date(iso);
    return `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
  };

  function draw() {
    app.innerHTML = "";
    window.scrollTo(0, 0);

    const header = el(`<div class="topbar">
      <span class="title">${icon("flag", 18)} Archief</span>
      <button class="small" id="btn-back">${icon("back")} Terug</button>
    </div>`);
    header.querySelector("#btn-back").addEventListener("click", () => {
      if (editRec) { editRec = null; draw(); }
      else if (editMeta) { editMeta = false; draw(); }
      else if (detail) { detail = null; draw(); }
      else navigate("home");
    });
    app.appendChild(header);

    if (editRec) { drawEditor(); return; }
    if (editMeta && detail) { drawMetaEditor(detail); return; }

    if (detail) {
      app.appendChild(buildScoreSummary(detail, { el, esc }));
      if (detail.source === "tabletopbattles") {
        app.appendChild(el(`<p class="subtitle">Overgenomen uit Tabletop Battles${detail.ttb?.finished === false ? " (daar niet afgesloten)" : ""}. Je lijst van toen is niet bekend.</p>`));
      }
      if (rulesIdx) app.appendChild(rulesSectionEl(detail, rulesIdx, { el, esc }));
      const actions = el(`<div class="btnrow">
        <button class="small" id="ar-edit">${icon("edit")} Scores bewerken</button>
        <button class="small" id="ar-meta">${icon("edit")} Gegevens bewerken</button>
      </div>`);
      actions.querySelector("#ar-edit").addEventListener("click", () => {
        editRec = JSON.parse(JSON.stringify(detail));
        draw();
      });
      actions.querySelector("#ar-meta").addEventListener("click", () => { editMeta = true; draw(); });
      app.appendChild(actions);
      app.appendChild(buildExportButtons(detail, { el }));
      app.appendChild(listSection(detail));
      app.appendChild(opponentListSection(detail));
      const delBtn = el(`<div class="btnrow"><button class="danger small">${icon("trash")} Verwijder uit archief</button></div>`);
      delBtn.querySelector("button").addEventListener("click", () => {
        if (!confirm("Deze game uit het archief verwijderen?")) return;
        state.data.gameArchive = state.data.gameArchive.filter((r) => r.id !== detail.id);
        saveData();
        detail = null;
        draw();
      });
      app.appendChild(delBtn);
      return;
    }

    // Alles chronologisch, nieuwste eerst (niet per soort gegroepeerd). Bij gelijke datum
    // blijft de volgorde van het archief (later toegevoegd = later gespeeld) staan.
    const games = state.data.gameArchive
      .map((r, i) => [r, i])
      .sort((x, y) => String(y[0].date).localeCompare(String(x[0].date)) || y[1] - x[1])
      .map(([r]) => r);
    if (!games.length) {
      app.appendChild(el(`<p class="empty">Nog geen games in het archief. Een afgeronde game (met battleplan) wordt aan het einde automatisch opgeslagen.</p>`));
      return;
    }

    const switcher = el(`<div class="chips arch-views" role="tablist">
      <button class="chip${view === "games" ? " active" : ""}" data-v="games" role="tab" aria-selected="${view === "games"}">${icon("list")} Games</button>
      <button class="chip${view === "timeline" ? " active" : ""}" data-v="timeline" role="tab" aria-selected="${view === "timeline"}">${icon("chart")} Tijdlijn</button>
    </div>`);
    switcher.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { view = b.dataset.v; jumpMonth = null; draw(); }));
    app.appendChild(switcher);

    if (view === "timeline") { app.appendChild(timelineEl(games)); return; }

    // Per maand een kopje met het aantal games en W-G-V.
    let month = null;
    for (const rec of games) {
      const key = monthKey(rec.date);
      if (key !== month) {
        month = key;
        const set = games.filter((r) => monthKey(r.date) === key);
        const r = wdl(set);
        app.appendChild(el(`<h3 class="arch-month" id="arch-m-${key}">${esc(key === "0000-00" ? "Zonder datum" : monthName(key))}
          <span class="count">${set.length} ${set.length === 1 ? "game" : "games"} · ${r.w}W ${r.d}G ${r.l}V</span></h3>`));
      }
      app.appendChild(recCard(rec));
    }
    if (jumpMonth) {
      const target = document.getElementById(`arch-m-${jumpMonth}`);
      jumpMonth = null;
      if (target) target.scrollIntoView({ block: "start" });
    }
  }

  // ---------- tijdlijn ----------
  function timelineEl(games) {
    const wrap = el(`<div class="card arch-timeline"></div>`);
    const total = wdl(games);
    // Toernooien en teamevents, gekoppeld aan de maand van hun eerste game.
    const events = new Map();
    for (const r of [...games].reverse()) {
      const id = r.tournamentId || r.teamEventId;
      if (!id) continue;
      if (!events.has(id)) events.set(id, { ...kindOf(r), month: monthKey(r.date), first: r.date, recs: [] });
      events.get(id).recs.push(r);
    }
    const nT = [...events.values()].filter((e) => e.kind === "tournament").length;
    wrap.appendChild(el(`<div class="stats">
      <div class="stat"><span class="v">${games.length}</span><span class="k">games</span></div>
      <div class="stat"><span class="v">${total.w}-${total.d}-${total.l}</span><span class="k">W-G-V</span></div>
      <div class="stat"><span class="v">${nT}</span><span class="k">toernooien</span></div>
      <div class="stat"><span class="v">${events.size - nT}</span><span class="k">team-events</span></div>
    </div>`));
    wrap.appendChild(el(`<div class="tl-legend subtitle"><span><span class="tl-dot win"></span> gewonnen</span><span><span class="tl-dot draw"></span> gelijk</span><span><span class="tl-dot loss"></span> verloren</span><span class="tl-hint">Tik op een maand of toernooi voor de games.</span></div>`));

    // Alle maanden van de nieuwste tot de oudste game, ook lege (dan zie je de pauzes).
    const keys = games.map((r) => monthKey(r.date)).filter((k) => k !== "0000-00");
    if (!keys.length) return wrap;
    const [ny, nm] = keys[0].split("-").map(Number);
    const [oy, om] = keys[keys.length - 1].split("-").map(Number);
    const months = [];
    for (let y = ny, m = nm; y > oy || (y === oy && m >= om); ) {
      months.push(`${y}-${String(m).padStart(2, "0")}`);
      if (m === 1) { y--; m = 12; } else m--;
    }
    const per = new Map(months.map((k) => [k, games.filter((r) => monthKey(r.date) === k)]));
    const max = Math.max(...[...per.values()].map((s) => s.length));
    const pct = (n) => (max ? (n / max) * 100 : 0);
    const jump = (key) => { view = "games"; jumpMonth = key; draw(); };

    let year = null;
    for (const key of months) {
      const y = key.slice(0, 4);
      if (y !== year) {
        year = y;
        const inYear = games.filter((r) => monthKey(r.date).startsWith(y));
        const ry = wdl(inYear);
        wrap.appendChild(el(`<h3 class="tl-year">${y} <span class="count">${inYear.length} games · ${ry.w}W ${ry.d}G ${ry.l}V</span></h3>`));
      }
      const set = per.get(key);
      const r = wdl(set);
      const row = el(`<button class="tl-row tl-month${set.length ? "" : " empty"}"${set.length ? "" : " disabled"}>
        <span class="tl-lbl">${esc(monthName(key, true))}</span>
        <span class="tl-bar tl-stack"><span class="win" style="width:${pct(r.w)}%"></span><span class="draw" style="width:${pct(r.d)}%"></span><span class="loss" style="width:${pct(r.l)}%"></span></span>
        <span class="tl-val">${set.length ? `${set.length} · ${r.w}-${r.d}-${r.l}` : "–"}</span>
      </button>`);
      if (set.length) {
        row.setAttribute("aria-label", `${monthName(key)}: ${set.length} games, ${r.w} gewonnen, ${r.d} gelijk, ${r.l} verloren`);
        row.addEventListener("click", () => jump(key));
      }
      wrap.appendChild(row);
      const evs = [...events.values()].filter((e) => e.month === key).sort((a, b) => String(b.first).localeCompare(String(a.first)));
      for (const ev of evs) {
        const re = wdl(ev.recs);
        const evRow = el(`<button class="tl-event ${ev.kind}">
          ${icon(ev.icon)}<span class="tl-ev-name">${esc(ev.name || ev.label)}</span>
          <span class="tl-ev-meta">${esc(ev.label)} · ${fmtDate(ev.first)} · ${re.w}-${re.d}-${re.l}</span>
        </button>`);
        evRow.addEventListener("click", () => jump(key));
        wrap.appendChild(evRow);
      }
    }
    return wrap;
  }

  // Basisgegevens van een gearchiveerde game rechtzetten: wanneer, tegen wie en
  // met welk leger. Handig voor een verkeerd gespelde naam, een faction die bij
  // het invoeren niet ingevuld was, of een leger dat je later hernoemd hebt —
  // de statistieken groeperen op `player.army`, dus dat laatste telt echt mee.
  // Opties voor editie/GHB-seizoen; de huidige waarde blijft staan als de index hem niet kent.
  function idxOpts(list, waarde, naamVan) {
    const ids = (list || []).map((x) => x.id);
    if (waarde && !ids.includes(waarde)) ids.unshift(waarde);
    return ids.map((id) => `<option value="${esc(id)}"${id === waarde ? " selected" : ""}>${esc(rulesIdx ? naamVan(rulesIdx, id) : id)}</option>`).join("");
  }

  function drawMetaEditor(rec) {
    rec.player = rec.player || {};
    rec.opponent = rec.opponent || {};
    const facties = Object.keys(AOS_FACTIONS);
    const d = new Date(rec.date);
    const isoDatum = Number.isNaN(d.getTime())
      ? ""
      : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    // Een faction die niet meer bestaat (Fyreslayers) blijft als optie staan.
    const facSelect = (id, waarde) => `<select id="${id}">
      <option value="">— geen —</option>
      ${(waarde && !facties.includes(waarde) ? [waarde, ...facties] : facties).map((f) => `<option value="${esc(f)}"${f === waarde ? " selected" : ""}>${esc(f)}</option>`).join("")}
    </select>`;

    const wrap = el(`<div class="card">
      <h2>Gegevens van deze game</h2>
      <label>Datum</label>
      <input type="date" id="m-date" value="${esc(isoDatum)}" />

      <h3 style="margin-top:14px">Tegenstander</h3>
      <label>Naam</label>
      <input type="text" id="m-oppname" value="${esc(rec.opponent.name || "")}" />
      <div class="row">
        <div><label>Faction</label>${facSelect("m-oppfac", rec.opponent.faction || "")}</div>
        <div><label>Subfaction</label><select id="m-oppsub"></select></div>
      </div>

      <h3 style="margin-top:14px">Jouw kant</h3>
      <label>Leger</label>
      <input type="text" id="m-army" value="${esc(rec.player.army || "")}" />
      <div class="row">
        <div><label>Faction</label>${facSelect("m-myfac", rec.player.faction || "")}</div>
        <div><label>Subfaction</label><select id="m-mysub"></select></div>
      </div>
      <label>Battleplan</label>
      <input type="text" id="m-plan" value="${esc(rec.battleplan || "")}" />

      <h3 style="margin-top:14px">Regels</h3>
      <div class="row">
        <div><label>Editie</label><select id="m-edition">${idxOpts(rulesIdx?.editions, rulesOf(rec).edition, editionName)}</select></div>
        <div><label>General's Handbook</label><select id="m-ghb">${idxOpts(rulesIdx?.ghbSeasons, rulesOf(rec).ghb, ghbName)}</select></div>
      </div>

      <div class="btnrow">
        <button class="primary" id="m-save">${icon("check")} Opslaan</button>
        <button id="m-cancel">Annuleren</button>
      </div>
    </div>`);

    // Subfaction volgt de gekozen faction; een waarde die er niet (meer) bij hoort
    // blijft als optie staan, zodat hij niet stilletjes verdwijnt.
    const vulSubs = (facId, subId, huidig) => {
      const sel = wrap.querySelector(`#${subId}`);
      const fac = wrap.querySelector(`#${facId}`).value;
      const opties = AOS_FACTIONS[fac] || [];
      sel.innerHTML = `<option value="">— geen —</option>`;
      const alle = opties.includes(huidig) || !huidig ? opties : [huidig, ...opties];
      for (const sub of alle) {
        sel.appendChild(el(`<option value="${esc(sub)}"${sub === huidig ? " selected" : ""}>${esc(sub)}</option>`));
      }
    };
    vulSubs("m-oppfac", "m-oppsub", rec.opponent.subfaction || "");
    vulSubs("m-myfac", "m-mysub", rec.player.subfaction || "");
    wrap.querySelector("#m-oppfac").addEventListener("change", () => vulSubs("m-oppfac", "m-oppsub", ""));
    wrap.querySelector("#m-myfac").addEventListener("change", () => vulSubs("m-myfac", "m-mysub", ""));

    wrap.querySelector("#m-cancel").addEventListener("click", () => { editMeta = false; draw(); });
    wrap.querySelector("#m-save").addEventListener("click", () => {
      const datum = wrap.querySelector("#m-date").value;
      if (datum) {
        // Tijd van de oorspronkelijke datum behouden: games op dezelfde dag
        // houden zo hun volgorde (en daarmee de lijst-vergelijking).
        const oud = new Date(rec.date);
        const [y, mth, dag] = datum.split("-").map(Number);
        const nieuw = Number.isNaN(oud.getTime()) ? new Date(y, mth - 1, dag) : new Date(oud);
        if (!Number.isNaN(oud.getTime())) nieuw.setFullYear(y, mth - 1, dag);
        rec.date = nieuw.toISOString();
      }
      rec.opponent.name = wrap.querySelector("#m-oppname").value.trim();
      rec.opponent.faction = wrap.querySelector("#m-oppfac").value;
      rec.opponent.subfaction = wrap.querySelector("#m-oppsub").value;
      rec.player.army = wrap.querySelector("#m-army").value.trim();
      rec.player.faction = wrap.querySelector("#m-myfac").value;
      rec.player.subfaction = wrap.querySelector("#m-mysub").value;
      rec.battleplan = wrap.querySelector("#m-plan").value.trim();
      rec.rules = { edition: wrap.querySelector("#m-edition").value, ghb: wrap.querySelector("#m-ghb").value };
      saveData();
      editMeta = false;
      draw();
    });
    app.appendChild(wrap);
  }

  // De lijst zoals die in deze game gespeeld werd, plus wat er veranderd is ten
  // opzichte van de vorige game met hetzelfde leger.
  function listSection(rec) {
    const isT = !!rec.tournamentId;
    const wrap = el(`<div class="card">
      <h3>${icon("list", 18)} ${isT ? "De lijst van dit toernooi" : "De lijst van deze game"}</h3>
      ${isT ? `<p class="subtitle">Eén lijst voor alle games van ${esc(rec.tournamentName || "dit toernooi")}.</p>` : ""}
      <div data-list></div>
      <div data-diff></div>
    </div>`);
    wrap.querySelector("[data-list]").appendChild(listBlock(rec.list, { el, esc }));
    wrap.appendChild(listPicker(rec, "list"));

    const prev = previousGameOf(rec);
    const diffBox = wrap.querySelector("[data-diff]");
    if (rec.list && prev && prev.list) {
      const d = diffLists(prev.list, rec.list);
      diffBox.appendChild(el(`<h3 style="margin-top:12px">${hasChanges(d) ? "Veranderd t.o.v. de vorige game" : "Ongewijzigd"}</h3>`));
      diffBox.appendChild(el(`<p class="subtitle">Vorige game met ${esc(rec.player?.army || "dit leger")}${prev.tournamentId ? ` (${esc(prev.tournamentName || "toernooi")})` : ""}: ${fmtDate(prev.date)} tegen ${esc(prev.opponent?.name || "?")}.</p>`));
      diffBox.appendChild(diffBlock(d, { el, esc }));
    } else if (rec.list && prev && !prev.list) {
      diffBox.appendChild(el(`<p class="subtitle">Van de vorige game met dit leger is de lijst niet vastgelegd, dus er valt niets te vergelijken.</p>`));
    }
    return wrap;
  }

  // De lijst waar je tégen speelde. Net zo waardevol om terug te lezen als je
  // eigen lijst: waar liep je tegenaan, en met welke units. Wordt automatisch
  // gevuld als je in de battle set-up zijn lijst hebt geplakt.
  function opponentListSection(rec) {
    const naam = rec.opponent?.name || "je tegenstander";
    // De faction staat al in de lijst zelf; alleen tonen als er (nog) geen lijst is.
    const sub = rec.opponentList ? "" : [rec.opponent?.faction, rec.opponent?.subfaction].filter(Boolean).map(esc).join(" — ");
    const wrap = el(`<div class="card">
      <h3>${icon("shield", 18)} De lijst van ${esc(naam)}</h3>
      ${sub ? `<p class="subtitle">${sub}</p>` : ""}
      <div data-list></div>
    </div>`);
    const box = wrap.querySelector("[data-list]");
    if (rec.opponentList) box.appendChild(listBlock(rec.opponentList, { el, esc }));
    else box.appendChild(el(`<p class="empty">Nog niet vastgelegd. Plak zijn geëxporteerde lijst, dan zie je later terug waartegen je speelde.</p>`));
    wrap.appendChild(listPicker(rec, "opponentList"));
    return wrap;
  }

  // Een lijst (die van jou of die van je tegenstander) alsnog aan een game hangen:
  // een geëxporteerde lijst plakken, dezelfde lijst als een andere game, of — voor
  // je eigen kant — de huidige lijst van een van je legers.
  function listPicker(rec, field) {
    const isOpp = field === "opponentList";
    const box = el(`<div data-picker></div>`);
    const armies = isOpp ? [] : (state.data.armies || []);
    const others = (state.data.gameArchive || [])
      .filter((r) => r.id !== rec.id && r[field])
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));

    let open = false;
    function draw2() {
      box.innerHTML = "";
      if (!open) {
        const btn = el(`<button class="small" style="margin-top:10px">${icon(rec[field] ? "edit" : "plus")} ${rec[field] ? "Lijst aanpassen" : "Lijst toevoegen"}</button>`);
        btn.addEventListener("click", () => { open = true; draw2(); });
        box.appendChild(btn);
        return;
      }

      const uitleg = isOpp
        ? "Plak de lijst die je tegenstander je gestuurd heeft, of neem er een over uit een eerdere game."
        : "Van een leger wordt de lijst genomen zoals die er <em>nu</em> uitziet — heb je hem sindsdien aangepast, kies dan een game die wel klopt of plak de geëxporteerde lijst.";
      const form = el(`<div class="card inner" style="margin-top:10px">
        <label>Welke lijst hoort hierbij?</label>
        <select data-src></select>
        <p class="subtitle">${uitleg}</p>
        <div data-paste style="display:none">
          <label>Geëxporteerde lijst</label>
          <textarea data-text style="min-height:160px;font-family:monospace;font-size:0.8rem" placeholder="Plak hier de lijst…"></textarea>
        </div>
        <div class="btnrow">
          <button class="primary small" data-save>${icon("check")} Vastleggen</button>
          <button class="small" data-cancel>Annuleren</button>
          ${rec[field] ? `<button class="danger small" data-clear>${icon("trash")} Lijst weghalen</button>` : ""}
        </div>
      </div>`);
      const sel = form.querySelector("[data-src]");
      const pasteBox = form.querySelector("[data-paste]");
      sel.appendChild(el(`<option value="">— kies —</option>`));
      sel.appendChild(el(`<option value="paste">Een geëxporteerde lijst plakken</option>`));
      sel.addEventListener("change", () => { pasteBox.style.display = sel.value === "paste" ? "" : "none"; });
      if (armies.length) {
        const grp = el(`<optgroup label="Huidige lijst van een leger"></optgroup>`);
        for (const a of armies) grp.appendChild(el(`<option value="army:${esc(a.id)}">${esc(a.name || "(naamloos)")}</option>`));
        sel.appendChild(grp);
      }
      if (others.length) {
        const grp = el(`<optgroup label="${isOpp ? "Lijst uit een andere game" : "Zelfde lijst als een andere game"}"></optgroup>`);
        for (const r of others.slice(0, 40)) {
          const label = isOpp
            ? `${fmtDate(r.date)} — ${esc(r.opponent?.name || "?")} (${esc(r.opponent?.faction || "?")})`
            : `${fmtDate(r.date)} — ${esc(r.player?.army || "?")} tegen ${esc(r.opponent?.name || "?")}${r.tournamentName ? " (" + esc(r.tournamentName) + ")" : ""}`;
          grp.appendChild(el(`<option value="rec:${esc(r.id)}">${label}</option>`));
        }
        sel.appendChild(grp);
      }

      form.querySelector("[data-cancel]").addEventListener("click", () => { open = false; draw2(); });
      const clearBtn = form.querySelector("[data-clear]");
      if (clearBtn) clearBtn.addEventListener("click", () => {
        if (!confirm("Deze vastgelegde lijst weghalen?")) return;
        delete rec[field];
        saveData();
        draw();
      });
      form.querySelector("[data-save]").addEventListener("click", () => {
        const v = sel.value;
        if (!v) return;
        let list = null;
        if (v === "paste") {
          const text = form.querySelector("[data-text]").value;
          if (!text.trim()) return;
          const parsed = parseListText(text, { factions: AOS_FACTIONS });
          if (!parsed.units.length) { alert("Geen units herkend in deze tekst."); return; }
          list = snapshotFromParsedList(parsed);
          // Faction uit de geplakte lijst overnemen als die van de tegenstander
          // nog leeg is — dan klopt het archief ook in de statistieken.
          if (isOpp && parsed.faction && !rec.opponent?.faction) {
            rec.opponent = rec.opponent || {};
            rec.opponent.faction = parsed.faction;
          }
          // Subfaction ook als de faction al ingevuld was (dezelfde faction, subfaction nog leeg).
          if (isOpp && parsed.subfaction && rec.opponent?.faction === parsed.faction && !rec.opponent.subfaction) {
            rec.opponent.subfaction = parsed.subfaction;
          }
        } else if (v.startsWith("army:")) {
          const army = armies.find((a) => a.id === v.slice(5));
          if (army) list = buildListSnapshot(army);
        } else {
          const src = others.find((r) => r.id === v.slice(4));
          if (src) list = JSON.parse(JSON.stringify(src[field]));
        }
        if (!list) return;
        rec[field] = list;
        saveData();
        draw();
      });
      box.appendChild(form);
    }
    draw2();
    return box;
  }

  // De game daarvóór met hetzelfde leger (op naam, want records dragen geen armyId).
  // Games uit hetzelfde toernooi slaan we over: die delen per definitie één lijst,
  // dus vergelijken we met wat je vóór het toernooi speelde.
  function previousGameOf(rec) {
    const army = rec.player?.army || "";
    return [...state.data.gameArchive]
      .filter((r) => (r.player?.army || "") === army && String(r.date) < String(rec.date))
      .filter((r) => !(rec.tournamentId && r.tournamentId === rec.tournamentId))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .pop() || null;
  }

  function recCard(rec) {
    const res = resultLabel(rec);
    const card = el(`<div class="card clickable">
      <div class="card-header">
        <div>
          <h3>${esc(rec.player.name)} ${rec.totals.player} — ${rec.totals.enemy} ${esc(rec.opponent.name)}</h3>
          <div class="subtitle">${rec.gameLabel ? esc(rec.gameLabel) + " · " : ""}${fmtDate(rec.date)}${rec.battleplan ? " · " + esc(rec.battleplan) : ""}</div>
          ${(() => {
            // Met welk leger (en tegen welk) — eigen legernaam alleen als die afwijkt van de faction.
            const p = rec.player || {};
            const mine = [p.army && p.army !== p.faction ? p.army : "", p.faction, p.subfaction].filter(Boolean);
            const theirs = [rec.opponent.faction || "?", rec.opponent.subfaction].filter(Boolean);
            return `<div class="arch-armies">${icon("shield")}<span class="mine">${esc(mine[0] || "?")}</span>${mine.length > 1 ? `<span class="sub">${esc(mine.slice(1).join(" · "))}</span>` : ""}<span class="vs">vs</span><span class="theirs">${esc(theirs.join(" · "))}</span></div>`;
          })()}
        </div>
        <span class="chip tag ${res.win === true ? "" : "dim"}">${esc(res.text)}</span>
      </div>
      ${(() => {
        const chips = [];
        if (rulesIdx && hasOldRules(sourcesForGame(rec, rulesIdx))) chips.push(`<span class="chip legends">${icon("book")} Oude regels</span>`);
        const k = kindOf(rec);
        chips.unshift(`<span class="chip kind-${k.kind}">${icon(k.icon)} ${esc(k.kind === "casual" ? k.label : `${k.label}: ${k.name}`)}</span>`);
        if (rec.source === "tabletopbattles") chips.push(`<span class="chip">Tabletop Battles</span>`);
        if (rec.clock) chips.push(`<span class="chip">${icon("clock")} ${fmtClock(rec.clock.used.player)} – ${fmtClock(rec.clock.used.enemy)}</span>`);
        return chips.length ? `<div class="chips">${chips.join("")}</div>` : "";
      })()}
    </div>`);
    card.addEventListener("click", () => { detail = rec; draw(); });
    return card;
  }

  // Bewerk-modus: objective-punten per ronde, tactics per ronde, endBonus en
  // liferoot rechtstreeks aanpassen; totalen live herberekend.
  function drawEditor() {
    const rec = editRec;
    const rounds = rec.rounds || [];

    const wrap = el(`<div class="scorecard">
      <div class="card">
        <div class="sc-head">
          <span class="subtitle">${fmtDate(rec.date)}</span>
          <span class="subtitle">Scores bewerken</span>
        </div>
        <div class="sc-score">
          <div class="sc-side"><div class="sc-name">${esc(rec.player.name)}</div></div>
          <div class="sc-mid"><div class="sc-points"><span data-tot="player">${rec.totals.player}</span> - <span data-tot="enemy">${rec.totals.enemy}</span></div></div>
          <div class="sc-side" style="text-align:right"><div class="sc-name">${esc(rec.opponent.name)}</div></div>
        </div>
        <div data-body></div>
      </div>
    </div>`);
    const body = wrap.querySelector("[data-body]");
    const totEls = { player: wrap.querySelector('[data-tot="player"]'), enemy: wrap.querySelector('[data-tot="enemy"]') };
    const refreshTotals = () => {
      recomputeTotals(rec);
      totEls.player.textContent = rec.totals.player;
      totEls.enemy.textContent = rec.totals.enemy;
    };

    // Objective-punten per ronde
    const objBlock = el(`<div class="sc-block"><h3>Objective control per ronde</h3></div>`);
    for (const r of rounds) {
      const line = el(`<div class="row tight" style="align-items:center;margin:4px 0">
        <div style="min-width:70px;flex:0 0 auto"><span class="subtitle">Ronde ${r.round}</span></div>
        <div><label>${esc(rec.player.name)}</label><input type="number" inputmode="numeric" data-side="player" value="${Number(r.player) || 0}" /></div>
        <div><label>${esc(rec.opponent.name)}</label><input type="number" inputmode="numeric" data-side="enemy" value="${Number(r.enemy) || 0}" /></div>
      </div>`);
      for (const inp of line.querySelectorAll("input")) {
        inp.addEventListener("input", (e) => { r[e.target.dataset.side] = Number(e.target.value) || 0; refreshTotals(); });
      }
      objBlock.appendChild(line);
    }
    body.appendChild(objBlock);

    // Tactics per kant (per ronde afvinken)
    const tacticsBlock = (side) => {
      const list = side === "player" ? rec.tactics : rec.enemyTactics;
      if (!list || !list.length) return null;
      const who = side === "player" ? rec.player.name : rec.opponent.name;
      const block = el(`<div class="sc-block"><h3>Battle tactics — ${esc(who)}</h3></div>`);
      for (const t of list) {
        t.scoredRounds = t.scoredRounds || [];
        const trow = el(`<div style="margin:6px 0"><div style="font-weight:600;font-size:0.9rem">${esc(t.name)}</div><div class="chips" data-rc></div></div>`);
        const rc = trow.querySelector("[data-rc]");
        for (let rn = 1; rn <= 5; rn++) {
          const on = t.scoredRounds.includes(rn);
          const chip = el(`<span class="chip${on ? " active" : ""}">R${rn}</span>`);
          chip.addEventListener("click", () => {
            const i = t.scoredRounds.indexOf(rn);
            if (i >= 0) t.scoredRounds.splice(i, 1); else t.scoredRounds.push(rn);
            chip.classList.toggle("active");
            refreshTotals();
          });
          rc.appendChild(chip);
        }
        block.appendChild(trow);
      }
      return block;
    };
    const tp = tacticsBlock("player"); if (tp) body.appendChild(tp);
    const te = tacticsBlock("enemy"); if (te) body.appendChild(te);

    // endBonus-eigenaar
    if (rec.endBonus) {
      const eb = el(`<div class="sc-block"><h3>Eindbonus</h3>
        <div class="subtitle" style="margin-bottom:4px">${esc(rec.endBonus.label)} (+${rec.endBonus.points})</div>
        <select>
          <option value="">Niemand</option>
          <option value="player">${esc(rec.player.name)}</option>
          <option value="enemy">${esc(rec.opponent.name)}</option>
        </select></div>`);
      const sel = eb.querySelector("select");
      sel.value = rec.endBonus.owner || "";
      sel.addEventListener("change", () => { rec.endBonus.owner = sel.value; refreshTotals(); });
      body.appendChild(eb);
    }

    // liferoot (informatief; telt niet mee in totaal, maar wel te corrigeren)
    if (rec.liferoot) {
      const lr = el(`<div class="sc-block"><h3>Liferoot points</h3>
        <div class="row tight">
          <div><label>${esc(rec.player.name)}</label><input type="number" inputmode="numeric" data-side="player" value="${Number(rec.liferoot.player) || 0}" /></div>
          <div><label>${esc(rec.opponent.name)}</label><input type="number" inputmode="numeric" data-side="enemy" value="${Number(rec.liferoot.enemy) || 0}" /></div>
        </div></div>`);
      for (const inp of lr.querySelectorAll("input")) {
        inp.addEventListener("input", (e) => { rec.liferoot[e.target.dataset.side] = Number(e.target.value) || 0; });
      }
      body.appendChild(lr);
    }

    app.appendChild(wrap);

    const actions = el(`<div class="btnrow">
      <button class="primary" id="ed-save">${icon("check")} Opslaan</button>
      <button id="ed-cancel">Annuleren</button>
    </div>`);
    actions.querySelector("#ed-save").addEventListener("click", () => {
      recomputeTotals(rec);
      const idx = state.data.gameArchive.findIndex((x) => x.id === rec.id);
      if (idx >= 0) state.data.gameArchive[idx] = rec;
      saveData();
      detail = rec;
      editRec = null;
      draw();
    });
    actions.querySelector("#ed-cancel").addEventListener("click", () => { editRec = null; draw(); });
    app.appendChild(actions);
  }

  draw();
}
