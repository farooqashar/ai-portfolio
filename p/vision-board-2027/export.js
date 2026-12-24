import { artwork } from './art.mjs';
import { cardDimensions, formats, themes } from './board.mjs';

const images = new Map();
const serif = 'Georgia, serif';
const sans = 'system-ui, sans-serif';

function loadImage(src) {
  const image = new Image();
  image.src = src;
  return image.decode().then(() => image);
}

function getImage(src, onReady) {
  if (!images.has(src)) {
    const entry = { image: null };
    entry.ready = loadImage(src).then((image) => { entry.image = image; }).catch(() => null).finally(onReady);
    images.set(src, entry);
  }
  return images.get(src);
}

function imageSources(card) {
  return [card.photo, card.style !== 'sticker' && artwork(card.art)].filter(Boolean);
}

function rect(ctx, x, y, w, h, radius, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function cover(ctx, image, x, y, w, h) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const width = w / scale;
  const height = h / scale;
  ctx.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2, width, height, x, y, w, h);
}

function lines(ctx, text, x, y, width, lineHeight, maxLines) {
  const collection = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const joined = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(joined).width > width) {
      collection.push(line);
      line = '';
    }
    const rest = Array.from(line ? joined : word);
    let segment = '';
    for (const char of rest) {
      if (segment && ctx.measureText(segment + char).width > width) {
        collection.push(segment);
        segment = '';
      }
      segment += char;
    }
    line = segment;
  }
  if (line) collection.push(line);
  for (let i = 0; i < Math.min(collection.length, maxLines); i++) {
    let content = collection[i];
    if (i === maxLines - 1 && collection.length > maxLines) {
      const chars = Array.from(content);
      while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop();
      content = chars.join('') + '…';
    }
    ctx.fillText(content, x, y + i * lineHeight, width);
  }
  return Math.min(collection.length, maxLines);
}

function boardPaper(ctx, w, h, u, theme) {
  const gradient = ctx.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, theme.paper);
  gradient.addColorStop(0.57, theme.paper);
  gradient.addColorStop(1, theme.wash);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = theme.line;
  const step = u / 87;
  for (let y = step; y < h; y += step) {
    for (let x = step; x < w; x += step) ctx.fillRect(x, y, u * 0.0012, u * 0.0012);
  }
  ctx.lineWidth = u * 0.001;
  rect(ctx, u * 0.028, u * 0.028, w - u * 0.056, h - u * 0.056, u * 0.003, null, theme.accent);
  ctx.restore();
}

function boardHeading(ctx, board, w, h, u, theme) {
  ctx.fillStyle = theme.accent;
  ctx.font = `600 ${u * 0.015}px ${sans}`;
  ctx.fillText('F U T U R E   /   2 0 2 7', u * 0.064, u * 0.084, w - u * 0.13);
  ctx.textAlign = 'right';
  ctx.fillText('✦', w - u * 0.064, u * 0.084);
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.ink;
  ctx.font = `${theme.serif ? 'normal' : '750'} ${u * 0.081}px ${theme.serif ? serif : sans}`;
  const rows = lines(ctx, board.title, u * 0.063, u * 0.173, w - u * 0.126, u * 0.074, 2);
  ctx.fillStyle = theme.accent;
  ctx.font = `${theme.serif ? 'italic' : 'normal'} ${u * (rows > 1 ? 0.020 : 0.026)}px ${theme.serif ? serif : sans}`;
  ctx.fillText(board.subtitle, u * 0.067, u * (rows > 1 ? 0.278 : 0.223), w - u * 0.134);
  ctx.font = `600 ${u * 0.010}px ${sans}`;
  ctx.fillText('T H E   P O S S I B I L I T Y   E D I T', u * 0.065, h - u * 0.043);
  ctx.textAlign = 'right';
  ctx.fillText('2 0 2 7', w - u * 0.065, h - u * 0.043);
  ctx.textAlign = 'left';
}

function pill(ctx, label, x, y, maxWidth, theme) {
  if (!label.trim()) return;
  label = label.trim().toUpperCase();
  ctx.save();
  ctx.scale(0.01, 0.01);
  ctx.font = `700 3.2px ${sans}`;
  const width = Math.min(maxWidth, ctx.measureText(label).width + 5.8);
  rect(ctx, x, y, width, 5.4, 2.6, theme.pill);
  ctx.fillStyle = theme.accent;
  ctx.fillText(label, x + 2.9, y + 3.8, width - 5.8);
  ctx.restore();
}

