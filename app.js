/* Style Atlas browser — vanilla JS, zero dependencies. */
"use strict";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));
const COPY_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"/></svg>';

let DATA = { characters: [], models: [], sections: {}, styles: [], base_prompt: "", image_base: "" };
function assetUrl(p) {
  if (!p) return "";
  if (/^https?:\/\//i.test(p) || p.startsWith("/")) return p;
  const base = (DATA.image_base || "").replace(/\/+$/, "");
  return base ? `${base}/${p.replace(/^\/+/, "")}` : p;
}
let state = { character: "", model: "", category: "styles", section: "", view: "char", search: "", rating: "", tags: [], sort: "index", size: "m", band: "" };

/* Categories: styles, poses, hand gestures, wardrobe, lighting, mood, camera. */
const CATEGORIES = [
  { id: "styles", label: "styles" },
  { id: "anima", label: "anima + lora" },
  { id: "mmh3", label: "styles" },
  { id: "qwen", label: "styles" },
  { id: "moss", label: "styles" },
  { id: "pose", label: "poses" },
  { id: "gestures", label: "hand gestures" },
  { id: "wardrobe", label: "wardrobe" },
  { id: "scenes", label: "scenes" },
  { id: "lighting", label: "lighting" },
  { id: "mood", label: "mood" },
  { id: "camera", label: "camera" },
];
/* Temporarily hidden until the other sets are complete (style sets only):
   - Anima is removed from the model drop-down.
   - every type except style is removed from the type drop-down (the drop-down
     itself stays, showing the single available type).
   Delete the entries here to bring categories back later. */
const HIDDEN_MODELS = [/^anima/i];
/* Verdicts UI (audit bands / weakest-first sort) is hidden: too subjective.
   Underlying audit data stays in data.json. Flip to true to bring it back. */
const SHOW_VERDICTS = false;
const HIDDEN_CATEGORIES = ["anima", "pose", "gestures", "wardrobe", "scenes", "lighting", "mood", "camera"];
/* Categories whose cards are all one model: model filter locks to it. */
const CATEGORY_MODELS = { anima: "Anima + LoRA", mmh3: "MMH3 Image", qwen: "Qwen 2.1", moss: "MOSS Image" };
const CATEGORY_TAGS = {
  styles: [],
  anima: [],
  pose: ["standing", "sitting", "kneeling", "lying", "crouching", "jumping", "running",
         "walking", "fighting", "dance", "athletic", "magic", "anime", "portrait",
         "fashion", "heroic", "leaning", "unbalanced", "floating", "action with prop", "umbrella poses"],
  gestures: ["face", "hair", "body", "gesture"],
  wardrobe: ["tops", "bottoms", "outfits", "shoes"],
  lighting: ["technique", "direction", "time", "source", "stylized"],
  mood: ["neutral", "warm", "cold", "dark", "bright"],
  camera: ["camera angle", "shot size", "subject orientation", "composition", "vignette & framing"],
};

/* Each category owns its image sets: styles -> Brie Wizard, pose -> the pose set, etc.
   data.json may override with DATA.sets = { styles: [...], pose: [...], gestures: [...] }. */
const CATEGORY_SETS = {
  styles: null,
  pose: ["Brie Photo", "Brie 3D", "Brie Anime", "Brie Clone Wars", "Brie Comics", "Brie Alice"],
  gestures: ["Brie Photo"],
  expressions: [],
};
function setsForCategory() {
  const fromData = DATA.sets && DATA.sets[state.category];
  if (Array.isArray(fromData) && fromData.length) return fromData;
  if (state.category === "styles") return DATA.characters || [];
  return CATEGORY_SETS[state.category] || [];
}
const CATEGORY_EMPTY = {
  pose: "✦ pose set not imported yet — the ground/dynamic re-render is in progress",
  expressions: "✦ expressions — N/A. The 188-row library was audited on Krea 2 Turbo: 0 of 26 read, so this set is not being built.",
};
let compareA = null, compareB = null;
let lbStyle = null, lbView = "char", lbIdx = 0;

const STATIC = typeof window !== "undefined" && window.STATIC === true;
const INDEX_URL = STATIC ? (window.DATA_URL || "data.json") : "/api/index";

const TYPE_ORDER = ["char", "pose", "compare", "bg", "bg_mannequin", "bg_pose", "bg_compare", "fusion"];
const TYPE_LABELS = {
  char: "char", pose: "pose", compare: "compare",
  bg: "background", bg_mannequin: "mannequin on bg", bg_pose: "posed on bg",
  bg_compare: "bg compare", fusion: "fusion",
};

/* ---------- local store (static mode has no server) ---------- */
const LS_RATINGS = "atlas.ratings", LS_TAGS = "atlas.tags";
function lsGet(k, dflt) {
  try { return JSON.parse(localStorage.getItem(k) || "null") ?? dflt; } catch (e) { return dflt; }
}
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

/* ---------- bootstrap ---------- */
async function init() {
  if (STATIC) document.body.classList.add("static");
  const r = await fetch(INDEX_URL, { cache: "no-cache" });
  if (INDEX_URL.endsWith(".gz")) {
    /* Pages caps files at 25 MiB, so the big index is served gzipped and inflated client-side */
    const buf = await r.arrayBuffer();
    const txt = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    DATA = JSON.parse(txt);
  } else {
    DATA = await r.json();
  }
  if (!DATA.models) DATA.models = [...new Set(DATA.styles.map((s) => s.model).filter(Boolean))];
  /* some builders omit tags/rating — normalise so the lightbox never throws */
  for (const s of DATA.styles) {
    if (!Array.isArray(s.tags)) s.tags = [];
    if (s.rating === undefined) s.rating = null;
  }
  if (STATIC) {
    const ratings = lsGet(LS_RATINGS, {}), tags = lsGet(LS_TAGS, {});
    for (const s of DATA.styles) {
      if (ratings[s.id] != null) s.rating = ratings[s.id];
      if (tags[s.id]) s.tags = tags[s.id];
    }
  }
  state.character = DATA.characters[0] || "";
  state.model = DATA.models[0] || "";
  const savedSize = lsGet("atlas.size", "m");
  if (savedSize === "s" || savedSize === "m" || savedSize === "l") state.size = savedSize;
  document.querySelectorAll("#sizeToggle button").forEach((x) => x.classList.toggle("active", x.dataset.size === state.size));
  populateSelects();
  bindControls();
  bindModelsCompare();
  render();
}

/* Only the categories the chosen model actually has entries in. */
function categoriesForModel(model) {
  const have = new Set();
  for (const s of DATA.styles) {
    const cat = s.cat || "styles";
    const fixed = CATEGORY_MODELS[cat];
    if (fixed ? fixed === model : (!s.model || s.model === model)) have.add(cat);
  }
  return CATEGORIES.filter((c) => have.has(c.id) && !HIDDEN_CATEGORIES.includes(c.id));
}

function populateSelects() {
  const m = $("modelFilter");
  m.innerHTML = "";
  const models = ((DATA.models && DATA.models.length) ? DATA.models : ["—"])
    .filter((x) => !HIDDEN_MODELS.some((re) => re.test(x)));
  for (const x of models) m.appendChild(new Option(x, x));
  if (!models.includes(state.model)) state.model = models[0];
  m.value = state.model;
  m.disabled = false;
  m.hidden = models.length < 2 && !models[0];
  updateWfLabel();

  const cats = categoriesForModel(state.model);
  if (!cats.some((c) => c.id === state.category)) state.category = cats.length ? cats[0].id : "styles";
  const cat = $("catFilter");
  if (cat) {
    cat.innerHTML = "";
    for (const c of cats) cat.appendChild(new Option(c.label, c.id));
    cat.value = state.category;
    cat.hidden = cats.length === 0;
  }

  const c = $("charFilter");
  c.innerHTML = "";
  const sets = setsForCategory();
  for (const x of sets) c.appendChild(new Option(x, x));
  if (!sets.length) { const o = new Option("N/A", ""); o.disabled = true; c.appendChild(o); }
  state.character = sets.includes(state.character) ? state.character : (sets[0] || "");
  c.value = state.character;
}

/* ---------- event wiring ---------- */
function bindControls() {
  $("modelFilter").onchange = (e) => { state.model = e.target.value; state.section = ""; state.tags = []; populateSelects(); render(); };
  const catSel = $("catFilter");
  if (catSel) catSel.onchange = (e) => {
    state.category = e.target.value;
    state.section = "";
    state.tags = [];
    const sets = setsForCategory();
    state.character = sets[0] || "";
    populateSelects();
    render();
  };
  $("charFilter").onchange = (e) => { state.character = e.target.value; state.section = ""; state.tags = []; render(); };
  $("ratingFilter").onchange = (e) => { state.rating = e.target.value; renderGrid(); };
  const bf = $("bandFilter");
  if (bf) {
    bf.hidden = !SHOW_VERDICTS;
    if (!SHOW_VERDICTS) { const sw = document.querySelector('#sortSel option[value="badness"]'); if (sw) sw.remove(); }
    bf.onchange = (e) => { state.band = e.target.value; renderGrid(); };
  }
  $("sortSel").onchange = (e) => { state.sort = e.target.value; renderGrid(); };
  $("search").oninput = (e) => { state.search = e.target.value.toLowerCase(); renderGrid(); };
  $("search").onkeydown = (e) => { if (e.key === "Escape") { e.target.value = ""; state.search = ""; renderGrid(); } };

  document.querySelectorAll("#viewToggle button").forEach((b) => {
    b.onclick = () => {
      state.view = b.dataset.view;
      document.querySelectorAll("#viewToggle button").forEach((x) => x.classList.toggle("active", x === b));
      renderGrid();
    };
  });
  document.querySelectorAll("#sizeToggle button").forEach((b) => {
    b.onclick = () => {
      state.size = b.dataset.size;
      document.querySelectorAll("#sizeToggle button").forEach((x) => x.classList.toggle("active", x === b));
      lsSet("atlas.size", state.size);
      renderGrid();
    };
  });
  // lightbox
  $("lbClose").onclick = closeLightbox;
  $("lbBackdrop").onclick = closeLightbox;
  $("lbPrev").onclick = () => stepLightbox(-1);
  $("lbNext").onclick = () => stepLightbox(1);
  $("lbImgPrev").onclick = () => stepImage(-1);
  $("lbImgNext").onclick = () => stepImage(1);
  $("lbCopyFull").onclick = () => copyFullPrompt(lbStyle);
  $("lbCopyStyle").onclick = () => copyStylePrompt(lbStyle);
  if ($("dlWorkflow")) $("dlWorkflow").onclick = (e) => { e.preventDefault(); const s = wfCurrentStyle(); if (s) wfDownload(s); else toast("no style selected"); };
  if ($("lbDlWorkflow")) $("lbDlWorkflow").onclick = () => { const s = styleById(lbStyle); if (s) wfDownload(s); };
  $("lbSetA").onclick = () => { setCompare(lbStyle, "A"); toast("A: " + (styleById(lbStyle) || {}).style); };
  $("lbSetB").onclick = () => { setCompare(lbStyle, "B"); toast("B: " + (styleById(lbStyle) || {}).style); };
  $("lbRateClear").onclick = () => rate(null);
  $("lbStars").querySelectorAll("[data-r]").forEach((s) => { s.onclick = () => rate(parseInt(s.dataset.r)); });
  $("lbTagInput").onkeydown = onTagKey;
  $("dlRatings").onclick = (e) => { if (e.shiftKey) $("upRatings").click(); else exportRatings(); };
  $("upRatings").onchange = (e) => { if (e.target.files[0]) importRatings(e.target.files[0]); e.target.value = ""; };
  $("lbFs").onclick = toggleFullscreen;
  $("cmFs").onclick = toggleFullscreen;
  document.addEventListener("fullscreenchange", onFsChange);
  document.addEventListener("webkitfullscreenchange", onFsChange);
  document.addEventListener("keydown", onGlobalKey);

  /* middle click = fullscreen toggle: a card in the main view goes straight to
     fullscreen; in fullscreen a middle click gets you back out. */
  document.addEventListener("mousedown", (e) => {
    if (e.button !== 1) return;
    if (fsElement() || $("lightbox").hidden === false || e.target.closest("#grid .card")) e.preventDefault();
  });
  document.addEventListener("auxclick", (e) => {
    if (e.button !== 1) return;
    if (fsElement()) { e.preventDefault(); exitFullscreen(); return; }
    if ($("lightbox").hidden === false) { e.preventDefault(); toggleFullscreen(); return; }
    const card = e.target.closest && e.target.closest("#grid .card");
    if (card) { e.preventDefault(); openLightbox(card.dataset.id); toggleFullscreen(); }
  });

  // compare
  $("compareOpen").onclick = () => openCompare(compareA, compareB, "slider");
  $("compareSideOpen").onclick = () => openCompare(compareA, compareB, "side");
  $("compareClear").onclick = clearCompare;
  $("cmClose").onclick = closeCompare;
  $("cmBackdrop").onclick = closeCompare;
  $("cmSliderMode").onclick = () => setCompareMode("slider");
  $("cmSideBySide").onclick = () => setCompareMode("side");
  $("cmA").onchange = (e) => { compareA = e.target.value || null; renderCompare(); };
  $("cmB").onchange = (e) => { compareB = e.target.value || null; renderCompare(); };
  bindDivider();
}

/* ---------- rendering ---------- */
function stylesForCharacter() {
  const cat = state.category || "styles";
  const wantModel = CATEGORY_MODELS[cat] || state.model;
  return DATA.styles.filter((s) => (s.cat || "styles") === cat
    && s.character === state.character
    && (!wantModel || !s.model || s.model === wantModel));
}

function availableTypes() {
  const set = new Set();
  for (const s of stylesForCharacter()) for (const t in s.images) if (s.images[t].length) set.add(t);
  return TYPE_ORDER.filter((t) => set.has(t));
}
function renderViewToggle() {
  const types = availableTypes();
  if (!types.includes(state.view)) state.view = types[0] || "char";
  const wrap = $("viewToggle");
  wrap.innerHTML = types.map((t) =>
    `<button data-view="${t}" class="${t === state.view ? "active" : ""}">${TYPE_LABELS[t] || t}</button>`
  ).join("");
  wrap.querySelectorAll("button").forEach((b) => {
    b.onclick = () => { state.view = b.dataset.view; renderViewToggle(); renderGrid(); };
  });
}
function render() {
  renderViewToggle();
  renderSectionChips();
  renderTagChips();
  renderGrid();
}

function renderSectionChips() {
  const wrap = $("sectionChips");
  const cards = stylesForCharacter();
  if (!cards.length) {
    wrap.innerHTML = `<span class="chip active" data-sec="">all <span class="n">0</span></span>` +
      (state.category === "expressions" ? `<span class="chip">N/A</span>`
        : `<span class="chip">${state.category === "pose" ? "pose set pending" : "nothing yet"}</span>`);
    return;
  }
  const secs = {};
  for (const c of cards) secs[c.section] = (secs[c.section] || 0) + 1;
  let html = `<span class="chip ${state.section === "" ? "active" : ""}" data-sec="">` +
    `all ${state.category === "styles" ? "traditions" : "categories"} <span class="n">${cards.length}</span></span>`;
  for (const sec of Object.keys(secs).sort()) {
    html += `<span class="chip ${state.section === sec ? "active" : ""}" data-sec="${esc(sec)}">${esc(sec)} <span class="n">${secs[sec]}</span></span>`;
  }
  wrap.innerHTML = html;
  wrap.querySelectorAll(".chip").forEach((c) => {
    c.onclick = () => { state.section = c.dataset.sec; renderSectionChips(); renderGrid(); };
  });
}

/* Tag vocabulary follows the selected category, not just the style cards. */
function categoryTagMap() {
  const all = new Map();
  const cards = stylesForCharacter();
  if (cards.length) {
    for (const s of cards) for (const t of s.tags || []) all.set(t, (all.get(t) || 0) + 1);
    return all;
  }
  for (const t of CATEGORY_TAGS[state.category] || []) all.set(t, 0);
  return all;
}

function renderTagChips() {
  const wrap = $("tagChips");
  const all = categoryTagMap();
  if (all.size === 0) { wrap.innerHTML = ""; return; }
  let html = "";
  for (const [t, n] of [...all.entries()].sort()) {
    const on = state.tags.includes(t);
    html += `<span class="chip ${on ? "active" : ""}" data-tag="${esc(t)}">${esc(t)}${n ? ` <span class="n">${n}</span>` : ""}</span>`;
  }
  wrap.innerHTML = html;
  wrap.querySelectorAll(".chip").forEach((c) => {
    c.onclick = () => {
      const t = c.dataset.tag;
      state.tags = state.tags.includes(t) ? state.tags.filter((x) => x !== t) : [...state.tags, t];
      renderTagChips(); renderGrid();
    };
  });
}

function filterStyles() {
  let list = stylesForCharacter();
  if (state.section) list = list.filter((s) => s.section === state.section);
  if (state.search) list = list.filter((s) => s.style.toLowerCase().includes(state.search));
  if (state.rating === "unrated") list = list.filter((s) => s.rating == null);
  else if (state.rating) { const n = parseInt(state.rating); list = list.filter((s) => s.rating != null && s.rating >= n); }
  if (state.tags.length) list = list.filter((s) => state.tags.every((t) => s.tags.includes(t)));
  if (state.band === "issues") list = list.filter((s) => s.audit && s.audit.band && s.audit.band !== "ok");
  else if (state.band) list = list.filter((s) => s.audit && s.audit.band === state.band);
  const by = state.sort;
  list.sort((a, b) => {
    if (by === "az") return a.style.localeCompare(b.style);
    if (by === "rating") return (b.rating || 0) - (a.rating || 0) || a.style.localeCompare(b.style);
    if (by === "badness") return ((b.audit && b.audit.badness) || 0) - ((a.audit && a.audit.badness) || 0) || a.style.localeCompare(b.style);
    return (a.index - b.index) || a.style.localeCompare(b.style);
  });
  return list;
}

function thumbFor(s) {
  let imgs = s.images[state.view];
  if (!imgs || imgs.length === 0) imgs = s.images.char;
  return imgs && imgs[0] ? assetUrl(imgs[0].thumb) : null;
}

function renderGrid() {
  if (!stylesForCharacter().length) {
    $("grid").innerHTML = "";
    $("countBadge").textContent = "0 / 0";
    const e = $("empty");
    e.hidden = false;
    e.textContent = CATEGORY_EMPTY[state.category] || "✦ nothing in this category yet";
    return;
  }
  const list = filterStyles();
  const grid = $("grid");
  $("countBadge").textContent = `${list.length} / ${stylesForCharacter().length}`;
  const empty = $("empty");
  empty.hidden = list.length > 0;
  empty.textContent = "✦ no styles match";
  grid.dataset.view = state.view;
  grid.dataset.size = state.size;

  grid.innerHTML = list.map((s) => {
    const thumb = thumbFor(s);
    const stars = s.rating ? "★".repeat(s.rating) + "☆".repeat(5 - s.rating) : "";
    const cmpClass = s.id === compareA ? " cmp-a" : s.id === compareB ? " cmp-b" : "";
    const band = SHOW_VERDICTS && s.audit && s.audit.band && s.audit.band !== "ok" ? s.audit.band : "";
    const badge = band ? `<span class="bandbadge band-${band}">${band === "label-mismatch" ? "mismatch" : band}</span>` : "";
    return `<div class="card${cmpClass}" data-id="${s.id}">
      <img class="thumb" loading="lazy" src="${esc(thumb || "")}" alt="">
      ${badge}
      <button class="cmpbtn" data-cmp="${s.id}" title="compare">⇄</button>
      <div class="info">
        <div class="namerow">
          <div class="name">${esc(s.style)}</div>
          <div class="copyrow">
            <button class="cbtn grey" data-copyfull="${s.id}" title="copy full prompt (base + style)">${COPY_SVG}</button>
            <button class="cbtn purple" data-copystyle="${s.id}" title="copy style prompt only">${COPY_SVG}</button>
          </div>
        </div>
        <div class="sec">${esc(s.section)}${s.rating ? `<span class="stars">${stars}</span>` : ""}</div>
      </div>
    </div>`;
  }).join("");

  grid.querySelectorAll(".card").forEach((card) => {
    card.onclick = (e) => {
      if (e.target.closest(".cmpbtn, .cbtn")) return;
      openLightbox(card.dataset.id);
    };
  });
  grid.querySelectorAll(".cmpbtn").forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); toggleComparePick(b.dataset.cmp); };
  });
  grid.querySelectorAll("[data-copyfull]").forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); copyFullPrompt(b.dataset.copyfull); };
  });
  grid.querySelectorAll("[data-copystyle]").forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); copyStylePrompt(b.dataset.copystyle); };
  });
}

