import {
  CATEGORIES,
  SLOT_RE,
  analyzePrompt,
  buildLaunchTarget,
  filterRecipes,
  getMissingSlots,
  renderPrompt,
  vocabUrl,
} from "./kitchen.mjs";

const FAV_STORAGE_KEY = "prompt-kitchen:favorites:v1";

const state = {
  recipes: [],
  category: "all",
  query: "",
  favoritesOnly: false,
  favoriteIds: loadFavorites(),
  activeRecipe: null,
  slotValues: {},
};

const el = {
  tabRecipes: document.getElementById("tab-recipes"),
  tabFixer: document.getElementById("tab-fixer"),
  panelRecipes: document.getElementById("panel-recipes"),
  panelFixer: document.getElementById("panel-fixer"),
  totalCount: document.getElementById("total-count"),
  searchInput: document.getElementById("search-input"),
  favFilterBtn: document.getElementById("fav-filter-btn"),
  favCount: document.getElementById("fav-count"),
  catBar: document.getElementById("cat-bar"),
  resultsStatus: document.getElementById("results-status"),
  resetFiltersBtn: document.getElementById("reset-filters-btn"),
  recipeGrid: document.getElementById("recipe-grid"),
  emptyState: document.getElementById("empty-state"),
  emptyMessage: document.getElementById("empty-message"),
  emptyResetBtn: document.getElementById("empty-reset-btn"),
  workbench: document.getElementById("workbench"),
  wbCategory: document.getElementById("wb-category"),
  wbTitle: document.getElementById("wb-title"),
  wbSummary: document.getElementById("wb-summary"),
  wbFav: document.getElementById("wb-fav"),
  wbShare: document.getElementById("wb-share"),
  wbClose: document.getElementById("wb-close"),
  wbFillSample: document.getElementById("wb-fill-sample"),
  wbClearSlots: document.getElementById("wb-clear-slots"),
  wbSlotForm: document.getElementById("wb-slot-form"),
  wbSlotStatus: document.getElementById("wb-slot-status"),
  wbPreview: document.getElementById("wb-preview"),
  wbCopy: document.getElementById("wb-copy"),
  wbChatgpt: document.getElementById("wb-chatgpt"),
  wbClaude: document.getElementById("wb-claude"),
  wbGemini: document.getElementById("wb-gemini"),
  wbTechnique: document.getElementById("wb-technique"),
  wbWhy: document.getElementById("wb-why"),
  wbVocab: document.getElementById("wb-vocab"),
  wbSource: document.getElementById("wb-source"),
  fixerInput: document.getElementById("fixer-input"),
  fixerStats: document.getElementById("fixer-stats"),
  fixerScore: document.getElementById("fixer-score"),
  fixerBarFill: document.getElementById("fixer-bar-fill"),
  fixerVerdict: document.getElementById("fixer-verdict"),
  fixerChecklist: document.getElementById("fixer-checklist"),
  fixerSampleWeak: document.getElementById("fixer-sample-weak"),
  fixerSampleStrong: document.getElementById("fixer-sample-strong"),
  fixerClear: document.getElementById("fixer-clear"),
  fixerCopy: document.getElementById("fixer-copy"),
  fixerChatgpt: document.getElementById("fixer-chatgpt"),
  fixerClaude: document.getElementById("fixer-claude"),
  fixerGemini: document.getElementById("fixer-gemini"),
  toast: document.getElementById("toast"),
};

const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

let toastTimer = null;
function showToast(message) {
  const host = el.workbench.open ? el.workbench : document.body;
  if (el.toast.parentElement !== host) {
    host.appendChild(el.toast);
  }
  el.toast.textContent = message;
  el.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2600);
}

