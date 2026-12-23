import * as backend from "./backend.js";
import { abilityBodyHtml, richText } from "./abilityview.js";
import { icon } from "./icons.js";
import { openModal } from "./modelview.js";

// Regels opzoeken (Luc 23-12-2026). De documenten komen uit Sigdex (blob `rulesdocs`, gevuld door
// ko-import/rulesdocs.mjs): Core Rules, de Advanced Rules / Battle Pack / Battleplans van het
// huidige General's Handbook en de FAQ. Dezelfde indeling als Sigdex' rules browser.
//
// Twee vormen:
//   mountRulesBrowser(...)  in de database: inhoudsopgave per document + zoeken
//   openRulesSearch(...)    in speelmodus: een pop-up die vooral een zoekveld is
//
// Zoeken is op losse woorden: elk woord moet ergens voorkomen (in de titel, het hoofdstuk of de
// tekst), in elke volgorde, hoofdletters en accenten maken niet uit, en een meervoud vindt ook
// het enkelvoud ("charges" → charge, charged). Titels wegen zwaarder dan lopende tekst.

const LOCAL_KEY = "aoscomp_shared_rulesdocs";
let cache = null;

// Uit het geheugen, anders de server, anders de offline-kopie.
export async function loadRules() {
  if (cache) return cache;
  let blob = null;
  if (backend.hasBackend() && backend.getToken()) {
    try {
      blob = await backend.getShared("rulesdocs");
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(blob)); } catch { /* vol: dan alleen online */ }
    } catch { /* offline */ }
  }
  if (!blob) { try { blob = JSON.parse(localStorage.getItem(LOCAL_KEY)); } catch { blob = null; } }
  if (!blob?.docs) return null;
  cache = buildIndex(blob);
  return cache;
}