/* ---------- prompt copying ---------- */
function styleById(id) { return DATA.styles.find((x) => x.id === id); }
function styleTextOf(s) { return (s && (s.style_only || s.style_text || "")) || ""; }
function fullPromptOf(s) {
  if (s && s.picture_prompt) return s.picture_prompt;
  const prompts = DATA.prompts || {};
  const base = ((s && prompts[s.character]) || DATA.base_prompt || "").trim();
  const st = styleTextOf(s).trim();
  const tpl = DATA.prompt_template || "{prompt}, {style}";
  if (!st) return base;
  if (!base) return st;
  return tpl.replace("{prompt}", base).replace("{style}", st).replace(/,\s*$/, "");
}
function setPromptBox(textId, btnId, text) {
  const el = $(textId);
  if (el) el.textContent = (text || "").trim() || "—";
}
async function copyText(text, label) {
  const t = (text || "").trim();
  if (!t) { toast("nothing to copy — this style has no text"); return; }
  try {
    await navigator.clipboard.writeText(t);
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e2) {}
    ta.remove();
  }
  toast(`${label} copied (${t.length} chars)`);
}
function copyFullPrompt(id) {
  const s = styleById(id); if (!s) return;
  copyText(fullPromptOf(s), "full prompt");
}
function copyStylePrompt(id) {
  const s = styleById(id); if (!s) return;
  copyText(styleTextOf(s), "style prompt");
}

