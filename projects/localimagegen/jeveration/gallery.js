'use strict';

const data = window.galleryData;
if (!data) throw new Error('The render manifest is missing');
const get = id => document.getElementById(id);
const viewer = get('viewer');
const stage = get('stage');
const scaleButtons = [...get('modes').querySelectorAll('button')];
const cards = new Map(data.cards.map(card => [card.prompt_id, card]));
const saved = data.images.slice().sort((a, b) => a.sequence_index - b.sequence_index);
const width = 512;
let current = 0;
let mode = 'fit';
let origin = null;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function indexLabel(id) {
  return String(id).padStart(4, '0');
}
function timeLabel(seconds) {
  const whole = Math.floor(seconds);
  return [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}
function countries(render) {
  return cards.get(render.prompt_id).countries.join(', ');
}
function metadata(render) {
  return '512×512 · seed ' + render.seed + ' · render ' + render.generation_seconds.toFixed(2)
    + ' s · T+' + timeLabel(render.sequence_elapsed_seconds);
}
function photograph(render, lazy) {
  const img = document.createElement('img');
  img.setAttribute('width', String(width));
  img.setAttribute('height', String(width));
  img.alt = 'Image ' + indexLabel(render.image_index) + ' · ' + countries(render);
  img.decoding = 'async';
  if (lazy) img.loading = 'lazy';
  img.src = render.path;
  return img;
}
function tile(render, position) {
  const item = node('li', undefined, 'card');
  item.id = 'image-' + render.image_index;
  const picture = node('button', undefined, 'picture');
  picture.type = 'button';
  picture.setAttribute('aria-label', 'Open image ' + indexLabel(render.image_index));
  picture.append(photograph(render, true));
  picture.addEventListener('click', () => {
    origin = picture;
    current = position;
    showCurrent();
    viewer.showModal();
    get('close').focus();
  });
  const copy = node('div', undefined, 'copy');
  const title = node('h2', undefined, 'title');
  title.append(node('span', indexLabel(render.image_index), 'number'), countries(render));
  const details = node('details');
  details.append(node('summary', 'Prompt'), node('p', data.captions[render.prompt_id], 'prompt'));
  copy.append(title, node('p', metadata(render), 'meta'), details);
  item.append(picture, copy);
  return item;
}
function setMode(value) {
  mode = value;
  const scale = mode === 'retina' ? window.devicePixelRatio || 1 : 1;
  stage.className = 'stage ' + mode;
  stage.style.setProperty('--display-px', width / scale + 'px');
  for (const button of scaleButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
}
function showCurrent() {
  const render = saved[current];
  stage.replaceChildren(photograph(render, false));
  stage.scrollTo(0, 0);
  get('counter').textContent = (current + 1) + ' / ' + saved.length;
  get('viewer-title').textContent = indexLabel(render.image_index) + ' · ' + countries(render);
  get('viewer-meta').textContent = metadata(render)
    + ' · saved in ' + render.image_elapsed_seconds.toFixed(2) + ' s'
    + ' · ' + render.clip_content_tokens + ' CLIP / ' + render.qwen_prompt_tokens + ' Qwen tokens'
    + ' · ' + render.finished_at;
  get('viewer-prompt').textContent = data.captions[render.prompt_id];
  setMode(mode);
}
function move(step) {
  current = (current + step + saved.length) % saved.length;
  showCurrent();
}

get('progress').textContent = saved.length + ' / ' + data.total + ' rendered';
get('empty').hidden = saved.length !== 0;
get('grid').replaceChildren(...saved.map(tile));
get('image-number').max = saved.at(-1)?.image_index || 1;
get('image-number').disabled = saved.length === 0;
get('jump').querySelector('button').disabled = saved.length === 0;
get('jump').addEventListener('submit', event => {
  event.preventDefault();
  get('image-' + get('image-number').valueAsNumber)?.scrollIntoView({block:'start'});
});
get('previous').disabled = get('next').disabled = saved.length < 2;
get('previous').addEventListener('click', () => move(-1));
get('next').addEventListener('click', () => move(1));
for (const button of scaleButtons) button.addEventListener('click', () => setMode(button.dataset.mode));
get('close').addEventListener('click', () => viewer.close());
viewer.addEventListener('close', () => origin?.focus());
viewer.addEventListener('keydown', event => {
  const step = {ArrowLeft: -1, ArrowRight: 1}[event.key];
  if (!step || saved.length < 2) return;
  event.preventDefault();
  move(step);
});
window.addEventListener('resize', () => { if (mode === 'retina') setMode(mode); });
