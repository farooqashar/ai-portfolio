export const slug = (t) => (t.short || t.term).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const clean = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Lower is better: exact name, start of a name, start of a later word, inside a word, then the explanation
function rank(t, q) {
  const names = [t.short, t.term, ...(t.also || [])].filter(Boolean).map(clean);
  if (names.includes(q)) return 0;
  if (names.some((n) => n.startsWith(q))) return 1;
  if (names.some((n) => n.includes(` ${q}`))) return 2;
  // Very short queries like "ai" would otherwise match inside words such as "explain"
  if (q.length < 3) return Infinity;
  if (names.some((n) => n.includes(q))) return 3;
  return clean(`${t.means} ${t.example}`).includes(q) ? 4 : Infinity;
}

export function search(terms, query, topic = "all") {
  const inTopic = terms.filter((t) => topic === "all" || t.topic === topic);
  const q = clean(query);
  if (!q) return query.trim() ? [] : inTopic;
  return inTopic
    .map((t) => [rank(t, q), t])
    .filter(([r]) => r < Infinity)
    .sort((a, b) => a[0] - b[0])
    .map(([, t]) => t);
}