/* ---------- ratings / tags export-import ---------- */
function exportRatings() {
  const ratings = lsGet(LS_RATINGS, {});
  const tags = lsGet(LS_TAGS, {});
  const payload = {
    exported_at: new Date().toISOString(),
    character: state.character, model: state.model,
    ratings, tags,
    styles: Object.fromEntries(DATA.styles.filter((s) => ratings[s.id] || (tags[s.id] || []).length)
      .map((s) => [s.id, { style: s.style, section: s.section, rating: ratings[s.id] ?? null, tags: tags[s.id] || [] }])),
  };
  const blob = new Blob([JSON.stringify(payload, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `style-atlas-ratings-${state.character.replace(/\s+/g, "-").toLowerCase()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`${Object.keys(ratings).length} ratings, ${Object.keys(tags).length} tagged styles exported`);
}

function importRatings(file) {
  const fr = new FileReader();
  fr.onload = () => {
    let payload;
    try { payload = JSON.parse(fr.result); } catch (e) { toast("not a ratings JSON"); return; }
    if (!payload || typeof payload !== "object") { toast("not a ratings JSON"); return; }
    const ratings = { ...lsGet(LS_RATINGS, {}), ...(payload.ratings || {}) };
    const tags = { ...lsGet(LS_TAGS, {}), ...(payload.tags || {}) };
    lsSet(LS_RATINGS, ratings);
    lsSet(LS_TAGS, tags);
    for (const s of DATA.styles) {
      if (ratings[s.id] != null) s.rating = ratings[s.id];
      if (tags[s.id]) s.tags = tags[s.id];
    }
    renderTagChips();
    renderGrid();
    toast(`imported ${Object.keys(payload.ratings || {}).length} ratings, ${Object.keys(payload.tags || {}).length} tag entries`);
  };
  fr.readAsText(file);
}

/* ---------- compare selection ---------- */
/* ---------- per-model, per-style ComfyUI workflow download (window.SW) ---------- */
const WF_LABELS = {
  "Krea 2 Turbo": "Krea 2 Workflow",
  "Qwen 2.1": "Qwen 2.1 Workflow",
  "MOSS Image": "MOSS Workflow",
  "MMH3 Image": "MMH3 Workflow",
};
function wfLabelFor(model) { return WF_LABELS[model] || "Workflow"; }
function updateWfLabel() {
  const el = $("dlWorkflowLabel");
  if (el) el.textContent = wfLabelFor(state.model);
}
function wfCardOf(s) {
  const st = s.style_only || s.style_text || "";
  return {
    atlas_id: s.atlas_id || "",
    style: s.style || "",
    style_text_long: s.style_text_long || st,
    style_text: st,
  };
}
function wfFor(s) {
  if (!s || !window.SW || !window.SW.build) return null;
  const base = (((DATA.prompts || {})[s.character]) || DATA.base_prompt || "").trim();
  return window.SW.build(s.model || state.model, s.character || state.character, wfCardOf(s), { seed: 200, basePrompt: base });
}
function wfDownload(s) {
  const g = wfFor(s);
  if (!g) { toast("workflow generator not loaded"); return; }
  const mk = window.SW.slug(s.model || state.model);
  const name = "workflow_" + mk + "_" + (s.atlas_id || "style") + "_" + window.SW.slug(s.style) + ".json";
  const blob = new Blob([JSON.stringify(g, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast("workflow: " + name);
}
function wfCurrentStyle() {
  if ($("lightbox") && $("lightbox").hidden === false && lbStyle) { const s = styleById(lbStyle); if (s) return s; }
  const list = filterStyles();
  return list[0] || null;
}
function toggleComparePick(id) {
  setCompare(id, "A");
  openCompareModels(id);
}
function setCompare(id, slot) {
  if (slot === "A") compareA = id;
  if (slot === "B") compareB = id;
  updateCompareBar();
  renderGrid();
}
function clearCompare() { compareA = null; compareB = null; updateCompareBar(); renderGrid(); }
function styleLabel(id) {
  const s = styleById(id);
  return s ? `${s.style}` : "—";
}
function updateCompareBar() {
  const bar = $("compareBar");
  bar.hidden = compareA == null && compareB == null;
  const parts = [compareA ? `A: ${styleLabel(compareA)}` : null, compareB ? `B: ${styleLabel(compareB)}` : null].filter(Boolean);
  $("compareLabel").textContent = "compare: " + (parts.join("  vs  ") || "pick A");
  $("compareOpen").disabled = !(compareA && compareB);
  $("compareSideOpen").disabled = !(compareA && compareB);
}

/* ---------- lightbox ---------- */
function openLightbox(id) {
  const s = styleById(id);
  if (!s) return;
  lbStyle = id; lbView = state.view in s.images ? state.view : "char"; lbIdx = 0;
  $("lightbox").hidden = false;
  document.body.style.overflow = "hidden";
  renderLightbox();
}
function closeLightbox() {
  if (fsElement()) { const ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) { try { ex.call(document); } catch (e) {} } }
  $("lightbox").hidden = true; document.body.style.overflow = "";
}
function stepLightbox(dir) {
  const list = filterStyles();
  const i = list.findIndex((s) => s.id === lbStyle);
  const next = list[(i + dir + list.length) % list.length];
  if (next) { lbStyle = next.id; lbIdx = 0; renderLightbox(); }
}
function stepImage(dir) {
  const s = styleById(lbStyle); if (!s) return;
  const imgs = s.images[lbView] || [];
  lbIdx = (lbIdx + dir + imgs.length) % imgs.length;
  renderLightboxImage();
}

function renderLightbox() {
  const s = styleById(lbStyle); if (!s) return;
  $("lbTitle").textContent = s.style;
  $("lbFsTitle").textContent = s.style;
  $("lbMeta").textContent = `${s.character} · ${s.model || ""} · ${s.section} · #${s.index}`.replace(" ·  ·", " ·");
  if (SHOW_VERDICTS && s.audit && s.audit.band) {
    const bits = [s.audit.band];
    if (s.audit.ssim != null) bits.push("ssim " + Number(s.audit.ssim).toFixed(3));
    if (s.audit.badness != null) bits.push("badness " + Number(s.audit.badness).toFixed(2));
    $("lbMeta").textContent += " · " + bits.join(" · ");
    $("lbMeta").classList.toggle("lb-bad", s.audit.band === "dead");
  } else {
    $("lbMeta").classList.remove("lb-bad");
  }
  setPromptBox("lbStylePrompt", "lbCopyStyle", styleTextOf(s));
  setPromptBox("lbPicturePrompt", "lbCopyFull", fullPromptOf(s));

  const tabs = TYPE_ORDER.filter((t) => s.images[t] && s.images[t].length);
  $("lbViewTabs").innerHTML = tabs.map((t) =>
    `<button data-v="${t}" class="${t === lbView ? "active" : ""}">${TYPE_LABELS[t] || t}${s.images[t].length > 1 ? " (" + s.images[t].length + ")" : ""}</button>`
  ).join("");
  $("lbViewTabs").querySelectorAll("button").forEach((b) => {
    b.onclick = () => { lbView = b.dataset.v; lbIdx = 0; renderLightbox(); };
  });

  renderLightboxImage();
  renderStars(s.rating);
  renderTags(s);
  $("lbSetA").textContent = compareA === s.id ? "✓ A" : "set A";
  $("lbSetB").textContent = compareB === s.id ? "✓ B" : "set B";
}
function renderLightboxImage() {
  const s = styleById(lbStyle); if (!s) return;
  const imgs = s.images[lbView] || [];
  if (imgs.length === 0) { $("lbImg").src = ""; $("lbImgIdx").textContent = ""; $("lbImgNav").hidden = true; return; }
  lbIdx = Math.min(lbIdx, imgs.length - 1);
  $("lbImg").src = assetUrl(imgs[lbIdx].url);
  $("lbImgIdx").textContent = `${lbIdx + 1} / ${imgs.length}`;
  if (typeof syncFs === "function") syncFs();
  $("lbImgNav").hidden = imgs.length < 2;
}

function renderStars(rating) {
  $("lbStars").querySelectorAll("[data-r]").forEach((s) => {
    s.classList.toggle("on", rating != null && parseInt(s.dataset.r) <= rating);
  });
}
async function rate(n) {
  const s = styleById(lbStyle);
  s.rating = n;
  if (STATIC) {
    const ratings = lsGet(LS_RATINGS, {});
    if (n == null) delete ratings[s.id]; else ratings[s.id] = n;
    lsSet(LS_RATINGS, ratings);
  } else {
    try {
      await fetch("/api/rate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lbStyle, rating: n }),
      });
    } catch (e) {}
  }
  renderStars(s.rating);
  renderGrid();
  toast(n ? `rated ${n}★` : "rating cleared");
}

function renderTags(s) {
  $("lbTags").innerHTML = s.tags.map((t) =>
    `<span class="tagpill">#${esc(t)} <span class="x" data-tag="${esc(t)}">✕</span></span>`
  ).join("");
  $("lbTags").querySelectorAll(".x").forEach((x) => {
    x.onclick = () => saveTags(s.tags.filter((t) => t !== x.dataset.tag));
  });
}
function onTagKey(e) {
  if (e.key !== "Enter" && e.key !== ",") return;
  e.preventDefault();
  const v = e.target.value.trim();
  if (!v) return;
  const s = styleById(lbStyle);
  saveTags([...s.tags, ...v.split(",").map((x) => x.trim()).filter(Boolean)]);
  e.target.value = "";
}
async function saveTags(tags) {
  const s = styleById(lbStyle);
  s.tags = tags;
  if (STATIC) {
    const store = lsGet(LS_TAGS, {});
    store[s.id] = tags;
    lsSet(LS_TAGS, store);
  } else {
    try {
      await fetch("/api/tags", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lbStyle, tags }),
      });
    } catch (e) {}
  }
  renderTags(s);
  renderTagChips();
  renderGrid();
}

