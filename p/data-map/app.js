export function filterSources({ sources, categories }, categoryId = "all", query = "") {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
  return sources.filter((source) => {
    if (categoryId !== "all" && categoryId !== source.category) return false;
    const text = [
      source.name, categoryNames.get(source.category), source.description, source.sourceOfTruth,
      source.note, ...source.links.flatMap(({ label, url }) => [label, url]),
    ].join(" ").toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

export async function loadCatalog(fetchCatalog = fetch) {
  const response = await fetchCatalog(new URL("./sources.json", import.meta.url));
  if (!response.ok) throw new Error("Could not load the source list.");
  return response.json();
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function icon(text) {
  const node = element("span", "", text);
  node.setAttribute("aria-hidden", "true");
  return node;
}

function card(source) {
  const item = element("li", "card");
  const heading = element("h4");
  heading.append(icon(source.icon), source.name);
  const badge = element("p", "source");
  badge.append(element("strong", "", "Source of truth: "), source.sourceOfTruth);
  item.append(heading, element("p", "description", source.description), badge);

  if (source.note) item.append(element("p", "note", source.note));
  if (!source.links.length) {
    item.append(element("p", "unlinked", "No public link listed"));
    return item;
  }

  const links = element("ul", "links");
  for (const { label, url } of source.links) {
    const link = element("a", "", label);
    link.href = url;
    if (url.startsWith("https:")) link.append(icon("↗"));
    const linkItem = element("li");
    linkItem.append(link);
    links.append(linkItem);
  }
  item.append(links);
  return item;
}

function group(category, sources) {
  const section = element("section", "group");
  const heading = element("h3");
  heading.append(icon(category.icon), category.name);
  heading.id = `category-${category.id}`;
  section.setAttribute("aria-labelledby", heading.id);
  const list = element("ul", "cards");
  list.append(...sources.map(card));
  section.append(heading, element("p", "group-description", category.description), list);
  return section;
}

async function start() {
  const count = document.querySelector("#result-count");
  try {
    const catalog = await loadCatalog();
    const search = document.querySelector("#search");
    const categories = document.querySelector("#categories");
    const sections = document.querySelector("#sections");
    const empty = document.querySelector("#empty");
    const reset = document.querySelector("#reset");
    const updated = document.querySelector("#updated");
    const time = updated.querySelector("time");
    const buttons = new Map();
    let activeCategory = "all";

    function render() {
      const matches = filterSources(catalog, activeCategory, search.value);
      const groups = [];
      for (const category of catalog.categories) {
        const sources = matches.filter((source) => source.category === category.id);
        if (sources.length) groups.push(group(category, sources));
      }
      sections.replaceChildren(...groups);
      count.textContent = `${matches.length} of ${catalog.sources.length} sources`;
      empty.hidden = matches.length > 0;
      for (const [id, button] of buttons) {
        button.setAttribute("aria-pressed", String(id === activeCategory));
      }
    }

    for (const { id, name } of [{ id: "all", name: "All sources" }, ...catalog.categories]) {
      const button = element("button", "", name);
      button.type = "button";
      button.addEventListener("click", () => {
        activeCategory = id;
        render();
      });
      buttons.set(id, button);
      categories.append(button);
    }

    search.addEventListener("input", render);
    reset.addEventListener("click", () => {
      activeCategory = "all";
      search.value = "";
      render();
      search.focus();
    });
    time.dateTime = catalog.lastUpdated;
    time.textContent = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" })
      .format(new Date(catalog.lastUpdated));
    updated.hidden = false;
    search.disabled = false;
    render();
  } catch {
    count.textContent = "Couldn’t load the source list. Try reloading the page.";
  }
}

if (typeof document !== "undefined") start();
