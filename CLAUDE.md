# CLAUDE.md — AoS Companion

Context voor Claude Code bij het werken aan dit project. Lees dit eerst.
**Geen secrets in dit bestand of in de repo** (zie [Beveiliging](#beveiliging)).

## Wat is dit
Companion app voor Warhammer Age of Sigmar van Luc de Groen-Schram. Twee modussen:
- **Set-up mode**: leger samenstellen — faction/subfaction, models met volledige profielen
  (type, movement, health, control, save, ward save, wizard/priest level,
  champion/musician/standard bearer), ranged/melee attacks met range en conditionele
  bonussen, abilities per phase, enhancements (artifacts of power / heroic traits /
  other enhancements met stat improvements en/of een ability),
  spell/manifestation/prayer lores (3 entries elk) en faction/subfaction rules.
  Models, enhancements, rules en lores kunnen gedeeld worden in de **gedeelde
  faction-database** (zichtbaar voor alle accounts); herbruikbare kaartjes haal je
  daar ook weer vandaan.
- **Companion mode**: een battle spelen — per battleround kies je wie eerst gaat en je
  command points; per phase zie je de juiste info, abilities en universal commands
  (afvinken trekt CP af). Once-per-battle abilities krijgen een gebruik-knop en blijven
  daarna doorgestreept zichtbaar.

**Live:** https://ldegroen.github.io/aoscompanion/ · Een Android WebView-app (in `android/`)
laadt dezelfde URL.

## Stack & ontwerpkeuzes
- **Pure statische webapp**: vanilla JS met ES modules, géén build-stap, géén dependencies.
- Bestanden: `index.html` · `css/styles.css` · `js/app.js` (router, login, home, accountbeheer)
  · `js/setup.js` (set-up mode) · `js/companion.js` (spelmodus) · `js/factions.js` (data + phases
  + model types/wards/stat-mod-definities) · `js/enhancements.js` (mod-logica: effectiveModel e.d.)
  · `js/editors.js` (herbruikbare model/enhancement/rule/lore-editors, gebruikt door setup én database)
  · `js/icons.js` (inline SVG-iconen, lucide-stijl — gebruik `${icon("naam")}` in templates,
  geen emoji's in knoppen: die renderen per toestel anders)
  · `js/modelview.js` (gedeelde model-popup + weaponTable, gebruikt door companion én database)
  · `js/battleplans.js` (battleplan/tactic-seeds + gamedata-blob + puntentelling)
  · `js/scorecard.js` (game-record, eindscherm, tekst/PNG-export) · `js/archive.js` (archiefscherm)
  · `js/database.js` (gedeelde-database-scherm) · `js/sharedb.js` (laden/opslaan/delen faction-db)
  · `js/storage.js` (localStorage) · `js/backend.js` (sync-client) · `js/config.js` (API_URL).
- UI is mobile-first (gebruikt aan de speltafel). **Eén vast licht thema** (geïnspireerd op de
  Home Assistant-webapp: lichte achtergrond `--bg #f4f5f7`, witte kaarten met zachte schaduw,
  ronde hoeken, subtiele dividers) met **gouden accenten** (`--gold`/`--gold-bright`/`--gold-dark`
  voor koppen, primaire knoppen, chips). De vroegere donker/licht/systeem-schakelaar is
  verwijderd (geen `aoscomp_theme`, geen `body.theme-light` meer). Alle kleuren staan als
  CSS-variabelen op `:root` in styles.css — gebruik nooit hardgecodeerde kleuren, alleen de
  variabelen (incl. `--bg-input`, `--bg-card-2`, `--bg-reminder`, `--border-strong`, `--shadow`).
  ⚠️ De Android-app zet nog een donkere native achtergrond (tegen witte flits); die zou naar
  licht moeten bij een volgende APK-build.

## Datamodel — de dingen die niet voor de hand liggen
- **Phases bestaan dubbel**: `own-<phase>` en `enemy-<phase>` (bijv. `own-hero` vs `enemy-hero`),
  want een ability kan in jouw beurt, de beurt van de tegenstander, of beide gelden.
  Uitzonderingen (enkelvoudig): `deployment` (alleen vóór battleround 1) en `startOfRound`
  (Start of Battleround — getoond op het battleround-setup-scherm, vóór de eerste beurt).
- **Spelstatus** staat op het leger zelf (`army.game`) en synct mee, zodat verversen of
  wisselen van apparaat midden in een potje kan. `usedCommands` reset per beurt;
  `usedAbilities` (once per battle) blijft de hele battle staan. "Einde spel" wist `army.game`.
  Een game duurt **altijd 5 battlerounds** (`LAST_ROUND` in companion.js); na battleround 5
  volgt het game-over-scherm (stage `"gameOver"`).
- **Battleplans & battle tactics** (js/battleplans.js): game-brede gedeelde blob
  (key `gamedata` = `{battleplans, tactics, seasonalRules}`), bij eerste laden geseed met de
  12 Pitched Battles-battleplans (score-schema's als data: `scoring.variants` per battleround,
  `liferoot`, `endBonus`) en 6 battle tactics (3 opvolgende stappen). Bewerkbaar in de database
  (abilities met `underdogOnly` en `rounds`); score-schema's bewust niet via de UI.
  - De **12 General's Handbook 2026-27 battleplans** (Into the Fire t/m Power of the Realms) zijn
    geïmporteerd met `ko-import/seed-ghb-battleplans.mjs` (vervangt `gamedata.battleplans`). Per
    battleplan: `twist` (tekst), `abilities` (met timing→phases, `underdogOnly`, `rounds`), een
    `scoring.variants`-schema (3/3/4 VP per beurt, sommige rondeafhankelijk) en `card` (pad naar het
    kaartje). De **kaartjes** staan als `cards/battleplans/<1-12>.jpg` (uit de GHB-screenshots
    gecropt met `ko-import/crop-battleplans.ps1`; let op: de plan-*tekst*bestanden hadden 8/9
    omgewisseld, de kaart-bestanden niet) en zitten in de `sw.js` SHELL voor offline gebruik.
  - **Companion deployment-fase** (`renderDeployment`): toont het battleplan-kaartje (klikbaar →
    schermvullend via `.bp-card`/`.bp-card-full`), de twist en alle battleplan-regels. Tijdens het
    spel verschijnen de abilities in hun eigen phase (via `collectAbilities`).
  - De **6 General's Handbook battle tactics** (Blazing Onslaught, Siege of Ashes, Flanking
    Firestorm, Smokescreen, Burning Vengeance, Legend of the Parch) hebben elk 3 stappen met
    een eigen naam (`Affray: …` / `Strike: …` / `Domination: …`, elk 5 VP) + beschrijving;
    geïmporteerd met `ko-import/seed-ghb-tactics.mjs` (vervangt `gamedata.tactics`).
    Erbij als 7e kaart: **Scorched Earth** (GW Christmas Countdown, pdf van 10-12-2026), met de
    ability "Set Ablaze" (`own-end`). Toegevoegd met `ko-import/add-tactic-scorched-earth.mjs`
    (idempotent). ⚠️ `seed-ghb-tactics.mjs` opnieuw draaien gooit hem weer weg.
    ⚠️ **De GHB-data is niet tegen BSData/Sigdex te controleren**: BSData kent alleen "General's
    Handbook 2024-25", terwijl wij op 2026-27 zitten (geen fury/rage, geen Into the Fire e.d.).
    De **battleplan-namen** zijn wél verifieerbaar tegen de kaartjes in `cards/battleplans/*.jpg`
    (die staan als afbeelding in de repo); de twist/scoring-teksten staan daar niet op.
    `ko-import/audit-ghb.mjs` doet een interne kwaliteitscheck (typefouten, mojibake, afgekapte
    tekst, gaten in het scoreschema) en `fix-ghb.mjs` voert correcties door. Zo is "Seige of
    Ashes" → "Siege of Ashes" rechtgezet (met `migrateUserData` in app.js die de naam ook in
    bestaande legers/archief/toernooien bijtrekt) en zijn de "Keywords:"-regels van de seasonal
    rules naar het gestructureerde `keywords`-veld verplaatst.
  - **General's Handbook-sectie in de database**: pseudo-faction `GHB_VIEW` ("❖ General's
    Handbook") onderaan de factionlijst (naast RoR) toont **battle tactics, battleplans en
    seasonal rules** met bewerk-/toevoeg-knoppen (admin). `drawGeneralsHandbook` →
    `drawTactics`/`drawBattleplans`/`drawSeasonalRules`; deze staan niet meer onder elke faction.
    `seasonalRules` = nieuw `gamedata`-veld (rule-vorm: `buildRuleEditor`), seizoensregels die
    voor alle potjes gelden. De **5 GHB 2026-27 seasonal rules** (Raising the Heat, Simmering Rage,
    Active Place of Power, Eruption of Fury, Fight Through the Pain — fury level / rage dice) zijn
    geïmporteerd met `ko-import/seed-ghb-seasonal.mjs`. In **companion** worden ze bij de start van
    een potje in `game.seasonalRules` gesnapshot en via `collectAbilities` per phase getoond (bron
    "Seasonal rule"), net als faction rules.
  - **Fury-teller** (`renderFuryPanel` in companion.js, `game.fury = {role, level, rage}`): verschijnt
    alléén als de fury-seasonal-rules in dit potje actief zijn (`furyActive()` checkt op "fury level"
    in `game.seasonalRules`). In de **deployment**-fase kies je attacker/defender (suggereert fury
    level 1 of 2); bij **start of battleround** een knop "rage dice = fury level"; tijdens een
    **beurt** een compacte ± teller voor fury level (0-7) en rage dice. Alles handmatig te overrulen.
    Snelknoppen voor de samengestelde aanpassingen: **Ignite Fury** (+2 fury, +2 rage), **Fight
    Through the Pain** (−1 fury, −1 rage) en **Rage die uitgeven** (−1 rage).
  - De battleplan-editor (`buildBattleplanEditor`) **slaat automatisch op** (debounced
    `persistGamedataSoon`, geen Opslaan-knop): je bewerkt het echte object in-place
    (`openBattleplanEdit` zet `editing = {kind:"battleplan", target}`, geen kopie) en sluit met
    **Klaar** (`closeBattleplanEdit`, definitieve save). Een leeg, nieuw toegevoegd battleplan dat
    je zonder naam/abilities sluit, wordt weer verwijderd. Verwijderen kan met de knop in de editor.
- **Battle-flow**: nieuw potje start met stage `"battleSetup"` (tegenstander naam +
  faction/subfaction + zijn unieke models uit de database (`game.opponent.models`,
  snapshots — tijdens de game in te zien via de **Tegenstander-knop** in de topbar),
  battleplan, **2 eigen tactics + de 2 van de tegenstander** — als
  **snapshot** in `game` (`tactics`/`enemyTactics`), zodat db-wijzigingen lopende potjes
  niet raken). Vanaf ronde 2 kies je per ronde de underdog (`game.underdog[round]`);
  de CP-default per ronde is 4, of 5 als jij de underdog bent. Met de terugknop in de
  onderbalk kun je terug door phases, beurten en battlerounds (vanaf game-over terug
  verwijdert het auto-gearchiveerde record weer). Model-abilities kunnen een **spell**
  zijn (`isSpell` + `castingValue` — verschijnen bij de spells in de hero phase) en/of
  **CP kosten** (`cpCost` — afvinken in companion trekt het van de teller af; bij
  once-per-battle verrekent de gebruik-knop de CP). CP-kosten kunnen op **alle**
  ability-soorten (model, faction/subfaction rule, enhancement, battleplan —
  gedeeld blok `cpCostHtml`/`wireCpCost` in editors.js); spell alleen op model-abilities.
  Scoren gebeurt in de End of Turn-phase per beurt-eigenaar
  (`game.scores[side][round][optKey]`); tactics van de actieve speler aan het einde van
  diens eigen beurt, max 1 stap per tactic per beurt (5 punten/stap, `scoredRounds`).
  Lopende stand in `.scoreline`; puntentelling in `calcScores`.
- **Scrollgedrag**: rerender/draw in companion, setup en database behouden de
  scrollpositie; alleen echte navigatie (phase/stage-wissel, editor openen/sluiten,
  laden) geeft `rerender(true)`/`draw(true)` mee voor naar-boven-scrollen.
- **Scorekaart & archief**: js/scorecard.js bouwt het game-record, het eindscherm,
  tekst-export en PNG-export (handgetekend canvas — geen dependencies). Afgeronde
  games met battleplan worden automatisch in `state.data.gameArchive` gezet
  (synct mee); js/archive.js is het archiefscherm (route `archive`).
  - **Archief: lijst + tijdlijn** (Luc, 20-11-2026): geen groepering per soort meer. Twee weergaven
    (`view` in renderArchive): **Games** = alle records op `date` gesorteerd (nieuwste eerst, bij gelijke
    datum archiefvolgorde) met per maand een kopje `h3.arch-month#arch-m-YYYY-MM` (aantal + W-G-V), en
    op elke kaart een soort-chip (`kindOf`: Toernooi: naam / Teamtoernooi of Scrimdag: naam / Losse game).
    **Tijdlijn** (`timelineEl`) = totalen, per jaar → per maand een gestapelde balk winst/gelijk/verlies
    (ook lege maanden, gedimd) en onder de maand de toernooien/team-events (maand van hun eerste game)
    met W-G-V. Tik op een maand of event → Games-weergave, gescrold naar die maand (`jumpMonth`).
    Elke kaart heeft een regel `.arch-armies`: eigen leger (legernaam als die afwijkt van de faction,
    dan faction · subfaction) vs faction · subfaction van de tegenstander.
    Helpers `monthKey`/`monthName`/`wdl`/`kindOf` staan bovenin archive.js; CSS onder "Archief: chronologische lijst + tijdlijn".
  - **Basisgegevens van een archief-record zijn bewerkbaar** ('Gegevens bewerken' →
    `drawMetaEditor` in archive.js): datum, naam/faction/subfaction van de tegenstander,
    je eigen leger/faction/subfaction en het battleplan. Bij het wijzigen van de datum blijft
    de tijd staan, zodat games op dezelfde dag hun volgorde houden (waar de lijst-vergelijking
    op leunt). Let op: de statistieken groeperen op `player.army`, dus dat veld aanpassen
    verplaatst een game naar een ander leger.
  - **Archief-records zijn bewerkbaar**: in de archief-detail zet 'Scores bewerken' een
    werkkopie klaar (`editRec`) met per-ronde objective-punten (jij/tegenstander), tactics
    per ronde (klikbare R1-R5-chips → `scoredRounds`), endBonus-eigenaar en liferoot;
    `recomputeTotals(rec)` in scorecard.js herberekent `rec.totals` (zelfde formule als
    `calcSide`: som objectives + tactics×5 + endBonus). Opslaan vervangt het record in
    `gameArchive`. Liferoot is informatief (telt niet mee in het totaal).
- **Battleplans liggen bij een toernooi vooraf vast**: elk game-slot draagt
  `battleplanId`/`battleplanName`. Invullen kan bij het aanmaken (één keuzelijst per ronde,
  het aantal volgt het formaat) én later per game-regel op de toernooipagina. Bij het starten
  van die game zet companion `setupBattleplanId`, zodat de battle set-up hem al goed heeft
  staan. Het volledige battleplan (kaartje, twist, abilities, scoreschema) toont
  `js/battleplanview.js` — gedeeld met de Battleplan-knop in de companion-topbar (en de knop
  **Battleplans** op het startscherm: `openAllBattleplansModal`, lijst → detail), zodat je
  vooraf net zoveel ziet als tijdens het potje. ⚠️ Het aanmaakformulier zet
  `onBattleplansReady` zodat een late gamedata-lading alleen de keuzelijsten hertekent en
  niet het hele formulier (anders ben je je getypte naam kwijt).
- **Toernooien** (route `tournament`, js/tournament.js, ★ Toernooi-knop op home):
  een toernooi is een reeks **volledige companion-games voor één leger**.
  `state.data.tournaments = [{id,name,armyId,days,rounds,games:[{id,name,game,done,archivedId}]}]`.
  Aanmaken: naam, formaat (presets 1d/3g · 2d/5g · 3d/8g of aangepast) en een army uit de
  lijst → genereert N games "`<naam> game i`". Een game speel je via **`state.tournamentRef =
  {tid,gid}`**: renderCompanion kiest dan een **game-host** die op het toernooi-game-slot werkt
  i.p.v. `army.game` (zelfde `newGame()`-vorm; `host.get/set/clear`). Bij game-over wordt het
  record getagd met `tournamentId`/`tournamentName`/`gameLabel`, het slot `done`+`archivedId`
  gezet, en `goBack()` gaat terug naar het toernooi i.p.v. home. ⚠️ Normaal potje: bij game-over
  "terug" moet `army.game` gewist worden (host.clear) — toernooi-game niet (afgeronde game blijft
  op het slot staan). Het archief toont alles chronologisch (zie "Archief: lijst + tijdlijn"
  hieronder); een chip op `recCard` zegt of het een toernooi-, team- of losse game is. Voorbije toernooien staan
  in de Toernooi-tab ook achter een uitvouw. Nieuw icoon `trophy` in icons.js.
- Models in een army hebben een eigen `id`. Herbruikbare kaartjes komen uit de
  **gedeelde database** (picker "Kaartje uit de database" in set-up: faction-kaartjes +
  universal manifestations). `modelLibrary` in de userdata is **legacy** — wordt niet
  meer gevuld of gelezen, alleen nog genormaliseerd in storage.js voor oude data.
- **List-building (set-up)**: de set-up is een echte list-builder (2000 pt). Warscrolls in
  de DB dragen `points`, `reinforceable`, `unique`, `keywords` en `regimentOptions`
  (geïmporteerd uit BSData — zie hieronder). Een leger bestaat uit **regiments**:
  `army.regiments = [{id}]` (of `{id, ror:{name,points}}` voor een Regiment of Renown), en
  elk model in `army.models` heeft `regimentId` (""=auxiliary/terrain/manifestation),
  `isLeader`, `isGeneral`, `reinforced` en `inRoR`. Effectieve punten = `points ×
  (reinforced?2:1)`; manifestaties en faction terrain gratis; een RoR telt zijn vaste
  `ror.points` (de RoR-units zelf hebben `inRoR:true` → 0 pt). Pragmatische validatie
  (≤2000, 1 general, unique 0-1) als waarschuwingen. Companion leest gewoon de platte
  `army.models` — regiments zijn puur metadata. Toevoegen via de database-picker
  (`pickModel` in setup.js); manifestaties blijven lore-gedreven.
  **Volgorde in het roster** (`renderRoster`): het regiment van de general staat altijd bovenaan
  (gesorteerd op `generalRid`), daaronder de overige gewone regiments, dan Auxiliary units,
  Faction terrain en als laatste de Regiments of Renown. **Max 1 RoR**: `addRoR` weigert een
  tweede (alert) en de toevoeg-knop verdwijnt zodra er één RoR in het leger zit.
- **Leider van een regiment weghalen**: de prullenbak bij een leider verwijdert **alleen die
  hero**; het regiment en zijn units blijven staan (je wisselt vaak alleen van hero). Zo'n
  regiment heet dan "Regiment zonder leider", toont een inline waarschuwing plus een knop
  **Leider kiezen** (picker gefilterd op heroes), en `rosterWarnings()` meldt het met de units
  erbij. Het hele regiment weg doe je met **Regiment verwijderen** op de regimentskaart.
  `canTakeInRegiment(undefined, unit)` staat alles toe, dus units toevoegen blijft werken
  zolang er geen leider is.
- **Regiment-opties** (welke units een hero in zijn regiment mag): geïmporteerd uit BSData
  (Battle-Profiles-sectie van de faction-`.cat`: `modifier add/category/force` → `affects`-id
  → keyword óf specifieke named unit). Per warscroll opgeslagen als `regimentOptions:
  [{names:[...], max}]`. De unit-picker in een regiment filtert hierop
  (`canTakeInRegiment`, geport van Sigdex' `matchesRegimentOption`): keyword-opties gelden
  voor niet-heroes, heroes alleen via een specifieke named-optie (max 1). Geen opties bekend
  → alles toestaan (pragmatisch). Een checkbox "Toon alle units (negeer regiment-opties)"
  in de picker laat de filter los. De import is geport van AjSchaff/Sigdex; scripts in
  `ko-import/` (`parse-regiments.mjs`, `driver-regiments.mjs`, `batch-merge-regiments.mjs`).
- **Punten op meer dan units**: `model.points` (warscrolls), `enhancement.points` (betaalde
  artefacts/heroic/monstrous traits) en `subfaction.points` (battle formations) zijn allemaal
  bewerkbaar in de database-editors. De list-builder telt ze mee: `pointsOf` voegt
  enhancement-punten per model toe (×2 geldt alleen voor de unit-punten, niet voor
  enhancements), en `subfactionPoints` (op het leger als `army.subfactionPoints`, gevuld vanuit
  de DB-subfaction, bewerkbaar in de set-up) telt apart mee. **Faction terrain kán punten kosten**
  (bijv. Zontari Endrin Dock 20) en telt dus mee op `m.points`; alleen `Manifestation` (en
  RoR-units, `inRoR`) zijn altijd 0.
  - **Terrein-companions** (`TERRAIN_COMPANIONS` in setup.js): sommige faction terrain-stukken
    brengen automatisch een warscroll mee die je níét los kunt kiezen — nu **Kharadron Overlords:
    Zontari Endrin Dock → Auto Endrin**. De companion wordt uit de faction-DB bijgeplaatst met
    `fromTerrain: true` en `points: 0`, staat ingesprongen onder z'n terrein in de roster, telt
    niet als auxiliary unit/drop, en verdwijnt zodra het terrein weg is. `pruneTerrainCompanions()`
    (synchroon, vóór het renderen) ruimt wezen én dubbelen op; `addTerrainCompanions()` (async, met
    `companionBusy`-vlag tegen dubbele adds bij gelijktijdige renders) plaatst ontbrekende bij —
    ook voor legers waar het terrein al in stond. `COMPANION_NAMES` filtert ze uit `pickModel`.
    Lookup gaat via genormaliseerde namen (`COMPANION_MAP`), dus spaties/hoofdletters maken niet uit. Geïmporteerd met `ko-import/driver-points.mjs` +
  `batch-merge-points.mjs` (match op naam; battle formations = de subfaction-namen uit factions.js).
  **Periodieke updates** uit de officiële core Battle Profiles-xlsx (punten + regiment-opties per
  warscroll) gaan via `ko-import/merge-battleprofiles.mjs` (REPORT/LOCAL/prod, backup
  `.bak-battleprofiles`): kolommen worden per faction-tabel dynamisch gedetecteerd (naam/points/
  regiment-opties verschuiven per faction), `✹`/`NEW`-prefixen en mee-gemergede unit-sizes (kale
  getallen in de naam) worden gestript, en `Scourge of Aqshy`-entries worden overgeslagen (nog geen
  warscrolls/tekst). Regiment-opties worden geparsed naar `{names,max}` (`0-N`→max N, `Any`→max 0,
  ` or ` splitst de namen); bij een cel-artefact (gedupliceerde/gemergede cel) wordt die hero's
  regiment-optie overgeslagen i.p.v. corrupte data te schrijven. Punten = leidende integer (negeert
  `(-20)`-delta's).
  **Lores kunnen ook punten kosten**: `lore.points` (op een spell/prayer/manifestation-lore, óók
  universal manifestation-lores) telt mee in `totalPoints` via `lorePoints()` (som van
  `army.spellLore/manifestationLore/prayerLore .points`). Geïmporteerd met
  `ko-import/batch-merge-lorepoints.mjs` (faction-blobs op kind+naam, universal-blob op naam;
  bron `lore-points.json`). Bewerkbaar in de lore-editor; in het roster-overzicht staat het puntental bij de lore.
- **Punten geijkt op de officiële Battle Profiles (April 2026)**: de BSData-import is
  vergeleken met de officiële GW Battle Profiles-PDF. De hero/unit-tabellen in die PDF
  zijn visueel opgemaakt (verticaal gecentreerde cellen) en laten zich niet betrouwbaar
  regel-voor-regel uit tekst parsen — daarom is per faction met `pdftotext -table` +
  faction-scoping + multi-kandidaat-matching vergeleken (scripts in `ko-import/`, output
  naar `$TEMP`). Dat leverde **44 echte puntcorrecties** op (vooral Cities of Sigmar,
  Daughters of Khaine en Sylvaneth — nieuwe battletomes; toegepast met
  `batch-apply-points.mjs`). De schone TYPE/NAME/POINTS-tabellen onderaan elke faction
  parsen wél betrouwbaar en zijn gebruikt voor enhancement-categorie + punten
  (`batch-merge-enhtypes.mjs`, incl. de 12 Monstrous Traits). **Regiment-opties staan in
  die PDF in dezelfde ongriijpbare cellen en komen dus uit BSData** (de gestructureerde
  transcriptie); per-warscroll bewerkbaar in de model-editor.
- **Regiment-opties + hero-keywords uit het officiële Excel**: de PDF is door Luc naar
  Excel omgezet; dat parst wél schoon (nette kolommen). `ko-import/` parst het tot
  `excel-data.json` en `batch-merge-excel.mjs` zet per faction de **regiment-opties** op
  elke hero (autoritatief, incl. "0-1 X", "Any X", "X or Y", "non-Monster Skink") en de
  **hero-keywords** (`model.heroKeywords`, bijv. "Guild Officer", "Favoured Spawning") —
  afgeleid uit de notes ("This Hero can join an eligible regiment as a X"). Units krijgen
  hun keywords aangevuld met de RELEVANT KEYWORDS + de factienaam. Hierdoor matchen
  hero-specifieke opties ("0-1 Guild Officer") nu de juiste hero's.
- **Losse faction-update uit een Battle Profiles-xlsx** (bijv. nieuwe GHB-points/regiment-opties
  voor één faction): `ko-import/parse-hos-excel.mjs` leest een xlsx rechtstreeks (eigen mini
  zip+XML-parser, cross-platform: `unzip` op Linux/Pi, `Expand-Archive` op Windows) →
  `{heroes:[{name,points,options,granted}], units:[{name,points,keywords}]}`. `merge-hos-excel.mjs`
  zet daarmee **points**, **regimentOptions** + **heroKeywords** (heroes) en vult **keywords** aan
  (units) in de faction-blob. Match op genormaliseerde naam **met pre-komma-alias** (DB gebruikt
  korte vormen: "Dexcessa" ↔ xlsx "Dexcessa, the Talon of Slaanesh"). Modi: `DRY=1` (alleen parsen),
  `REPORT=1` (lezen+matchen, niet schrijven), `LOCAL=1` (login op :3100), of op de Pi (token uit
  db.json, backup `.bak-hosexcel`); `XLSX=<pad>` wijst het bestand aan. "Scourge of Aqshy"-varianten
  en Warhammer-Legends-units (Hellflayer/Hellstriders/Seeker Chariot) worden niet gematcht — die
  staan niet in BSData. Voor een andere faction: kopieer en pas de `FACTION`-constante + xlsx aan.
- **RoR en enhancements** (Army Composition 3.5, GHB 4.1; Luc 24-12-2026): enhancements uit faction
  rules mogen niet op een unit in een Regiment of Renown, tenzij die unit een keyword heeft gelijk aan de
  faction-naam; universal enhancements wel. `rorMayUse(enh, model, army)` in enhancements.js, gebruikt in
  `enhancementFits(enh, model, army)` (picker) en `rosterWarnings` (waarschuwing). RoR-units hebben in
  de set-up een eigen Enhancements-knop (`renderRoR`).
- **Scourge of Ghyran (SoG) verwijderd**: met het nieuwe General's Handbook vervielen de SoG-opties.
  Sigdex flagt SoG via een BSData-conditie (`condition instanceOf … childId="f079-501a-2738-6845"`,
  zie `parseIsSoG`). In onze DB kwam SoG uitsluitend voor als **warscrolls** met "(Scourge of Ghyran)"
  in de naam (38 stuks; geverifieerd 1:1 tegen die BSData-flag). Verwijderd met
  `ko-import/remove-sog.mjs` (REPORT/LOCAL/prod, backup `.bak-sog`). `investigate-sog.mjs` +
  `driver-sog-units.mjs` leiden de autoritatieve SoG-warscroll-lijst af uit BSData.
  **SoG-enhancements/battle formations/lores** zaten óók in de DB, maar onder hun gewone naam (geen
  "Ghyran" in de naam). Die zijn geïdentificeerd via de **core Battle Profiles-xlsx** (kolom NOTES =
  "Scourge of Ghyran" i.p.v. "Faction Pack: X"): `ko-import/parse-sog-enh.mjs` (TYPE=C, NAME=K,
  NOTES=U; faction uit kolom-A-titel) + `remove-sog-enh.mjs` matchen op genormaliseerde naam in
  `enhancements` (heroic/monstrous trait, artefact, mark, skyvessel upgrade, big name), `lores`
  (spell/prayer/manifestation) én `subfactions` (battle formations, gekeyd op naam). 107 entries
  verwijderd over alle facties, **Hedonites of Slaanesh overgeslagen** (net opnieuw geïmporteerd).
  Bestaande legers behouden hun kopie; SoG is alleen niet meer toe te voegen.
  **SoG-battle formations** waren daarbij gemist (twee per faction): op 09-10-2026 alsnog
  weggehaald, 38 in 19 facties, uit de database én `AOS_FACTIONS`. Controle:
  `ko-import/audit-sog-formations.mjs` (BSData-conditie `f079-501a-2738-6845` per formation);
  weghalen: `remove-sog-formations.mjs`. Geen enkel leger of archief-record gebruikte ze.
  **24-12-2026 nog 57 SoG-enhancements** gevonden die de xlsx-methode had gemist (o.a. de Slaanesh-
  traits Master of Temptation/Celebrity Warlord/The Need For Perfection, KO Spell in a Bottle): op
  Lucs verzoek ("alle Ghyran-sets weg") verwijderd met `ko-import/remove-ghyran-sigdex.mjs`, dat de
  Sigdex-groepsnamen "(Scourge of Ghyran)" gebruikt (enhancements, formations, lores; een naam die
  bij dezelfde faction ook in een basis-/Aqshy-groep staat blijft). Geen leger gebruikte ze.
  `add-from-sigdex.mjs` slaat die groepen al over, dus de sync zet ze niet terug.
- **Scourge of Aqshy (SoA)**: de opvolger van SoG (zelfde mechaniek). In **3 batches** zijn nu
  **alle 23 faction-PDF's** ingevoerd met `ko-import/seed-soa.mjs` (+ `data-soa/<faction>.json` per
  faction): batch 1 = 7 Order-facties (Cities, Fyreslayers, Idoneth, Kharadron Overlords, Seraphon,
  Stormcast, Sylvaneth); batch 2 = 7 Chaos-facties (Blades of Khorne, Disciples of Tzeentch,
  Hedonites of Slaanesh, Helsmiths of Hashut, Maggotkin of Nurgle, Skaven, Slaves to Darkness);
  batch 3 = 9 Death/Destruction-facties (Flesh-eater Courts, Nighthaunt, Ossiarch Bonereapers,
  Soulblight Gravelords, Gloomspite Gitz, Ironjawz, Kruleboyz, Ogor Mawtribes, Sons of Behemat).
  Totaal **46 warscrolls** (2 per faction, naam met suffix " (Scourge of Aqshy)" zodat ze niet
  botsen met de basis-warscrolls), **123 enhancements** en enkele lores (o.a. Fyreslayers' Vulkyn
  Gifts, Gloomspite's Lore of the Little Waaagh!, Sons of Behemat's Brodd's Bellows). Het script
  hergebruikt de mapping van `parse-faction.mjs` (type/phases/abilities). Alles krijgt `soa: true`
  (idempotent: een herseed vervangt per faction eerdere SoA-entries — `getShared` → filter `!soa`
  → concat → `setShared`). PDF-tekst is uit de PDF gehaald via de Read-tool (die de-columniseert;
  `pdftotext -layout` interleavet de kolommen); punten uit de June Battle Profiles-xlsx (SoA-rows
  daar zijn gegarbled → raw-row lookups op "Scourge of Aqshy … 1 <points>"). De "unique
  enhancement"-types (bijv. Scars of War, Brazen Mutation, Noble Pursuit, Brutal Beasts) krijgen
  een `forTypes`-lijst (via `FORTYPE_MATCH` in de seed) zodat `enhancementFits` ze toont bij de
  juiste model-types/keywords; `forType` blijft het label. **Monster-only monstrous traits**
  (Ironjawz Brutal Beasts, Kruleboyz Kunnin' Creatures, Ogor Well-Fed Beasts, SoB Cracked Heels)
  gebruiken category `"other"` + `forType`→`["Monster"]` (matcht zowel non-hero monsters via type
  als hero-monsters via het MONSTER-keyword; category `"monstrousTrait"` zou non-hero monsters
  missen). Enkele SoA-units hebben **weaponOptions** (gestructureerde array, niet los tekstveld):
  Ironjawz Brutes' Gore-choppa (`optional`), Huskard on Thundertusk's 1-of-3 ranged (`grouped`).
  Modi: `REPORT=1` (dry), `LOCAL=1` (login op :3100), of op de Pi `node seed-soa.mjs` (token uit
  db.json, backup `.bak-soa-content`). Prod-seed = alleen de batch-json's + `seed-soa.mjs` naar
  `/tmp/soa3` scp'en, daar draaien, verifiëren via de live API, opruimen.
  - **SoA is compleet en geverifieerd tegen BSData** (de bron die Sigdex toont — sigdex.io zegt
    zelf "It only displays data from BSData"). BSData tagt SoA-content met de publicatie
    **`9e18-bb03-7b60-d4ff`** ("Scourge of Aqshy"), maar **inconsistent**: warscrolls herken je
    betrouwbaarder aan het naam-achtervoegsel "(Scourge of Aqshy)", enhancement-groepen aan de
    publicationId. `ko-import/audit-soa.mjs` (veld-voor-veld diff) en `audit-soa-complete.mjs`
    (compleetheid) doen die vergelijking; `seed-soa-missing.mjs` vulde de gaten aan.
    De 23 PDF-batches misten **Lumineth Realm-lords** en **Daughters of Khaine** (2 warscrolls +
    6 enhancements elk) — die zijn uit BSData bijgeplaatst. BSData had **geen punten voor
    SoA-enhancements**; op 10-10-2026 zijn alle 135 SoA-enhancementpunten naast Sigdex gelegd en
    de 9 afwijkende (o.a. die van Lumineth/DoK) gelijkgetrokken (`fix-soa-enhancement-points.mjs`). Twee namen zijn gelijkgetrokken met BSData ("Kurnoth Hunters with
    **Kurnoth** Greatswords", "Infernal Enrapturess**, Herald of Slaanesh**"); de Kurnoth Hunters
    heten sinds okt 2026 weer naar Sigdex ("with Greatswords", zie `rename-warscrolls-sigdex.mjs`). Let op: BSData
    bevat ook echte fouten (OBR "Reaper**'** Blades" mist een s) — niet blind overnemen.
- **Nieuw battletome voor een BSData-faction** (bijv. Ogor Mawtribes, Aug 2026): als BSData
  (`age-of-sigmar-4th`) het nieuwe boek al heeft, ververs je de hele faction-blob met
  `ko-import/refresh-ogor.mjs` (kopieerbaar sjabloon per faction: zet de `FACTION`-constante).
  Het herbouwt warscrolls (`parse-faction`, punten/keywords/reinforce/unique/regiment-opties via
  `parseFactionUnits`, weapon-opties via `parseFactionWeaponOptions`), battle traits + battle
  formations + enhancements (`parseEnh`) en de lores (`parseLores`+`factionLoreNames`). Het
  **vervangt** de base-content maar **bewaart `soa:true`-entries** (SoA-warscrolls/enhancements)
  en sluit de BSData "(Scourge of Aqshy)"/"(Scourge of Ghyran)"-varianten uit. Big Names (de
  "other"-enhancements onder de Warlord) krijgen `forType`/`forTypes` "Hero". De **battle-formation-
  namen in `AOS_FACTIONS`** (factions.js) moeten mee bijgewerkt worden (anders matcht de auto-import
  bij subfaction-keuze niet). De **Armies of Renown** ververs je met `ONLY="<faction>" node
  driver-aor.mjs` — die filtert op die factie en **merget** in de bestaande `armiesofrenown`-blob
  (andere facties blijven staan). `loresBySuffix` matcht nu ook de nieuwere BSData-lorenaam-vorm
  "<Keyword> <Kind> Lore" (bv. "Alfrostun Prayer Lore") naast "<Kind> Lore: <AoR>". Modi/prod-flow
  als seed-soa (REPORT/LOCAL/Pi; backups `.bak-ogor-refresh` + `.bak-aor`). ⚠️ AoR-enhancements die
  via universele artefact/heroic-links lopen (geen eigen inline groep) worden niet opgepikt — geldt
  voor de meeste AoR's, geen boek-specifieke regressie.
- **Regiment-opties matching** (`canTakeInRegiment` in setup.js): een unit past als de
  optie-naam de hele keyword is (ook met spatie, bijv. `KHARADRON OVERLORDS`), óf — voor een
  compound van losse keywords — als alle woorden los in de keywords zitten, óf de exacte
  unit-naam matcht (named heroes). Heroes mogen alleen via een named-optie (max 1). Bij een
  overtreding verschijnt een waarschuwing in `rosterWarnings`. De regiment-opties zijn per
  warscroll bewerkbaar in de model-editor (lijst van keywords/unit-namen + max).
- **Maximum per regiment-optie** (`regimentSlots` in setup.js): `canTakeInRegiment` zegt alleen
  óf een unit past; `regimentSlots(leader, units)` verdeelt de units over de opties met hun
  `max` (een Skyvessel past ook onder "Kharadron Overlords"/onbeperkt, dus we zoeken de verdeling
  met de meeste geplaatste units — alles proberen, regimenten zijn klein). Resultaat: per optie
  de units, plus `full` (past wel, maar geen plek meer) en `noMatch`. Gebruikt op drie plekken:
  chips op de regimentskaart ("Skyvessel 1/1", goud = vol, rood = erover), een rode markering op
  de unit die te veel is, de unit-kiezer (`restrict` mag een tekst teruggeven → unit uitgegrijsd
  met de reden, alleen kiesbaar met "toon alle") en `rosterWarnings`.
- **Maximaal 3 units per regiment, 4 in dat van de general** (`regimentMax`; alles naast de
  leider telt, ook regimental heroes). Zelfde drie plekken: een "Units 3/3"-chip, een rode
  markering op de units boven het maximum, en in de kiezer "regiment vol" bij elke unit.
- **Regiments of Renown in de database**: de `regimentsofrenown`-blob heeft een eigen
  weergave in het database-scherm (`drawRoR`/`buildRoREditor` in database.js). RoR staan
  niet onder elke faction, maar onder een eigen pseudo-faction `ROR_VIEW` ("★ Regiments of
  Renown"), als laatste optie in de faction-keuzelijst — daar staan álle RoR bij elkaar.
  Kies je die optie, dan toont `drawInner` alleen die sectie (geen faction-blob nodig). Daar kun je RoR **bekijken, toevoegen, bewerken en verwijderen** (naam,
  punten, toegestane facties via checkboxes, units en de RoR-eigen **regels/abilities**).
  Units kies je via een **warscroll-picker** (`pickWarscroll` in database.js, faction naar
  keuze): die zet zowel `unit.name` als het volledige `unit.model` (warscroll met stats),
  zodat de RoR-units met stats in een leger belanden. Vrij een naam typen kan dus niet meer —
  een unit is altijd een gekoppelde warscroll. Eigenaarschap via `addedBy` zoals andere
  entries. De RoR-regels
  zijn uit BSData geïmporteerd (`Regiments of Renown.cat`, profiles met Timing/Declare/
  Effect/Keywords → `ko-import/batch-merge-ror-abilities.mjs`). In de list-builder is de
  RoR-kaart klikbaar (`showRoRRules`): dat opent een popup met de RoR-regel(s) — los van de
  warscroll-popups van de units. `addRoR` zet de abilities mee op `reg.ror` zodat de popup
  ook midden in een potje werkt.
- **Warscrolls die alleen in een RoR bestaan** (`model.rorOnly`, gezet door
  `ko-import/mark-ror-only.mjs`): Gotrek Gurnisson, Lorai, Mask of the Deceiver, Outlaw Cannonade
  Cogford (Rogue Engine) en Outlaw Conqueror Cogfort (Cogfort Raiders). Ze staan niet in een
  faction-blob, alleen als `unit.model` in de `regimentsofrenown`-blob. In het RoR-scherm van de
  database zijn de units klikbare chips (warscroll-popup, "alleen in RoR"); de RoR-editor heeft
  per unit **Warscroll bewerken** (`editRoRWarscroll`, gewone `buildModelEditor`, auto-save) en
  **Eigen RoR-warscroll maken**. De zoekfunctie vindt RoR-warscrolls op naam en ability. ⚠ Een
  leger houdt een kopie: een wijziging hier geldt voor RoR's die je daarna aan een leger toevoegt.
- **Regiments of Renown**: vaste warbands uit BSData (`Regiments of Renown.cat` voor units +
  abilities, `Age of Sigmar 4.0.gst` voor punten + toegestane facties — gekoppeld via de
  forceEntry-id). Opgeslagen in de gedeelde blob **`regimentsofrenown`**
  (`{list:[{name, points, allowedArmies, units:[{name,count,model}]}]}`); de `model` is een
  volledige warscroll-kopie, opgelost uit de faction-DB's, zodat companion ze gewoon kan
  tonen. In de set-up kies je een RoR (gefilterd op faction); de units komen als een vast,
  niet-bewerkbaar regiment in het leger.
- **Armies of Renown**: een alternatieve manier om een faction te spelen — eigen faction
  rules (battle traits), eigen enhancements, eigen spell/prayer/manifestation-lores en een
  beperkte unit-keuze. Uit BSData: de per-faction extra `.cat`'s (bv. `Daughters of Khaine -
  Zainthar Kai.cat`), naast `<Faction>.cat` en `<Faction> - Library.cat` (Path to Glory /
  Big Waaagh! / [LEGENDS] / Allies worden overgeslagen of leveren niets op). Geïmporteerd met
  `ko-import/driver-aor.mjs` (zelfstandig: factienamen-lijst inline, lores uit de gedeelde
  `Lores.cat` op naam-suffix `… Lore: <AoR>`) naar de gedeelde blob **`armiesofrenown`**
  (`{list:[{faction, name, rules, enhancements, lores, units:[namen]}]}`). Battle traits =
  de Ability-profielen onder `Battle Traits: <naam>`; enhancements = de subgroepen
  `Artefacts of Power/Heroic Traits/Monstrous Traits: <naam>`; **units** = de entryLinks
  getagd met de ALL-CAPS army-categorie (substring-match op de AoR-naam, want de categorie
  mist vaak "The"/bezit-s). Twee Idoneth-AoR's taggen units anders → 0 units = "geen
  beperking" (alle faction-units toegestaan).
  - **Database**: de faction-keuze is een **uitklapbare lijst** (`renderDatabase` →
    `.faction-picker`, achter een `.faction-toggle`-knop). De lange lijst is **standaard
    ingeklapt** (`pickerOpen=false`) en toont alleen de huidige keuze; klik op de knop klapt
    'm uit en na het kiezen van een faction/AoR/RoR klapt 'ie weer dicht. Klik op een faction
    = standaard versie; klik op de chevron toont de Armies of Renown (+ "Standaard <faction>").
    Een AoR kiezen toont read-only z'n rules,
    enhancements, lores en toegestane units (`drawAoRView`, units opgelost uit de faction-DB,
    klikbaar naar de model-popup). RoR staat als pseudo-faction onderaan.
  - **Set-up**: bij een faction kun je een **Army of Renown** kiezen (`army.aor`,
    `applyArmyOfRenownDefaults`). Dan worden de faction rules vervangen door de AoR-battle-
    traits, is de enhancement-pool (`loadFactionEnhancements`) die van de AoR, biedt de
    lore-picker (`showLorePicker`) de AoR-lores, en is de unit-picker (`pickModel`) **strikt**
    beperkt tot de AoR-units (universal manifestations blijven kiesbaar). AoR en subfaction
    sluiten elkaar uit; van faction wisselen wist `army.aor`. Companion leest gewoon
    `army.factionRules` + `army.models`, dus AoR werkt daar automatisch.
  - **Sigdex-sync van de AoR's** (28-12-2026, `ko-import/sync-aor-sigdex.mjs`, REPORT/prod, backup
    `.bak-aorsync`): battle traits, enhancements (zonder Scourge-varianten), lores en de unitlijst (incl.
    Scourge of Aqshy-units, zonder Ghyran) komen uit Sigdex; ontbrekende AoR's erbij, verdwenen weg; bij
    opgeslagen legers met `army.aor` worden de battle traits vervangen als de kopie nog gelijk is aan de
    oude tekst. Velden: `alsoFactions` = andere factions waar AoR-units vandaan komen (Legions of Nagash,
    Big Waaagh!, The Duardin Ascendant, Ironsunz, Throngankor Alliance) — `pickModel` en `drawAoRView`
    laden die faction-databases erbij; `legends: true` (Sigdex `legends`, White Dwarf-AoR's) — alleen
    kiesbaar met "Toon Warhammer Legends-units", met "(Legends)" in de keuzelijst, rosterwaarschuwing en
    Legends-chip in de database. Vergelijken zonder schrijven: `aor-compare-all.mjs`. Dbsync meldt AoR-
    wijzigingen nog steeds als handwerk; afhandelen = dit script draaien en de items afvinken
    (`mark-handwerk-aor.mjs` als voorbeeld). **Sinds 28-12-2026 draait dbsync dit script zelf** bij elke
    AoR-wijziging bij Sigdex (geen handwerk meer).
  - `add-aor-units.mjs` matcht `battleProfile.armyOfRenown` nu ook zonder lidwoord ("Iron March" =
    "The Iron March"); zo kwamen op 28-12-2026 de Immolator en Linebreaker Cogfort (aorOnly) erbij.
  - **AoR-only warscrolls** (bijv. "Legion of the First Prince Bloodletters", "Allies of the Free
    Cities Vulkyn Flameseekers") staan in de faction-blob met `aorOnly: "<AoR-naam>"` en in de
    `units` van die AoR. `pickModel` (setup) en de kaartjes-kiezer van de tegenstander (companion,
    via `opp.aor`) tonen ze alleen in die AoR. Het Database-scherm toont de chip "Alleen in …".
    Ze komen uit `ko-import/add-aor-units.mjs` (Sigdex `battleProfile.armyOfRenown`). dbsync draait
    dat script mee als een AoR-unit bij Sigdex verandert. `replace-faction-from-sigdex` laat ze staan.
- **Hedonites of Slaanesh = nieuw battletome (juni 2026)**: deze faction is níét uit BSData
  geïmporteerd maar uit het nieuwe boek (Word-transcriptie). `ko-import/parse-hos.mjs` bouwt een
  ordered-block model (paragrafen + tabellen) uit `word/document.xml`; `ko-import/driver-hos.mjs`
  parst dat naar battle traits (factionRules), battle formations (subfactions: Depraved Carnival,
  Godseeker Cavalcade, Artisans of Torment, Lurid Dreamers — ook bijgewerkt in `AOS_FACTIONS`),
  heroic traits + artefacts (enhancements), spell- + manifestation-lore en 28 models (25 warscrolls
  + 3 faction-manifestations). Stats komen uit de MOVE/HEALTH/SAVE/CONTROL- (of …/BANISHMENT voor
  manifestations) tabel, wapens uit de RANGED/MELEE WEAPONS-tabel, abilities uit timing-tabel +
  Declare/Effect/KEYWORDS. **Punten staan niet in het battletome** → per naam (tolerant: "of
  slaanesh"/"the" gestript) overgenomen uit de bestaande blob; nieuwe/hernoemde units hebben (nog)
  geen punten. Bij een nieuw boek voor een andere faction: dezelfde aanpak. De twee Hedonites
  Armies of Renown (The Decadent Host, Court of the Godlings) en twee Regiments of Renown
  (Mist-clad Revellers, The Accursed Reflection) uit het boek zijn met `driver-hos-aor.mjs`
  resp. `driver-hos-ror.mjs` in de `armiesofrenown`/`regimentsofrenown`-blobs gezet (roster-opties
  → unit-lijst via keywords; RoR-punten staan niet in het boek → 0, handmatig aan te vullen).
- **Warhammer Legends**: units die BSData tagt met de publicatie **`9dee-a6b2-4b42-bfee`**
  ("Warhammer Legends") krijgen `model.legends = true` en een rode **Legends-chip** in de
  model-popup, de database-kaart, de set-up-roster én de unit-picker (zoals Sigdex ze badget).
  Ze zijn niet legaal in matched play. Gezet door `ko-import/fix-broad.mjs` (54 units);
  `ko-import/add-legends.mjs` plaatste de ontbrekende units alsnog bij (10 Hedonites).
  ⚠️ De tagging in BSData is **selectief, niet categorisch**: Hellflayer, Seeker Chariot,
  Hellstriders en Bladebringer on Exalted Chariot zijn géén Legends (Sigdex badget ze ook niet),
  terwijl Exalted Chariot en de andere Bladebringers dat wél zijn — dus altijd op de tag afgaan,
  niet op "hoort bij dezelfde modelgroep". Ook: "The Thricefold Discord" (Legends, Infantry) is een
  ándere unit dan "Thricefold Discord" (Hero) — matchen op exacte naam, niet op lidwoord-alias.
  **Twee schakelaars, bewust met verschillende default:**
  - **Set-up, per leger**: `army.showLegends` (standaard **false** — je bouwt een legale lijst) via
    een checkbox in de Leger-kaart; `pickModel` filtert Legends-units eruit als die uit staat. Zit
    er tóch een Legends-unit in het leger, dan geeft `rosterWarnings` een waarschuwing.
  - **Database, per apparaat**: `showLegends` uit `localStorage["aoscomp_db_legends"]` (standaard
    **true** — de database is een naslagwerk, je wilt alles kunnen opzoeken; synct bewust niet, net
    als de companion-modus-voorkeur). Filtert zowel `drawModels` als de zoekresultaten (`pushModel`).
    `pickWarscroll` (RoR-samenstelling) filtert bewust **niet**: een RoR mag Legends-units bevatten.
- **Brede data-audit tegen BSData**: `ko-import/audit-all.mjs` vergelijkt de hele gedeelde database
  met BSData (units, punten, stats, wapens, abilities, keywords, enhancements, faction rules,
  battle formations, Legends) en schrijft `/tmp/audit-all-out.json`; `fix-broad.mjs` voert de
  eenduidige correcties door (backup `.bak-broadfix`). ⚠️ Let op bij het interpreteren: veel
  "ontbrekende" units zijn in werkelijkheid **korte namen bij ons** (DB "Dexcessa" vs BSData
  "Dexcessa, the Talon of Slaanesh"); die niet blind hernoemen, want `canTakeInRegiment` matcht
  named heroes op de exacte naam. BSData bevat ook echte fouten (OBR "Reaper' Blades",
  HoS "Bestial Onslaughted"/"Blissbrew Homonculus").
  **Korte namen zijn inmiddels gelijkgetrokken** met `ko-import/rename-shortnames.mjs` (8 stuks:
  Dexcessa, Sigvald, Synessa, Syll'Esske, Glutos Orscollion, Infernal Enrapturess, Brokk Grungsson,
  Skragrott) — het script plakt alléén het BSData-achtervoegsel achter ónze schrijfwijze, zodat
  bv. de krullende apostrof in "Syll’Esske" behouden blijft, en slaat SoG/SoA-varianten over.
  Daarvóór is `canTakeInRegiment` (+ de AoR-unitfilters in setup.js/database.js) tolerant gemaakt
  via `nameAlias()`, dat ook op het deel vóór de komma vergelijkt — anders breken regiment-opties
  die de korte vorm gebruiken. ⚠️ **Hernoemen kan duplicaten maken** als de volledige naam al
  bestond; `ko-import/dedupe-models.mjs` ruimt dubbele warscrolls op (houdt de versie die het best
  bij BSData past) en vond ook al langer bestaande dubbelen (Trugg, Kragnos).
  ⚠️ **Ward is een vals alarm in de audit**: `parse-faction.mjs` leest ward uit een
  `Ward (X+)`-categoriekeyword, maar BSData modelleert 'm bij veel units anders — Sigdex tóónt de
  ward wel (Shalaxi Helbane: Control 5 · 5+ · Save 4+). Onze ward-waarden zijn dus correct en moeten
  **niet** naar BSData "gecorrigeerd" worden.
  **Verouderde warscrolls** zijn bijgewerkt met `ko-import/fix-warscrolls.mjs` (15 units, expliciete
  lijst, backup `.bak-warscrolls`): het vervangt alleen wapens + abilities uit BSData en laat stats,
  punten, keywords, regiment-opties en flags staan. Twee details die dat script bewust doet:
  (1) bij een gelijke genormaliseerde naam houdt het **onze** schrijfwijze aan — BSData gebruikt
  rechte apostrofs en Title Case ("Master Of The Revels", "Commander's Rifle"), wat anders als
  nep-wijziging binnenkomt; (2) abilities in `KEEP_ABILITIES` (nu "Beast", onze eigen conventie voor
  het Beast-keyword) blijven behouden.
  Wat ná die ronde nog als verschil binnenkomt is allemaal **verklaard en bewust zo**: BSData-typo's
  ("Reaper' Blades", "Bestial Onslaughted", "Blissbrew Homonculus"), onze "Beast"-abilities, de
  SoA-Gatebreaker (Longshanks/Son of Behemat staan bij BSData elders), en twee FEC-abilities
  ("A Majestic Menagerie", "Banishing Liturgy") die wél in BSData staan maar op een andere entry —
  `parseFaction` slaat namelijk dubbele unit-namen (loadout-varianten) over.
- **Paragon-keyword**: warscrolls met het `Paragon`-keyword (Hedonites of Slaanesh) krijgen op hun
  kaartjes een opvallende paarse **Paragon-chip** (`.chip.paragon`) — in de model-popup
  (`modelview.js`), de database-kaart (`drawModels`) en de set-up-roster (`modelRow`). Detectie:
  `m.keywords` bevat "paragon".
- **Weapon options** (`js/weaponoptions.js`): sommige warscrolls hebben een `m.weaponOptions`-array
  (uit BSData, geport van Sigdex' `parseModels`): per optie `{ name, type:'optional'|'grouped', max,
  replaces:[wapennamen], group, modelGroup, groupSize }`. **optional** = los maximum (`max`, ×2 bij
  reinforced), vervangt een default-wapen; **grouped** = kies binnen een groep (budget = `groupSize`,
  ×2 reinforced). De keuze van de speler staat op `m.weaponLoadout = { [optienaam]: aantal }`.
  In **set-up** is er per unit een **Wapenopties**-knop (`showWeaponOptions` in `setup.js`) met
  +/−-tellers (grouped-keuzes delen één budget). In **companion** + de model-popup filtert
  `filterWeapons(weapons, m)` (in `modelview.js` + `companion.js`): een optiewapen met aantal 0 wordt
  verborgen, gekozen opties krijgen een `count` (getoond als "N× wapen"); default/basiswapens blijven
  altijd staan. Zónder ingestelde loadout blijft alles staan (achterwaarts compatibel).
  Geïmporteerd met `ko-import/parse-weaponoptions.mjs` + `driver-weaponoptions.mjs` (DRY-validatie) en
  `batch-merge-weaponoptions.mjs` (match op naam; DRY/LOCAL/prod). 4e editie heeft weinig opties
  (~34 units over alle facties).
- **Model types & ward**: `m.type` ∈ Hero/Named hero/Infantry/Cavalry/Beast/Monster/
  Warmachine/Faction terrain/Manifestation; `m.ward` is `""` (geen) of `"6+"`…`"2+"`.
- **Manifestaties zijn lore-gedreven**: je voegt ze niet los toe aan je leger, maar bij
  het importeren van een manifestation-lore (database → "Naar dit leger") worden de
  bijbehorende warscrolls automatisch in `army.models` gezet (`fromLore: true`); een
  andere lore kiezen of de lore verwijderen haalt ze weer weg. De koppeling komt uit de
  lore-entries ("Summon X" → warscroll "X", tolerante naam-match). De model-pickers
  weren type Manifestation. In de database staan manifestaties in twee aparte groepen
  (**Faction manifestations** / **Universal manifestations**, die laatste standaard
  ingeklapt) en zijn alleen ter inzage (geen "Naar dit leger"-knop).
- **Manifestations** zijn pas "in het spel" na summonen: `game.summoned[modelId]` wordt
  gezet via de Manifestations-sectie in beide hero phases. Niet-gesummende manifestations
  zijn onzichtbaar in alle stats- en ability-weergaven (helper `isActive`/`activeModels`
  in companion.js); gesummende krijgen overal een 💥 Destroyed-knop die ze weer uit het
  spel haalt tot de volgende summon. Daarnaast kan íéder model via het **units-menu**
  (topbar in companion) uit/aan de battle gezet worden (`game.disabled[modelId]`);
  `isActive` combineert beide. Extra velden (alleen bij dit type): `m.banishment`
  (score, getoond in beide hero phases) en `m.universal` — universal manifestations
  worden bij delen ge-upsert in de **universal-blob** (`models`-lijst, naast de universal
  lores) en zijn in de database bij iedere faction zichtbaar. Bij een universal
  manifestation lore kies je de spells uit die universal manifestation-models
  (picker in buildLoreEditor via `manifestationOptions`).
- Wapen-`attacks` is vrije tekst, net als damage/move: "2", "D3", "D6+1" enz.
  (`addToValue` in enhancements.js telt er netjes bij op).
- Beschrijvingen (abilities, rules, commands) respecteren regeleinden via
  `white-space: pre-line` in de CSS — geen <br>-injectie nodig.
- **Enhancements** zitten als volledig object op het model zelf (`model.enhancements`),
  toegevoegd vanuit de database in de model-editor (de pool komt uit `db.enhancements`
  van de faction). Er is géén `army.enhancements`-lijst meer (oude data wordt door
  `migrateModelEnhancements` omgezet: `m.enhancementIds` → `m.enhancements`, en
  `army.enhancements` verwijderd). In de database hebben enhancements geen "Naar dit
  leger"-knop meer. Categorieën artifact / heroicTrait / other (met `forType`).
  Je voegt enhancements toe via een **snelle picker-modal** per army-model
  (`showEnhancementPicker` in setup.js, knop "Enhancements (N)" in het overzicht) —
  niet meer in de model-editor (die is puur warscroll-velden). Models voeg je aan een
  leger toe **uit de database** ("Model toevoegen uit database"); nieuwe warscrolls
  maken vanuit een leger kan niet meer (alle warscrolls staan in de database).
- **Universal enhancements** staan in de blob `universal` als `enhancements`, met `universal:true`,
  `group` en `notInRoR`. Ze zijn bij elk leger kiesbaar, ook bij een AoR, en staan op deze plekken:
  - set-up: `loadFactionEnhancements`;
  - de enhancement-keuze voor de tegenstander en de lijst-import in companion;
  - `buildArmyFromList`;
  - het Database-scherm, met de chip "Universal · groep", en in het zoeken.
  `enhancementFits` weigert `notInRoR` op een model met `inRoR`.
- **Lores** kies je ook uit de database (`showLorePicker` in setup.js): spell/prayer uit
  de faction-blob, manifestation uit faction + universal. Zelf een blanco lore maken in
  een leger kan niet meer. Een manifestation-lore kiezen synct meteen de warscrolls
  (`syncArmyManifestations`, `fromLore`).
  Spell en manifestation lore zijn er alleen met een wizard, prayer lore alleen met een priest.
  Uitzondering: een enhancement met "manifestation lore you picked" in de beschrijving maakt de
  manifestation lore ook zonder wizard kiesbaar. Voorbeelden: Spell in a Bottle (KO), Fizzcap
  (Gloomspite) en Spell-Catcher Amulet (Tzeentch). In een potje (`renderLoresDisplay`, de
  hero phase) staat een gekozen manifestation lore er daarom altijd, zonder wizard-eis.
  Categorieën: artifact / heroicTrait / **monstrousTrait** / other. `enhancementFits`
  (enhancements.js) bepaalt geschiktheid op basis van het model-type én de keywords:
  een hero draagt naast "Hero" ook zijn eigen keyword-type (Infantry/Monster/…).
  Artifacts & heroic traits → elke "Hero" (Named heroes niet). **Monstrous traits → een
  "Hero" die ook het MONSTER-keyword heeft** (hero-monsters). "Other" geldt voor één of
  meer types: `enh.forTypes` (lijst; legacy `forType` wordt gemigreerd) — matcht op het
  model-type én op de keywords, zodat dezelfde enhancement voor meerdere unit-types kan
  gelden. De enhancement-editor heeft daarvoor type-checkboxes.
  Artifacts/heroic traits mogen alleen naar type "Hero" (Named heroes bewust niet — zo
  werken de spelregels). Stat improvements (`statMods`) worden in companion mode live
  verwerkt via `effectiveModel()` en gemarkeerd met ✦; bibliotheek-kaartjes en gedeelde
  kaartjes krijgen altijd `enhancementIds: []` mee (enhancements zijn leger-gebonden).
- **Gedeelde faction-database**: per faction één blob op de backend
  (`getShared`/`setShared`, key `faction:<naam>`), voor alle accounts lees- én schrijfbaar.
  Structuur: `{factionRules, subfactions: {<naam>: {rules}}, models, enhancements, lores}` —
  uitbreidbaar. Upsert op naam (case-insensitive; lores op kind+naam); localStorage als
  offline-cache.
- **Lores**: `LORE_KINDS` in factions.js koppelt kind (spell/manifestation/prayer) aan het
  army-veld. Gedeelde lores krijgen een `kind`-veld. **Universal manifestation lores**
  (`lore.universal`) staan in een aparte gedeelde blob (key `universal`) en zijn in de
  database bij iedere faction zichtbaar/kiesbaar; spell, prayer en faction manifestation
  lores horen bij de faction-blob.
- **Wie mag de database wijzigen**: alleen de **superadmin** (Luc) en door hem **aangewezen
  db-editors** kunnen de gedeelde database aanpassen (toevoegen/bewerken/verwijderen). De lijst
  editors staat in de gedeelde blob **`dbeditors`** (`{editors:[namen]}`). In database.js
  wordt `dbEdit = user.isAdmin || dbeditors.includes(user.name)` berekend; bij `false` is het
  database-scherm read-only (geen bewerk/verwijder/toevoeg-knoppen, wel "Naar dit leger").
  In **Accountbeheer** (app.js, alleen superadmin) staat per account een schakelaar "Mag de
  database bewerken" die de `dbeditors`-blob bijwerkt. (Het oudere `addedBy`/`canEditEntry`-
  eigenaarschapsmodel is hierdoor vervangen voor het database-scherm; `addedBy` blijft alleen
  als herkomst-label.) Entries zonder `addedBy` (van vóór deze feature): alleen admin.
- **Auto-import bij (sub)faction-keuze**: kies je in set-up een faction, dan worden de
  faction rules en álle enhancements van die faction uit de gedeelde database in het
  leger gekopieerd (vervangt wat er stond; `m.enhancementIds` worden geleegd). Idem voor
  subfaction rules bij subfaction-keuze. Verse legers laden de defaults bij de eerste
  keer openen (flag `army.dbDefaultsLoaded`). Daarna lokaal aanpasbaar.
  Oudere data wordt bij het openen van setup/companion in-place gemigreerd
  (ontbrekende velden krijgen defaults).

## Set-up: importeren + personaliseren (geen DB-bewerken)
In de set-up bewerk je de gedeelde database **niet** meer; je importeert items zoals ze in de
database staan. Bij elke warscroll, enhancement, faction rule, subfaction rule en lore in je
leger staat een **"Personaliseren"**-knop die de volledige editor opent op de **kopie in jouw
leger** (warscroll → `buildModelEditor` via `personalizeModal`+`commit`; enhancement/rule/lore →
de inline editor met `onChange: saveData`). Aanpassingen gelden alleen voor dat leger; de
gedeelde database verandert niet. De oude "Deel in database"-knoppen zijn uit de set-up
verwijderd (het dode `renderModelEditor`/`renderLibraryPicker`-pad is onbereikbaar — `editing`
wordt nooit op een model gezet). Nieuwe content komt nu via het database-scherm.

**Database doorzoeken**: bovenaan het database-scherm staat een zoekveld (`drawSearchResults` in
database.js) dat models, enhancements, lores, faction- en subfaction-rules, universal
manifestations/lores en RoR doorzoekt op naam (+ beschrijving/lore-entries). Twee scopes: **"Alleen
<faction>"** (alleen de huidige blob) of **"Alle facties"** — die laadt alle faction-blobs eenmalig
in `allData` (`loadAllData`, cache) en zoekt overal. Ook **ability-namen** (en -beschrijvingen)
tellen mee: een warscroll/RoR wordt gevonden op een van zijn `abilities`, een lore op een van zijn
`entries` — het resultaat toont dan het item met `· ability: <naam>` erbij (`pushModel`/`pushLore`/
`abHit`). Een resultaat **opent het kaartje zelf** in een popup (`openSearchResult`): warscrolls
via `buildModelPopupContent`, en enhancement/faction-rule/lore/RoR via een detail-popup (`otype` +
`obj` worden per resultaat meegegeven). Het springt dus niet meer naar de faction-database. ⚠️ Itereren over blob-lijsten gaat via een `arr()`-guard (`Array.isArray`), want niet
elke faction-blob heeft elk veld als array (een `factionRules` kan een object zijn → `for…of` crasht
anders alleen bij "alle facties").

**Auto-opslaan** (hele database): alle database-editors (warscrolls, enhancements, lores, faction-/
subfaction-rules, battle tactics, seasonal rules, battleplans, Regiments of Renown) bewerken het
échte object **in-place** en slaan **automatisch** op (debounced `editSaveSoon` → `rawSaveFor` kiest
de juiste blob op basis van de editing-context; `closeEdit` doet een definitieve save). Er zijn geen
"Opslaan in de database"-knoppen meer — je sluit met **Klaar**. `startEdit` maakt geen kopie meer;
`editing.wasBlank` onthoudt of een vers toegevoegde entry leeg gesloten wordt (dan weer verwijderd).
De model-velden in `buildModelEditor` zijn nu live (`syncFromForm` op input/change) zodat ook die
auto-opslaan. (Set-up gebruikt nog steeds zijn eigen `saveData`/Personaliseren-flow.)

**Toevoegen in de database** (alleen db-editors, zie permissies): elk categorie-blok in het
database-scherm heeft een "+ Toevoegen"-knop (models, de vier enhancement-categorieën, de drie
lore-soorten, faction- en subfaction-rules; RoR had die al). Toevoegen pusht een blanco entry
en opent de editor; **annuleren** van een nog-naamloze entry haalt hem weer weg (`cancelEdit`).

## Set-up: lijst exporteren + battle tactic cards
- **Exporteren** (knop in de set-up-topbar en in de kijkversie; `showExport`/`buildExportText` in
  **`js/armyexport.js`**, sinds 29-11-2026 los van setup.js, met ook `armyPoints`): genereert
  de lijst als platte tekst in GW-app-stijl en toont die in een modal met een **"Kopieer naar
  klembord"**-knop (`navigator.clipboard.writeText`, met textarea-select + `execCommand`-fallback).
  Formaat: `"<naam> <punten>/2000 pts"`, dan faction, battle formation (`army.aor || army.subfaction`),
  `Drops: <n>` (= regiments + RoR + auxiliary units), de spell/prayer/manifestation-lores
  (`<Soort> Lore - <naam>`), `Battle Tactic Cards: a, b`, dan **General's Regiment** eerst en daarna
  `Regiment 1..N` (leider eerst), elke unit als `<naam> (<punten>)` met `•`-bullets voor General /
  Reinforced / enhancements, gevolgd door Auxiliary Units, Regiment of Renown en Faction Terrain.
  **Punten staan apart** (sinds okt 2026): de unitregel heeft alleen de unitpunten (× 2 bij
  reinforced, zónder enhancements); een enhancement, lore of battle formation die punten kost
  krijgt zijn eigen `(N)` erachter. Het totaal bovenaan telt alles. `parseListText` haalt zo'n
  `(N)` er bij het plakken weer af (`stripPoints`), anders matcht de naam niet. ⚠ De sectiekop
  "Manifestations" mag niet op "Manifestation Lore - …" matchen (was een bug: die lore ging verloren).
- **Battle tactic cards bij de lijst**: `army.battleTactics` (max 2 namen), gekozen via een picker in
  de set-up (`renderBattleTactics`/`showTacticPicker`, tactics uit `loadGamedata().db.tactics`),
  gepositioneerd **direct onder faction/subfaction**. Zowel in de gekozen-weergave als in de picker
  kun je op een tactic klikken om de opvolgende **stappen** te zien (`showTacticSteps`).
  Omdat de tactics nu in de lijst zitten, kies je in **companion mode** je eigen tactics niet meer
  per potje: de battle set-up toont jouw tactics read-only uit `army.battleTactics` (en `game.tactics`
  wordt daaruit afgeleid); je kiest daar alleen nog de 2 tactics van de tegenstander
  (`game.enemyTactics`). Companion heeft een eigen `showTacticSteps` voor dezelfde stappen-popup.

## AoS Army Repository (`js/armynotes.js`)
Koppeling met de aparte site https://aosarmies.lucdegroen.nl (repo `C:\Users\lucde\aosarmies`,
eigen CLAUDE.md): posts per army op zes vragen. Op home een knop **Army Repository** (opent de
site). In de battle set-up (zodra de faction van de tegenstander gekozen is) en in het
Tegenstander-menu een knop **Notities over <faction>** → popup met de posts per vraag, opgehaald
via appsync `publicShared` (`aosarmies` / `army:<faction>`, zonder token). Posts worden opgeschoond
met dezelfde whitelist als op de site; verwijzingen (`a.ref`, `data-ref="kind|faction|name"`)
openen de warscroll/regel uit onze eigen database. **Archetypes**: heeft de army er op de site
meer dan één (builds, `archetypes` in de blob; `general` altijd), dan staat naast de knop een
keuzelijst **Archetype** (`opp.archetype`, leeg = General; gewist bij een andere faction). De popup
opent op dat archetype en heeft bovenaan chips om te wisselen (`openArmyNotes(faction, {archetype})`,
`loadArmyNotes`). ⚠ De site laadt `modelview.js`,
`abilityview.js`, `factions.js`, `icons.js` en `css/styles.css` rechtstreeks uit deze repo (op de
Pi via `/aos/…`): verander je daar exports of de `lang`-optie, check dan ook de site.

## Geplande potjes (`js/planned.js`; Luc 01-01-2027)
"Spelen" (home en kijkversie) opent `openPlayChooser`: **Nu beginnen** (of verder met `army.game`),
**Potje inplannen** (datum, tegenstander, notitie; "Inplannen en voorbereiden" opent het meteen) en de
geplande potjes van dat leger. Op home staat boven "Mijn legers" een blok **Geplande potjes** (op datum).
- `data.plannedGames = [{id, armyId, date, opponentName, note, createdAt, game, done, removed}]`, in
  `LIST_KEYS` (synct per potje). Een leger kan meerdere geplande potjes hebben naast zijn `army.game`.
- Spelen via `state.tournamentRef = {kind: "planned", pid}`; companion gebruikt `plannedContext` als
  game-host (`planned.game`), dus alles wat je voorbereidt (tegenstander, lijst, battleplan, tactics, een
  ronde vooruitkijken) blijft bewaard. Verder gedraagt het zich als een los potje (archief zonder
  toernooi-tag, terug naar home). `opponentName` wordt bij het eerste openen ingevuld.
- Afgerond of verwijderd wordt **niet weggehaald** maar gemarkeerd (`closePlanned`: `done` na archiveren,
  anders `removed`; `game` leeg), zodat een ander apparaat met een oude kopie het niet terugzet. Een link
  naar een gesloten potje gaat naar home.

## Schaakklok en live samenspelen (`js/livegame.js`; Luc 02-01-2027)
Aparte PWA https://schaakklok.lucdegroen.nl (`C:\Users\lucde\schaakklok`, eigen CLAUDE.md): klok per speler, score
per ronde, CP en fury/rage in hetzelfde potje. Knop **Schaakklok** in de companion-topbar opent hem met `#<ref>`.
- Opslag: de klok schrijft via appsync `patchLive` losse velden in het potje in onze eigen userdata-blob; de
  kloktijden staan in `game.clock`. Refs: `army:` · `planned:` · `tournament:<tid>:<gid>` · `team:<eid>:<gid>`.
- `liveTick` (app.js) haalt op het companion-scherm elke 2,5 s `getLive` op en tekent opnieuw via
  `state.redrawGame` (niet tijdens een push, en uitgesteld zolang een invoerveld focus heeft).
- Wijzigen beide kanten tegelijk, dan voegt `mergeLive` het potje **per veld** samen (driewegvergelijking met
  `syncBase`; ronde/stage/beurt/phase gaan als één geheel), ook bij een 409. Alleen bij hetzelfde `game.id`.
- **Archief**: bij game-over zet `renderGameOver` de klok stil (`stoppedClock`) en komt `rec.clock = {total, used}`
  (ms per speler, `clockRecord`) in het record. Getoond in scoreblad, tekst- en afbeeldingexport en als chip op
  de archiefkaart. Zonder gebruikte klok is `rec.clock` null.
- Hernoem je velden van `game` (scores, tactics, cp, fury, underdog…), pas dan ook `live.mjs` in appsync en de
  schaakklok aan. Ook de puntentelling staat daar nog eens (`clock.js`).

## Team games (`js/teamgames.js`, route `teamgames`)
Derde spelmodus naast losse games en toernooien, knop **Team games** op home.
`state.data.teamEvents = [{id, kind: "scrim"|"teamTournament", name, date (ISO), location,
teamSize, notes, myTeam: {name, players}, …}]`.
- **Scrimdag**: `opponents: {name, players}` + `games: [slot]`. Een game maak je aan tegen een
  speler van het andere team, met een leger naar keuze (standaard het leger van "ik").
- **Teamtoernooi**: toernooivelden (`organization`, `days`, `armyId`, `list` = één lijst voor
  het hele toernooi) + `rounds: [slot + {opponentTeam: {name, players}, notes}]`. Per ronde kies
  je je eigen tegenstander uit dat team (`opponentPlayerId`) of typ je alleen een naam
  (`opponentName`) — alles mag leeg blijven en later aangevuld worden.
- **Speler** = `{id, name, faction, subfaction, armyName, isMe, armyId, listText, list}`. In je
  eigen team is één speler `isMe`, gekoppeld aan een van je legers. Een geplakte lijst wordt met
  `parseListText` ingelezen (vult faction/subfaction/legernaam aan als die leeg waren).
  Lijsten van vóór de regiment-fix (groep precies "Regiment") of van vóór `parser: 2` leest
  `repairTeamLists` bij het inloggen (`migrateUserData`) opnieuw in uit `listText`. Exact, want de tekst staat ernaast.
  Zonder `listText` blijft de lijst ongemoeid.
- **Slot** = `{id, name, armyId, opponentPlayerId, opponentName, battleplanId, game, done,
  archivedId}`. Spelen gaat via `state.tournamentRef = {kind: "team", eid, gid}`; companion
  haalt het slot op met `teamGameContext` en gebruikt dezelfde game-host als bij toernooien.
  Bij de start staan naam/faction/subfaction van de tegenstander al ingevuld en zijn lijsttekst
  klaar onder "Lijst plakken" (`game.opponentListText`).
- **Archief**: records krijgen `teamEventId`, `teamEventName`, `teamEventKind`, `gameLabel`,
  `opponentTeam`, `myTeam`; het archief toont ze met een chip "Scrimdag/Teamtoernooi: naam", de statistieken
  hebben een filter **Team games**. `reconcileTeamEvents` (app.js, bij login en na elke merge)
  koppelt records terug aan hun slot via `teamEventId` + `gameLabel`. `teamEvents` staat in
  `LIST_KEYS` van de sync.
- Keuzelijsten met spelers van de tegenstander worden bij openen vers gevuld: je typt die namen
  vaak net erboven in, zonder dat het scherm opnieuw getekend wordt.
- **Uitslagen van de hele ronde** (dec 2026): per ronde alle games van beide teams, niet alleen
  die van jou.
  - Opslag: bij een teamtoernooi `rounds[i].pairings`, bij een scrimdag een eigen lijst
    `scrimRounds = [{id, name, pairings}]`, kaart "Rondes" met "Ronde toevoegen".
  - Pairing = `{id, mine, theirs, battleplanId, battleplanName, ourVP, oppVP, ourBT, oppBT}`; BT is het aantal gehaalde battle
    tactics. Alles optioneel (`null`). Een nieuwe ronde krijgt `teamSize` lege rijen; bij een
    teamtoernooi staat in de eerste rij al jij tegen `opponentPlayerId`.
  - `roundTotals`: het team met de meeste VP wint de ronde. "Voorlopig" zolang niet elke rij een
    uitslag heeft.
  - `teamStanding` geeft rondes W/V/G plus VP en BT van beide teams. De kop van het event toont
    die onder "Team, per ronde", naast "Jouw games" (de eigen gespeelde games).
  - `ensurePairings` vult jouw rij uit je afgeronde game: VP uit `rec.totals`, BT = aantal
    `scoredRounds` van `tactics`/`enemyTactics`. Alleen zolang die rij nog leeg is.
  - Battleplan per pairing (`battleplanId`/`battleplanName`, keuzelijst onder de spelers). Niet
    hard verplicht, maar een lege keuze krijgt een rode rand en de samenvatting meldt "N zonder
    battleplan". `ensurePairings` vult het vooraf in: bij een teamtoernooi met het battleplan van
    de ronde, bij een scrimdag in jouw rij met dat van jouw game tegen dezelfde tegenstander.
    - Teamtoernooi: de game van die ronde.
    - Scrimdag: de laatste afgeronde game tegen de gekozen tegenstander.

## Adres per pagina (hash-router in app.js; Luc 19-12-2026)
Elke pagina staat in de url-hash, bijv. `#/setup?armyId=…&setupReturn=home`, zodat verversen op
dezelfde pagina blijft en de terugknop (browser én Android-WebView, die `canGoBack`/`goBack` doet)
naar de vorige pagina gaat. `navigate()` doet een `pushState` (`{replace: true}` → `replaceState`);
`SCREEN_KEYS` bepaalt welke state-velden per scherm in de url komen (de rest blijft alleen in
`state`). Bij het opstarten leest `login()` de hash (`initialRoute`, eenmalig) en controleert met
`routeValid` of het leger nog bestaat; anders home. `popstate` sluit open modals, bewaart
(companion/set-up) en tekent het scherm uit de url. De database zet zijn gekozen faction/AoR
(`dbFaction`, `dbAoR`, ook de RoR- en GHB-weergave) zelf in de url via `ctx.replaceUrl()`
(replaceState, dus geen extra stap in de terugknop). Andere interne keuzes (open tab, zoekterm)
staan níet in de url.

## Regels: browser in de database + zoeken in speelmodus (`js/rulesbrowser.js`; Luc 23-12-2026)
- **Bron**: Sigdex' rules browser leest openbare JSON-bestanden: `https://sigdex-storage.nyc3.digitaloceanspaces.com/aos-data/`
  (`manifest.json` met hashes; `core_rules.json`, `ghbNN_advanced_rules.json`, `ghbNN_battle_pack.json`,
  `ghbNN_battleplans.json`) en de FAQ in `…/aos-pdf-data/data/faq.json`. `ko-import/rulesdocs.mjs` zet ze in
  de gedeelde blob **`rulesdocs`** (`{fetchedAt, ghb, hashes, faqHash, docs:[{id,title,sections}], faq}`;
  ~220 kB), alleen als een hash veranderd is. Pakt automatisch het nieuwste complete GHB-seizoen.
  Cron op de Pi: dagelijks 4:45 (na dbsync). REPORT=1 / FORCE=1.
- **Vorm**: document → `sections[]` (`name`, `containers[]`) → container (`name`, `components[]`) →
  component met `contentType`: text | boxed | header | accordion | ability (`ability: {name, timing,
  usedBy, declare, effect, keywords, cpCost, castingValue}`) | battleTactic | twist | scoring.
  Tekstopmaak: `**vet**` en `^^KEYWORD^^` (rendert `richText` in abilityview.js nu ook). De Advanced
  Rules bestaan uit delen (Commands, Terrain, Magic, Army Composition, Command Models) die elk bij 1.0
  beginnen; de deelnamen staan als containers in het eerste hoofdstuk.
- **Database**: schakelaar **Armies | Rules** onder de kop (`state.dbMode`, in de url). Rules = zoekveld
  + documentkeuze (Core Rules, Advanced Rules, Battle Pack, Battleplans, FAQ) + inhoudsopgave →
  hoofdstuk (vorige/volgende). Plek in de url als `dbRules=<doc>:<hoofdstuk>`.
- **Speelmodus** (en set-up/kijkversie): knop **Regels zoeken** in de topbar (`armymenus.js`) → pop-up
  met zoekveld (autofocus) en recente zoektermen (`aoscomp_rules_recent`, alleen dit apparaat).
- **Zoeken** (`search()`): losse woorden, elk woord moet voorkomen (anders "dichtst in de buurt" met één
  woord minder); hoofdletters/accenten/koppeltekens maakt niet uit ("pile in" = "pile-in"); meervoud-s
  eraf; stopwoorden (in, of, the…) tellen niet mee; woorden tot 3 letters alleen aan een woordbegin.
  Treffers: containers, abilities, begrippen uit opsommingen ("• **Cover:** …") en FAQ-vragen. Titel
  weegt zwaarder dan tekst, een heel woord in de titel extra, FAQ ×0,7 zodat de regel zelf bovenaan
  staat. Klik op een treffer = hele tekst uitklappen met gemarkeerde zoekwoorden.
- Offline: de blob staat ook in localStorage (`aoscomp_shared_rulesdocs`).

## Startscherm: favorieten en groepen (`renderHome` in app.js)
Twee velden op het leger zelf (synct dus mee): `army.favorite` (true of afwezig) en
`army.group` (naam of afwezig). Een groep bestaat zolang er een leger in zit; er is geen
aparte lijst met groepen. Volgorde: **Favorieten** bovenaan (meerdere mogelijk, staan níét
nog eens in hun groep — de groepskop telt ze wel mee: "waarvan 1 bij favorieten"), dan de
groepen alfabetisch als uitklapbare `details.army-group`, dan **Overige legers**. Een leger in
een groep zetten of eruit halen gaat via de knop **Groep** (`openGroupPicker`); het potlood in
de groepskop hernoemt de groep (leeg = groep opheffen, legers blijven). Welke groepen
ingeklapt zijn is een apparaat-voorkeur in `localStorage["aoscomp_home_groups_closed"]`.

## Kijkversie van een leger (`js/armyview.js`, route `armyview`; Luc 29-11-2026)
Tik op een legerkaartje op home (niet op een knop; `e.target.closest("button")`) → read-only
overzicht: kop (punten, units/models/wounds, lores, battle tactics, knoppen Spelen/Set-up), de
**lijst** (`listBlock(buildListSnapshot(army))`), **army rules** (battle traits of AoR-regels +
battle formation) en **alle warscrolls** (elk kaartje één keer, inklapbaar, inhoud pas bij openen
via `buildModelPopupContent` met `army`, dus met enhancements). Topbar = de naslagknoppen van
`createArmyMenus` zonder potje + Exporteren + terug. Terug gaat naar `state.viewReturn`
("home" of "opponents"). Set-up vanuit de kijkversie zet `state.setupReturn = "armyview"`; de set-up
gaat terug naar `state.setupReturn || "home"` (renderHome wist beide). Leger opzoeken gaat overal
via `findArmy(data, id)` (storage.js): eigen legers én tegenstander-legers.

## Recente tegenstanders (`js/opponents.js`, route `opponents`; Luc 29-11-2026)
Knop **Recente tegenstanders** bovenaan home (`.home-lists`, naast Inspiratielijsten, boven "Mijn
legers"). `opponentEntries(data)` leidt
de lijst af uit `gameArchive` (records met faction of `opponentList`): één regel per
tegenstandernaam + faction + lijst-fingerprint, nieuwste eerst, met aantal potjes en W/L/D
(`resultLabel`). De **geïmporteerde lijst** staat uitgeklapt op de kaart (`listBlock`).
**Bekijken/Bewerken** roept `opponentArmyFor` aan: bestaat er nog geen leger voor die regel, dan
wordt het opgebouwd in **`data.opponentArmies`** (in `LIST_KEYS`, synct mee; níét in `armies`, dus
niet in toernooien/statistieken/home) met `opponentArmy: true`, `sourceKey` (= regelsleutel),
`opponentName`, `importedList` en `unresolved` (namen die niet in de database staan): faction
rules/formation/AoR-regels en lores zoals de set-up ze zet, units via `resolveList` uit de huidige
faction-database (+ universal), elke "Regiment"-groep wordt een regiment met de eerste hero als
leider, General/Reinforced/enhancements uit de lijst. ⚠ Tot 29-11-2026 gaf `parseListText` elk
regiment de groepsnaam "Regiment", waardoor alles na het General's Regiment samenviel; nu
"Regiment 1", "Regiment 2", … Oude momentopnames met precies de groep "Regiment" worden bij het
opbouwen gesplitst op elke hero (de leider staat in een export bovenaan zijn regiment). Legers die
al met de fout waren opgebouwd, splitst `splitMergedRegiments` bij het openen op hun plek (eigen
aanpassingen blijven staan; het regiment met de general blijft heel); eenmalig via `regimentsSplit`.
De opgeslagen lijsten zelf (`rec.opponentList`, `army.importedList`) repareert `repairLegacyLists`
op de achtergrond bij het openen van Tegenstanders: hero-namen uit de faction-database, elke hero
begint een nieuw "Regiment N" als het huidige al een hero heeft; daarna opslaan en opnieuw tekenen.
Eerst de legers splitsen (die herkennen een oud leger aan de groep "Regiment"), dan de lijsten.
De sleutel van een regel (fingerprint) verandert er niet door. Daarna gedraagt het zich als een gewoon leger
in kijkversie en set-up (zonder Spelen). **Opnieuw opbouwen** wist de eigen versie. Een tegenstander-
leger waarvan het archiefrecord weg is, blijft in de lijst staan.
De opbouw zelf zit in **`buildArmyFromList(list, meta)`** (gedeeld met inspiratielijsten).
**Naar mijn legers** (op de kaart en in de kijkversie): `copyToMyArmies(data, army)` zet een kopie
in `data.armies` (nieuwe id's voor leger, regiments en units; markeringen als `opponentArmy`,
`inspiration`, `importedList`, `source` eraf) en opent de set-up daarvan.

## Inspiratielijsten (`js/inspiration.js`, route `inspiration`; Luc 29-11-2026)
Knop **Inspiratielijsten** bovenaan home. **Lijst plakken**: bron/notitie (vrij), de lijsttekst en
een army-keuze als de lijst geen faction noemt → `parseListText` → `snapshotFromParsedList` (+ AoR
herkend op een regel met de AoR-naam) → `buildArmyFromList` → `data.inspirationArmies` (in
`LIST_KEYS`) met `inspiration: true`, `source`, `importedList`. Kaarten nieuwste eerst met de lijst
uitgeklapt en Bekijken / Bewerken / Naar mijn legers / Verwijderen. Kijkversie en set-up keren terug
naar `inspiration` (`viewReturn`/`setupReturn`). `findArmy` zoekt in armies, opponentArmies én
inspirationArmies.

## Units, models en wounds per leger (`js/armystats.js`)
`armyTotals(army)` telt units, models (`modelCount` × 2 bij reinforced) en wounds (models ×
health, mét health-enhancements); manifestaties en faction terrain tellen niet mee. Getoond op
de legerkaart op het startscherm en onder de punten in de set-up. `model.modelCount` komt uit
Sigdex (`ko-import/add-modelcount-sigdex.mjs`, 08-10-2026: alle 894 kaartjes + kopieën in legers
en RoR; helden zonder Sigdex-bron = 1). Een unit zonder `modelCount` telt als 1 model en de
weergave zet er dan "≥" voor — behalve bij een hero, die is altijd 1 model. ⚠ Bij een nieuw
boek dat script opnieuw draaien. De warscroll-popup (`unitInfoHtml` in modelview.js) toont
onder de stats de **unitgrootte** (en reinforced/kan reinforced), de **regiment-opties** van
een hero (`0-1 Skyvessel`, `Infantry onbeperkt`) en zijn `heroKeywords` ("Mag mee als").

## Naslag-knoppen in speelmodus én set-up (`js/armymenus.js`)
`createArmyMenus({army, game, el, esc, saveData, onChange})` levert de topbar-menu's
(Tegenstander, Schade, Battleplan, Battle tactics, Spells, Rules, Enhancements, Units,
Regiments) plus `makeClickable`, `showTacticSteps`, `enhDetail`, `loreCard` en
`renderLoresDisplay`. Companion en set-up gebruiken dezelfde module, zodat je in beide
hetzelfde ziet; `buttonsHtml()` + `wireButtons(root)` zetten de knoppen in een topbar.
In de set-up is `game` = `army.game` of `null`. **Zonder potje** tellen alle units mee,
komen je battle tactics uit `army.battleTactics` en de seasonal rules uit gamedata, kun je
in Units niets uit/aan zetten, rekent Schade op een rekenblad zonder tegenstander-kaartjes
(alleen deze sessie), en ontbreken Tegenstander/Battleplan/Einde spel. **Loopt er een potje**
met dit leger, dan staan die er wel. (Een toernooigame staat op het toernooi en niet op
`army.game`; die ziet de set-up dus niet.)
- **Keyword-knoppen** (`KEYWORD_MENUS`, Luc 16-12-2026): een knop die alle abilities met één
  ability-keyword bij elkaar zet: battle traits/AoR, formation, warscrolls (actieve units, één keer
  per warscroll), enhancements op je units en lore-entries. Nu alleen **Temptations** (keyword
  `Temptation`, Hedonites of Slaanesh). Gesorteerd per phase in speelvolgorde (deployment → start of
  battle round → start of turn → hero → … → end of turn; own/enemy samen, een ability met meerdere
  phases staat onder elk). De knop staat er alleen als het leger zulke abilities heeft.
  Een nieuw keyword is één regel extra in `KEYWORD_MENUS`.
- **Per phase-knop** (`showPhasesMenu`, Luc 24-12-2026): alle abilities van het leger in speelvolgorde
  (`drawByPhase`, gedeeld met de keyword-knoppen), met filter Alles / Mijn beurt / Beurt tegenstander.
  Bronnen via `collectAll(match, models, {game: true})`: battle traits/AoR, formation, seasonal rules
  (uit de game, anders het GHB), battleplan- en battle tactic-abilities, warscrolls (actieve units),
  enhancements (géén lores). Spells/prayers (lores en `isSpell`/keyword Spell/Prayer van models) staan
  onder de Spells-knop en blijven eruit, net als abilities met het keyword van een eigen keyword-knop
  (Temptation). Passives (`[Passive]`) staan
  apart onderaan. Zonder phases-veld leidt `phasesOf` de phase af uit de timing tussen blokhaken; een
  spell/prayer zonder timing valt onder de eigen hero phase.
- Beide pop-ups (keyword-knoppen en Per phase) hebben een plakkende balk `.phase-nav` (`fillPhaseNav`)
  met een knop per aanwezige phase-kop (korte naam in `data-short`) die ernaartoe scrollt.
- **Movement / Shooting / Combat** (`showStatMenu(kind)`, Luc 31-12-2026): per actieve unit de
  move-characteristic (tabel, hoogste eerst, Fly-chip, ✦ bij een enhancement) of de ranged/melee-
  profielen (`weaponTable` met `filterWeapons` + enhancements), met het aantal models. Klik = warscroll.

- **Tegenstander-knop: Kaartjes | Lijst** (Luc 01-01-2027): `showOpponentMenu` wisselt tussen de kaartjes en
  de geplakte lijst (`listBlock(o.list, {findModel, onModel})`: regiments, punten, drops) met klikbare
  warscrolls: eerst `o.models` (met enhancements), anders de faction-/universal-database. De rules staan in
  beide eronder. Keuze per apparaat in `aoscomp_opp_view`. Zonder geplakte lijst staat er een uitleg.

## Database: sectiebalk (Luc 31-12-2026)
`addSectionNav(start)` in database.js zet boven de secties (elke `.card` met een h2: Models, de
enhancement-categorieën, Lores, Faction rules, formations; ook in AoR- en GHB-weergave) een plakkende
balk `.section-nav`. Knoppen springen direct (geen smooth: de Models-sectie is ~15.000 px); de
actieve knop volgt het scrollen (listener ruimt zichzelf op als de balk uit het DOM is).

## Base size en unitgrootte (Luc 31-12-2026)
`model.baseSize` (tekst zoals Sigdex: "32mm", "170 x 105mm", "28.5mm [1], 25mm [4]") komt uit Sigdex'
openbare `warscrolls.json` via `ko-import/add-basesize-sigdex.mjs` (ook RoR-, universal- en
legerkopieën; dbsync-stap `base-sizes`). Faction terrain/manifestations hebben vaak "Use model" →
geen waarde. De warscroll-popup (`unitInfoHtml`) toont Unitgrootte + Base size; beide (en
`modelCount`) zijn bewerkbaar in `buildModelEditor`. MSRP bewust niet (Luc).

## Schade: champion
Advanced Rules, Command Models 1.0: +1 Attacks op de wapens van elke champion. `championCount(m,
models)` in damage.js (vlag `champion` of keyword `CHAMPION`/`CHAMPION (a/b)` = a per b models, min 1;
niet RUINOUS CHAMPION); `extraAttacks` in damagemath (los opgeteld, niet per model). Niet op een
optiewapen (`w.count`) en niet op Companion-wapens tenzij de unit BEAST is. Vinkje "Champion (+1
attack)" bij de aanvaller (`s.champOff`, uit = gesneuveld).

## Companion: topbar-knoppen + enhancement-volgorde
- **Battle tactics-knop** in de companion-topbar (naast Tegenstander): `showTacticsMenu` toont jouw
  battle tactics (bovenaan, uit `game.tactics`) en die van de tegenstander (`game.enemyTactics`),
  elk klikbaar voor de stappen (`showTacticSteps`).
- **Spells-knop** (`showSpellsMenu`): toont in een modal altijd je spell-/prayer-/manifestation lore +
  de spells van je models (hergebruikt `renderLoresDisplay`).
- **Rules-knop** (`showRulesMenu`): toont je faction rules, subfaction rules (`army.subfactionRules`)
  en seasonal rules — naam, once-per-battle, phases (`phaseLabel`) en beschrijving.
- **Enhancements-knop** (`showEnhancementsMenu`): alle enhancements op je actieve models, gegroepeerd
  per model (via `eff(m).enhancements`), met categorie, stat-mods (`modLabel`) en beschrijving; de
  modelkop is klikbaar naar de popup.
- **Ability-keywords (core actions) + CP-chips**: een ability kan `keywords: ["Core","Move"]` hebben
  (uit de BSData-characteristic `Keywords`). `abilityTagsHtml()` in factions.js rendert ze als chips
  onder de ability — **core actions** (`CORE_ACTION_KEYWORDS`: Core, Move, Attack, Charge, Shoot,
  Fight, Retreat, Deploy) in goud, de rest (Rampage, Spell, Prayer, Unbind, faction-eigen tags als
  Blood Tithe/Delusion/Tidal) neutraal, plus een chip met `cpCost`. Gebruikt in de model-popup
  (modelview.js) en in companion mode (`abilityCard`). Zo toont Sigdex het ook.
  ⚠️ **De importer las `Keywords` nooit en `Cost` verkeerd**: BSData zet in `Cost` een kaal getal
  ("1"), terwijl de oude regex `(\d+)\s*CP` zocht — daardoor stonden er maar 4 CP-kosten in de hele
  database (BSData heeft er 36). Beide gefixt in `parse-faction.mjs` (`keywordList`/`cpCostOf`),
  `parse-enh.mjs` en `driver-aor.mjs`. `ko-import/merge-ability-tags.mjs` zet keywords+cpCost op de
  bestaande database (REPORT/LOCAL/Pi, backup `.bak-abilitytags`) en migreert een handmatig
  ingevoerde "Keywords: …"-regel uit de beschrijving (SoA) naar het veld.
- **Regiments-knop** (`showRegimentsMenu`, icoon `layers`, naast Units/Einde spel): snel overzicht van
  wie in welk regiment zit. Groepeert `army.models` op `regimentId` tegen `army.regiments` — het
  regiment van de general eerst, de leider (`isLeader`) bovenaan met ★ + General-chip, daarna de
  units; daarna Regiments of Renown (`reg.ror`), Auxiliary units (geen `regimentId`) en Faction
  terrain (incl. `fromTerrain`-companions). Elke unit is klikbaar naar de model-popup.
- **Army of Renown van de tegenstander**: in de battle set-up staat onder faction/subfaction een
  keuze uit de AoR's van zijn faction (blob `armiesofrenown`). Kiezen zet `opp.aor` en legt
  `opp.aorData = {name, rules, enhancements}` vast op de game (offline beschikbaar); AoR en
  subfaction sluiten elkaar uit. Het Tegenstander-menu toont dan de AoR-regels in plaats van de
  faction rules, de enhancement-kiezer de AoR-enhancements. "Lijst plakken" herkent een AoR-naam
  als losse regel in de lijst (zo exporteren wij hem). In het game-record staat de AoR op
  `opponent.subfaction` (zodat archief/statistieken hem tonen) én op `opponent.aor`; voor je eigen
  leger idem met `army.aor`.
- **Tegenstander-enhancements**: in de battle set-up heeft elke tegenstander-unit een
  **Enhancements**-knop (`openOpponentEnhPicker`) die de enhancements van hun faction uit de
  gedeelde DB toont; gekozen enhancements komen als volledig object op `m.enhancements` van het
  tegenstander-model. In `showOpponentMenu` staan ze als klikbare chips onder de unit (→ `enhDetail`
  popup met categorie, stat-mods en tekst) en ze verschijnen ook in de model-popup (die leest
  `model.enhancements` via `effectiveModel`, ongeacht army).
- **Battleplan-knop** (`showBattleplanMenu`, icoon `map`): toont het battleplan-kaartje (klikbaar
  schermvullend), de twist, de battleplan-abilities en een **scoren-overzicht** (per
  `scoring.variants`: battlerounds + objective-opties met punten, plus liferoot/eindbonus). Leest
  `game.battleplan`.
- **Battle tactics kunnen abilities hebben** (`tactic.abilities`, zoals de Hideout-setup van Blazing
  Onslaught): die worden in de game gesnapshot (`snap` neemt `abilities` mee) en via
  `collectAbilities` per phase getoond — voor **zowel jouw tactics als die van de tegenstander**
  (bron "Battle tactic" / "Battle tactic (tegenstander)"). Zo verschijnt de Hideout-ability in de
  deployment-fase als jij óf je tegenstander Blazing Onslaught heeft. Twee kaarten hebben zo'n
  deployment-ability: **Blazing Onslaught** (Hideout) en **Burning Vengeance** (Fugitive). Beide
  `showTacticSteps` (companion + setup) tonen `tactic.abilities` bovenaan de stappen-popup (met een
  "Deployment"-chip) — geen eigen scorestap, maar wel zichtbaar op het kaartje. Geseed via
  `ko-import/seed-ghb-tactics.mjs`.
- **Enhancement-picker** (`showEnhancementPicker` in setup.js): de passende enhancements zijn
  gesorteerd op categorie — Artefacts of Power, dan Heroic Traits, dan de rest (monstrousTrait,
  other), binnen een categorie op naam. Stale/al-gekozen-maar-niet-passende staan er nog achter.

## Companion: Passives & blijvende effecten (buffs)
Onderaan het turn-scherm staat een uitschuifbaar blad **"Passives & blijvende effecten"**
(`renderPassivePanel`, `.passive-sheet`):
- **Passives**: alle army-brede passive abilities (faction-/subfaction-rules, seasonal rules,
  battleplan- en battle-tactic-abilities) waarvan de beschrijving met `[Passive]` begint
  (`isPassiveAb` → `collectPassives`). Ze worden uit de per-phase abilitylijst gefilterd, zodat ze
  niet elke fase tussen de rest staan, maar altijd hier te vinden zijn.
- **Actieve effecten (buffs)**: abilities waarvan de tekst "for the rest of the turn" /
  "rest of the battle round" / "until the start of your next turn" bevat (`buffDuration`) krijgen op
  hun kaart een knop **"Actief gegaan"** (`attachBuff`). Aangevinkt komen ze in `game.activeBuffs` en
  verschijnen ze in dit blad met hun duur + een **"Afgelopen"**-knop. `pruneBuffs` ruimt
  "deze beurt"-buffs op aan het einde van de beurt en alles bij een nieuwe battleround; handmatig
  weghalen kan altijd.

## Companion: volledige modus vs score-modus
In companion mode kun je via de topbar wisselen tussen **volledige modus** (alles zoals het
was: phases, abilities, commands, CP, scoren) en **score-modus** (`renderScoreMode` in
companion.js): één compact scherm per battleround met "wie gaat eerst" + beide beurten
(eigen + tegenstander) met hun scorekaart, lopende stand en battleround-navigatie. Bedoeld
om snel tussen beurten het scoren te overzien. De modus is een **apparaat-voorkeur**
(`localStorage` `aoscomp_companion_mode`, synct bewust niet, net als het thema) en vervangt
alleen de `roundSetup`- en `turn`-stages — battle set-up en game-over blijven gelijk. Score-modus
heeft ook **CP-tellers voor jou én je tegenstander** (`game.cp` / `game.enemyCp`; − / + en
snelknoppen 4 / 5-underdog; "Deployment klaar" en "Volgende battleround" zetten ze op 4, of 5 voor
wie de underdog is) en het **fury-paneel** (`renderFuryPanel`, alleen als de fury-seasonal rules
actief zijn) met twee kolommen: `game.fury` en `game.enemyFury`. Attacker/defender zijn elkaars
tegenpool (attacker fury 1, defender fury 2). De volledige modus toont dezelfde tellers (twee
CP-tellers in de beurtbalk, twee CP-invoervelden bij de start van een ronde). De terugknop gaat
vanuit ronde 1 naar de deployment en van daaruit naar de battle set-up. Je kunt
**midden in een potje** wisselen: een snelle wissel zonder te navigeren hervat de volledige
modus exact (stage/turn/phase blijven staan); navigeer je in score-modus naar een andere
battleround, dan zet dat de stage op `roundSetup` van die ronde. `renderScoringCard(owner,
{endBonus})` wordt door beide modi gebruikt; de eindbonus-vlag wordt expliciet doorgegeven
(in plaats van uit `game.turnIndex` afgeleid) zodat score-modus beide beurten kan tonen.

## Accounts & backend
- Backend = **AppSync** (repo `LdeGroen/appsync`), draait op de Raspberry Pi `energiepi`,
  publiek als `https://apps.lucdegroen.nl`. `js/config.js → API_URL` staat daarop;
  **leeg = puur lokale modus** (localStorage, accounts per apparaat).
- Superadmin "Luc" logt in met wachtwoord (validatie op de server; het wachtwoord staat in
  `config.json` op de Pi). Gewone gebruikers loggen in met **alleen hun naam** — bewust simpel.
- Sync: serverdata is leidend bij login; localStorage is cache/offline-vangnet. Schrijven
  gaat debounced (800 ms). ⚠️ De debounced push legt het token vast bij het inplannen en
  wordt geannuleerd bij uitloggen — anders kon data van de vorige gebruiker onder het
  account van de volgende belanden (echte bug geweest, niet opnieuw introduceren).
- **Inlogtokens vernieuwen**: Accountbeheer → "Alle tokens vernieuwen" (`backend.rotateTokens`,
  appsync-actie `rotateTokens`). Alle AoS-accounts + de superadmin krijgen een nieuw token. Krijgt
  een apparaat daarna 401, dan roept `call()` in backend.js de handler uit `setAuthLostHandler`
  aan (app.js): een gewone gebruiker logt stil opnieuw in met zijn naam en het verzoek wordt
  herhaald; de superadmin krijgt een melding, wordt uitgelogd en de pagina herlaadt (anders
  tekent een scherm dat nog laadde zich opnieuw zonder sessie). D&D-accounts blijven ongemoeid.
- **Superadmin-wachtwoord staat NIET in de code.** Met backend bepaalt de server het
  (als salted hash in `config.json` op de Pi — `admin_password_hash`, zie appsync). Je wijzigt
  het via **Accountbeheer → "Mijn superadmin-wachtwoord wijzigen"** (`backend.setAdminPassword`
  → server hasht + schrijft config.json, verwijdert plain `admin_password`). In de **lokale
  modus** (zonder backend) staat het per apparaat in `localStorage`
  (`storage.getLocalAdminPassword`/`setLocalAdminPassword`); is het nog niet ingesteld, dan mag
  de eerste login en stel je het daarna in. `storage.SUPERADMIN` bevat alleen nog de naam.

## Deploy
**Pushen naar `main` = deployen.** Twee hosts serveren dezelfde repo-root (statisch, geen build):
- **Eigen URL op de Pi: https://aos.lucdegroen.nl** (de canonieke URL). De Pi draait een
  zero-dependency static server (`server.mjs`, poort 3900, SPA-fallback, `.apk`-MIME, geen auth)
  als systemd-service `aoscompanion.service`, achter de Cloudflare-tunnel `energie`
  (`/etc/cloudflared/config.yml` → `aos.lucdegroen.nl` → `localhost:3900`; DNS gemaakt met
  `cloudflared tunnel route dns energie aos.lucdegroen.nl`). De repo staat als git-clone in
  `/home/luc/aoscompanion`. **Auto-deploy**: een user-cron (`crontab -l`) doet elke 2 min
  `git pull --ff-only` (log: `~/aoscompanion-deploy.log`) — een push naar main is dus binnen
  ~2 min live, zonder handmatige stap. De systemd-service + cloudflared-ingress zijn eenmalig
  met sudo opgezet (sudo kan niet non-interactief vanaf de pc — die stappen zijn aan Luc gegeven).
- **GitHub Pages** (https://ldegroen.github.io/aoscompanion/) blijft als fallback bestaan;
  serveert de repo-root direct, live binnen ~1 min.
- **App-versie/APK**: `version.json` (repo-root) bevat `versionCode`/`versionName`/`url` en wordt
  op `aos.lucdegroen.nl/version.json` geserveerd. De APK staat op de Pi in `downloads/`
  (**gitignored**, dus git pull raakt 'm niet) → `aos.lucdegroen.nl/downloads/aoscompanion.apk`.
  **Nieuwe app-release**: bump `versionCode` in `android/app/build.gradle.kts` én `version.json`,
  bouw de APK, scp naar `/home/luc/aoscompanion/downloads/aoscompanion.apk`, commit+push
  (version.json gaat mee via de cron). Bestaande installs zien dan de update-balk.

## Lokaal draaien & testen
```
npx serve -l 5179 .        # ES modules werken niet via file://
```
⚠️ **De app praat ook lokaal met de productie-backend** (API_URL staat erin). Test daarom
nooit met het echte Luc-account of echte gebruikersdata: maak een wegwerp-testaccount aan
en verwijder dat na afloop weer via Accountbeheer. Wil je helemaal los van productie testen:
draai appsync lokaal (`node server.mjs` in die repo, poort 3100) en zet API_URL tijdelijk op
`http://127.0.0.1:3100` — **terugzetten vóór commit**.

## Android-app (`android/`)
- Minimaal Kotlin WebView-project: laadt de live-URL **`https://aos.lucdegroen.nl/`** (`APP_URL`
  in MainActivity), `domStorageEnabled` (localStorage!), **licht thema** (`app_background`
  `#f4f5f7` + `windowLightStatusBar` — geen flits op het lichte web-thema), lichte offline-
  foutpagina, terugknop navigeert in de WebView.
- **Updatecheck**: bij het opstarten haalt `checkForUpdate()` `aos.lucdegroen.nl/version.json`
  op (achtergrond-thread) en vergelijkt `versionCode` met `BuildConfig.VERSION_CODE` (daarvoor
  staat `buildFeatures { buildConfig = true }` in build.gradle.kts). Is de gepubliceerde versie
  hoger, dan verschijnt bovenaan een gouden **update-balk** met een "Updaten"-knop die de APK-URL
  in de browser opent (download + installeer; debug-signed, dus installeert over de bestaande app
  heen). Zie de Deploy-sectie voor het release-proces (version.json + downloads/apk).
- ⚠️ De WebView heeft een **WebChromeClient** nodig — zonder die toont Android geen
  JavaScript-dialogen: `confirm()` "annuleert" dan stilletjes (einde spel/verwijderen
  deed niets) en `alert()`-meldingen verdwijnen. Niet weghalen dus.
- Bouwen op de Windows-pc van Luc:
  ```
  cd android
  $env:JAVA_HOME = "C:\Program Files\Android\Android Studio2\jbr"
  .\gradlew.bat assembleDebug
  ```
  APK verschijnt in `android/app/build/outputs/apk/debug/`.
- ⚠️ De Android Studio-installaties op Lucs pc wisselen nogal eens; per 2026-06 heeft
  alleen **"Android Studio2"** een werkende JBR (de andere missen jvm.cfg). Check bij
  een kapotte build welke installatie `jbr\lib\jvm.cfg` heeft. AGP 8.9.0 + gradle 8.11.1,
  compileSdk 35, minSdk 26.
- targetSdk 35 dwingt edge-to-edge af; MainActivity zet daarom de systeembalk-insets
  als padding op een FrameLayout-wrapper rond de WebView (anders valt de app onder de
  statusbalk van Android).
- **Afbeelding delen** (vanaf versionCode 3, 15-11-2026): een WebView kent geen Web Share en doet
  niets met downloads, dus "Deel als afbeelding" (scorecard.js) deed in de app niets. MainActivity
  heeft daarom een `@JavascriptInterface` **`window.AoSAndroid.shareImage(dataUrl, naam)`**: zet de
  PNG in `cache/shared/` en opent via de FileProvider (`${applicationId}.files`, `res/xml/file_paths.xml`)
  het Android-deelmenu; werkt alleen als de pagina op aos.lucdegroen.nl staat. Oudere app zonder brug
  (user agent met `; wv)`) → de afbeelding in een popup met "werk de app bij". Breid de brug zo uit
  als iets anders ook niet werkt in de WebView (bijv. bestanden downloaden).
- Nog **debug-signed**: prima om te sideloaden, niet voor de Play Store. Release-keystore
  bestaat nog niet voor deze app.
- `local.properties` (sdk.dir) staat bewust niet in git; maak hem aan op een nieuwe machine.

## Iconen
Eén ontwerp (goud zwaard, 45°, op #1f212b): Android adaptive icon
(`android/.../drawable/ic_launcher_foreground.xml`), browser-SVG (`icons/favicon.svg`),
PNG's (`icons/*.png`, gegenereerd met PowerShell System.Drawing) en `manifest.webmanifest`
voor "toevoegen aan startscherm". Wijzig je het ontwerp, werk dan al deze varianten bij.

## Beveiliging
- Geen wachtwoorden of tokens in deze repo committen of in chats/logs printen.
- Het admin-wachtwoord van de backend staat alleen op de Pi (`~/appsync/config.json`).
- Het beveiligingsmodel is bewust licht (hobby-app): wie een gebruikersnaam kent, kan bij
  de data van die gebruiker. Geen gevoelige data in legers opslaan dus.

## Schadecalculator (`js/damage.js` + `js/damagemath.js`)
Knop **Schade** in de companion-topbar. Drie standen (`s.mode`, chips bovenin; Luc 28-11-2026):
- **Jij → tegenstander** (`mine`): eigen unit (met enhancements via `effectiveModel`) tegen een
  unit uit `game.opponent.models`;
- **Tegenstander → jij** (`opp`, alleen als er tegenstander-kaartjes zijn): andersom; je eigen unit
  als doelwit telt met enhancements (save/ward/health);
- **Vrij** (`free`): per kant een army uit `AOS_FACTIONS` + een unit uit die faction-blob
  (`loadFactionDb`, per sessie gecachet). Zonder eigen units is dit de enige stand.
Save en ward komen uit het doelwit; "zelf invullen" kan altijd. `side("a"|"t")` geeft per stand
lijst/sleutel/keuze. Keuzes staan in `game.dmgCalc` en syncen mee binnen een potje (zonder potje:
rekenblad voor deze sessie).

**Aantal modellen** wordt automatisch ingevuld: `modelCount` × 2 bij reinforced. Eigen unit:
reinforced uit je lijst; tegenstander/vrij: vinkje "Reinforced" (`s.reinf[stand|unit]`, alleen bij
`reinforceable`), omzetten wist de handmatige aantallen van die unit. Gekozen optiewapens
(loadout → `w.count`) gaan van het basiswapen van dezelfde soort af. Zelf aanpassen kan nog steeds
(`s.counts[stand|unit|wapen]`).

`damagemath.js` is bewust DOM-vrij en los te testen met `ko-import/test-damage.mjs`
(23 tests). Aannames, allemaal AoS 4e:
- Ongewijzigde **1 mislukt altijd** (hit, wound én save); crit = ongewijzigde **6**.
- `crit: "hits2"` = extra hit per 6, `"autowound"` = wound-rol overslaan,
  `"mortal"` = wound én save overslaan (alleen de ward telt nog).
- Herwerpen vergroot óók de crit-kans: `p + f·p` met `f` = 1/6 (1-en) of 1−p (alles).
- Rend verslechtert de save, de ward niet.
- Attacks/damage mogen dobbelnotatie zijn (`2D6`, `D3+3`); een waarde die naar een
  ability verwijst (`⟝See …⟞`) geeft `unknown: true` — die wapens worden overgeslagen
  in plaats van geraden.

Attacks zijn per model; het `× modellen`-veld per wapen staat standaard op de unitgrootte (zie
boven). Zonder `modelCount` (eigen kaartje) is dat 1 en staat er "grootte onbekend".

Buffs staan **per wapen** (`s.buffs[kind|naam]`) — een charge-bonus geldt zelden voor je boog.
Met "overnemen voor alle wapens" zet je ze in één klik gelijk; alleen de aanpassingen bij het
doelwit zijn game-breed. ⚠️ `buffsOf()` **vult het bestaande object aan en vervangt het nooit**:
de steppers en chips houden een verwijzing naar dat object vast, dus een kopie terugzetten
laat ze in het niets schrijven (die bug zat er even in).

## Sync-conflicten (waarom je data niet meer verdwijnt)
Elke `pushData` stuurt `baseUpdatedAt` mee: de serverversie waarop deze client
voortbouwt. Is de server inmiddels verder, dan antwoordt appsync met **409** plus de
actuele data, en voegt `mergeRemoteData` in app.js samen **op id** (armies, gameArchive,
tournaments, modelLibrary): alles wat op de server staat maar hier niet, komt erbij.
Daarnaast synct de app opnieuw bij `visibilitychange` (terug op de voorgrond).

**Toernooien vormen de uitzondering**: daar voegt `mergeTournament` slot voor slot samen
(`done`, `archivedId`, `game`, battleplan — informatie wint van leegte), want "deze ronde is
gespeeld" mag nooit verdwijnen. Daarnaast draait `reconcileTournaments(data)` bij elke login
én na elke merge: die koppelt gearchiveerde toernooigames terug aan hun slot via
`tournamentId` + `gameLabel`, en zet een ronde weer open als het record verwijderd is. De app
repareert zichzelf dus.

Aanleiding (13-09-2026): na 5 gespeelde GT-games stond het toernooi weer op 0/5. De
archiefrecords waren er nog (die worden per stuk samengevoegd), maar een apparaat dat het
toernooi nog als onbegonnen kende won op id-niveau en wiste de `done`-vlaggen.

Bij hetzelfde id is het een **driewegvergelijking** met `syncBase` (app.js): de versie die dit
apparaat het laatst van de server kreeg of erheen pushte (`rememberBase`, ook na elke geslaagde
push via `backend.setPushHandler`). Is het item hier ongewijzigd t.o.v. die basis maar op de
server wel veranderd, dan wint de **server**; anders de **lokale** versie (dat heb je op je
scherm aangepast). Een verwijdering op het ene apparaat kan via het andere terugkomen. Data
terugkrijgen is minder erg dan data kwijtraken.

Aanleiding (08-10-2026): vóór de driewegvergelijking won lokaal altijd. Een apparaat dat de app
nog open had, draaide zo de modelaantallen terug die `add-modelcount-sigdex.mjs` net in de
opgeslagen legers had gezet (6 van Lucs 7 legers). ⚠ **Server-scripts die legerkopieën
aanpassen** werken dus pas betrouwbaar als alle apparaten deze versie draaien; laat na zo'n
script controleren of het bleef staan.

⚠️ Dit werkt alleen met een appsync die `baseUpdatedAt` kent (commit "optimistic locking").
Een oudere backend negeert het veld en dan is er geen bescherming — bij het uitrollen dus
**eerst appsync bijwerken en herstarten**, daarna de app.

Aanleiding (06-09-2026): een Android-app die uren op de achtergrond stond pushte zijn
verouderde geheugen over de server heen; twee gearchiveerde games en een leger verdwenen.
Teruggehaald uit `~/backups/pi-backup-*.tar.gz` op de Pi — die dagelijkse tarball bevat
`appsync/data/db.json`, en appsync zelf houdt géén versiegeschiedenis bij.

## Ability-weergave (`js/abilityview.js`)
Alle ability-teksten — warscroll-abilities, enhancements, faction- én subfaction rules,
battleplan-abilities — gaan door `abilityBodyHtml(ab, esc)`. Die trekt de vaste vorm uit de
data uit elkaar:

    [Once Per Turn (Army), Any Combat Phase]   → gekleurde timing-chips
    Declare: …                                 → blok met label
    Effect: …                                  → blok met label

`parseAbility()` herkent timing tussen blokhaken (1637 van de 2538 teksten) én zonder haken,
maar dan **alleen** als de eerste regel er echt als timing uitziet (`TIMING_RE`) — anders zou
een gewone openingszin verdwijnen. Heeft een ability geen timing in de tekst, dan tonen we
zijn `phases`-velden als chips in dezelfde kleuren. `markNumbers()` accentueert afstanden
(12"), dobbelstenen (D3, 2D6) en rolresultaten (4+).

**CP-kosten** (`cpCost`) staan als gevulde gouden chip **vooraan** in de timing-rij
(`.tchip.t-cp`), niet meer onderaan tussen de keywords; `abilityBodyHtml` doet dat overal,
dus companion toont geen aparte `abilityTagsHtml`/`costTag` meer (dat gaf dubbele chips). In
lijsten (set-up-roster, unit-kiezer) zet `cpAbilitiesHtml(m)` de CP-abilities van een unit en
zijn enhancements erbij, zodat je het ziet zodra je hem toevoegt. Bron: Sigdex
(`ko-import/sync-cpcost-sigdex.mjs`).

**Weapon abilities** (`weaponAbilities`/`weaponAbilityClass` in modelview.js) staan als chip
**in de aanvalsrij** in plaats van als voetnoot: crits rood (vol vlak — die doen het werk),
Anti-X violet, Charge oranje, Shoot in Combat amber, Companion neutraal grijs. Eén `bonuses`-
veld kan er meerdere bevatten ("Charge (+1 Damage), Companion"), dus splitsen we op komma's
buiten de haakjes. Een brede tabel scrollt in zijn eigen `.weapons-wrap` — nooit de hele popup.

**Kleurconventie** staat als CSS-variabelen in `:root` (`--ph-hero`, `--ph-move`, `--ph-shoot`,
`--ph-charge`, `--ph-combat`, `--ph-round`, `--ph-passive`, `--ph-deploy`, `--ph-react`) en
wordt overal hergebruikt: timing-chips, de koppen van de wapentabellen (ranged = amber,
melee = rood) en de sectiekoppen in de warscroll-popup. Eén fase = één kleur, in de hele app.

**Lange teksten**: `richText()` maakt van regels als "1 Glyph of Shyish: …" een opsomming met
het nummer in de marge en het deel vóór de dubbele punt vet; `maybeClamp()` klapt alles boven
280 tekens in met een **lees-meer**. Elke `•` begint een eigen regel: Sigdex zet opsommingen
vaak midden in de lopende tekst, en zo worden ze een ingesprongen lijst. Dat laatste is bewust een checkbox + label (geen
JavaScript), zodat elke plek die deze HTML als string invoegt het gratis meekrijgt — let op:
de ids komen uit een teller, dus de HTML moet in het document terechtkomen, niet gedupliceerd.
Declare/Effect zijn omkaderde blokken waarin het label als koprand aan zijn eigen tekst
vastzit.

⚠️ De parser mag nooit tekst opeten: `ko-import/test-abilityview.mjs` controleert de regels en
er is een droogloop over alle 2538 teksten gedaan (0 tekstverlies). Verander je de regexes,
draai die controle dan opnieuw.

## Data-updates: werkwijze en scripts (`ko-import/`)

> ⚠️ **BSData is offline (DMCA van Games Workshop, 12-11-2026)**: alle BSData-repo's zijn van GitHub
> gehaald, `raw.githubusercontent.com/BSData/age-of-sigmar-4th/...` geeft 404. Alles wat hieronder
> BSData leest (`refresh-<faction>.mjs`, `driver-aor.mjs`, `fix-enhancement-points.mjs`, de audits tegen
> BSData) werkt niet meer. **Geen forks van die repo gebruiken** om de takedown te omzeilen. Nieuwe content
> komt nu uit Sigdex' main-blob via `add-from-sigdex.mjs`.

### Dagelijkse sync met Sigdex (`dbsync.mjs`, Luc 28-11-2026)
Op de Pi (`~/ko-import`, cron van user `luc`): `30 4 * * * node dbsync.mjs check` en
`*/5 * * * * node dbsync.mjs pending`. Logs per run in `~/ko-import/dbsync/runs/` (laatste 20),
de Sigdex-stand van de vorige keer in `dbsync/basis.json`.
- **Verschil = Sigdex gisteren vs Sigdex vandaag** (vingerafdruk per leger/unit/upgrades/lores/RoR/GHB),
  níét Sigdex vs onze database. Zo blijven onze bewuste afwijkingen staan en neemt een nacht alleen
  over wat er bij Sigdex echt veranderde. De bestaande sync-scripts doen het werk; ze krijgen via
  `sigdex-local.mjs` een **delta-overlay** (alleen gewijzigde units/factions; `SIGDEX_MAIN` = vaste
  kopie van de main-blob) en `ONLY_FACTIONS` + `ALLEEN_ECHT=1` (tekstverschillen in alleen
  hoofdletters/apostroffen/streepjes/spaties tellen niet; Legends alleen met Sigdex-bron).
- **Klein → automatisch**: punten, stats, wapens, abilities/teksten, keywords, wards, unitgrootte,
  Legends, regiment-opties, nieuwe units (`add-from-sigdex MODE=units`), nieuwe battle traits/
  formations/enhancements/lores + hun punten (`MODE=rules`), lores, RoR's, en de kopieën in opgeslagen
  legers. Vooraf een regelarchief-snapshot van factions met punt- of unitwijzigingen.
- **Groot → akkoord** in de app (scherm **Database-updates**, `js/dbupdates.js`; admin tikt
  Doorvoeren/Afwijzen → blob `dbupdates-akkoord`, alleen geldig als `updatedBy` de admin is; `pending`
  voert het binnen 5 min uit): nieuw battletome (andere publicatie, ≥ 4 nieuwe units of ≥ 40% gewijzigd;
  `add-from-sigdex MODE=full` + alle syncs) en nieuwe faction (idem + blob `factionlist` die de app bij
  het inloggen in `AOS_FACTIONS` zet). **Puntkopieën in legers** (31-12-2026): `update-army-points.mjs` werkt `armies`, `opponentArmies` én
  `inspirationArmies` bij (gespeelde potjes niet) en maakt alleen bij een echte wijziging een backup.
  Naast de stap `legers-punten` in elke sync draait na `check` en elke `pending` (5 min)
  `legersNaPuntwijziging()`: vingerafdruk van alle puntbronnen (faction-blobs, RoR, AoR-enhancements,
  universal lores) in `dbsync/punten-vingerafdruk.txt`; gewijzigd (bijv. via de database-editor) →
  legers bijwerken + log-entry zonder legernamen. **Niet-legaal-teken**: `armyIssues`/`illegalMark`/
  `illegalSuffix` in armyexport.js (boven 2000 punten, Legends-units, unique dubbel) → rood `!` achter de
  naam op home, inspiratie, recente tegenstanders, kijkversie (met reden) en `(!)` in legerkeuzelijsten.
  **Handwerk** (alleen melding): verdwenen of samengevoegde faction, GHB-wijziging.
  **AoR's** (nieuw/gewijzigd/verdwenen) gaan sinds 28-12-2026 **automatisch**: `plan.aorSync` → stap
  `aor-sigdex` (`sync-aor-sigdex.mjs`, leest `SIGDEX_MAIN`; schrijft en maakt een backup alleen bij een
  echte wijziging) na `aor-enhancement-punten` en `aor-units`; de AoR-namen komen als notitie in het log.
- **Status** in blob `dbupdates` (`lastCheck`, `lastChange`, `log`, `pending`, `lastError`); de app
  toont een balk op het startscherm bij nieuwe wijzigingen (per gebruiker in localStorage onthouden)
  of, voor de admin, bij items die op akkoord wachten. Knop "Updates" in het Database-scherm.
- **Eerste keer**: `node dbsync.mjs baseline` legt de huidige Sigdex-stand vast en zet de
  **achterstand** (Sigdex-main vs onze database: ~100 wapens/punten/teksten) als akkoord-item klaar.
- `sigdex-main-overlay.mjs` zet main-teksten om naar de stijl van de openbare bestanden
  (`^^KEYWORDS^^` in hoofdletters, `’`) en corrigeert bekende tikfouten (`KORRECTIES`: "Reaper' Blades",
  "Anit-Infantry"). `FACTIONS=ALL` = alle hoofdlegers.
- **Sigdex-branches** (`api.sigdex.xyz/manifest` geeft ze): een nieuw battletome kan eerst in een
  eigen branch staan voordat het in main komt. Seraphon stond op 7-12-2026 in branch `seraphon`
  (revisie 43, voorlopig). De rest van zo'n branch wijkt af van main: daar 47 andere legers.
  `BRANCH=seraphon FACTION=Seraphon node dbsync.mjs branch` werkt alleen op die faction (eerst met
  `REPORT=1`). Volgorde:
  1. Momentopname in het regelarchief.
  2. `replace-faction-from-sigdex.mjs` vervangt de blob. Dit voegt niet alleen toe, zoals
     `add-from-sigdex`, maar vervangt:
     - warscrolls opnieuw opgebouwd, met hetzelfde id;
     - SoA-units en SoA-enhancements mee, met `soa:true`; Scourge of Ghyran eruit;
     - units die niet meer in het boek staan krijgen `legends:true`;
     - wapenopties blijven alleen staan als hun wapens nog bestaan, en krijgen de nieuwe
       wapennamen;
     - army choices, zoals "Stages of the Great Plan" (kies 3 van 5), worden een faction rule met
       de opties in de tekst.
  3. De gewone sync-stappen voor alleen die faction, zonder lores, RoR en AoR.
  De basis van `check` blijft ongemoeid. De faction-blob krijgt `sigdexBranch: {branch, publication,
  revision, date}` en de lores krijgen `bron`. Gevolgen:
  - `check` slaat kleine wijzigingen in main voor die faction over, want die gaan over het oude boek.
  - Een battletome-item in main houdt hij alleen als main dezelfde publicatie heeft.
  - Doorvoeren draait dan `replace-faction-from-sigdex` met main. Dat haalt ook de markering weg.
  `branch-report.mjs` maakt
  vooraf een leesbaar verschilrapport (branch tegenover onze database). De omzetting van Sigdex naar
  ons schema staat in `sigdex-convert.mjs` en wordt gedeeld met `add-from-sigdex`.
- **Nieuwere bron dan Sigdex** (bijv. een GW-pdf): een lore met `bron` wordt door `sync-lore-text`
  overgeslagen tot Sigdex dezelfde teksten en casting values heeft. Daarna gaat `bron` eraf en volgt
  de lore Sigdex weer.
  Voorbeeld van 7-12-2026: de GW-pdf "aos christmas endless spells" van 6-12.
  - Ingevoerd met `apply-universal-pdf.mjs`, de data staat in `universal-xmas-2026.mjs`.
  - Bijgewerkt: de 6 universal manifestation lores (casting values en teksten) en hun 18
    warscrolls, allemaal met Ward (6+).
  - Kopieën in opgeslagen legers zijn bijgewerkt als ze niet zelf aangepast waren.
  - Nieuw: de universal enhancements "Sparks of Aqshy" (Tinderbox Charge, Magma-Tunnel Map en
    Rage Runes; artefacts, alleen heroes, niet in een RoR).
- **GW Battle Profiles + Rules Updates december 2026** (16-12-2026), ingevoerd vóór Sigdex ze had:
  - `ko-import/apply-dec2026.mjs` (REPORT/Pi, idempotent): punten uit `dec-points.json` (249 in 25
    facties + 23 RoR's; alleen gezet als de oude waarde klopt) en 26 regelteksten uit
    `dec2026-rules.mjs` (alleen items met de badge NEW/UPDATED), plus de kopieën van die teksten in
    opgeslagen legers. Daarna `update-army-points.mjs` en `rulesarchive.mjs diff`.
  - De puntenlijst is gemaakt door de punten-pdf (`pdftotext -raw`, per faction en per
    HEROES/UNITS/TYPE-tabel, SoA-blokken apart) naast de database te leggen. Een wijziging telde
    alleen als oud + de delta uit de pdf ("(-10)") precies het nieuwe getal gaf; de rest bleken valse
    treffers ("Royal Zombie Dragon" binnen "… on Royal Zombie Dragon").
  - Regelarchief: elke faction en de renown-blob vooraf gesnapshot ("vóór Battle Profiles december 2026").
  - ⚠ dbsync werkt op Sigdex-verschillen. Verandert Sigdex een van deze units om een andere reden
    vóór het de update heeft, dan zet de nacht de oude punten/tekst terug. Na de Sigdex-update even
    controleren.
  - GW schrijft in Nurgle's Menagerie "Power Trough"; ingevoerd als het universele command 'Power Through'.
- **Sigdex-server 4.2.1** (7-12-2026) zet bij elk leger `upgrades.armyChoices`, meestal leeg. De
  vingerafdruk negeert een lege; anders leek elke AoR gewijzigd.
- dbsync onthoudt welke `db.json.bak-*` zijn eigen runs maakten (`dbsync/backups.json`) en ruimt
  alleen die na 30 dagen op.
- **Punten, per soort** (gecontroleerd 28-11-2026): units → `update-points-sigdex` (delta); RoR →
  `fix-ror-sigdex` (bij ror-hash); enhancements/formations/faction-lores → `add-from-sigdex MODE=rules`
  (bij upgrades-/formations-hash); universal manifestation lores → `sync-universal-lore-points`
  (bij lores-/universal-hash). Daarna trekken `update-army-points` (units, enhancements op het model,
  `subfactionPoints`, spell/prayer/manifestationLore, `regiments[].ror`) en `update-army-gaps` de
  opgeslagen legers bij — die twee draaien altijd over **alle** factions, ook als alleen RoR of
  universal lores veranderden. AoR-enhancements → `sync-aor-enhancement-points` (eigen vingerafdruk
  `enhPts`/`upZonder` per AoR: alleen punten anders = automatisch, iets anders aan de AoR = handwerk);
  `update-army-points` pakt bij `army.aor` de punten uit de AoR.
- Sigdex zet onder elk leger ook manifestations, "(2 Models)"-varianten en gedeelde helden (Kragnos);
  `add-from-sigdex` slaat die over, net als Scourge-varianten (SoA blijft handwerk).

### Bronnen: BSData voor regels, Sigdex voor de rest
- **BSData** (`github.com/BSData/age-of-sigmar-4th`, `.cat`-XML) is de basis voor warscrolls,
  regels, formations, enhancements en lores. Onze parsers (`parse-faction.mjs`,
  `parse-enh.mjs`, `parse-regiments.mjs`, `parse-lores.mjs`, `parse-weaponoptions.mjs`) zetten
  dat om naar ons schema.
- **Sigdex** zegt "displays data from BSData", maar is meer dan dat — en wordt door Luc als
  waarheid aangewezen. Twee soorten Sigdex-data:
  - **Publiek** (rechtstreeks met `fetch` op te halen, ook vanaf de Pi):
    `https://sigdex-storage.nyc3.digitaloceanspaces.com/aos-data/warscrolls.json` (alle
    warscrolls: stats, wapens met `weaponAbilities`, abilities met `timing`/`declare`/`effect`,
    keywords, `ward`) en `.../factions.json` (battleTraits, heroicTraits, artifacts,
    otherEnhancements, met `timing`). **Geen punten.**
  - **Alleen in de app**: de samengestelde set mét punten en regiment-opties, in de IndexedDB
    van sigdex.io onder `scrolldex → aosData` (`armies[naam].units[].points`,
    `.battleProfile.regiment_options`, `regimentsOfRenown`, `version.battleProfiles`).
    Exporteren zonder alles door de chat te halen: op sigdex.io
    `window.name = JSON.stringify(payload)`, naar `http://localhost:<poort>` navigeren
    (window.name overleeft een cross-origin navigatie) en daar naar een lokale ontvanger POSTen
    — rechtstreeks van https naar http://localhost blokkeert de browser als mixed content.

### Waarom niet alles uit BSData
Wat we de harde weg hebben geleerd (sep–okt 2026):
- **Punten in BSData lopen achter.** Sigdex legt er een aparte Battle Profiles-bron overheen.
  Een audit tegen BSData meldde "alles gelijk" terwijl er 178 verschillen waren.
- **Wards staan in BSData als categorie** (`categoryLink name="WARD (6+)"`), niet als
  karakteristiek. Onze parser las alleen karakteristieken → 313 kaartjes zonder ward.
- **Regiment-opties kunnen voorwaardelijk zijn** (`<modifier field="category" type="add">`, bijv.
  "Eager Lout" bij Sons of Behemat). Dat kan de parser niet oplossen → heroes zonder bruikbare
  opties, een leeg regiment. Raakte 29 heroes, o.a. 9 Ogors.
- **Dezelfde wapennaam als ranged én melee** (werpspiezen, de Moonclan Bow) voegde de importer
  samen → 14 ontbrekende wapenprofielen.
- Battle formations stonden hardcoded in `AOS_FACTIONS` → na een nieuw boek namen zonder regels.
  De set-up en battle set-up lezen ze nu uit de gedeelde database.

### Scripts
Draaien op de Pi in `~/ko-import` (kopiëren met `scp`; de map is gitignored en staat lokaal in
`C:\Users\lucde\ko-import`). Alles wat schrijft heeft `REPORT=1` voor een rapport zonder te
schrijven, maakt vooraf een `db.json.bak-*` en schrijft **via de API** (appsync houdt de database
in het geheugen). ⚠️ Een REPORT-run direct na een echte run kan nog oude data lezen: appsync
schrijft met 250 ms vertraging naar schijf.

| Script | Wat |
|---|---|
| `refresh-<faction>.mjs` (`refresh-ogor`, `refresh-sob`) | Nieuw battletome: hele faction-blob opnieuw uit BSData, handmatige SoA-content (`soa:true`) blijft |
| `audit-points-sigdex.mjs` | Punten: onze database vs Sigdex (read-only, lokaal met dumps) |
| `update-points-sigdex.mjs` | Punten van units en Regiments of Renown bijwerken |
| `fix-regiment-options.mjs` | Regiment-opties + sub-hero-keywords uit Sigdex (hoofdleger gaat vóór Armies of Renown) |
| `audit-warscrolls-sigdex.mjs "<faction>"` | Kaartjes vs Sigdex: stats, wapens, abilities, keywords (read-only) |
| `fix-warscroll-gaps.mjs` | Aanvullen: ward, ontbrekende abilities, keywords, champion/musician/banner. Een Sigdex-ability met dezelfde tekst als een ability waarvan Sigdex de naam niet meer kent = hernoemd → naam overnemen i.p.v. toevoegen (24-12-2026; `EIGEN_NAMEN` = onze bewuste schrijfwijzen, bijv. Bestial Onslaught). `update-army-gaps.mjs` doet hetzelfde in opgeslagen legers |
| `fix-weapons.mjs` | Wapens: koppelen, hernoemen, stats, weapon abilities, ontbrekende toevoegen |
| `fix-timings.mjs` | Fases van abilities afleiden uit hun timing (regels hieronder) |
| `sync-ability-text.mjs` | Ability-teksten (kaartjes, faction rules, enhancements) **letterlijk** van Sigdex, mét originele timing; ook in opgeslagen legers |
| `sync-lore-text.mjs` | Lore-entries (spells, prayers, manifestation-spells, ook de universal lores) letterlijk van Sigdex (`https://api.sigdex.xyz/blob?name=main`, `lores.{spell,prayer,manifestation}` en `universal`): `[timing]`/Declare/Effect, `value` = Sigdex-`cost`, keywords op `entry.keywords` (als chips getoond). Ook leger-kopieën. 09-10-2026: alle 200 entries |
| `sync-formation-text.mjs <export.json>` | Hetzelfde voor battle formation-regels (bron: Sigdex-export uit de IndexedDB) |
| `find-unsourced-text.mjs` | Read-only: teksten zonder Sigdex-bron, met de dichtstbijzijnde Sigdex-naam (tikfout of echt eigen?) |
| `audit-legends-sigdex.mjs` / `fix-legends-sigdex.mjs` | `model.legends` gelijk aan Sigdex' `legends`-veld (niet aan het LEGENDS-keyword: Gutter Runners hebben dat maar zijn geen Legends); ook RoR- en leger-kopieën. Op 08-10-2026: 84 aan, Fatemaster uit |
| `add-modelcount-sigdex.mjs` | `model.modelCount` (unitgrootte) uit Sigdex, ook in leger- en RoR-kopieën — nodig voor models/wounds per leger |
| `repair-reverted-armies.mjs` | Herstel van legerkopieën die een apparaat had teruggedraaid (09-10-2026: 113 teksten, 57 modelaantallen, 2 units zonder wapens bij Luc). Ook bruikbaar als controle: met `REPORT=1` toont het wat er in legers afwijkt van de database |
| `fix-enhancement-points.mjs` (`FACTION="…"`) | Enhancement-punten van één faction gelijk aan BSData — op 09-10-2026 voor alle 242 enhancements gelijk aan Sigdex; controleer dat na het draaien (kosten op de selectionEntry zelf, geen kosten = 0; SoA blijft); ook de kopieën op `model.enhancements`. ⚠ `refresh-<faction>.mjs` neemt enhancement-punten **niet** mee — na een nieuw boek dit script draaien (09-10-2026: Sons of Behemat had bij 21 enhancements geen punten) |
| `audit-unitpoints-bsdata.mjs` | Read-only: unitpunten (= Sigdex) naast de actuele BSData, met welke legers een afwijkende unit gebruiken. 09-10-2026: 876 van 877 gelijk; het ene verschil (Crypt Flayers 90 vs 140) is een tweede entryLink in BSData naar dezelfde unit, niet echt. Units met een eigen naam (Gelgus Pust, Kurnoth Hunters, Hobgrotz Vandalz) vindt het niet in BSData |
| `fix-universal-lore-points.mjs` | Punten van de universal manifestation lores, vaste lijst volgens **Sigdex** (Primal Energy 10, Forbidden Power 20, Morbid Conjuration 20, de rest 0). BSData rekende op 09-10-2026 20/10/20 voor Aetherwrought/Twilit/Krondspine; dat is even doorgevoerd en op Lucs verzoek teruggedraaid. Ook de kopie op `army.manifestationLore` |
| `dedupe-renamed.mjs` | Eenmalig 24-12-2026: dubbele abilities met identieke tekst (Sigdex hernoemde op 22-12 o.a. Painbringers, Blood Stalkers, Sylvaneth-kaartjes) → de huidige Sigdex-naam blijft, ook in opgeslagen legers. Herhaalbaar (REPORT=1) |
| `remove-stale-abilities.mjs` | Expliciete lijst (met Luc doorgenomen): oude abilities weg die onder een nieuwe Sigdex-naam al op het kaartje stonden — een uitzondering op "nooit weghalen" |
| `fix-unsourced-text.mjs` | Expliciete lijst: tikfouten in namen rechtzetten + tekst overnemen |
| `rename-warscrolls-sigdex.mjs` | Warscrolls hernoemen naar de Sigdex-naam: vervangt elke exact gelijke string in alle aoscompanion-data (kaartje, regiment-opties, RoR/AoR, legers, lijst-momentopnames). Stopt als de nieuwe naam al bestaat |
| `update-army-points.mjs` / `update-army-gaps.mjs` | Hetzelfde voor de kopieën in **opgeslagen legers** (points: units, enhancements, formation, lores, RoR) |
| `sync-aor-enhancement-points.mjs` | Enhancement-punten van de Armies of Renown gelijk aan Sigdex (alleen punten van bestaande enhancements; voor dbsync) |
| `sync-universal-lore-points.mjs` | Universal lore-punten gelijk aan `main.universal` van Sigdex (voor dbsync; vervangt de vaste lijst hierboven) |
| `sigdex-main-overlay.mjs <map>` + `sigdex-local.mjs` | ⚠ De openbare `warscrolls.json`/`factions.json` lopen achter (nov 2026: nog Fyreslayers, geen Khazalite Holds). De overlay maakt een kopie waarin de facties uit `FACTIONS` (standaard Khazalite Holds) uit de actuele main-blob komen; de rest blijft byte-gelijk. Schrijft ook `sigdex-regiments.json` en `sigdex-formations.json` (voor `fix-regiment-options`/`sync-formation-text`). Draaien zonder de scripts aan te passen: `SIGDEX_DIR=<map> ONLY_FACTIONS="<faction>" node --import ./sigdex-local.mjs <script>.mjs` — `ONLY_FACTIONS` laat het script alleen die faction-blobs zien (back-ups blijven volledig) |
| `refresh-khazalite.mjs` | Nieuwe faction Khazalite Holds uit BSData (kopie van `refresh-sob`), mét de SoA-varianten uit BSData (`soa:true`) |
| `audit-khazalite.mjs` (`FIX=1`) | Khazalite Holds vs Sigdex: punten, unitgrootte, ward, legends, regiment-opties, enhancement-/lore-/formation-punten, ontbrekende namen. `FIX=1` zet lore-punten en ward/punten van de SoA-content (die de sync-scripts overslaan) gelijk |
| `audit-ror-sigdex.mjs` / `fix-ror-sigdex.mjs` | Regiments of Renown vs Sigdex (punten, legers, units, abilities). Fix: punten = Sigdex' RoR-prijs (sinds 28-11-2026; die kan afwijken van de unit-prijs: Gotrek 270 als RoR, 220 als Khazalite Holds-unit — `update-points-sigdex` doet RoR-punten alleen met een IndexedDB-export, dbsync's export heeft ze niet), `allowedArmies` = Sigdex' `selectableIn` beperkt tot onze facties (Sigdex noemt ook Legends-legers als Beasts of Chaos), abilities als de namen afwijken, ontbrekende RoR's toevoegen als hun units bestaan. Units die bij ons geen warscroll hebben (manifestations in Coven of Thryx/Sigil Convocation) en Heroes of the Jade Abbey (geen vaste units) worden alleen gemeld |
| `migrate-khazalite-ror.mjs` | RoR's: Fyreslayers → Khazalite Holds in `allowedArmies`, KH-RoR's (Fjori's, Gotrek, nieuw: Fjori's Vengeance, Thengin's Grudgesettlers) opnieuw uit de KH-blob |
| `archive-fyreslayers.mjs` | Archief van de oude regels in de gedeelde blob `archive:Fyreslayers` (faction-blob, de AoR Lofnir Drothkeepers, oude versies van gewijzigde RoR's), uit de back-up van vóór de overgang |

### Regelarchief (`js/rulesarchive.js`, `ko-import/rulesarchive.mjs`)
Luc (08-11-2026): bij **grote** wijzigingen (nieuw boek, puntenupdate, nieuw GHB-seizoen, nieuwe
editie; geen kleine tekstcorrecties) de oude regels bewaren, en bij een oude game de regels van toen
kunnen teruglezen.
- **Index**: gedeelde blob `rulesarchive` = `{current: {edition, ghb}, editions, ghbSeasons, versions}`.
  Een versie `{id, kind, subject, label, until, edition, ghb, key}` is de stand zoals die gold **tot**
  `until`; de inhoud staat in de gedeelde blob `key`. kind `faction` (`{faction, armiesOfRenown}`),
  `gamedata` (GHB), `renown` (`{regimentsOfRenown, armiesOfRenown}`), `universal`.
  Eerste versies (08-11-2026): `archive:Fyreslayers` en `archive:renown:2026-11-08`.
- **Elke game** (`buildGameRecord`) krijgt `rules: {edition, ghb}` = `currentRules()`; de companion
  laadt de index bij het openen van een game. Games zonder `rules` gelden als AoS 4 + GHB 2026-27
  (`DEFAULT_RULES`); alle 15 bestaande games zijn met `rulesarchive.mjs init` zo ingevuld.
  Te wijzigen bij "Gegevens bewerken" in het archief (die laat ook een opgeheven faction staan).
- **Archief**: detail toont "Regels van deze game" (`sourcesForGame`): editie, GHB-seizoen (versie op
  `ghb`), de factions van beide kanten (eerste faction-versie met `until` > speeldatum; anders huidig, of
  "bestaat niet meer"), en RoR/AoR-versies. RoR/AoR tellen alleen als oud als er in die game een AoR of
  RoR gespeeld is én juist die veranderd is of niet meer mag bij die army: `rulesarchive.mjs diff`
  zet per renown-versie `changed` (inhoud anders/verdwenen, hernoemingen genegeerd via `HERNOEMD`) en
  `removedArmies`. **Draai `diff` na elke RoR/AoR-update.** Het snapshot-venster zet per AoR/RoR "nog
  geldig" / "sindsdien veranderd" / "niet meer voor X". Kaartje toont "Oude regels".
  "Regels van toen" opent de snapshot read-only (battle traits, formations, enhancements, lores,
  warscrolls met de gewone popup, AoR's; GHB: seasonal rules, battleplans, tactics). Snapshots worden
  niet in localStorage gecachet (te groot); offline dus niet te openen.
- **Werkwijze** (op de Pi, eerst `REPORT=1`): vóór een nieuw boek of puntenupdate
  `KIND=faction SUBJECT="<faction>" LABEL="vóór …" node rulesarchive.mjs snapshot` (en `KIND=renown`
  als de RoR's/AoR's veranderen); bij een nieuw seizoen `ID=ghb-2027-28 NAME="General's Handbook
  2027-28" node rulesarchive.mjs season` vóór het seeden van de nieuwe gamedata; bij een nieuwe editie
  `rulesarchive.mjs edition` (archiveert gamedata, renown en universal). Kernregels van een editie
  staan niet in de app; "Editie" is alleen het label.

### Khazalite Holds (nov 2026): Fyreslayers opgeheven
- De Fyreslayers zijn opgegaan in **Khazalite Holds** (nieuw battletome, ook duardin van Cities/
  Kharadron en nieuwe units). `AOS_FACTIONS` kent alleen nog Khazalite Holds (formations War Callers,
  Hearthsworn Defenders, Unyielding Anvil, Wayfarer Nomads); de lijst-import leest "Fyreslayers"
  als Khazalite Holds (`FACTION_ALIASES` in listimport.js). De Army Repository is meegenomen.
- **Niets verwijderd** (Luc: archiveren): `faction:Fyreslayers` staat nog in de database (onzichtbaar,
  want niet in `AOS_FACTIONS`) en alles van vóór de overgang staat ook in `archive:Fyreslayers`.
  Scripts die over alle `faction:*` lopen zien Fyreslayers dus nog — sla die faction over.
- Opbouw: `refresh-khazalite.mjs` → `fix-enhancement-points` → `fix-regiment-options` en de
  sync-scripts via de overlay (zie tabel) → `audit-khazalite.mjs FIX=1` (eindstand: geen verschillen
  met Sigdex) → AoR's met `driver-aor.mjs ONLY="Khazalite Holds"` (4 AoR's; The Duardin Ascendant
  is Legends en blijft weg, net als bij Cities/Kharadron) → `migrate-khazalite-ror.mjs`.
- ⚠ Throngankor Alliance laat ook Kharadron-units toe; de unit-picker kiest uit de faction-blob,
  dus die units zijn in de app (nog) niet te kiezen.
- Tegelijk op Lucs verzoek alle overige RoR-verschillen met Sigdex rechtgezet (`fix-ror-sigdex.mjs`;
  3 RoR's toegevoegd: Okar's Torrbad, Urrgar's Maulerguts, Krong the Club), "Outlaw Cannonade Cogford"
  hernoemd naar Sigdex' "Cogfort" (ook in Lucs leger en archief) en de openstaande warscroll-gaten van
  Hobgrotz Vandalz, Gelgus Pust en de Kurnoth Hunters aangevuld.

### Werkwijze bij een puntenupdate of nieuw boek
0. **Eerst archiveren** (regelarchief, zie boven): `rulesarchive.mjs snapshot` voor die faction / de RoR's / een nieuw GHB-seizoen.
1. **Nieuw boek**: `refresh-<faction>.mjs` (kopie van `refresh-ogor.mjs`), daarna `fix-enhancement-points.mjs` voor die faction.
2. **Sigdex-export** maken (zie boven) en `update-points-sigdex.mjs` + `fix-regiment-options.mjs`.
3. `fix-warscroll-gaps.mjs`, `fix-weapons.mjs`, `fix-timings.mjs`, `sync-ability-text.mjs`,
   `fix-legends-sigdex.mjs`, `add-modelcount-sigdex.mjs` — elk eerst met `REPORT=1`.
4. Controle: `audit-warscrolls-sigdex.mjs` per faction, en tel per faction de heroes waarvoor
   `canTakeInRegiment` niets toestaat (hoort 0 te zijn).
5. **Opgeslagen legers** bijtrekken (`update-army-*`). Een leger bewaart een kopie van elk
   kaartje; zonder deze stap rekent het met oude punten en mist het nieuwe wards/abilities.
6. Luc laten weten dat hij open apps opnieuw moet openen.

### Vaste afspraken in de scripts
- **Alleen aanvullen, nooit weghalen.** Eigen keywords (EAGER LOUT, GUILD OFFICER, LEGENDS)
  blijven staan, wapens die alleen bij ons bestaan ook (vaak een wapenoptie).
- **Ability-teksten letterlijk zoals in Sigdex** (Luc wil ze precies zo kunnen lezen):
  `[timing]` + `Used By:`/`Declare:`/`Effect:`, alleen de markdown (`**`, `^^`) eraf. De
  `phases` blijven bepalen *waar* een ability in de speelmodus staat. Teksten zonder
  Sigdex-bron blijven zoals ze zijn. Na de opruimronde van 06-10-2026 zijn dat er nog 15, allemaal
  verklaard: Blissbrew Homunculus (Sigdex spelt "Homonculus"), Khorgos Khul / Khul Ascended /
  Athol Khul (niet in Sigdex; volledig tegen BSData gecontroleerd en met `fix-khul.mjs` gelijk
  getrokken: wards, Legends-vlag, Effect-labels) en de 6 Idoneth-tides (Concealing Tide t/m Storm's
  Wrath: ontbreken in Sigdex' `factions.json`, maar zijn woord voor woord gelijk aan BSData).
- **Onze typografie blijft.** Hernoem een wapen alleen als de *genormaliseerde* naam verschilt;
  een apostrof, streepje of hoofdletter is geen reden.
- **Hernoemd wapen = ook `weaponOptions` (`name`/`replaces`) en `weaponLoadout` in legers**,
  anders raakt een gekozen loadout los.
- **Ranged en melee apart vergelijken.** Sigdex heeft soms een ranged wapen óók als melee met
  dezelfde naam terwijl BSData daar iets anders heeft (Eyes of the Nine). Zo'n naam koppelen we
  niet "bij uitsluiting", en voegen we niet toe als wij in die soort al een eigen wapen hebben.
- **Leger-kopieën alleen bijwerken als ze nog gelijk waren aan de oude databasewaarde** — wat
  je gepersonaliseerd hebt, blijft van jou.
- **Sigdex-data niet blind volgen.** Bekende fouten: "Infatry", "Relentless Discipline (n)"
  als keyword, de dubbele melee-bolt. Bij twijfel BSData erbij pakken. Sigdex draait bovendien
  op een vaste BSData-commit (`version.bsdata` in `https://api.sigdex.xyz/blob?name=main`) en
  kan achterlopen: in okt 2026 had het 0 punten voor drie universal manifestation lores die in
  BSData al punten kostten. Het label `battleProfiles` zegt niets over hoe vers de data is.
  ⚠ **Toch is Sigdex leidend** (Luc, 09-10-2026): wijkt BSData af, dan volgen we Sigdex en
  melden we het verschil hooguit. Alleen bij aantoonbare fouten in Sigdex (zie hierboven) niet.

### Fases (timing) — `fix-timings.mjs`
De `phases` van een ability bepalen in welke fase hij in de speelmodus verschijnt.
- **Your X Phase** → alleen jouw fase (`own-x`); **Enemy X Phase** → alleen die van de
  tegenstander; **Any X Phase** → allebei. Idem End/Start of Your/Enemy/Any Turn;
  Deployment → `deployment`; Start of Battle Round → `startOfRound`.
- **Reactions** in de fase waarop gereageerd wordt: "Opponent declared a SPELL" → `enemy-hero`,
  "You declared a SHOOT" → `own-shooting`, een **Fight** altijd beide combat phases.
  "Picked as the target of an ability" kan altijd en krijgt bewust geen fase.
- **Passive** wordt afgeleid uit de tekst en **alleen aangevuld**, nooit vervangen (sommige
  regels doen in meerdere fases iets, zoals Under the Light of the Bad Moon):
  iets met **save/ward** → shooting én combat (beide spelers), tenzij de tekst alleen shooting-
  of alleen combat-attacks noemt; **pile-in/fight/combat attacks/melee** → combat;
  **shooting attacks/ranged** → shooting. Matcht er niets, dan blijft het zoals het is.
- In de speelmodus verschijnt een `[Passive]`-ability **mét** fases in die fases én in het
  passives-blad; een passive zonder fases alleen in het blad.

## Lijst plakken (`js/listimport.js`)
`parseListText(text, {factions})` leest een **geëxporteerde lijst** (onze eigen export is de
maat, maar hij is tolerant: hoofdletters, `•`/`-`/`*` als bullet, onbekende regels). Hij haalt
legernaam, punten, faction/subfaction, drops, lores, battle tactics en de units per sectie
eruit; `General`/`Reinforced` worden als vlag herkend, de rest van de bullets blijft staan.
`resolveList(parsed, {models, enhancements})` koppelt die aan de database op genormaliseerde
naam (ook de korte vorm: "Dexcessa" vindt "Dexcessa, the Talon of Slaanesh") en levert
`matched` + `unknown`. Getest met `ko-import/test-listimport.mjs` (36 tests).

**Export van de officiële app (GHB 2026-27)** wordt ook gelezen (sinds 29-11-2026):
- Faction en subfaction staan op één regel: `Grand Alliance Order | Kharadron Overlords |
  Endrineers Guild Expeditionary Force (20 Points)`. `stripPoints` kent ook `(20 Points)`, en
  `General's Handbook …` is een meta-regel, geen legernaam.
- `Battle Tactics Cards: A and B` wordt gesplitst door `splitTactics`. Een stuk van één woord
  hoort bij zijn buur, zodat "Intercept and Recover" heel blijft.
- `Scourge of Aqshy: X` wordt `X (Scourge of Aqshy)` via `canonUnitName`, zo heten ze in de
  database. `resolveList` doet dat ook voor oude, opgeslagen namen.
- Regiments of Renown: de regel mét punten is de RoR (`parsed.ror = [{name, points}]`). De kale
  regels of bullets eronder zijn de leden (`unit.ror`). `snapshotFromParsedList` zet de kop als
  `group.ror` en `snap.ror`, de leden met `inRoR`. Bewaart ook `battleTactics` en `parser: 2`.
- `buildArmyFromList` bouwt een RoR zoals `addRoR` in de set-up: uit de blob
  `regimentsofrenown`, ook bij oude lijsten waar de kop als eerste "unit" in de groep staat.
  Subfaction komt uit de lijst als de meta er geen geeft. De import tijdens een potje (companion)
  zoekt RoR-leden ook in die blob.

Twee plekken gebruiken het:
- **Battle set-up → Lijst plakken** (companion): zet de kaartjes van je tegenstander in één
  keer klaar mét hun enhancements. Je ziet eerst wat gevonden is; dubbele units worden als
  `2×` geteld maar leveren één kaartje op (het is een naslagwerk, geen kopie van zijn leger).
- **Archief**: elk record heeft twee lijsten — `rec.list` (die van jou) en
  `rec.opponentList` (die van je tegenstander), allebei met dezelfde
  `listPicker(rec, field)`: een geëxporteerde lijst plakken, of er een overnemen uit een
  andere game (voor je eigen kant ook de huidige lijst van een leger). Via
  `snapshotFromParsedList` (gamelist.js) wordt geplakte tekst een momentopname mét
  regiment-indeling. `opponentList` vult zichzelf als je in de battle set-up zijn lijst
  plakte (companion zet `game.opponent.list`, buildGameRecord neemt hem over); staat de
  faction van de tegenstander nog leeg, dan wordt die uit de geplakte lijst overgenomen.
  ⚠️ In een geplakte lijst is niet te zien of een bullet een enhancement of een wapenkeuze is;
  alles komt onder `enhancements` te staan.

## Lijst-momentopname per game (`js/gamelist.js`)
Een leger houdt zijn naam terwijl de lijst zich ontwikkelt, dus `buildGameRecord` legt sinds
07-09-2026 in **`rec.list`** vast wat er die game op tafel stond: units (punten incl.
enhancements, reinforced, general, RoR-vlag), Regiments of Renown, subfaction, lores en het
totaal — met dezelfde puntenregels als `totalPoints()` in setup.js (manifestaties en
RoR-units 0, faction terrain wél).

De weergave volgt **"Lijst exporteren"** uit de set-up: `snap.groups` bevat General's
Regiment, genummerde regiments, Auxiliary Units, Regiment of Renown, Faction Terrain en
Manifestations, met de leider bovenaan en general/reinforced/enhancements/wapenkeuze eronder
— plus het aantal drops. Momentopnames van vóór dit formaat hebben geen `groups` en vallen
terug op één platte lijst; opnieuw vastleggen zet ze om.

`fingerprint()` maakt er een vergelijkbare tekst van (**op inhoud, niet op datum**), zodat
opeenvolgende games met dezelfde lijst als één *versie* tellen. `diffLists()` geeft
toegevoegd / weggehaald / gewijzigd (reinforced, general, enhancements) plus meta-regels
(subfaction, lores, RoR, punten). `listBlock`/`diffBlock` zijn de gedeelde weergave.

Gebruikt op twee plekken:
- **Archief-detail**: de lijst van die game + wat er veranderde t.o.v. de vórige game met
  hetzelfde leger (gezocht op `player.army`, want records dragen geen armyId — zie de
  waarschuwing bij Statistieken).
- **Statistieken** (alleen met een legerfilter): versies met periode en W-G-V per versie, wat
  er tussen de versies veranderde, en een tabel per unit. ⚠️ Die unit-tabel zegt hoe je games
  liepen mét die unit in de lijst — niet wat de unit zelf presteerde.

**Een toernooi = één lijst.** `tournament.list` wordt vastgelegd zodra je de eerste
toernooigame start (in companion, bij `host.set(newGame())`) en elke game van dat toernooi
krijgt hém mee — ook als je het leger er tussendoor in bewerkt. Op de toernooipagina kun je hem
**altijd** (opnieuw) vastleggen — ook halverwege een lopend toernooi; al gearchiveerde games
van dat toernooi worden dan meteen bijgetrokken, zodat ze dezelfde lijst tonen.
In het archief heet het blok dan "De lijst van dit toernooi", en de vergelijking slaat games
uit hetzelfde toernooi over (die delen per definitie dezelfde lijst) en kijkt naar wat je
vóór het toernooi speelde.

Games van vóór deze feature hebben geen `list` en worden overal netjes overgeslagen. In het
archief-detail kun je er alsnog één aan hangen (`listPicker` in archive.js): de **huidige**
lijst van een van je legers, of dezelfde lijst als een andere gearchiveerde game — die tweede
is bedoeld voor een reeks potjes met dezelfde lijst, en houdt de vingerafdruk gelijk zodat ze
in de statistieken één versie vormen. Een verkeerd gekozen lijst is daar ook weer te
vervangen of weg te halen.

## Statistieken (`js/stats.js`)
Eigen scherm (`navigate("stats")`, knop in de home-topbar) dat **live** uit
`state.data.gameArchive` rekent — er wordt niets opgeslagen of gecachet. Toernooigames
tellen gewoon mee; je kunt filteren op leger en op toernooi/los.

Wat je uit een archief-record kunt halen staat in `scorecard.buildGameRecord`. Twee
valkuilen bij het rekenen:
- `rounds[].player` is **alleen objective control**. Battle-tacticpunten zitten daar niet in
  maar in `tactics[].scoredRounds` (× `TACTIC_STEP_POINTS` = 5, max 3 stappen per tactic).
  Optel je die twee plus `endBonus`, dan kom je op `totals.player` uit.
- `rounds[].firstTurn` is per battleround gevuld (`"player"`/`"enemy"`), dus ronde 1 geeft de
  eerste-beurt-statistiek en alle rondes samen het "als eerste vs. als tweede"-verschil.

Legers worden gematcht op **`player.army` (de naam)**, want een record bewaart geen `armyId`.
Hernoem je een leger, dan splitst zijn historie. Records van vóór dit veld vallen onder
"Onbekend leger".

Filter **Faction** (`player.faction`): alle legers van een faction samen; de legerchips tonen dan
alleen legers van die faction, en zonder filter staat er een tabel "Per faction".

Filter **Seizoen** (editie + GHB uit `rules`, verschijnt pas bij meer dan één seizoen): AoS 3-
scores (~20 punten) zijn niet te vergelijken met AoS 4 (~60).

## Games uit Tabletop Battles (`source: "tabletopbattles"`)
Lucs 67 oude games uit de Tabletop Battles-app (Goonhammer) zijn in nov 2026 overgenomen
(ko-import/ttb-harvest.mjs leest de app via adb uit, ttb-grid.py de vinkjes uit schermafdrukken,
ttb-parse.mjs maakt er records van). Zulke records hebben `source`, `ttb: {tab, title, finished,
scoring, footer, round?}`, `rules` van toen (aos3/aos4, ghb-2023-24 t/m 2026-27), geen `list`, en
toernooigames een synthetische `tournamentId` ("ttb-…").
- Scoringsvormen die niet in het model passen staan in **`rec.scoreRows = {player, enemy}`**:
  `tactic` (AoS 3: 2 pt, AoS 4 2024-25: 4 pt, één per ronde: `round`, `points`), `grandStrategy`
  (AoS 3, `points`/3) en `primary` (uitsplitsing als de primary uit meer regels bestaat, bv.
  Power Flux; de som staat al in `rounds`). `extraPoints()`/`extraRows()` in scorecard.js: de
  tactic- en grand-strategy-punten tellen mee in `recomputeTotals`, en scoreblad, tekst en
  afbeelding tonen de regels. Ze staan bewust **niet** in `rec.tactics`: de tactic-statistieken
  gaan uit van kaarten van 5 punten in 3 stappen.
- Regelarchief: een versie hoort alleen bij een game uit hetzelfde GHB-seizoen (`versionAt` met
  `ghb`); voor een ouder seizoen zonder bewaarde versie staat er "niet gearchiveerd" i.p.v. "huidig".

## Waarom de telefoon achterliep op de webversie
Onze eigen server stuurt `Cache-Control: no-cache` (server.mjs), maar **Cloudflare stuurt er
`max-age=14400` overheen** naar de client (zone-instelling *Browser Cache TTL*). Een WebView
mag onze js/css dus 4 uur hergebruiken — vandaar dat aos.lucdegroen.nl in de browser al
bijgewerkt was terwijl de Android-app nog de oude versie draaide.

Van onze kant dichtgezet:
- `sw.js` haalt code en pagina's op met `cache: "reload"`, wat de HTTP-cache overslaat
  (afbeeldingen bewust niet — die veranderen niet en kosten data).
- De service worker wordt geregistreerd met `updateViaCache: "none"`, anders komt `sw.js`
  zélf uit die cache en blijft een oude worker hangen.

De echte fix zit in het Cloudflare-dashboard: *Caching → Configuration → Browser Cache TTL*
op **Respect Existing Headers**. Dat heeft Luc op 06-10-2026 gedaan; sindsdien komt
`Cache-Control: no-cache` ongewijzigd door (te controleren met `curl -sI`). De sw.js-maatregelen
blijven staan als vangnet.

## Ververs-knop (vastzittende cache)
In de database-topbar zit **Ververs** (`forceRefresh` in database.js). Nodig omdat een
WebView/browser op een oude versie kan blijven hangen zonder dat de gebruiker die eruit krijgt —
dat gebeurde in de Android-app na een update (alleen "cache wissen" in de Android-instellingen
hielp). De knop doet alles in één keer: `saveData()`, `sharedb.clearCache()` (wist alle
`aoscomp_shared_*`-blobs; legerdata onder `aoscomp_data_*` blijft staan), alle `caches` van de
service worker legen, `registration.update()`, en dan herladen met een **cache-buster in de URL**
(`?fresh=<timestamp>`) zodat ook de HTTP-cache van de WebView eraan moet. De sessie blijft staan.
⚠️ De database-cache zelf is niet het probleem bij normaal gebruik: `loadFactionDb` haalt altijd
vers op zolang er een backend-token is en valt alleen bij een fout terug op localStorage — dan
toont het database-scherm ook de "⚠ Offline"-melding.

## PWA / offline
`sw.js` (root) cachet de app-shell: **network-first met cache-fallback** voor same-origin
GET — online dus altijd vers (push = deploy blijft direct zichtbaar), offline start de
app uit de cache op. Backend-calls (ander origin) worden niet onderschept.
⚠️ Nieuw bestand toegevoegd aan de app? Ook opnemen in de `SHELL`-lijst in sw.js.
In companion mode staat de volgende-stap-knop in een vaste onderbalk (`.bottombar`,
fixed; #app heeft daarvoor extra padding-bottom). Vrijwel alle rijen/kaarten met een
model zijn klikbaar (`makeClickable`) en openen de model-popup. Die popup zit in de
gedeelde module **`js/modelview.js`** (`buildModelPopupContent` + `openModal` +
`weaponTable`) en wordt zowel door companion als door het database-scherm gebruikt —
in companion met `army` mee zodat enhancements verwerkt worden (✦), in de database
zonder (ruwe kaartjes-stats). Modal hangt in document.body, dus overleeft rerenders.

## Ideeën voor later
Release-signing voor de Android-app; conflictdetectie bij gelijktijdig bewerken op
twee apparaten.

## Nooit breder dan het scherm (mobiel)
Luc (08-11-2026): op de telefoon moest je soms opzij scrollen. Oorzaak: chips met
`white-space: nowrap` en een lange tekst (timing-chip "Reaction: Opponent declared a …", de
regiment-opties in de warscroll-popup) en flex-kinderen zonder `min-width: 0`. Opgelost in
styles.css: `.tchip`/`.chip`/`.lval` mogen afbreken (die regel staat **onderaan** het bestand,
anders wint de eerdere `nowrap`), `overflow-wrap` op body, `max-width: 100%` op media, en
`overflow-x: clip` op html/body als vangnet. Brede tabellen scrollen in hun eigen omhulsel
(`.weapons-wrap`, `statgrid`). Gecontroleerd op 375 px: alle factions + elke popup in de database,
set-up, de hele beurt in companion, archief (detail, regels van toen, bewerken), statistieken.
Nieuwe chip of flex-rij met lange tekst? Geen `nowrap` zonder `max-width`, en `min-width: 0` op het
tekstkind.

## Bewust een oude versie in een leger (`ror.version`, `model.archivedVersion`)
Luc (14-11-2026) wilde voor een toernooi in "I see a little siluetto of a man…" de Gotrek-RoR
van vóór Khazalite Holds houden: 320 pt, oude warscroll ('I'll Get There Myself!' + Unstoppable
Battle Fury i.p.v. de drie nieuwe abilities). Gezet met `ko-import/set-old-gotrek.mjs` (bron:
de Sigdex-export van 24-09-2026, `~/ko-import/sigdex.json` — BSData's `age-of-sigmar-4th` gaf in
nov 2026 een 404 op GitHub). Een RoR met `ror.version` / een unit met `archivedVersion` krijgt de
chip **Oude versie** (set-up-kaart, RoR-popup, warscroll-popup) en `showRoRRules` vult zijn regels
dan niet aan uit de huidige database. De update-scripts raken zo'n kopie niet, want ze werken
legerkopieën alleen bij als die gelijk waren aan de oude databasewaarde. Terug naar de huidige
versie: RoR verwijderen en opnieuw toevoegen.
Het script zette ook de echte oude Gotrek-warscroll in `archive:renown:2026-11-08` (daar stond
alleen een lege plaatshouder, want vóór Khazalite Holds had onze RoR-blob nooit een Gotrek-kaartje).
