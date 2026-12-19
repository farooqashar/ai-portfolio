(() => {
  "use strict";
  const names = { all: "A bit of everything", dad: "Dad jokes", tech: "Tech life", wordplay: "Wordplay", everyday: "Everyday life" };
  const categories = document.querySelector("#categories");
  const filters = [...categories.querySelectorAll("[data-category]")];
  const setup = document.querySelector("#setup");
  const punchline = document.querySelector("#punchline");
  const punchlineWrap = document.querySelector("#punchline-wrap");
  const reveal = document.querySelector("#reveal");
  const next = document.querySelector("#next");
  const copy = document.querySelector("#copy");
  const status = document.querySelector("#status");
  const dialog = document.querySelector("#copy-dialog");
  const copyText = document.querySelector("#copy-text");
  let category = "all";
  let deck = [];
  let current = null;
  let position = 0;
  let copyVersion = 0;

  function pool() {
    return JOKES.filter((joke) => category === "all" || joke.category === category);
  }

  function shuffle(items) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function deal() {
    const jokes = pool();
    if (deck.length === 0) {
      deck = shuffle(jokes);
      position = 0;
      // Avoid back-to-back repeats, including at category and round boundaries.
      if (deck.length > 1 && deck[deck.length - 1] === current) {
        [deck[0], deck[deck.length - 1]] = [deck[deck.length - 1], deck[0]];
      }
    }
    current = deck.pop();
    position++;
    copyVersion++;
    setup.textContent = current.setup;
    punchline.textContent = "";
    punchlineWrap.hidden = true;
    reveal.disabled = false;
    reveal.setAttribute("aria-expanded", "false");
    copy.disabled = true;
    status.textContent = "";
    document.querySelector("#joke-category").textContent = names[current.category];
    document.querySelector("#progress").textContent = `${String(position).padStart(2, "0")} / ${jokes.length}`;
    document.querySelector("#collection-note").textContent = `${jokes.length} jokes · Shuffled, not repeated until the next round`;
    document.querySelector("#card-note").textContent = "A good pause is half the joke.";
  }

  for (const filter of filters) {
    filter.addEventListener("click", () => {
      if (filter.dataset.category === category) return;
      category = filter.dataset.category;
      deck = [];
      for (const item of filters) {
        const active = item === filter;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
      }
      deal();
    });
  }

  reveal.addEventListener("click", () => {
    punchline.textContent = current.punchline;
    punchlineWrap.hidden = false;
    reveal.disabled = true;
    reveal.setAttribute("aria-expanded", "true");
    copy.disabled = false;
    document.querySelector("#card-note").textContent = "Groans count as laughs, too.";
  });

  next.addEventListener("click", deal);

  copy.addEventListener("click", async () => {
    const text = `${current.setup}\n\n${current.punchline}`;
    const version = ++copyVersion;
    try {
      await navigator.clipboard.writeText(text);
      if (version === copyVersion) status.textContent = "Copied. Go make someone groan.";
    } catch {
      if (version !== copyVersion) return;
      copyText.value = text;
      dialog.showModal();
      copyText.focus();
      copyText.select();
    }
  });

  categories.disabled = false;
  next.disabled = false;
  deal();
})();
