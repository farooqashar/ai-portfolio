// Shared pixel pipeline keeps the preview and exported image identical in browsers
// without CanvasRenderingContext2D.filter support. No network or dependencies.
export const defaults = () => ({ exposure: 0, contrast: 0, saturation: 0, warmth: 0, rotation: 0, flip: false, crop: 'original' });
export const presets = {
  Original: { exposure: 0, contrast: 0, saturation: 0, warmth: 0 },
  Daylight: { exposure: 6, contrast: 8, saturation: 12, warmth: 3 },
  Film: { exposure: 5, contrast: -12, saturation: -18, warmth: 17 },
  Mono: { exposure: 2, contrast: 20, saturation: -100, warmth: 0 },
};

export function frameGeometry(width, height, state, maxEdge = 2400) {
  const rotated = state.rotation % 180 !== 0;
  const rw = rotated ? height : width;
  const rh = rotated ? width : height;
  const ratio = state.crop === 'original' ? rw / rh : Number(state.crop);
  const cropWidth = Math.min(rw, rh * ratio);
  const cropHeight = cropWidth / ratio;
  const scale = Math.min(1, maxEdge / Math.max(cropWidth, cropHeight));
  return { rw, rh, x: (rw - cropWidth) / 2, y: (rh - cropHeight) / 2, cropWidth, cropHeight, width: Math.max(1, Math.round(cropWidth * scale)), height: Math.max(1, Math.round(cropHeight * scale)) };
}

export function adjustPixels(pixels, state) {
  const exposure = 2 ** (state.exposure / 50);
  const contrast = (1 + state.contrast / 100) ** 2;
  const saturation = 1 + state.saturation / 100;
  const warmth = state.warmth * 0.5;
  for (let i = 0; i < pixels.length; i += 4) {
    let r = (pixels[i] * exposure - 128) * contrast + 128;
    let g = (pixels[i + 1] * exposure - 128) * contrast + 128;
    let b = (pixels[i + 2] * exposure - 128) * contrast + 128;
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = luminance + (r - luminance) * saturation;
    g = luminance + (g - luminance) * saturation;
    b = luminance + (b - luminance) * saturation;
    pixels[i] = r + warmth;
    pixels[i + 1] = g + warmth * 0.12;
    pixels[i + 2] = b - warmth;
  }
  return pixels;
}

export function renderPhoto(image, state, canvas, maxEdge = 2400) {
  const geometry = frameGeometry(image.naturalWidth, image.naturalHeight, state, maxEdge);
  const { rw, rh, x, y, cropWidth, cropHeight, width, height } = geometry;
  // Transform directly into the final canvas: no full-resolution intermediate.
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas is unavailable in this browser.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.save();
  context.scale(width / cropWidth, height / cropHeight);
  context.translate(-x, -y);
  context.translate(rw / 2, rh / 2);
  context.scale(state.flip ? -1 : 1, 1);
  context.rotate(state.rotation * Math.PI / 180);
  context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  context.restore();
  if (state.exposure || state.contrast || state.saturation || state.warmth) {
    const data = context.getImageData(0, 0, width, height);
    adjustPixels(data.data, state);
    context.putImageData(data, 0, 0);
  }
  return geometry;
}

export function downloadName(title) {
  const stem = title.replace(/\.[^.]+$/, '').normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'my-photo';
  return `${stem.toLowerCase()}-elsewhere.jpg`;
}
