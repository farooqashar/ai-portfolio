import { photos } from './photos.mjs';
import { defaults, presets, renderPhoto, frameGeometry, downloadName } from './edit.mjs';

const $ = id => document.getElementById(id);
const gallery = $('photo-grid');
const dialog = $('editor');
const canvas = $('preview');
const controls = $('editor-controls');
let collection = [...photos];
let filter = 'All';
let activePhoto = null;
let activeImage = null;
let state = defaults();
let comparing = false;
let request = 0;
let frame = 0;
let importing = false;
let exporting = false;
const MAX_PHOTOS = 12;
const objectUrls = new Set();

function galleryView() {
  const visible = collection.filter(photo => filter === 'All' || (filter === 'Yours' ? photo.uploaded : photo.category === filter));
  gallery.replaceChildren();
  for (const [index, photo] of visible.entries()) {
    const article = document.createElement('article');
    article.className = 'photo-card';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'photo-button';
    button.setAttribute('aria-label', `View and edit ${photo.title}`);
    const picture = document.createElement('span');
    picture.className = 'photo-image';
    const image = document.createElement('img');
    image.src = photo.src;
    image.alt = photo.alt;
    image.loading = index < 2 ? 'eager' : 'lazy';
    image.decoding = 'async';
    const open = document.createElement('span');
    open.className = 'photo-open';
    open.setAttribute('aria-hidden', 'true');
    open.textContent = '↗';
    picture.append(image, open);
    const caption = document.createElement('span');
    caption.className = 'photo-caption';
    const words = document.createElement('span');
    const title = document.createElement('span');
    title.className = 'photo-title';
    title.textContent = photo.title;
    const meta = document.createElement('span');
    meta.className = 'photo-meta';
    meta.textContent = photo.uploaded ? 'YOUR PHOTO · ONLY IN THIS TAB' : `${photo.location} / ${photo.year}`;
    words.append(title, meta);
    const number = document.createElement('span');
    number.className = 'photo-number';
    number.textContent = String(index + 1).padStart(2, '0');
    caption.append(words, number);
    button.append(picture, caption);
    button.addEventListener('click', () => openEditor(photo));
    article.append(button);
    if (photo.uploaded) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'photo-remove';
      remove.textContent = 'Remove photo';
      remove.setAttribute('aria-label', `Remove ${photo.title}`);
      remove.addEventListener('click', () => {
        collection = collection.filter(item => item !== photo);
        releaseUrl(photo.src);
        galleryView();
        $('page-status').textContent = 'Photo removed from this tab.';
        (gallery.querySelector('button') || document.querySelector('[data-filter="Yours"]')).focus();
      });
      article.append(remove);
    }
    gallery.append(article);
  }
  const uploads = collection.filter(photo => photo.uploaded).length;
  $('photo-count').textContent = String(visible.length).padStart(2, '0');
  $('upload-count').textContent = uploads;
  $('empty-state').hidden = visible.length > 0;
  $('clear-uploads').hidden = uploads === 0;
  $('collection-note').textContent = filter === 'Yours' ? `${uploads} private ${uploads === 1 ? 'photo' : 'photos'} · download your edits before you leave` : 'Photographs by Ashar Farooq · 2022–2026';
  document.querySelectorAll('[data-filter]').forEach(button => button.setAttribute('aria-pressed', button.dataset.filter === filter));
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not open that image. Try a JPG, PNG, WebP or AVIF supported by your browser.'));
    image.src = src;
  });
}

function syncControls() {
  for (const key of ['exposure', 'contrast', 'saturation', 'warmth']) {
    $(key).value = state[key];
    $(`${key}-value`).value = `${state[key] > 0 ? '+' : ''}${state[key]}`;
  }
  $('crop').value = state.crop;
  $('flip').setAttribute('aria-pressed', state.flip);
  for (const button of $('presets').children) {
    const values = presets[button.textContent];
    button.setAttribute('aria-pressed', Object.keys(values).every(key => state[key] === values[key]));
  }
}