// ---------- Index ----------
// Sigdex markeert vet met **…** en keywords met ^^…^^.
const plain = (s) => String(s ?? "").replace(/\*\*|\^\^/g, "");
// Koppeltekens als spatie: "pile in" en "pile-in" zijn hetzelfde.
const norm = (s) => plain(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019`]/g, "'").replace(/[-\u2010-\u2014]/g, " ");
const SHORT = { core: "Core Rules", advanced: "Advanced Rules", battlepack: "Battle Pack", battleplans: "Battleplans", faq: "FAQ" };

function compText(c) {
  const a = c.ability;
  return [c.title, c.text, a?.name, a?.timing, a?.usedBy, a?.declare, a?.effect, (a?.keywords || []).join(" ")].filter(Boolean).join("\n");
}

function buildIndex(blob) {
  const season = /^ghb(\d\d)$/.exec(blob.ghb || "");
  const ghbLabel = season ? `GHB 20${season[1]}-${+season[1] + 1}` : "GHB";
  const docs = [];
  const entries = [];
  blob.docs.forEach((d, di) => {
    // De Advanced Rules bestaan uit delen die elk weer bij 1.0 beginnen (Commands, Terrain, Magic,
    // …). De namen van die delen staan als containers in het eerste hoofdstuk.
    const partNames = d.id === "advanced"
      ? (d.sections[0]?.containers || []).map((c) => c.name.replace(/\s*\d{4}-\d{2}$/, "")).filter((n) => !/^introduction$/i.test(n))
      : [];
    let part = -1;
    const sections = d.sections.map((s, si) => {
      if (d.id === "advanced" && si > 0 && /^1\.0\b/.test(s.name)) part++;
      return { name: s.name, part: d.id === "advanced" && si > 0 ? (partNames[part] || `Deel ${part + 1}`) : "", containers: s.containers || [] };
    });
    const doc = { id: d.id, title: d.title, short: SHORT[d.id] || d.title, sub: d.id === "core" ? "" : ghbLabel, sections, order: di };
    docs.push(doc);
    sections.forEach((s, si) => {
      s.containers.forEach((c, ci) => {
        const crumbs = [doc.short, s.part, s.name].filter(Boolean);
        const bare = (x) => norm(x).replace(/^\d+(\.\d+)*\s+/, "");
        const text = (c.components || []).map(compText).join("\n");
        entries.push({ kind: "container", doc, si, ci, title: c.name || s.name, crumbs, text, container: c });
        // Begrippen die als "• **Cover:** Subtract 1 …" in een opsomming staan, ook als eigen treffer.
        for (const comp of c.components || []) {
          if (!comp.text) continue;
          for (const line of String(comp.text).replace(/[ \t]*•[ \t]*/g, "\n• ").split("\n")) {
            const m = /^\s*(?:•\s*)?\*\*([^*\n]{2,40}?):?\*\*:?\s*(.{10,})$/.exec(line);
            if (!m || m[1].trim().split(/\s+/).length > 4) continue; // een begrip, geen vetgedrukte zin
            entries.push({ kind: "term", doc, si, ci, title: m[1].trim(), crumbs: [...crumbs, c.name].filter((x, i, a) => x && a.findIndex((y) => bare(y) === bare(x)) === i), text: m[2], line: line.trim() });
          }
        }
        // Abilities (Fight, Redeploy, All-out Attack …) ook als eigen treffer.
        for (const comp of c.components || []) {
          if (comp.contentType === "ability" && comp.ability?.name) {
            entries.push({ kind: "ability", doc, si, ci, title: comp.ability.name, crumbs: [...crumbs, c.name].filter((x, i, a) => x && a.findIndex((y) => bare(y) === bare(x)) === i), text: compText(comp), comp });
          }
        }
      });
    });
  });
  // FAQ: per document (CORE RULES, BATTLETOME: …) de vragen, eventueel per regel-kop.
  const faqDoc = { id: "faq", title: blob.faq?.title || "FAQ", short: "FAQ", sub: blob.faq?.publishedDate ? `bijgewerkt ${blob.faq.publishedDate}` : "", sections: [], order: docs.length };
  for (const fd of blob.faq?.data || []) {
    const groups = [];
    if (fd.questions?.length) groups.push({ title: "", questions: fd.questions });
    for (const r of fd.rules || []) if (r.questions?.length) groups.push({ title: r.title, questions: r.questions });
    const si = faqDoc.sections.length;
    faqDoc.sections.push({ name: titleCase(fd.title), part: "", faqGroups: groups });
    for (const g of groups) for (const q of g.questions) {
      entries.push({ kind: "faq", doc: faqDoc, si, title: q.question, crumbs: ["FAQ", titleCase(fd.title), g.title && titleCase(g.title)].filter(Boolean), text: q.answer, q });
    }
  }
  docs.push(faqDoc);
  for (const e of entries) { e.nTitle = norm(e.title); e.nCrumbs = norm(e.crumbs.join(" ")); e.nText = norm(e.text); }
  return { docs, entries, fetchedAt: blob.fetchedAt };
}

function titleCase(s) {
  const t = String(s || "");
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/(^|[\s:(\-–])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\bGhb\b/g, "GHB");
}

// ---------- Zoeken ----------
const stem = (t) => (t.length > 4 && /[^s]s$/.test(t) ? t.slice(0, -1) : t);
// Kleine woorden tellen niet mee (anders kleurt "pile in" elke "in" geel), tenzij je alléén die zoekt.
const STOP = new Set(["a", "an", "the", "in", "of", "to", "and", "or", "is", "it", "on", "at", "by", "for", "be", "if", "as", "can", "do", "does", "with", "that", "this", "what", "how"]);
export function queryTokens(q) {
  const all = norm(q).split(/[^a-z0-9'+]+/).map((t) => t.replace(/^'+|'+$/g, "")).filter((t) => t.length >= 2 || /\d/.test(t));
  const words = all.filter((t) => !STOP.has(t));
  return (words.length ? words : all).map(stem);
}

export function search(index, q, { limit = 80 } = {}) {
  const tokens = queryTokens(q);
  if (!tokens.length) return { tokens, results: [], loose: false };
  const phrase = norm(q).trim();
  // Korte woorden (run, ward…) alleen aan het begin van een woord, anders vindt "run" ook Runeson.
  const shortRe = new Map(tokens.filter((t) => t.length <= 3).map((t) => [t, new RegExp(`(^|[^a-z0-9])${esc_re(t)}`, "g")]));
  const has = (hay, t) => (shortRe.has(t) ? (shortRe.get(t).lastIndex = 0, shortRe.get(t).test(hay)) : hay.includes(t));
  const cnt = (hay, t) => (shortRe.has(t) ? (hay.match(shortRe.get(t)) || []).length : count(hay, t));
  const scoreOf = (e, need) => {
    let score = 0, hits = 0;
    for (const t of tokens) {
      let s = 0;
      if (has(e.nTitle, t)) {
        // FAQ-vragen noemen het woord vaak in de vraag; de regel zelf moet erboven komen.
        const faq = e.kind === "faq";
        s += faq ? 4 : 10;
        if (new RegExp(`(^|[^a-z])${esc_re(t)}`).test(e.nTitle)) s += faq ? 2 : 5;
        // Heel woord (ook meervoud): "cover" → Cover, niet eerst Covering Fire.
        if (!faq && new RegExp(`(^|[^a-z])${esc_re(t)}(s|es)?($|[^a-z])`).test(e.nTitle)) s += 15;
      }
      if (has(e.nCrumbs, t)) s += 4;
      const n = cnt(e.nText, t);
      if (n) s += Math.min(n, 5);
      if (s) hits++;
      score += s;
    }
    if (hits < need) return 0;
    if (tokens.length > 1 && phrase.length > 3) {
      if (e.nTitle.includes(phrase)) score += 20;
      else if (e.nText.includes(phrase)) score += 8;
    }
    if (e.nTitle === phrase) score += 30;
    if (e.kind === "ability") score += 2;
    if (e.kind === "faq") score *= 0.7; // eerst de regel, dan de vragen erover
    return score;
  };
  const run = (need) => index.entries
    .map((e) => ({ e, score: scoreOf(e, need) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.e.doc.order - b.e.doc.order);
  let results = run(tokens.length);
  let loose = false;
  // Niets met álle woorden? Dan tonen we wat het beste op een deel ervan lijkt.
  if (!results.length && tokens.length > 1) { results = run(Math.max(1, tokens.length - 1)); loose = results.length > 0; }
  return { tokens, results: results.slice(0, limit), total: results.length, loose };
}
const esc_re = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function count(hay, needle) { let n = 0, i = 0; while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; } return n; }

// ---------- Weergave ----------
function abilityCard(a, esc) {
  const parts = [];
  if (a.usedBy) parts.push(`Used By: ${a.usedBy}`);
  if (a.declare) parts.push(`Declare: ${a.declare}`);
  if (a.effect) parts.push(`Effect: ${a.effect}`);
  const timing = [a.timing, a.reaction && !/reaction/i.test(a.timing || "") ? "Reaction" : ""].filter(Boolean).join(", ");
  const ab = { description: `${timing ? `[${timing}]\n` : ""}${parts.join("\n")}`, keywords: a.keywords || [], cpCost: a.cpCost };
  return `<div class="ability faction rb-ability"><span class="aname">${esc(plain(a.name))}</span>${a.castingValue ? ` <span class="chip tag">Cast ${esc(a.castingValue)}</span>` : ""}${abilityBodyHtml(ab, esc, { clamp: false })}</div>`;
}

function componentHtml(c, esc) {
  const text = c.text ? richText(c.text, esc) : "";
  switch (c.contentType) {
    case "ability": return c.ability ? abilityCard(c.ability, esc) : "";
    case "header": return `<h4 class="rb-h">${esc(plain(c.text))}</h4>`;
    case "boxed": return `<div class="rb-box">${c.title ? `<div class="rb-box-title">${esc(plain(c.title))}</div>` : ""}${text}</div>`;
    case "accordion": return `<div class="rb-box rb-acc"><div class="rb-box-title">${esc(plain(c.title))}</div>${text}</div>`;
    case "battleTactic": return `<div class="rb-box"><div class="rb-box-title">${icon("flag")} ${esc(plain(c.title))}</div>${text}</div>`;
    case "twist": case "scoring": return `<div class="rb-box rb-${c.contentType}">${c.title ? `<div class="rb-box-title">${esc(plain(c.title))}</div>` : ""}${text}</div>`;
    default: return `<div class="rb-text">${c.title ? `<div class="rb-box-title">${esc(plain(c.title))}</div>` : ""}${text}</div>`;
  }
}

function containerHtml(c, esc, { withTitle = true } = {}) {
  return `<div class="rb-container">${withTitle && c.name ? `<h3 class="rb-ctitle">${esc(plain(c.name))}</h3>` : ""}${(c.components || []).map((x) => componentHtml(x, esc)).join("")}</div>`;
}

function faqHtml(q, esc) {
  return `<div class="rb-faq"><div class="rb-q"><span class="rb-qa">V</span>${richText(q.question, esc)}</div><div class="rb-a"><span class="rb-qa">A</span>${richText(q.answer, esc)}</div></div>`;
}

function entryBodyHtml(e, esc) {
  if (e.kind === "ability") return abilityCard(e.comp.ability, esc);
  if (e.kind === "faq") return faqHtml(e.q, esc);
  if (e.kind === "term") return `<div class="rb-text">${richText(e.line, esc)}</div>`;
  return containerHtml(e.container, esc, { withTitle: false });
}

// Zoekwoorden geel maken in de weergegeven tekst (alleen in tekst, nooit in de opmaak).
function highlight(node, tokens) {
  if (!tokens.length) return;
  const re = new RegExp(`(${tokens.map((t) => (t.length <= 3 ? `\\b${esc_re(t)}` : esc_re(t))).sort((a, b) => b.length - a.length).join("|")})`, "gi");
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const todo = [];
  while (walker.nextNode()) { const t = walker.currentNode; re.lastIndex = 0; if (re.test(t.nodeValue)) todo.push(t); }
  for (const t of todo) {
    const frag = document.createDocumentFragment();
    let last = 0;
    t.nodeValue.replace(re, (m, _g, i) => {
      if (i > last) frag.appendChild(document.createTextNode(t.nodeValue.slice(last, i)));
      const mark = document.createElement("mark"); mark.textContent = m; frag.appendChild(mark);
      last = i + m.length;
      return m;
    });
    if (last < t.nodeValue.length) frag.appendChild(document.createTextNode(t.nodeValue.slice(last)));
    t.parentNode.replaceChild(frag, t);
  }
}

// Een stukje tekst rond de eerste treffer.
function snippet(e, tokens) {
  const txt = plain(e.text).replace(/\s+/g, " ").trim();
  if (!txt) return "";
  const low = txt.toLowerCase();
  let at = -1;
  for (const t of tokens) { const i = low.indexOf(t); if (i !== -1 && (at === -1 || i < at)) at = i; }
  if (at === -1) return txt.length > 160 ? txt.slice(0, 160) + "…" : txt;
  const start = Math.max(0, at - 60);
  const end = Math.min(txt.length, at + 120);
  return (start ? "…" : "") + txt.slice(start, end) + (end < txt.length ? "…" : "");
}

// Resultatenlijst; klik op een treffer klapt de volledige tekst uit.
function renderResults(target, index, q, { el, esc, onOpenSection = null }) {
  target.innerHTML = "";
  const { tokens, results, total, loose } = search(index, q);
  if (!tokens.length) return;
  if (!results.length) {
    target.appendChild(el(`<p class="empty">Niets gevonden voor "${esc(q)}". Probeer een ander of korter woord (Engels, zoals in de regels).</p>`));
    return;
  }
  target.appendChild(el(`<p class="subtitle rb-count">${loose ? "Geen treffer met álle woorden — dit komt het dichtst in de buurt. " : ""}${total} treffer${total === 1 ? "" : "s"}${total > results.length ? `, de beste ${results.length}` : ""}</p>`));
  for (const { e } of results) {
    const row = el(`<div class="rb-result">
      <div class="rb-crumbs">${e.crumbs.map(esc).join(" › ")}</div>
      <div class="rb-rtitle">${e.kind === "ability" ? icon("zap") + " " : e.kind === "faq" ? '<span class="rb-qa">V</span> ' : ""}<span data-t></span></div>
      <div class="rb-snippet"></div>
      <div class="rb-full" hidden></div>
    </div>`);
    row.querySelector("[data-t]").textContent = plain(e.title);
    row.querySelector(".rb-snippet").textContent = e.kind === "faq" ? plain(e.text) : snippet(e, tokens);
    highlight(row.querySelector(".rb-rtitle"), tokens);
    highlight(row.querySelector(".rb-snippet"), tokens);
    const full = row.querySelector(".rb-full");
    row.addEventListener("click", (ev) => {
      if (ev.target.closest("a, button, label, input")) return;
      if (!full.hidden) { full.hidden = true; row.querySelector(".rb-snippet").hidden = false; row.classList.remove("open"); return; }
      if (!full.childElementCount) {
        full.innerHTML = entryBodyHtml(e, esc);
        highlight(full, tokens);
        if (onOpenSection && e.kind !== "faq") {
          const link = el(`<button class="small rb-open">${icon("book")} Heel hoofdstuk: ${esc(e.doc.sections[e.si].name)} ›</button>`);
          link.addEventListener("click", () => onOpenSection(e.doc.id, e.si));
          full.appendChild(link);
        }
      }
      full.hidden = false;
      row.querySelector(".rb-snippet").hidden = true;
      row.classList.add("open");
    });
    target.appendChild(row);
  }
}

// ---------- Database: inhoudsopgave + zoeken ----------
// nav: {doc, sec} (sec = index of null voor de inhoudsopgave); onNav(nav) bij elke wissel.
export async function mountRulesBrowser(container, { el, esc, nav = {}, onNav = () => {} }) {
  container.innerHTML = "";
  const loading = el(`<p class="empty">Regels laden…</p>`);
  container.appendChild(loading);
  const index = await loadRules();
  loading.remove();
  if (!index) { container.appendChild(el(`<p class="empty">De regels zijn nog niet beschikbaar (offline en nog nooit geladen?).</p>`)); return; }

  let docId = index.docs.some((d) => d.id === nav.doc) ? nav.doc : "core";
  let sec = Number.isInteger(nav.sec) ? nav.sec : null;
  let q = "";
  const wrap = el(`<div class="rules-browser">
    <div class="card rb-searchcard">
      <div class="rb-searchbox">${icon("search")}<input type="search" placeholder="Zoek in alle regels, bijv. pile-in, cover, redeploy…" autocomplete="off" /></div>
      <div class="chips rb-docs"></div>
    </div>
    <div data-body></div>
  </div>`);
  container.appendChild(wrap);
  const input = wrap.querySelector("input");
  const body = wrap.querySelector("[data-body]");
  const docsBar = wrap.querySelector(".rb-docs");
  const doc = () => index.docs.find((d) => d.id === docId);

  const drawDocs = () => {
    docsBar.innerHTML = "";
    for (const d of index.docs) {
      const b = el(`<button class="chip rb-doc ${d.id === docId && !q ? "active" : ""}">${esc(d.short)}</button>`);
      b.addEventListener("click", () => { docId = d.id; sec = null; q = ""; input.value = ""; draw(); });
      docsBar.appendChild(b);
    }
  };
  const go = (d, s) => { docId = d; sec = s; q = ""; input.value = ""; draw(); window.scrollTo(0, 0); };

  function drawToc() {
    const d = doc();
    body.appendChild(el(`<div class="rb-doctitle"><h2>${esc(d.title)}</h2>${d.sub ? `<span class="subtitle">${esc(d.sub)}</span>` : ""}</div>`));
    const list = el(`<div class="card rb-toc"></div>`);
    let lastPart = null;
    d.sections.forEach((s, si) => {
      if (s.part && s.part !== lastPart) { list.appendChild(el(`<h3 class="rb-part">${esc(s.part)}</h3>`)); lastPart = s.part; }
      const sub = s.faqGroups ? `${s.faqGroups.reduce((n, g) => n + g.questions.length, 0)} vragen` : (s.containers.length > 1 ? s.containers.map((c) => plain(c.name)).filter((n) => n && n !== s.name && n.toLowerCase() !== s.name.replace(/^\d+(\.\d+)*\s+/, "").toLowerCase()).slice(0, 4).join(" · ") : "");
      const row = el(`<button class="rb-tocrow"><span class="rb-tocname"></span>${sub ? `<span class="subtitle"></span>` : ""}</button>`);
      row.querySelector(".rb-tocname").textContent = s.name;
      if (sub) row.querySelector(".subtitle").textContent = sub;
      row.addEventListener("click", () => go(d.id, si));
      list.appendChild(row);
    });
    body.appendChild(list);
  }

  function drawSection() {
    const d = doc();
    const s = d.sections[sec];
    if (!s) { sec = null; return drawToc(); }
    const nav2 = el(`<div class="rb-secnav">
      <button class="small" data-toc>${icon("back")} ${esc(d.short)}</button>
      <span style="flex:1"></span>
      <button class="small" data-prev ${sec === 0 ? "disabled" : ""}>‹</button>
      <button class="small" data-next ${sec >= d.sections.length - 1 ? "disabled" : ""}>›</button>
    </div>`);
    nav2.querySelector("[data-toc]").addEventListener("click", () => go(d.id, null));
    nav2.querySelector("[data-prev]").addEventListener("click", () => go(d.id, sec - 1));
    nav2.querySelector("[data-next]").addEventListener("click", () => go(d.id, sec + 1));
    body.appendChild(nav2);
    const card = el(`<div class="card rb-section">
      <div class="rb-crumbs">${esc([d.short, s.part].filter(Boolean).join(" › "))}</div>
      <h2></h2>
      <div data-c></div>
    </div>`);
    card.querySelector("h2").textContent = s.name;
    const c = card.querySelector("[data-c]");
    if (s.faqGroups) {
      for (const g of s.faqGroups) {
        if (g.title) c.appendChild(el(`<h3 class="rb-ctitle">${esc(titleCase(g.title))}</h3>`));
        c.insertAdjacentHTML("beforeend", g.questions.map((qq) => faqHtml(qq, esc)).join(""));
      }
    } else {
      c.innerHTML = s.containers.map((x) => containerHtml(x, esc, { withTitle: plain(x.name) !== s.name })).join("");
    }
    body.appendChild(card);
  }

  function draw() {
    body.innerHTML = "";
    drawDocs();
    if (q.trim()) {
      const res = el(`<div class="rb-results"></div>`);
      body.appendChild(res);
      renderResults(res, index, q, { el, esc, onOpenSection: go });
    } else if (sec === null) drawToc();
    else drawSection();
    onNav({ doc: docId, sec });
  }

  let t = null;
  input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { q = input.value; draw(); }, 150); });
  draw();
}

// ---------- Speelmodus: zoek-pop-up ----------
const RECENT_KEY = "aoscomp_rules_recent";
const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; } };
const remember = (q) => {
  const v = q.trim();
  if (v.length < 2) return;
  const list = [v, ...recent().filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 8);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* vol */ }
};

export async function openRulesSearch({ el, esc }) {
  const wrap = el(`<div class="rules-search">
    <h2>${icon("search")} Regels opzoeken</h2>
    <div class="rb-searchbox">${icon("search")}<input type="search" placeholder="Eén woord is genoeg: cover, pile-in, ward…" autocomplete="off" enterkeyhint="search" /></div>
    <div data-body><p class="empty">Regels laden…</p></div>
  </div>`);
  const overlay = openModal(wrap, el);
  overlay.classList.add("rules-search-modal");
  const input = wrap.querySelector("input");
  const body = wrap.querySelector("[data-body]");
  setTimeout(() => input.focus(), 50);
  const index = await loadRules();
  if (!index) { body.innerHTML = `<p class="empty">De regels zijn nog niet beschikbaar (offline en nog nooit geladen?).</p>`; return; }

  const drawEmpty = () => {
    body.innerHTML = "";
    const r = recent();
    body.appendChild(el(`<p class="subtitle">Zoekt in de Core Rules, het General's Handbook (Advanced Rules, Battle Pack, Battleplans) en de FAQ. Tik op een treffer voor de hele tekst.</p>`));
    if (r.length) {
      const chips = el(`<div class="chips rb-recent"><span class="subtitle">Recent:</span></div>`);
      for (const x of r) {
        const c = el(`<button class="chip"></button>`);
        c.textContent = x;
        c.addEventListener("click", () => { input.value = x; run(); });
        chips.appendChild(c);
      }
      body.appendChild(chips);
    }
  };
  const run = () => {
    const q = input.value;
    if (!q.trim()) return drawEmpty();
    renderResults(body, index, q, { el, esc });
    body.scrollTop = 0;
  };
  let t = null, saveT = null;
  input.addEventListener("input", () => {
    clearTimeout(t); clearTimeout(saveT);
    t = setTimeout(run, 120);
    saveT = setTimeout(() => remember(input.value), 1500);
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { remember(input.value); input.blur(); } });
  drawEmpty();
}