function readStoredFavorites() {
  try {
    const raw = localStorage.getItem(FAV_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return null;
  }
}

function loadFavorites() {
  return readStoredFavorites() || new Set();
}

function saveFavorites(ids) {
  try {
    localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

function toggleFavorite(id) {
  const latest = readStoredFavorites();
  const next = latest ? new Set(latest) : new Set(state.favoriteIds);
  const wasFav = state.favoriteIds.has(id);
  if (wasFav) {
    next.delete(id);
    showToast("Removed from favorites");
  } else {
    next.add(id);
    showToast("Saved to browser favorites");
  }
  state.favoriteIds = next;
  saveFavorites(next);
  updateFavCount();
  renderGrid();
  if (state.activeRecipe?.id === id) {
    syncWorkbenchFavButton();
  }
}

function updateFavCount() {
  el.favCount.textContent = String(state.favoriteIds.size);
}

async function copyText(text) {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

async function launchInProvider(provider, promptText) {
  const text = (promptText || "").trim();
  if (!text) {
    showToast("Nothing to send yet — add a prompt first.");
    return;
  }
  const target = buildLaunchTarget(provider, text);
  if (!target.prefills) {
    const ok = await copyText(text);
    if (ok) {
      showToast(target.reason || "Copied to clipboard.");
    } else {
      showToast("Couldn't copy automatically — copy the prompt manually before pasting.");
    }
  }
  window.open(target.url, "_blank", "noopener,noreferrer");
}

function setMode(mode) {
  const isRecipes = mode === "recipes";
  el.tabRecipes.setAttribute("aria-selected", String(isRecipes));
  el.tabFixer.setAttribute("aria-selected", String(!isRecipes));
  el.panelRecipes.hidden = !isRecipes;
  el.panelFixer.hidden = isRecipes;
  if (!isRecipes) {
    renderFixer();
    el.fixerInput.focus();
  }
}

function renderCategories() {
  const counts = {};
  for (const r of state.recipes) {
    counts[r.category] = (counts[r.category] || 0) + 1;
  }

  el.catBar.replaceChildren();

  const makePill = (id, label, icon, count) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cat-pill";
    btn.setAttribute("aria-pressed", String(state.category === id));
    btn.dataset.category = id;
    btn.textContent = icon ? `${icon} ${label} ` : `${label} `;
    const span = document.createElement("span");
    span.className = "n";
    span.textContent = String(count);
    btn.appendChild(span);
    btn.addEventListener("click", () => {
      state.category = id;
      renderCategories();
      renderGrid();
    });
    return btn;
  };

  el.catBar.appendChild(makePill("all", "All", "", state.recipes.length));
  for (const cat of CATEGORIES) {
    el.catBar.appendChild(makePill(cat.id, cat.label, cat.icon, counts[cat.id] || 0));
  }
}

function renderGrid() {
  const matches = filterRecipes(state.recipes, {
    category: state.category,
    query: state.query,
    favoritesOnly: state.favoritesOnly,
    favoriteIds: state.favoriteIds,
  });

  const hasFilters = state.category !== "all" || state.query.trim() !== "" || state.favoritesOnly;
  el.resetFiltersBtn.hidden = !hasFilters;

  const catLabel = state.category === "all" ? "all categories" : CATEGORY_MAP[state.category]?.label || state.category;
  const favLabel = state.favoritesOnly ? " · favorites only" : "";
  const queryLabel = state.query.trim() ? ` matching "${state.query.trim()}"` : "";
  el.resultsStatus.textContent = `Showing ${matches.length} of ${state.recipes.length} recipes in ${catLabel}${favLabel}${queryLabel}`;

  el.recipeGrid.replaceChildren();

  if (!matches.length) {
    el.emptyState.hidden = false;
    el.emptyMessage.textContent = state.favoritesOnly && state.favoriteIds.size === 0
      ? "You haven't starred any recipes yet. Click ☆ on any recipe card to save it in your browser."
      : "Try a broader search term or switch back to all categories.";
    return;
  }

  el.emptyState.hidden = true;
  const frag = document.createDocumentFragment();

  for (const recipe of matches) {
    const cat = CATEGORY_MAP[recipe.category];
    const isFav = state.favoriteIds.has(recipe.id);

    const li = document.createElement("li");
    li.className = "recipe-card";
    li.dataset.id = recipe.id;

    const top = document.createElement("div");
    top.className = "card-top";

    const badge = document.createElement("span");
    badge.className = "cat-badge";
    badge.textContent = `${cat?.icon || ""} ${cat?.label || recipe.category}`.trim();

    const favBtn = document.createElement("button");
    favBtn.type = "button";
    favBtn.className = "fav-btn";
    favBtn.setAttribute("aria-pressed", String(isFav));
    favBtn.setAttribute("aria-label", isFav ? `Remove ${recipe.title} from favorites` : `Save ${recipe.title} to favorites`);
    favBtn.textContent = isFav ? "★" : "☆";
    favBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleFavorite(recipe.id);
    });

    top.append(badge, favBtn);

    const h3 = document.createElement("h3");
    h3.className = "recipe-title";
    const titleBtn = document.createElement("button");
    titleBtn.type = "button";
    titleBtn.textContent = recipe.title;
    titleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openRecipe(recipe);
    });
    h3.appendChild(titleBtn);

    const summary = document.createElement("p");
    summary.className = "recipe-summary";
    summary.textContent = recipe.summary;

    const chips = document.createElement("div");
    chips.className = "slot-chips";
    for (const slot of recipe.slots) {
      const chip = document.createElement("span");
      chip.className = "slot-chip";
      chip.textContent = `{${slot.key}}`;
      chips.appendChild(chip);
    }

    const foot = document.createElement("div");
    foot.className = "card-foot";
    const tech = document.createElement("span");
    tech.className = "technique-tag";
    tech.textContent = recipe.technique;
    const src = document.createElement("span");
    src.className = "source-label";
    src.textContent = recipe.source?.name || "";
    foot.append(tech, src);

    li.append(top, h3, summary, chips, foot);
    li.addEventListener("click", () => openRecipe(recipe));
    frag.appendChild(li);
  }

  el.recipeGrid.appendChild(frag);
}