function paint() {
  if (!activeImage || !dialog.open) return;
  try {
    renderPhoto(activeImage, comparing ? defaults() : state, canvas, 1100);
    const geometry = frameGeometry(activeImage.naturalWidth, activeImage.naturalHeight, state);
    $('export-size').textContent = `${geometry.width} × ${geometry.height} PX`;
    canvas.setAttribute('aria-label', `${comparing ? 'Original' : 'Edited'} preview of ${activePhoto.title}`);
    $('preview-label').textContent = comparing ? 'ORIGINAL · UNEDITED' : 'EDITED PREVIEW';
  } catch {
    $('editor-status').textContent = 'This image could not be rendered. Try a smaller photo or another browser.';
    controls.disabled = true;
    $('compare').disabled = true;
  }
}

function schedulePaint() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(paint);
}

async function openEditor(photo) {
  const token = ++request;
  activePhoto = photo;
  activeImage = null;
  state = defaults();
  comparing = false;
  syncControls();
  controls.disabled = true;
  $('compare').disabled = true;
  $('compare').setAttribute('aria-pressed', 'false');
  $('compare').textContent = 'Show original';
  $('editor-title').textContent = photo.title;
  $('photo-location').textContent = photo.uploaded ? 'YOUR PHOTO · PRIVATE TO THIS TAB' : `${photo.location.toUpperCase()} / ${photo.year}`;
  $('export-size').textContent = '';
  $('editor-status').textContent = '';
  $('loading-photo').hidden = false;
  canvas.hidden = true;
  if (!dialog.open) dialog.showModal();
  try {
    const image = await loadImage(photo.src);
    if (token !== request || !dialog.open) return;
    activeImage = image;
    controls.disabled = false;
    $('compare').disabled = false;
    canvas.hidden = false;
    paint();
  } catch (error) {
    if (token === request) $('editor-status').textContent = error.message;
  } finally {
    if (token === request) $('loading-photo').hidden = true;
  }
}

for (const [name, values] of Object.entries(presets)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.addEventListener('click', () => { Object.assign(state, values); syncControls(); schedulePaint(); });
  $('presets').append(button);
}
for (const [key, label, min, max] of [['exposure', 'Exposure', -50, 50], ['contrast', 'Contrast', -50, 50], ['saturation', 'Saturation', -100, 100], ['warmth', 'Warmth', -50, 50]]) {
  const field = document.createElement('div');
  field.className = 'slider-field';
  // All interpolated values below are fixed labels, never filenames or user content.
  field.innerHTML = `<div class="slider-label"><label for="${key}">${label}</label><output id="${key}-value" for="${key}">0</output></div><input type="range" id="${key}" min="${min}" max="${max}" value="0" step="1">`;
  field.querySelector('input').addEventListener('input', event => { state[key] = Number(event.target.value); syncControls(); schedulePaint(); });
  $('sliders').append(field);
}

document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => { filter = button.dataset.filter; galleryView(); }));
$('try-editor').addEventListener('click', () => openEditor(photos[0]));
$('edit-form').addEventListener('submit', event => event.preventDefault());
$('close-editor').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { ++request; activeImage = null; cancelAnimationFrame(frame); });
$('compare').addEventListener('click', () => {
  comparing = !comparing;
  $('compare').setAttribute('aria-pressed', comparing);
  $('compare').textContent = comparing ? 'Back to edits' : 'Show original';
  schedulePaint();
});
$('reset').addEventListener('click', () => { state = defaults(); syncControls(); schedulePaint(); $('editor-status').textContent = 'Edits reset. Your original is unchanged.'; });
$('crop').addEventListener('change', event => { state.crop = event.target.value; schedulePaint(); });
$('rotate').addEventListener('click', () => { state.rotation = (state.rotation + 90) % 360; schedulePaint(); });
$('flip').addEventListener('click', () => { state.flip = !state.flip; syncControls(); schedulePaint(); });