/* ---------- compare modal ---------- */
function openCompare(a, b, mode) {
  compareA = a; compareB = b;
  const all = DATA.styles.filter((s) => s.character === state.character);
  const opts = all.map((s) => `<option value="${s.id}">${esc(s.title || s.style)}</option>`).join("");
  $("cmA").innerHTML = `<option value="">— pick A —</option>` + opts;
  $("cmB").innerHTML = `<option value="">— pick B —</option>` + opts;
  $("cmA").value = compareA || ""; $("cmB").value = compareB || "";
  $("compareModal").hidden = false;
  document.body.style.overflow = "hidden";
  renderCompare();
  setDivider(50);
  setCompareMode(mode || "slider");
  const mc = cmpState();
  if (mc.tab === "models") stopBlink();
  mc.tab = "ab";
  applyCmpMode();
  updateCompareBar();
}
function closeCompare() { stopBlink(); $("compareModal").hidden = true; document.body.style.overflow = ""; }
function compareImage(id) {
  const s = styleById(id); if (!s) return null;
  const imgs = (state.view in s.images ? s.images[state.view] : s.images.char) || [];
  return imgs[0] || null;
}
function renderCompare() {
  const a = compareImage(compareA), b = compareImage(compareB);
  const aUrl = a ? assetUrl(a.url) : "";
  const bUrl = b ? assetUrl(b.url) : "";
  // bottom layer = A (left), clipped top layer = B (right of the handle)
  $("cmImgBottom").src = aUrl;
  $("cmImgTop").src = bUrl;
  $("cmTagA").textContent = compareA ? "A · " + styleLabel(compareA) : "";
  $("cmTagB").textContent = compareB ? "B · " + styleLabel(compareB) : "";
  const side = document.createElement("div");
  side.className = "cm-side";
  side.innerHTML =
    `<figure class="cm-side-fig">${aUrl ? `<img src="${esc(aUrl)}" alt="">` : ""}<figcaption>A · ${esc(styleLabel(compareA))}</figcaption></figure>` +
    `<figure class="cm-side-fig">${bUrl ? `<img src="${esc(bUrl)}" alt="">` : ""}<figcaption>B · ${esc(styleLabel(compareB))}</figcaption></figure>`;
  const old = $("cmStage").querySelector(".cm-side");
  if (old) old.remove();
  $("cmStage").appendChild(side);
}
function setCompareMode(mode) {
  const stage = $("cmStage");
  const side = mode === "side";
  stage.classList.toggle("side", side);
  $("cmSideBySide").classList.toggle("active", side);
  $("cmSliderMode").classList.toggle("active", !side);
  const hint = document.querySelector(".cm-abhint");
  if (hint) hint.style.display = side ? "none" : "";
  renderCompare();
}
function setDivider(p) {
  $("cmImgTop").style.clipPath = `inset(0 0 0 ${p}%)`;
  $("cmDivider").style.left = p + "%";
}
function bindDivider() {
  const split = $("cmSplit"), divider = $("cmDivider");
  let dragging = false;
  const move = (clientX) => {
    const r = split.getBoundingClientRect();
    let p = ((clientX - r.left) / r.width) * 100;
    setDivider(Math.max(0, Math.min(100, p)));
  };
  divider.addEventListener("pointerdown", (e) => { dragging = true; divider.setPointerCapture(e.pointerId); e.preventDefault(); });
  divider.addEventListener("pointermove", (e) => { if (dragging) move(e.clientX); });
  divider.addEventListener("pointerup", () => { dragging = false; });
  divider.addEventListener("pointercancel", () => { dragging = false; });
  split.addEventListener("click", (e) => {
    if ($("cmStage").classList.contains("side")) return;
    if (e.target === divider || divider.contains(e.target)) return;
    move(e.clientX);
  });
}

