export const VOCAB_BASE = "/p/ai-tech-vocabulary/";

export const CATEGORIES = [
  { id: "writing", label: "Writing", description: "Drafting, editing, tone shifts, and crisp prose." },
  { id: "coding", label: "Coding", description: "Debugging, code review, architecture, and tests." },
  { id: "research", label: "Research", description: "Synthesis, source critique, and structured comparisons." },
  { id: "studying", label: "Studying", description: "Active recall, analogies, flashcards, and drills." },
  { id: "career", label: "Career", description: "Resumes, interviews, negotiation, and feedback." },
  { id: "planning", label: "Planning", description: "Roadmaps, trips, meetings, and decision matrices." },
  { id: "images", label: "Images", description: "Art direction, lighting, composition, and style." },
];

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

export const SLOT_RE = /\{([a-z0-9_]+)\}/g;

export function vocabUrl(slug) {
  return `${VOCAB_BASE}#${encodeURIComponent(slug)}`;
}

export function extractSlots(template) {
  const found = [];
  const seen = new Set();
  for (const match of template.matchAll(SLOT_RE)) {
    const key = match[1];
    if (!seen.has(key)) {
      seen.add(key);
      found.push(key);
    }
  }
  return found;
}

export function renderPrompt(template, values = {}) {
  return template.replace(SLOT_RE, (full, key) => {
    const val = values[key];
    return typeof val === "string" && val.trim() ? val.trim() : full;
  });
}

export function getMissingSlots(recipe, values = {}) {
  return recipe.slots
    .filter((slot) => {
      const val = values[slot.key];
      return !(typeof val === "string" && val.trim());
    })
    .map((slot) => slot.key);
}

const MAX_PREFILL_URL_CHARS = 3800;

export function buildLaunchTarget(provider, promptText) {
  const text = (promptText || "").trim();
  const encoded = encodeURIComponent(text);

  if (provider === "chatgpt") {
    const url = `https://chatgpt.com/?q=${encoded}`;
    if (url.length > MAX_PREFILL_URL_CHARS) {
      return {
        provider,
        url: "https://chatgpt.com/",
        prefills: false,
        reason: "Prompt is too long for a URL — copied to clipboard so you can paste it.",
      };
    }
    return { provider, url, prefills: true, reason: null };
  }

  if (provider === "claude") {
    const url = `https://claude.ai/new?q=${encoded}`;
    if (url.length > MAX_PREFILL_URL_CHARS) {
      return {
        provider,
        url: "https://claude.ai/new",
        prefills: false,
        reason: "Prompt is too long for a URL — copied to clipboard so you can paste it.",
      };
    }
    return { provider, url, prefills: true, reason: null };
  }

  if (provider === "gemini") {
    return {
      provider,
      url: "https://gemini.google.com/app",
      prefills: false,
      reason: "Copied! Gemini doesn't support URL prefill — paste straight into the chat box.",
    };
  }

  throw new Error(`Unknown provider: ${provider}`);
}

export function filterRecipes(recipes, { category = "all", query = "", favoritesOnly = false, favoriteIds = new Set(), technique = "all" } = {}) {
  const q = query.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

  return recipes.filter((r) => {
    if (category !== "all" && r.category !== category) return false;
    if (favoritesOnly && !favoriteIds.has(r.id)) return false;
    if (technique !== "all" && r.technique !== technique) return false;
    if (!tokens.length) return true;

    const haystack = [
      r.title,
      r.summary,
      r.category,
      r.technique,
      r.why,
      r.source?.name || "",
      ...(r.slots || []).map((s) => `${s.key} ${s.label}`),
      ...(r.vocab || []).map((v) => v.label),
    ]
      .join(" ")
      .toLowerCase();

    return tokens.every((tok) => haystack.includes(tok));
  });
}

