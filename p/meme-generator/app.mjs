import { scenes, colors, memes, pickAnother, fitCaption, textDirection } from "./memes.mjs";

const $ = (id) => document.getElementById(id);
const canvas = $("meme");
const status = $("status");
const download = $("download");
const images = new Map();
let selected = memes[0];
let scene = selected.scene;
let color = colors[0].value;
let category = "All memes";
let ready = false;

function button(label, className, action) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  element.addEventListener("click", action);
  return element;
}

function drawMeme(target, meme, frame = colors[0].value, uppercase = false) {
  const ctx = target.getContext("2d");
  const scale = target.width / 960;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = frame;
  ctx.fillRect(0, 0, 960, 960);
  ctx.drawImage(images.get(meme.scene), 24, 186, 912, 588);
  ctx.fillStyle = "#25231f";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [text, middle] of [[meme.top, 93], [meme.bottom, 867]]) {
    ctx.direction = textDirection(text);
    const { lines, size, lineHeight } = fitCaption(ctx, uppercase ? text.toUpperCase() : text, 840, 146);
    ctx.font = `700 ${size}px Arial, sans-serif`;
    lines.forEach((line, index) => ctx.fillText(line, 480, middle + (index - (lines.length - 1) / 2) * lineHeight));
  }
  ctx.restore();
}

function render() {
  $("top-count").textContent = `${$("top-caption").value.length} / 140`;
  $("bottom-count").textContent = `${$("bottom-caption").value.length} / 140`;
  document.querySelectorAll(".scene-button").forEach((element) => element.setAttribute("aria-pressed", String(element.dataset.scene === scene)));
  document.querySelectorAll(".color-button").forEach((element) => element.setAttribute("aria-pressed", String(element.dataset.color === color)));
  document.querySelectorAll(".meme-card").forEach((element) => element.setAttribute("aria-pressed", String(element.dataset.id === selected.id)));
  if (!ready) return;
  const meme = { scene, top: $("top-caption").value, bottom: $("bottom-caption").value };
  drawMeme(canvas, meme, color, $("uppercase").checked);
  const transform = (text) => $("uppercase").checked ? text.toUpperCase() : text;
  canvas.setAttribute("aria-label", `${transform(meme.top)}. ${scenes.find((item) => item.id === scene).alt}. ${transform(meme.bottom)}`);
}

function choose(meme, announce = true) {
  selected = meme;
  scene = meme.scene;
  color = colors[0].value;
  $("top-caption").value = meme.top;
  $("bottom-caption").value = meme.bottom;
  $("uppercase").checked = false;
  $("preset-name").textContent = meme.title;
  render();
  if (announce) status.textContent = `“${meme.title}” is ready to remix.`;
}

function renderLibrary() {
  const visible = memes.filter((meme) => category === "All memes" || meme.category === category);
  $("library").replaceChildren();
  for (const meme of visible) {
    const card = button("", "meme-card", () => {
      choose(meme);
      $("top-caption").focus({ preventScroll: true });
      $("top-caption").scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" });
    });
    card.dataset.id = meme.id;
    card.setAttribute("aria-label", `Remix ${meme.title}: ${meme.top}. ${meme.bottom}`);
    card.setAttribute("aria-pressed", String(meme.id === selected.id));
    const thumbnail = document.createElement("canvas");
    thumbnail.width = 480;
    thumbnail.height = 480;
    thumbnail.setAttribute("aria-hidden", "true");
    if (ready) drawMeme(thumbnail, meme);
    const info = document.createElement("span");
    info.className = "card-info";
    const title = document.createElement("strong");
    title.textContent = meme.title;
    const arrow = document.createElement("span");
    arrow.textContent = "↗";
    arrow.setAttribute("aria-hidden", "true");
    info.append(title, arrow);
    const tag = document.createElement("span");
    tag.className = "card-category";
    tag.textContent = meme.category;
    card.append(thumbnail, info, tag);
    $("library").append(card);
  }
  $("result-count").textContent = `${visible.length} memes to remix`;
}

for (const item of scenes) {
  const element = button("", "scene-button", () => {
    scene = item.id;
    render();
    status.textContent = `${item.name} scene selected. Your captions are unchanged.`;
  });
  const image = document.createElement("img");
  image.src = `./${item.id}.svg`;
  image.alt = "";
  image.width = 900;
  image.height = 580;
  element.append(image, document.createTextNode(item.name));
  element.dataset.scene = item.id;
  $("scenes").append(element);
}

for (const item of colors) {
  const element = button("", "color-button", () => { color = item.value; render(); });
  element.style.setProperty("--swatch", item.value);
  element.dataset.color = item.value;
  element.setAttribute("aria-label", `${item.name} frame`);
  $("colors").append(element);
}

for (const name of ["All memes", "AI life", "Work mode", "Everyday chaos"]) {
  const element = button(name, "filter", () => {
    category = name;
    document.querySelectorAll(".filter").forEach((filter) => filter.setAttribute("aria-pressed", String(filter === element)));
    renderLibrary();
  });
  element.setAttribute("aria-pressed", String(name === category));
  $("filters").append(element);
}

for (const id of ["top-caption", "bottom-caption", "uppercase"]) $(id).addEventListener("input", render);
$("reset").addEventListener("click", () => choose(selected));
$("surprise").addEventListener("click", () => {
  const visible = memes.filter((meme) => category === "All memes" || meme.category === category);
  choose(pickAnother(visible, selected.id));
});

download.addEventListener("click", () => {
  download.disabled = true;
  status.textContent = "Preparing your PNG…";
  const finish = (message) => { download.disabled = false; status.textContent = message; };
  try {
    // Capture synchronously so editing while toBlob runs cannot change this export.
    render();
    const filename = `meme-studio-${selected.id}.png`;
    canvas.toBlob((blob) => {
      if (!blob) return finish("Couldn't create the PNG. Please try again.");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      finish("PNG ready. Check your browser’s downloads.");
    }, "image/png");
  } catch {
    finish("Couldn't create the PNG. Please try again in a current browser.");
  }
});

choose(selected, false);
try {
  await Promise.all(scenes.map(async (item) => {
    const image = new Image();
    image.src = new URL(`./${item.id}.svg`, import.meta.url).href;
    await image.decode();
    images.set(item.id, image);
  }));
  ready = true;
  render();
  renderLibrary();
  download.disabled = false;
  status.textContent = "Pick a preset or make this one your own.";
} catch {
  status.textContent = "The illustrations couldn't load. Refresh the page to try again.";
}