function syncWorkbenchFavButton() {
  if (!state.activeRecipe) return;
  const isFav = state.favoriteIds.has(state.activeRecipe.id);
  el.wbFav.setAttribute("aria-pressed", String(isFav));
  el.wbFav.classList.toggle("active-toggle", isFav);
  el.wbFav.textContent = isFav ? "★ Saved" : "☆ Save";
}

function renderWorkbenchPreview() {
  const recipe = state.activeRecipe;
  if (!recipe) return;

  const missing = getMissingSlots(recipe, state.slotValues);
  const total = recipe.slots.length;
  const filled = total - missing.length;
  el.wbSlotStatus.textContent = missing.length === 0 ? `All ${total} slots filled` : `${filled} / ${total} filled`;

  // Render highlighted prompt safely using DOM nodes (no innerHTML XSS)
  el.wbPreview.replaceChildren();
  const tpl = recipe.template;
  let lastIndex = 0;
  for (const match of tpl.matchAll(SLOT_RE)) {
    const start = match.index;
    if (start > lastIndex) {
      el.wbPreview.appendChild(document.createTextNode(tpl.slice(lastIndex, start)));
    }
    const key = match[1];
    const val = state.slotValues[key];
    const span = document.createElement("span");
    if (typeof val === "string" && val.trim()) {
      span.className = "tok-filled";
      span.textContent = val.trim();
    } else {
      span.className = "tok-unfilled";
      span.textContent = match[0];
    }
    el.wbPreview.appendChild(span);
    lastIndex = start + match[0].length;
  }
  if (lastIndex < tpl.length) {
    el.wbPreview.appendChild(document.createTextNode(tpl.slice(lastIndex)));
  }
}

function openRecipe(recipe, { updateHash = true } = {}) {
  state.activeRecipe = recipe;
  state.slotValues = {};

  const cat = CATEGORY_MAP[recipe.category];
  el.wbCategory.textContent = `${cat?.icon || ""} ${cat?.label || recipe.category}`.trim();
  el.wbTitle.textContent = recipe.title;
  el.wbSummary.textContent = recipe.summary;
  syncWorkbenchFavButton();

  el.wbSlotForm.replaceChildren();
  for (const slot of recipe.slots) {
    const field = document.createElement("div");
    field.className = "slot-field";

    const inputId = `slot-input-${slot.key}`;
    const label = document.createElement("label");
    label.htmlFor = inputId;
    const labelText = document.createElement("span");
    labelText.textContent = slot.label;
    const code = document.createElement("code");
    code.textContent = `{${slot.key}}`;
    label.append(labelText, code);

    const control = slot.multiline ? document.createElement("textarea") : document.createElement("input");
    control.id = inputId;
    control.name = slot.key;
    control.placeholder = slot.placeholder || "";
    if (slot.multiline) {
      control.rows = 3;
    } else {
      control.type = "text";
    }
    control.addEventListener("input", () => {
      state.slotValues[slot.key] = control.value;
      renderWorkbenchPreview();
    });

    field.append(label, control);
    el.wbSlotForm.appendChild(field);
  }

  el.wbTechnique.textContent = recipe.technique;
  el.wbWhy.textContent = recipe.why;

  el.wbVocab.replaceChildren();
  if (Array.isArray(recipe.vocab) && recipe.vocab.length) {
    const prefix = document.createElement("span");
    prefix.textContent = "Glossary:";
    prefix.style.color = "var(--muted)";
    el.wbVocab.appendChild(prefix);
    for (const v of recipe.vocab) {
      const a = document.createElement("a");
      a.className = "vocab-pill";
      a.href = vocabUrl(v.slug);
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = `${v.label} ↗`;
      el.wbVocab.appendChild(a);
    }
  }

  el.wbSource.textContent = recipe.source?.name || "Prompting guide";
  el.wbSource.href = recipe.source?.url || "#";

  renderWorkbenchPreview();

  if (updateHash && location.hash !== `#${recipe.id}`) {
    history.replaceState(null, "", `#${recipe.id}`);
  }

  if (!el.workbench.open) {
    el.workbench.showModal();
  }
  const firstInput = el.wbSlotForm.querySelector("input, textarea");
  if (firstInput) firstInput.focus();
}