function canvasBlob(target, type = 'image/jpeg', quality = 0.94) {
  return new Promise((resolve, reject) => target.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create the image. Try a smaller photo.')), type, quality));
}
function releaseUrl(url) { if (objectUrls.delete(url)) URL.revokeObjectURL(url); }
function trackUrl(blob) { const url = URL.createObjectURL(blob); objectUrls.add(url); return url; }

$('download').addEventListener('click', async () => {
  if (!activeImage || exporting) return;
  exporting = true;
  const photo = activePhoto;
  const token = request;
  $('download').disabled = true;
  $('editor-status').textContent = 'Preparing your photograph…';
  try {
    const output = document.createElement('canvas');
    const size = renderPhoto(activeImage, { ...state }, output);
    const blob = await canvasBlob(output);
    const url = trackUrl(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = downloadName(photo.title);
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => releaseUrl(url), 60000);
    if (token === request) $('editor-status').textContent = `Ready: ${size.width} × ${size.height} JPEG. Check your downloads.`;
  } catch (error) {
    if (token === request) $('editor-status').textContent = error.message || 'Download failed. Try again with a smaller photo.';
  } finally { exporting = false; $('download').disabled = false; }
});

async function importPhotos(files) {
  if (importing) return;
  importing = true;
  document.querySelectorAll('.upload-trigger').forEach(button => button.disabled = true);
  let added = 0;
  let skipped = 0;
  let first = null;
  $('page-status').textContent = 'Opening photos privately in your browser…';
  try {
    for (const file of Array.from(files).slice(0, MAX_PHOTOS)) {
      if (collection.filter(photo => photo.uploaded).length >= MAX_PHOTOS) { skipped++; continue; }
      const type = file.type.toLowerCase();
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(type) || file.size > 25 * 1024 * 1024 || !file.size) { skipped++; continue; }
      const sourceUrl = URL.createObjectURL(file);
      try {
        const image = await loadImage(sourceUrl);
        // Re-encode at bounded resolution, dropping embedded metadata and retaining
        // only a small local blob. Originals never leave the device or get changed.
        const output = document.createElement('canvas');
        renderPhoto(image, defaults(), output);
        const blob = await canvasBlob(output);
        const photo = { id: `local-${Date.now()}-${added}`, title: file.name, src: trackUrl(blob), alt: `Your photo: ${file.name}`, location: 'Only in this tab', category: 'Yours', uploaded: true };
        collection.push(photo);
        first ||= photo;
        added++;
      } catch { skipped++; }
      finally { URL.revokeObjectURL(sourceUrl); }
    }
    skipped += Math.max(0, files.length - MAX_PHOTOS);
    if (added) { filter = 'Yours'; galleryView(); }
    $('page-status').textContent = `${added ? `${added} ${added === 1 ? 'photo opened' : 'photos opened'} in this tab. Nothing was uploaded. ` : ''}${skipped ? `${skipped} skipped: use supported images up to 25 MB each, with at most 12 in this tab. ` : ''}Download your edits to keep them; refreshing clears your photos.`;
    if (first) { $('collection').scrollIntoView({ behavior: 'smooth' }); await openEditor(first); }
  } finally {
    importing = false;
    document.querySelectorAll('.upload-trigger').forEach(button => button.disabled = false);
    $('photo-input').value = '';
  }
}

document.querySelectorAll('.upload-trigger').forEach(button => button.addEventListener('click', () => $('photo-input').click()));
$('photo-input').addEventListener('change', event => { if (event.target.files.length) importPhotos(event.target.files); });
const dropZone = $('drop-zone');
dropZone.addEventListener('dragover', event => { event.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', event => { if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove('dragover'); });
dropZone.addEventListener('drop', event => { event.preventDefault(); dropZone.classList.remove('dragover'); if (event.dataTransfer.files.length) importPhotos(event.dataTransfer.files); });
// Stop the browser navigating away with a dropped file outside the drop target.
window.addEventListener('dragover', event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); });
window.addEventListener('drop', event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); });
$('clear-uploads').addEventListener('click', () => {
  for (const photo of collection.filter(photo => photo.uploaded)) releaseUrl(photo.src);
  collection = collection.filter(photo => !photo.uploaded);
  galleryView();
  $('page-status').textContent = 'Your photos have been cleared from this tab. Downloaded files are unchanged.';
  document.querySelector('[data-filter="Yours"]').focus();
});
window.addEventListener('pagehide', event => { if (!event.persisted) for (const url of objectUrls) URL.revokeObjectURL(url); });
galleryView();
syncControls();