// Client-side Prompt Fixer checklist (no AI call): checks Goal, Context, Format, Examples.
const FIXER_RULES = [
  {
    id: "goal",
    label: "Goal",
    question: "Clear task & desired outcome",
    patterns: [
      /\b(write|draft|create|build|generate|summarize|summarise|explain|compare|analyze|analyse|review|debug|refactor|design|plan|list|outline|rewrite|edit|translate|critique|evaluate|extract|classify|brainstorm|turn|convert|help me)\b/i,
      /\b(goal|objective|task|deliverable|purpose|i need|i want|your job is|please)\b/i,
    ],
    minWords: 6,
    presentTip: "Clear action or objective detected.",
    missingTip: "Start with one concrete action verb and what a good result looks like.",
    starter: "Goal: Rewrite the text below so a busy reader grasps the decision in 30 seconds.",
  },
  {
    id: "context",
    label: "Context",
    question: "Audience, role, constraints, or background",
    patterns: [
      /\b(act as|you are|role|persona|audience|reader|for a|for an|for my|context|background|given|based on|using the following|constraint|avoid|do not|don't|must|tone|voice|beginner|expert|executive|senior|customer|team|budget|deadline)\b/i,
      /```|<[a-z_]+>/i,
    ],
    presentTip: "Includes audience, role, background, or constraints.",
    missingTip: "Tell the model who it's for, what background matters, or what to avoid.",
    starter: "Context: Audience is non-technical stakeholders; keep tone direct and avoid jargon.",
  },
  {
    id: "format",
    label: "Format",
    question: "Output shape, length, or structure",
    patterns: [
      /\b(format|bullet|bullets|table|markdown|json|csv|yaml|numbered|checklist|outline|paragraph|paragraphs|sections|headings|steps|step-by-step|under \d+|max \d+|at most \d+|\d+ words|\d+ sentences|\d+ bullets|one-page|short|concise|brief|template|schema|columns)\b/i,
    ],
    presentTip: "Specifies output shape, structure, or length.",
    missingTip: "Name the exact shape you want (e.g., 5 bullets, Markdown table, JSON, or word cap).",
    starter: "Format: Return a 3-column Markdown table (Option, Pros, Risks) followed by a 2-sentence recommendation.",
  },
  {
    id: "examples",
    label: "Examples",
    question: "Sample input/output, style reference, or counter-example",
    patterns: [
      /\b(for example|such as|like this|sample|here is an example|in the style of|similar to|good example|bad example|few-shot)\b/i,
      /\b(?:example|examples):/i,
      /\binput:[\s\S]+\boutput:/i,
      /\be\.g\.(?=\s|$)/i,
      /["“”][^"“”]{12,}["“”]/,
    ],
    presentTip: "Provides an example, style reference, or sample snippet.",
    missingTip: "Add 1–2 short examples (or a 'good vs. bad' sample) to lock in tone and structure.",
    starter: 'Example: Input "We need to synergize our Q3 roadmap" -> Output "Let\'s pick three Q3 priorities by Friday."',
  },
];

export function analyzePrompt(rawText) {
  const text = (rawText || "").trim();
  const words = text ? text.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;

  const checks = FIXER_RULES.map((rule) => {
    if (!text) {
      return {
        id: rule.id,
        label: rule.label,
        question: rule.question,
        present: false,
        tip: rule.missingTip,
        starter: rule.starter,
      };
    }
    const matchedPattern = rule.patterns.some((re) => re.test(text));
    const meetsLength = rule.minWords ? wordCount >= rule.minWords : true;
    const present = matchedPattern && meetsLength;
    return {
      id: rule.id,
      label: rule.label,
      question: rule.question,
      present,
      tip: present ? rule.presentTip : rule.missingTip,
      starter: rule.starter,
    };
  });

  const score = checks.filter((c) => c.present).length;
  let verdict = "Paste a prompt to inspect it.";
  if (text) {
    if (score === 4) verdict = "Kitchen-ready: all four ingredients are present.";
    else if (score === 3) verdict = "Solid prompt — add the last missing piece for more reliable output.";
    else if (score === 2) verdict = "Good start — adding structure and context will cut down back-and-forth.";
    else if (score === 1) verdict = "Under-specified — the model will have to guess most of what you want.";
    else verdict = "Too vague — start with a clear goal, then layer in context and format.";
  }

  return {
    empty: !text,
    wordCount,
    charCount: text.length,
    score,
    total: checks.length,
    verdict,
    checks,
  };
}