function closeWorkbench() {
  if (el.toast.parentElement !== document.body) {
    document.body.appendChild(el.toast);
  }
  if (el.workbench.open) el.workbench.close();
  state.activeRecipe = null;
  if (location.hash) {
    history.replaceState(null, "", location.pathname + location.search);
  }
}

function getFinishedPrompt() {
  if (!state.activeRecipe) return "";
  return renderPrompt(state.activeRecipe.template, state.slotValues);
}

// Prompt Fixer
const WEAK_SAMPLE = "Write an email about the project delay.";
const STRONG_SAMPLE =
  "Goal: Write a calm, direct update email to my engineering and product team explaining that the billing migration is moving from Friday to next Wednesday.\n" +
  "Context: Audience is 12 teammates; root cause was an edge case in webhook retries. Keep tone accountable, no excuses.\n" +
  "Format: Subject line + 3 short bullets (What changed, Why, What's needed from the team), under 120 words.\n" +
  'Example style: "Shipping Wednesday instead of Friday so we don\'t risk duplicate invoices."';

function renderFixer() {
  const analysis = analyzePrompt(el.fixerInput.value);
  el.fixerStats.textContent = `${analysis.wordCount} ${analysis.wordCount === 1 ? "word" : "words"} · ${analysis.charCount} chars`;
  el.fixerScore.textContent = `${analysis.score} / ${analysis.total}`;
  const isFull = analysis.score === analysis.total;
  el.fixerScore.classList.toggle("full", isFull);
  el.fixerBarFill.style.width = `${(analysis.score / analysis.total) * 100}%`;
  el.fixerBarFill.classList.toggle("full", isFull);
  el.fixerVerdict.textContent = analysis.verdict;

  el.fixerChecklist.replaceChildren();
  for (const check of analysis.checks) {
    const li = document.createElement("li");
    li.className = `check-item${check.present ? " present" : ""}`;

    const row = document.createElement("div");
    row.className = "check-row";

    const title = document.createElement("span");
    title.className = "check-title";
    title.textContent = `${check.present ? "✓" : "○"} ${check.label}`;

    const pill = document.createElement("span");
    pill.className = `status-pill ${check.present ? "ok" : "miss"}`;
    pill.textContent = check.present ? "Present" : "Missing";

    row.append(title, pill);

    const tip = document.createElement("p");
    tip.className = "check-tip";
    tip.textContent = check.tip;

    li.append(row, tip);

    if (!check.present) {
      const actions = document.createElement("div");
      actions.className = "check-actions";
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "btn small";
      addBtn.textContent = `+ Add ${check.label.toLowerCase()} starter`;
      addBtn.addEventListener("click", () => {
        const cur = el.fixerInput.value.trim();
        el.fixerInput.value = cur ? `${cur}\n${check.starter}` : check.starter;
        renderFixer();
        el.fixerInput.focus();
      });
      actions.appendChild(addBtn);
      li.appendChild(actions);
    }

    el.fixerChecklist.appendChild(li);
  }
}

function resetFilters() {
  state.category = "all";
  state.query = "";
  state.favoritesOnly = false;
  el.searchInput.value = "";
  el.favFilterBtn.setAttribute("aria-pressed", "false");
  el.favFilterBtn.classList.remove("active-toggle");
  renderCategories();
  renderGrid();
}