/* ---------- all-models comparison ---------- */
/* One style (joined on character + atlas_id) across every generalist model.
   Anima is deliberately not offered here. Chips pick which models show. */
const CMP_MODELS = [
  { key: "krea", label: "Krea 2 Turbo", match: (m) => /krea/i.test(m) && !/anima/i.test(m) },
  { key: "moss", label: "MOSS", match: (m) => /moss/i.test(m) },
  { key: "mmh3", label: "MiniMax H3", match: (m) => /mmh3|minimax/i.test(m) },
  { key: "qwen", label: "Qwen 2.1", match: (m) => /qwen/i.test(m) },
];
const MAX_CMP_MODELS = 4; /* default cap on how many models show at once; raise if more models arrive */
const LS_CMP = "atlas.cmp";
let cmp = null, blinkTimer = null;

function cmpState() {
  if (cmp) return cmp;
  const saved = lsGet(LS_CMP, {}) || {};
  const dflt = CMP_MODELS.slice(0, MAX_CMP_MODELS).map((m) => m.key);
  cmp = { tab: "ab", on: Array.isArray(saved.on) ? saved.on.slice(0, MAX_CMP_MODELS) : dflt, mode: saved.mode === "slider" ? "slider" : "grid", key: null, focus: null, blink: null, cat: "styles", set: saved.set || null, blinkMs: 280, fadeMs: 0 };
  cmp.on = CMP_MODELS.map((m) => m.key).filter((k) => cmp.on.includes(k));
  if (!cmp.on.length) cmp.on = dflt.slice();
  if (cmp.on.length !== 2) cmp.mode = "grid";
  return cmp;
}
function cmpSave() { const c = cmpState(); lsSet(LS_CMP, { on: c.on, mode: c.mode }); }
function cmpEnabled() { return CMP_MODELS.filter((m) => cmpState().on.includes(m.key)); }
function cmpCats() {
  let ids = [];
  try { ids = (categoriesForModel(state.model) || []).map((c) => c.id || c.key || c); } catch (e) {}
  if (!ids.includes("styles")) ids.unshift("styles");
  return ids;
}
function blinkMsVal() { const v = parseInt(($("cmBlinkInt") || {}).value, 10); return isFinite(v) ? Math.max(60, v) : 280; }
function fadeMsVal() { const v = parseInt(($("cmFadeInt") || {}).value, 10); return isFinite(v) ? Math.max(0, v) : 0; }
function cmpKeyFor(s) { return s && s.atlas_id ? s.character + "|" + s.atlas_id : ""; }

let cmpMapCache = null, cmpMapSig = "";
function buildCmpMap() {
  const sig = DATA.styles.length + ":" + cmpSetName();
  if (cmpMapCache && cmpMapSig === sig) return cmpMapCache;
  const map = {};
  for (const s of DATA.styles) {
    if (s.cat || !s.atlas_id || s.character !== cmpSetName()) continue;
    const key = cmpKeyFor(s);
    if (!key) continue;
    const m = CMP_MODELS.find((x) => x.match(s.model || "")) || CMP_MODELS[0];
    (map[key] = map[key] || { styles: s })[m.key] = s;
  }
  for (const s of DATA.styles) {
    if (!s.cat || !s.atlas_id || s.character !== cmpSetName()) continue;
    const key = cmpKeyFor(s), e = map[key];
    if (!e) continue;
    const m = CMP_MODELS.find((x) => x.match(s.model || ""));
    if (m && !e[m.key]) e[m.key] = s;
  }
  cmpMapCache = map; cmpMapSig = sig;
  return map;
}
function cmpRow(key, mkey) {
  const e = buildCmpMap()[key];
  if (!e) return null;
  return (mkey === "krea" ? (e.krea || e.styles) : e[mkey]) || null;
}
function cmpImgOf(r) {
  if (!r || !r.images) return null;
  const a = r.images[state.view] || r.images.char || Object.values(r.images).find((x) => x && x.length) || [];
  return a[0] || null;
}
function cmpUrl(im) { return im ? assetUrl(im.url || im.thumb || "") : ""; }
function cmpSetName() { const c = cmpState(); return c.set || state.character; }
function cmpSets(cat) {
  cat = cat || (cmpState().cat || "styles");
  const list = (DATA.sets && DATA.sets[cat]) || DATA.characters || [];
  return Array.isArray(list) ? list.slice() : Object.keys(list);
}
function cmpList(char, cat) {
  cat = cat || (cmpState().cat || "styles");
  const list = cat === "styles"
    ? DATA.styles.filter((s) => !s.cat && s.atlas_id && s.character === (char || cmpSetName()))
    : DATA.styles.filter((s) => s.cat === cat && s.atlas_id && s.character === (char || cmpSetName()));
  list.sort((a, b) => (a.index - b.index) || a.style.localeCompare(b.style));
  return list;
}
function cmpItems() { return cmpList().map((s) => ({ s, key: cmpKeyFor(s) })).filter((x) => x.key); }

function applyCmpMode() {
  const c = cmpState();
  const m = c.tab === "models";
  if (!m && blinkTimer) stopBlink();
  $("compareModal").classList.toggle("models", m);
  $("cmModelsCtl").hidden = !m;
  $("cmMMctl").hidden = !m;
  $("cmDlImg").hidden = false;
  $("cmMHint").hidden = !m;
  $("cmGrid").hidden = !m;
  $("cmTabAB").classList.toggle("active", !m);
  $("cmTabModels").classList.toggle("active", m);
  if (!m) $("cmGrid").innerHTML = "";
}
function setCmpTab(tab) {
  const c = cmpState();
  if (c.tab === tab) { if (tab === "models") renderModelsCompare(); return; }
  if (c.tab === "models") stopBlink();
  c.tab = tab;
  applyCmpMode();
  if (tab === "models") renderModelsCompare();
}

function syncCmpModes() {
  const c = cmpState();
  $("cmGridMode").classList.toggle("active", c.mode !== "slider");
  $("cmPairMode").classList.toggle("active", c.mode === "slider");
  $("cmPairMode").disabled = c.on.length !== 2;
  $("cmBlinkMode").classList.toggle("active", !!blinkTimer);
}