function drawCard(ctx, card, w, h, u, theme, image) {
  const { width, height } = cardDimensions(card);
  const depth = height / width;
  const sticker = card.style === 'sticker';
  const editorial = card.style === 'editorial';
  const radius = sticker ? 0.060 : 0.021;
  ctx.save();
  ctx.translate(card.x * w, card.y * h);
  ctx.rotate(card.rotation * Math.PI / 180);
  ctx.scale(width * u, width * u);
  ctx.translate(-0.5, -depth / 2);
  ctx.shadowColor = '#291c2042';
  ctx.shadowOffsetY = u * 0.004;
  ctx.shadowBlur = u * 0.012;
  rect(ctx, 0, 0, 1, depth, radius, sticker ? theme.pill : theme.card);
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 0.003;
  rect(ctx, 0, 0, 1, depth, radius, null, theme.line);
  ctx.save();
  rect(ctx, 0, 0, 1, depth, radius);
  ctx.clip();
  if (sticker) {
    const contrast = image ? '#fff5e2' : theme.ink;
    if (image) {
      cover(ctx, image, 0, 0, 1, depth);
      ctx.fillStyle = '#211816b8';
      ctx.fillRect(0, 0, 1, depth);
    }
    ctx.save();
    ctx.scale(0.01, 0.01);
    ctx.fillStyle = contrast;
    ctx.font = `7.7px ${serif}`;
    ctx.fillText('✦', 8, 15);
    ctx.font = `italic 10.8px ${serif}`;
    lines(ctx, card.title, 8, 27.5, 84, 10.8, 2);
    ctx.font = `500 4.1px ${sans}`;
    lines(ctx, card.caption, 8, 45.8, 84, 4.7, 1);
    ctx.restore();
    pill(ctx, card.category, 8, 51, 84, theme);
  } else {
    const margin = editorial ? 0 : 0.034;
    const photoHeight = editorial ? 0.51 : 0.476;
    ctx.save();
    rect(ctx, margin, margin, 1 - 2 * margin, photoHeight, editorial ? 0 : 0.012, theme.wash);
    ctx.clip();
    if (image) cover(ctx, image, margin, margin, 1 - 2 * margin, photoHeight);
    ctx.restore();
    const inset = editorial ? 7.2 : 5.4;
    const textWidth = 100 - 2 * inset;
    if (editorial) pill(ctx, card.category, inset, 4.5, textWidth, theme);
    ctx.save();
    ctx.scale(0.01, 0.01);
    ctx.fillStyle = theme.ink;
    ctx.font = `${theme.serif ? 'bold' : '750'} 6.9px ${theme.serif ? serif : sans}`;
    const titleRows = lines(ctx, card.title, inset, 60.2, textWidth, 7.1, 2);
    ctx.font = `400 4.3px ${sans}`;
    lines(ctx, card.caption, inset, titleRows > 1 ? 72.8 : 67.1, textWidth, 5.1, 2);
    ctx.restore();
    if (!editorial) pill(ctx, card.category, inset, 79.2, textWidth, theme);
  }
  ctx.restore();
  if (theme.tape && !sticker) {
    ctx.translate(0.5, 0);
    ctx.rotate(-0.09);
    ctx.globalAlpha = 0.72;
    rect(ctx, -0.16, -0.035, 0.32, 0.074, 0.007, theme.wash);
  }
  ctx.restore();
}

export function drawBoard(canvas, board, onReady = () => {}) {
  const { width: w, height: h } = formats[board.format];
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  const u = Math.min(w, h);
  const theme = themes[board.theme];
  boardPaper(ctx, w, h, u, theme);
  boardHeading(ctx, board, w, h, u, theme);
  for (const card of board.cards) {
    const image = imageSources(card).map((src) => getImage(src, onReady).image).find(Boolean);
    drawCard(ctx, card, w, h, u, theme, image);
  }
}

export async function exportBoard(board) {
  await Promise.all(board.cards.flatMap(imageSources).map((src) => getImage(src, () => {}).ready));
  const canvas = document.createElement('canvas');
  drawBoard(canvas, board);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG could not be created.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = board.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  link.href = url;
  link.download = `${slug || '2027-vision-board'}-${board.format.replace(':', 'x')}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function readPhoto(file) {
  if (!file.type.startsWith('image/') || file.size > 30 * 1024 * 1024) {
    throw new Error('Choose an image file under 30 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.86);
  } finally {
    URL.revokeObjectURL(url);
  }
}