function bindEvents() {
  el.tabRecipes.addEventListener("click", () => setMode("recipes"));
  el.tabFixer.addEventListener("click", () => setMode("fixer"));

  el.searchInput.addEventListener("input", () => {
    state.query = el.searchInput.value;
    renderGrid();
  });

  el.favFilterBtn.addEventListener("click", () => {
    state.favoritesOnly = !state.favoritesOnly;
    el.favFilterBtn.setAttribute("aria-pressed", String(state.favoritesOnly));
    el.favFilterBtn.classList.toggle("active-toggle", state.favoritesOnly);
    renderGrid();
  });

  el.resetFiltersBtn.addEventListener("click", resetFilters);
  el.emptyResetBtn.addEventListener("click", resetFilters);

  el.wbClose.addEventListener("click", closeWorkbench);
  el.wbSlotForm.addEventListener("submit", (e) => e.preventDefault());
  el.workbench.addEventListener("cancel", (e) => {
    e.preventDefault();
    closeWorkbench();
  });
  el.workbench.addEventListener("click", (e) => {
    if (e.target === el.workbench) closeWorkbench();
  });

  el.wbFav.addEventListener("click", () => {
    if (state.activeRecipe) toggleFavorite(state.activeRecipe.id);
  });

  el.wbShare.addEventListener("click", async () => {
    if (!state.activeRecipe) return;
    const url = `${location.origin}${location.pathname}#${state.activeRecipe.id}`;
    const ok = await copyText(url);
    showToast(ok ? "Direct recipe link copied" : "Couldn't copy link automatically — copy it from the address bar.");
  });

  el.wbFillSample.addEventListener("click", () => {
    if (!state.activeRecipe) return;
    for (const slot of state.activeRecipe.slots) {
      state.slotValues[slot.key] = slot.placeholder || "";
      const input = el.wbSlotForm.querySelector(`[name="${slot.key}"]`);
      if (input) input.value = slot.placeholder || "";
    }
    renderWorkbenchPreview();
    showToast("Sample ingredients filled in");
  });

  el.wbClearSlots.addEventListener("click", () => {
    state.slotValues = {};
    for (const input of el.wbSlotForm.querySelectorAll("input, textarea")) {
      input.value = "";
    }
    renderWorkbenchPreview();
  });

  el.wbCopy.addEventListener("click", async () => {
    const promptText = getFinishedPrompt();
    const ok = await copyText(promptText);
    const missing = state.activeRecipe ? getMissingSlots(state.activeRecipe, state.slotValues).length : 0;
    if (!ok) {
      showToast("Couldn't copy automatically — select the preview text.");
    } else if (missing > 0) {
      showToast(`Copied! (${missing} placeholder ${missing === 1 ? "slot" : "slots"} left unfilled)`);
    } else {
      showToast("Finished prompt copied to clipboard!");
    }
  });

  el.wbChatgpt.addEventListener("click", () => launchInProvider("chatgpt", getFinishedPrompt()));
  el.wbClaude.addEventListener("click", () => launchInProvider("claude", getFinishedPrompt()));
  el.wbGemini.addEventListener("click", () => launchInProvider("gemini", getFinishedPrompt()));

  el.fixerInput.addEventListener("input", renderFixer);
  el.fixerSampleWeak.addEventListener("click", () => {
    el.fixerInput.value = WEAK_SAMPLE;
    renderFixer();
  });
  el.fixerSampleStrong.addEventListener("click", () => {
    el.fixerInput.value = STRONG_SAMPLE;
    renderFixer();
  });
  el.fixerClear.addEventListener("click", () => {
    el.fixerInput.value = "";
    renderFixer();
  });
  el.fixerCopy.addEventListener("click", async () => {
    const text = el.fixerInput.value.trim();
    if (!text) return showToast("Paste a prompt first.");
    const ok = await copyText(text);
    showToast(ok ? "Prompt copied to clipboard!" : "Couldn't copy automatically — select the prompt text to copy.");
  });
  el.fixerChatgpt.addEventListener("click", () => launchInProvider("chatgpt", el.fixerInput.value));
  el.fixerClaude.addEventListener("click", () => launchInProvider("claude", el.fixerInput.value));
  el.fixerGemini.addEventListener("click", () => launchInProvider("gemini", el.fixerInput.value));

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !el.workbench.open && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
      e.preventDefault();
      setMode("recipes");
      el.searchInput.focus();
    }
  });

  window.addEventListener("hashchange", openFromHash);
  window.addEventListener("storage", (e) => {
    if (e.key !== FAV_STORAGE_KEY) return;
    const latest = readStoredFavorites();
    if (!latest) return;
    state.favoriteIds = latest;
    updateFavCount();
    renderGrid();
    syncWorkbenchFavButton();
  });
}

function openFromHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return;
  if (id === "fixer") {
    setMode("fixer");
    return;
  }
  const match = state.recipes.find((r) => r.id === id);
  if (match) openRecipe(match, { updateHash: false });
}

async function init() {
  bindEvents();
  updateFavCount();
  renderFixer();

  try {
    const res = await fetch("recipes.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.recipes = await res.json();
    el.totalCount.textContent = String(state.recipes.length);
    renderCategories();
    renderGrid();
    openFromHash();
  } catch (err) {
    el.resultsStatus.textContent = "Could not load recipes.json.";
    el.emptyState.hidden = false;
    el.emptyMessage.textContent = `Error loading recipes: ${err.message}`;
  }
}

init();