function renderModelsCompare() {
  const c = cmpState();
  if (c.on.length !== 2) c.mode = "grid";
  const enabled = cmpEnabled();
  $("cmChips").innerHTML = CMP_MODELS.map((m) =>
    `<button type="button" data-key="${m.key}" class="${c.on.includes(m.key) ? "on" : "off"}" title="${c.on.includes(m.key) ? "click to hide" : "click to show"}">${esc(m.label)}</button>`).join("");
  $("cmChips").querySelectorAll("button").forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.key, on = c.on.includes(k);
      if (on && c.on.length === 1) { toast("at least one model must stay on"); return; }
      if (!on && c.on.length >= MAX_CMP_MODELS) { toast("max " + MAX_CMP_MODELS + " models at once"); return; }
      c.on = CMP_MODELS.map((m) => m.key).filter((mk) => (mk === k ? !on : c.on.includes(mk)));
      if (c.on.length !== 2) c.mode = "grid";
      cmpSave();
      renderModelsCompare();
    };
  });
  syncCmpModes();
  const catSel = $("cmCatSel"), cats = cmpCats();
  if (!cats.includes(c.cat)) c.cat = "styles";
  catSel.innerHTML = cats.map((id) => { const cd = (typeof CATEGORIES !== "undefined" ? CATEGORIES : []).find((c) => c.id === id); return `<option value="${esc(id)}">${esc((cd && (cd.label || cd.name)) || (id === "styles" ? "styles" : id))}</option>`; }).join("");
  catSel.value = c.cat;
  const setSel = $("cmSetSel"), sets = cmpSets(c.cat);
  if (sets.length) {
    if (!c.set || !sets.includes(c.set)) c.set = sets.includes(state.character) ? state.character : sets[0];
  } else { c.set = state.character; }
  if (setSel) {
    setSel.innerHTML = sets.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
    setSel.value = c.set;
    setSel.hidden = sets.length < 2;
  }
  const items = cmpItems(), sel = $("cmStyleSel"), grid = $("cmGrid");
  if (!items.length) {
    sel.innerHTML = `<option value="">— no styles match —</option>`;
    grid.className = "cm-mgrid";
    grid.innerHTML = `<div class="mpane mpane-empty"><span>no styles match the current search / section filters</span></div>`;
    return;
  }
  let idx = items.findIndex((x) => x.key === c.key);
  if (idx < 0) { idx = 0; c.key = items[0].key; }
  const cur = items[idx];
  sel.innerHTML = items.map((x) => `<option value="${esc(x.key)}">${esc(x.s.style)}</option>`).join("");
  sel.value = c.key;
  if (c.mode === "slider" && enabled.length === 2) {
    renderModelSlider(cur.key, enabled);
  } else {
    grid.className = "cm-mgrid n" + enabled.length;
    const ttl = (m) => `${m.label} - ${cur.s.style}`;
    grid.innerHTML = enabled.map((m) => {
      const im = cmpImgOf(cmpRow(cur.key, m.key));
      if (!im) return `<div class="mpane mpane-empty" data-mkey="${m.key}"><div class="mpane-title">${esc(ttl(m))}</div><span class="mpane-msg">unavailable in ${esc(m.label)}</span></div>`;
      return `<figure class="mpane" data-mkey="${m.key}"><figcaption class="mpane-title">${esc(ttl(m))}</figcaption><div class="mpane-view"><img src="${esc(cmpUrl(im))}" data-full="${esc(cmpUrl(im))}" alt=""></div></figure>`;
    }).join("");
    grid.querySelectorAll(".mpane").forEach((p) => {
      p.onclick = () => {
        if (p.classList.contains("mpane-empty")) return;
        if (blinkTimer) stopBlink();
        c.focus = c.focus === p.dataset.mkey ? null : p.dataset.mkey;
        cmpApplySolo();
      };
    });
    cmpApplySolo();
  }
  cmpPreload(items, idx);
}

function renderModelSlider(key, enabled) {
  const grid = $("cmGrid");
  const a = enabled[0], b = enabled[1];
  const imA = cmpImgOf(cmpRow(key, a.key)), imB = cmpImgOf(cmpRow(key, b.key));
  grid.className = "cm-mgrid";
  if (!imA || !imB) {
    const miss = [!imA ? "unavailable in " + esc(a.label) : "", !imB ? "unavailable in " + esc(b.label) : ""].filter(Boolean).join(" · ");
    grid.innerHTML = `<div class="mpane mpane-empty"><span>${miss}</span></div>`;
    return;
  }
  grid.innerHTML = `<div class="cm-msplit" id="cmMSplit">
      <img class="cm-img cm-img-bottom" src="${esc(cmpUrl(imA))}" alt="">
      <img class="cm-img cm-img-top" id="cmMImgTop" src="${esc(cmpUrl(imB))}" alt="">
      <div class="cm-divider" id="cmMDivider"><span>⇄</span></div>
      <span class="cm-tag cm-tag-a">${esc(a.label)}</span>
      <span class="cm-tag cm-tag-b">${esc(b.label)}</span>
    </div>`;
  bindModelWipe();
}
function bindModelWipe() {
  const split = $("cmMSplit"), divider = $("cmMDivider"), top = $("cmMImgTop");
  if (!split || !divider || !top) return;
  let dragging = false;
  const set = (p) => { top.style.clipPath = `inset(0 0 0 ${p}%)`; divider.style.left = p + "%"; };
  const move = (clientX) => {
    const r = split.getBoundingClientRect();
    set(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  };
  divider.addEventListener("pointerdown", (e) => { dragging = true; divider.setPointerCapture(e.pointerId); e.preventDefault(); });
  divider.addEventListener("pointermove", (e) => { if (dragging) move(e.clientX); });
  divider.addEventListener("pointerup", () => { dragging = false; });
  divider.addEventListener("pointercancel", () => { dragging = false; });
  split.addEventListener("click", (e) => { if (e.target === divider || divider.contains(e.target)) return; move(e.clientX); });
  set(50);
}

function cmpApplySolo() {
  const c = cmpState(), grid = $("cmGrid");
  if (!grid || c.tab !== "models" || c.mode === "slider") { if (grid) grid.classList.remove("solo"); return; }
  let target = null;
  const en = cmpEnabled();
  const want = c.blink != null ? (en[c.blink % en.length] || {}).key : c.focus;
  if (want) target = grid.querySelector(`.mpane[data-mkey="${want}"]:not(.mpane-empty)`);
  if (!target && c.focus && c.blink == null) c.focus = null;
  const fade = (c.blink != null && target) ? fadeMsVal() : 0;
  grid.style.setProperty("--cmfade", fade + "ms");
  grid.querySelectorAll(".mpane").forEach((p) => p.classList.toggle("solo", p === target));
  grid.classList.toggle("blinkfade", fade > 0);
  grid.classList.toggle("solo", !!target && fade === 0);
  if (target) {
    const im = target.querySelector("img");
    if (im && im.dataset.full && !im.dataset.upgraded) { im.src = im.dataset.full; im.dataset.upgraded = "1"; }
  }
}
function startBlink() {
  const c = cmpState();
  if (blinkTimer || cmpEnabled().length < 2) return;
  if (c.mode === "slider") { c.mode = "grid"; renderModelsCompare(); }
  c.focus = null;
  c.blink = 0;
  cmpApplySolo();
  blinkTimer = setInterval(() => { c.blink = (c.blink + 1) % cmpEnabled().length; cmpApplySolo(); }, blinkMsVal());
  syncCmpModes();
}
function stopBlink() {
  if (!blinkTimer) return;
  clearInterval(blinkTimer); blinkTimer = null;
  if (cmp) cmp.blink = null;
  cmpApplySolo();
  if ($("cmBlinkMode")) syncCmpModes();
}
function dlBlob(url, name) {
  return fetch(url).then((r) => { if (!r.ok) throw 0; return r.blob(); }).then((b) => {
    const a = document.createElement("a"), u = URL.createObjectURL(b);
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 3000);
  }).catch(() => { window.open(url, "_blank"); });
}
function slugOf(s) {
  return ((s || "style").replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").slice(0, 64)) || "style";
}
function cmpDownloadAB() {
  const aId = compareA || ($("cmA") || {}).value, bId = compareB || ($("cmB") || {}).value;
  const ss = [[styleById(aId), "A"], [styleById(bId), "B"]].filter((p) => p[0]);
  if (!ss.length) { toast("nothing to download"); return; }
  ss.forEach(([s, tag], i) => {
    const url = cmpUrl(cmpImgOf(s));
    if (!url) return;
    const name = `${tag}_${s.atlas_id || s.index || "style"}_${slugOf(s.style)}.jpg`;
    toast("↓ " + name);
    setTimeout(() => dlBlob(url, name), i * 350);
  });
}
function cmpDownloadCollage(cur, en) {
  const cells = [];
  for (const m of en) {
    const im = cmpImgOf(cmpRow(cur.key, m.key));
    if (im) cells.push({ label: m.label + " - " + cur.s.style, url: cmpUrl(im) });
  }
  if (!cells.length) { toast("nothing to download"); return; }
  const loadImg = (url) => new Promise((res) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => res(i);
    i.onerror = () => {
      fetch(url).then((r) => r.blob()).then((b) => {
        const j = new Image();
        j.onload = () => res(j);
        j.onerror = () => res(null);
        j.src = URL.createObjectURL(b);
      }).catch(() => res(null));
    };
    i.src = url;
  });
  Promise.all(cells.map((cel) => loadImg(cel.url).then((im) => (im ? Object.assign(cel, { im }) : null)))).then((list) => {
    const ok = list.filter(Boolean);
    if (!ok.length) { toast("nothing to download"); return; }
    const H = 900, PAD = 12, LH = 46;
    const bw = ok.map((cel) => Math.max(1, Math.round(H * ((cel.im.naturalWidth || 2) / (cel.im.naturalHeight || 3)))));
    const W = bw.reduce((x, y) => x + y, 0) + PAD * (ok.length + 1);
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H + LH + PAD * 2;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, cv.height);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
    ctx.font = "700 26px system-ui, sans-serif";
    let x = PAD;
    ok.forEach((cel, i) => {
      ctx.fillText(cel.label, x + bw[i] / 2, PAD + LH / 2, Math.max(20, bw[i] - 8));
      ctx.drawImage(cel.im, x, PAD + LH, bw[i], H);
      x += bw[i] + PAD;
    });
    const name = `allmodels_${cur.s.atlas_id || cur.s.index || "style"}_${slugOf(cur.s.style)}.jpg`;
    toast("↓ " + name);
    cv.toBlob((b) => {
      if (!b) { toast("collage failed"); return; }
      const a = document.createElement("a"), u = URL.createObjectURL(b);
      a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 3000);
    }, "image/jpeg", 0.92);
  });
}
function cmpDownloadImage() {
  const c = cmpState();
  if (c.tab === "ab") { cmpDownloadAB(); return; }
  const en = cmpEnabled(), items = cmpItems();
  const cur = items.find((x) => x.key === c.key) || items[0];
  if (!cur) { toast("nothing to download"); return; }
  if (!c.focus && c.blink == null && c.mode !== "slider" && en.length > 1) { cmpDownloadCollage(cur, en); return; }
  let mk = c.focus || (en[0] || {}).key;
  if (c.blink != null) mk = (en[c.blink % en.length] || {}).key;
  const m = CMP_MODELS.find((x) => x.key === mk);
  if (!m) { toast("nothing to download"); return; }
  const im = cmpImgOf(cmpRow(cur.key, mk));
  if (!im) { toast("no image for " + m.label); return; }
  const url = cmpUrl(im);
  const name = `${m.key}_${cur.s.atlas_id || cur.s.index || "style"}_${slugOf(cur.s.style)}.jpg`;
  toast("↓ " + name);
  dlBlob(url, name);
}
function cmpSetMode(m) {
  const c = cmpState();
  if (m === "slider" && c.on.length !== 2) { toast("slider needs exactly 2 models — toggle the chips first"); return; }
  stopBlink();
  c.mode = m; c.focus = null;
  renderModelsCompare();
}
function stepCmpStyle(dir) {
  const c = cmpState(), items = cmpItems();
  if (!items.length) return;
  let i = items.findIndex((x) => x.key === c.key);
  i = i < 0 ? 0 : (i + dir + items.length) % items.length;
  c.key = items[i].key;
  renderModelsCompare();
}
function cmpPreload(items, idx) {
  const nxt = items[(idx + 1) % items.length];
  if (!nxt) return;
  for (const m of cmpEnabled()) {
    const im = cmpImgOf(cmpRow(nxt.key, m.key));
    if (im) { const i = new Image(); i.src = cmpUrl(im); }
  }
}
/* ---------- fullscreen pan / zoom for the model grid (mirrored on every pane) ----------
   z = 1 means image width == panel width (fit width; leftover bottom is black).
   z max = 20x. Pan/zoom state lives in CSS vars on #cmGrid so every pane shares it. */
