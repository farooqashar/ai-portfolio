export const scenes = [
  { id: "chaos", name: "All fine", alt: "A very calm developer drinking coffee in a room full of flames" },
  { id: "robot", name: "AI coworker", alt: "A small robot at a laptop, thinking very hard about its answer" },
  { id: "choices", name: "Big decisions", alt: "A worried person choosing between two oversized buttons" },
  { id: "victory", name: "Tiny wins", alt: "A delighted person celebrating with both arms in the air" },
];

export const colors = [
  { name: "Paper", value: "#fffdf7" },
  { name: "Butter", value: "#fff0b3" },
  { name: "Lilac", value: "#e8e0fa" },
  { name: "Mint", value: "#dcebe1" },
];

export const memes = [
  { id: "production", title: "The production special", category: "Work mode", scene: "chaos", top: "The app has 47 warnings", bottom: "But the demo is in 5 minutes" },
  { id: "context", title: "Context is everything", category: "AI life", scene: "robot", top: "Me: just a quick question", bottom: "Also me: pastes 38 pages of context" },
  { id: "tabs", title: "A difficult decision", category: "Everyday chaos", scene: "choices", top: "Close my 83 tabs", bottom: "Or buy a laptop with more RAM" },
  { id: "center", title: "Peak engineering", category: "Work mode", scene: "victory", top: "After 2 hours of debugging CSS", bottom: "The div is finally centered" },
  { id: "one-more", title: "One more prompt", category: "AI life", scene: "chaos", top: "This prompt will definitely fix it", bottom: "Me, 26 prompts ago" },
  { id: "meeting", title: "Calendar diplomacy", category: "Work mode", scene: "robot", top: "A meeting to discuss the meeting", bottom: "Finally, a job for the robots" },
  { id: "ship", title: "The eternal debate", category: "AI life", scene: "choices", top: "Actually finish the project", bottom: "Or try one more AI tool" },
  { id: "laundry", title: "Personal growth", category: "Everyday chaos", scene: "victory", top: "Washed, dried, AND folded", bottom: "Please respect my privacy at this time" },
  { id: "sleep", title: "Tomorrow-me problem", category: "Everyday chaos", scene: "chaos", top: "Me at 1 AM: one more video", bottom: "Me at 7 AM: who did this to me" },
  { id: "polite", title: "Future-proof manners", category: "AI life", scene: "robot", top: "I always say thank you to AI", bottom: "Just keeping my options open" },
  { id: "email", title: "Inbox strategy", category: "Work mode", scene: "choices", top: "Reply to the email now", bottom: "Or think about it for 3 business days" },
  { id: "plans", title: "An unexpected gift", category: "Everyday chaos", scene: "victory", top: "When the plans get cancelled", bottom: "And you were already in pajamas" },
];

export function pickAnother(items, currentId, random = Math.random) {
  const candidates = items.filter((item) => item.id !== currentId);
  return candidates.length ? candidates[Math.floor(random() * candidates.length)] : items[0];
}

export function textDirection(text) {
  const firstLetter = text.match(/\p{L}/u)?.[0] ?? "";
  return /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u.test(firstLetter) ? "rtl" : "ltr";
}

// Split even unbroken words without dropping characters or breaking surrogate pairs.
export function wrapText(text, measure, maxWidth) {
  const words = text.trim().split(/\s+/u).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    if (line && measure(`${line} ${word}`) <= maxWidth) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (line && measure(line + character) > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function fitCaption(context, text, width, height) {
  for (let size = 48; size >= 12; size--) {
    context.font = `700 ${size}px Arial, sans-serif`;
    const lines = wrapText(text, (value) => context.measureText(value).width, width);
    if (lines.length * size * 1.18 <= height && lines.every((line) => context.measureText(line).width <= width)) {
      return { lines, size, lineHeight: size * 1.18 };
    }
  }
  return { lines: [], size: 12, lineHeight: 14.16 };
}