const pz = { z: 1, tx: 0, ty: 0, drag: null, suppress: false };
const PZ_MIN = 1, PZ_MAX = 20, PZ_STEP = 90;
function pzActive() {
  return !!fsElement() && $("compareModal").hidden === false && cmpState().tab === "models" && cmpState().mode !== "slider";
}
function pzView() {
  const g = $("cmGrid"); if (!g) return null;
  const vs = [...g.querySelectorAll(".mpane-view")];
  return vs.find((v) => v.offsetParent && v.clientWidth > 0) || null;
}
function pzDims() {
  const v = pzView(); if (!v) return null;
  const img = v.querySelector("img");
  const nw = (img && img.naturalWidth) || 2, nh = (img && img.naturalHeight) || 3;
  return { vw: v.clientWidth, vh: v.clientHeight, bh: v.clientWidth * nh / nw };
}
function pzClamp() {
  const d = pzDims(); if (!d) return;
  pz.tx = Math.min(0, Math.max(d.vw - d.vw * pz.z, pz.tx));
  pz.ty = (d.bh * pz.z >= d.vh) ? Math.min(0, Math.max(d.vh - d.bh * pz.z, pz.ty)) : 0;
}
function pzApply() {
  const g = $("cmGrid"); if (!g) return;
  g.style.setProperty("--pz", pz.z);
  g.style.setProperty("--px", pz.tx.toFixed(1) + "px");
  g.style.setProperty("--py", pz.ty.toFixed(1) + "px");
  pzHint();
}
function pzHint() {
  const h = $("fsHint"); if (!h) return;
  const fe = fsElement();
  h.classList.toggle("show", pz.z <= PZ_MIN + 1e-6 && !!fe && fe.classList.contains("cm-panel"));
}
function pzReset() { pz.z = 1; pz.tx = 0; pz.ty = 0; pzApply(); }
function pzZoom(f, cx, cy) {
  const d = pzDims(); if (!d) return;
  const nz = Math.min(PZ_MAX, Math.max(PZ_MIN, pz.z * f));
  if (Math.abs(nz - pz.z) < 1e-4) return;
  if (cx == null) { cx = d.vw / 2; cy = d.vh / 2; }
  pz.tx = cx - (cx - pz.tx) * (nz / pz.z);
  pz.ty = cy - (cy - pz.ty) * (nz / pz.z);
  pz.z = nz; pzClamp(); pzApply();
}
function pzPan(dx, dy) { pz.tx += dx; pz.ty += dy; pzClamp(); pzApply(); }
function pzKeys(e) {
  if (!pzActive()) return false;
  const k = e.key;
  const pan = (dx, dy) => { e.preventDefault(); pzPan(dx, dy); return true; };
  if (k === "a" || k === "A") return pan(PZ_STEP, 0);
  if (k === "d" || k === "D") return pan(-PZ_STEP, 0);
  if (k === "w" || k === "W") return pan(0, PZ_STEP);
  if (k === "s" || k === "S") return pan(0, -PZ_STEP);
  if (k === "q" || k === "Q" || k === "-" || k === "_") { e.preventDefault(); pzZoom(1 / 1.25); return true; }
  if (k === "e" || k === "E" || k === "+" || k === "=") { e.preventDefault(); pzZoom(1.25); return true; }
  if (k === "0") { e.preventDefault(); pzReset(); return true; }
  return false;
}
function bindPz() {
  const g = $("cmGrid"); if (!g || g.dataset.pz) return;
  g.dataset.pz = "1";
  g.addEventListener("wheel", (e) => {
    if (!pzActive()) return;
    e.preventDefault();
    const v = pzView(); if (!v) return;
    const r = v.getBoundingClientRect();
    pzZoom(Math.exp(-e.deltaY * 0.0012), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  g.addEventListener("pointerdown", (e) => {
    if (!pzActive() || e.button !== 0) return;
    const v = e.target.closest && e.target.closest(".mpane-view");
    if (!v) return;
    pz.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    pz.suppress = false;
    v.classList.add("dragging");
    try { v.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  g.addEventListener("pointermove", (e) => {
    const d = pz.drag; if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    d.x = e.clientX; d.y = e.clientY;
    pzPan(dx, dy);
  });
  const end = (e) => {
    const d = pz.drag; if (!d || (e && d.id !== e.pointerId)) return;
    if (d.moved) pz.suppress = true;
    pz.drag = null;
    const g2 = $("cmGrid"); if (g2) g2.querySelectorAll(".mpane-view.dragging").forEach((v) => v.classList.remove("dragging"));
  };
  g.addEventListener("pointerup", end);
  g.addEventListener("pointercancel", end);
  g.addEventListener("click", (e) => {
    if (!pz.suppress) return;
    pz.suppress = false;
    e.preventDefault(); e.stopPropagation();
  }, true);
}
function handleModelsKey(e) {
  const c = cmpState(), grid = $("cmGrid");
  if (pzKeys(e)) return true;
  if (e.key === "x" || e.key === "X") { e.preventDefault(); stopBlink(); setCmpTab("ab"); return true; }
  if (e.key === " ") {
    e.preventDefault();
    if (!e.repeat) startBlink();
    return true;
  }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    stepCmpStyle(e.key === "ArrowRight" ? 1 : -1);
    return true;
  }
  const en = cmpEnabled();
  if (/^[1-4]$/.test(e.key)) {
    const m = en[parseInt(e.key, 10) - 1];
    if (m) { stopBlink(); c.focus = m.key; cmpApplySolo(); }
    return true;
  }
  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    if (!c.focus) return false;
    e.preventDefault();
    const i = en.findIndex((m) => m.key === c.focus);
    if (i < 0) return true;
    const step = e.key === "ArrowDown" ? 1 : -1;
    for (let n = 1; n <= en.length; n++) {
      const cand = en[(((i + step * n) % en.length) + en.length) % en.length];
      if (grid.querySelector(`.mpane[data-mkey="${cand.key}"]:not(.mpane-empty)`)) { c.focus = cand.key; break; }
    }
    cmpApplySolo();
    return true;
  }
  if (e.key === "Escape" && c.focus) { e.preventDefault(); stopBlink(); c.focus = null; cmpApplySolo(); return true; }
  return false;
}

function openCompareModels(id) {
  const s = styleById(id);
  if (!s) return;
  const key = cmpKeyFor(s);
  closeLightbox();
  /* the all-models view needs the base style set — fall back to a character that has one */
  if (!cmpList(state.character).length) {
    const alt = (DATA.characters || []).find((c) => cmpList(c).length);
    if (alt) { state.character = alt; populateSelects(); renderGrid(); }
  }
  openCompare(compareA, compareB, "slider");
  const c = cmpState();
  if (key && buildCmpMap()[key]) c.key = key;
  c.focus = null;
  setCmpTab("models");
}

function bindModelsCompare() {
  $("lbModels").onclick = () => openCompareModels(lbStyle);
  $("cmTabAB").onclick = () => setCmpTab("ab");
  $("cmTabModels").onclick = () => setCmpTab("models");
  $("cmStyleSel").onchange = (e) => {
    const c = cmpState();
    c.key = e.target.value;
    stopBlink();
    c.focus = null;
    e.target.blur();
    renderModelsCompare();
  };
  const setSelEl = $("cmSetSel");
  if (setSelEl) setSelEl.onchange = (e) => {
    const c = cmpState();
    c.set = e.target.value; c.key = null; c.focus = null;
    stopBlink();
    e.target.blur();
    renderModelsCompare();
  };
  $("cmGridMode").onclick = () => cmpSetMode("grid");
  $("cmPairMode").onclick = () => cmpSetMode("slider");
  $("cmBlinkMode").onclick = () => { if (blinkTimer) stopBlink(); else startBlink(); };
  $("cmCatSel").onchange = (e) => {
    const c = cmpState();
    c.cat = e.target.value; c.key = null; c.focus = null;
    stopBlink();
    e.target.blur();
    renderModelsCompare();
  };
  const retime = () => { if (blinkTimer) { stopBlink(); startBlink(); } else { cmpApplySolo(); } cmpSave(); };
  $("cmBlinkInt").onchange = retime;
  $("cmFadeInt").onchange = retime;
  $("cmDlImg").onclick = () => cmpDownloadImage();
  document.addEventListener("keyup", (e) => { if (e.key === " " && blinkTimer) stopBlink(); });
  window.addEventListener("blur", () => { if (blinkTimer) stopBlink(); });
}

/* ---------- fullscreen ---------- */
function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
function exitFullscreen() {
  const ex = document.exitFullscreen || document.webkitExitFullscreen;
  if (ex) { try { ex.call(document); } catch (e) {} }
}
/* Image fullscreen has two fit modes while it is on:
     "height" = fit image height to screen height (the original behaviour)
     "width"  = fit image width to screen width (scrolls vertically)
   F cycles off -> height -> width -> off in the lightbox. The A/B compare
   panel is a plain off/on toggle (no fit-width mode). */
let fsFit = "height";
function fsHost() {
  const cur = fsElement();
  if (cur) return cur;
  if ($("compareModal").hidden === false) return document.querySelector("#compareModal .cm-panel");
  if ($("lightbox").hidden === false) return document.querySelector("#lightbox .lb-panel");
  return null;
}
function applyFsFit() {
  const p = document.querySelector("#lightbox .lb-panel");
  if (p) p.classList.toggle("fs-fit-width", fsFit === "width");
}
function requestFs(el) {
  const req = el && (el.requestFullscreen || el.webkitRequestFullscreen);
  if (!req) { toast("fullscreen not supported"); return; }
  try {
    const p = req.call(el);
    if (p && p.catch) p.catch(() => toast("fullscreen blocked"));
  } catch (e) { toast("fullscreen blocked"); }
}
function toggleFullscreen() {
  const host = fsHost();
  if (!host) return;
  const inCompare = host.classList.contains("cm-panel");
  if (fsElement()) {
    if (!inCompare && fsFit === "height") { fsFit = "width"; applyFsFit(); syncFs(); return; }
    exitFullscreen(); return;
  }
  if (!inCompare) fsFit = "height";
  applyFsFit();
  requestFs(host);
  syncFs();
}
function onFsChange() {
  if (!fsElement()) { fsFit = "height"; applyFsFit(); }
  if (typeof pzReset === "function") pzReset();
  syncFs();
}
function syncFs() {
  const el = fsElement();
  document.querySelectorAll(".fs-on").forEach((x) => { if (x !== el) x.classList.remove("fs-on"); });
  if (el) el.classList.add("fs-on");
  const on = !!el;
  const inCompare = on && !!(fsElement() && fsElement().classList.contains("cm-panel"));
  const b = $("lbFs"), cb = $("cmFs");
  if (b) {
    b.classList.toggle("active", on && !inCompare);
    b.textContent = !on ? "\u26f6" : (fsFit === "width" ? "\u2194" : "\u2922");
    b.title = !on ? "Fullscreen image (F)"
      : (fsFit === "width" ? "Fullscreen \u2022 fit width \u2014 F = off, Esc = exit"
                           : "Fullscreen \u2022 fit height \u2014 F = fit width, Esc = exit");
    b.setAttribute("aria-pressed", on ? "true" : "false");
  }
  if (cb) {
    cb.classList.toggle("active", on && inCompare);
    cb.textContent = on ? "\u2922" : "\u26f6";
    cb.title = on ? "Exit fullscreen (F)" : "Fullscreen (F)";
  }
  if (typeof pzHint === "function") pzHint();
}

/* ---------- misc ---------- */
function onGlobalKey(e) {
  const tag = (e.target && e.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  const fsOn = !!fsElement();
  if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (fsOn || $("lightbox").hidden === false || $("compareModal").hidden === false) { e.preventDefault(); toggleFullscreen(); }
    return;
  }
  if ($("compareModal").hidden === false) {
    const cmTab = cmpState().tab;
    if (cmTab === "models" && handleModelsKey(e)) return;
    if (cmTab === "ab" && (e.key === "x" || e.key === "X")) { e.preventDefault(); setCmpTab("models"); return; }
  }
  if (fsOn && (e.key === "Escape" || e.key === " ")) { e.preventDefault(); exitFullscreen(); return; }
  if ($("lightbox").hidden === false) {
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowLeft") stepLightbox(-1);
    else if (e.key === "ArrowRight") stepLightbox(1);
  } else if ($("compareModal").hidden === false) {
    if (e.key === "Escape") closeCompare();
  }
}
let toastTimer = null;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 1800);
}

bindPz();
init();

/* debug handle: lets a headless check poke the live state without touching internals */
window.__atlas = {
  get DATA() { return DATA; },
  get state() { return state; },
  set state(v) { state = v; },
  renderGrid, render, filterStyles, openLightbox, openCompare, setCompare,
  cmpState, cmpEnabled, openCompareModels, setCmpTab, renderModelsCompare, stepCmpStyle,
  startBlink, stopBlink, cmpApplySolo, buildCmpMap, cmpRow,
  pz, pzZoom, pzPan, pzReset, pzActive,
};
