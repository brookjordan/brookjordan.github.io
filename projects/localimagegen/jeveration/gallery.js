'use strict';

const get = id => document.getElementById(id);
const root = document.documentElement;
const grid = get('grid');
const toolbar = get('toolbar');
const tiles = Array.from(grid.children);
const byNumber = new Map(tiles.map(tile => [Number(tile.dataset.image), tile]));
const viewer = get('viewer');
const stage = get('stage');
const mainImage = get('viewer-image');
const viewerInfo = get('viewer-info');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const batches = new Map();
const onScreen = new Set();
let visible = tiles;
let filter = 'all';
let active;
let current = 0;
let frame = 0;
let pinned = false;
let snapScroll = 0;
let scrubbed = false;
let selectionVersion = 0;
let transition;

const format = number => String(number).padStart(4, '0');
const picture = tile => tile.querySelector('.picture');
const artwork = tile => picture(tile).querySelector('img');
const navButtons = ['previous', 'next'].map(get);
const modes = [...get('modes').querySelectorAll('button')];

function inkFor(hex) {
  const srgb = [1, 3, 5].map(start => Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  const [r, g, b] = srgb.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b > .17913 ? '#000' : '#fff';
}

function palette(element, hex) {
  element.style.setProperty('--active-ink', hex);
  element.style.setProperty('--chip-ink', inkFor(hex));
}

function scorePosition(number) {
  const cell = number - 1;
  const score = get('score');
  score.parentElement.style.setProperty('--score-x', (cell % score.width) * 100 / score.width + '%');
  score.parentElement.style.setProperty('--score-y', Math.floor(cell / score.width) * 100 / score.height + '%');
  get('scrub').value = number;
  get('scrub').setAttribute('aria-valuetext', 'Image ' + format(number) + ', ' + byNumber.get(number).dataset.hex);
  get('scrub-value').value = format(number);
}

function setActive(tile) {
  if (!tile) return;
  if (active !== tile) {
    active?.removeAttribute('data-current');
    tile.setAttribute('data-current', '');
    active = tile;
    const currentLink = get('current');
    currentLink.href = '#' + tile.id;
    currentLink.querySelector('span').textContent = format(tile.dataset.image);
    currentLink.querySelector('code').textContent = tile.dataset.hex;
    palette(root, tile.dataset.hex);
  }
  if (!scrubbed) scorePosition(Number(tile.dataset.image));
}

function scheduleActive() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    if (viewer.open || pinned && Math.abs(window.scrollY - snapScroll) < 3) return;
    pinned = false;
    const toolbarBottom = Math.max(0, toolbar.getBoundingClientRect().bottom);
    const line = toolbarBottom + Math.max(0, window.innerHeight - toolbarBottom) * .32;
    let closest, best = Infinity;
    for (const tile of onScreen) {
      if (tile.hidden) continue;
      const bounds = tile.getBoundingClientRect();
      if (bounds.bottom <= toolbarBottom || bounds.top >= window.innerHeight) continue;
      const vertical = Math.abs(bounds.top + bounds.height / 2 - line);
      const horizontal = Math.abs(bounds.left + bounds.width / 2 - window.innerWidth / 2);
      const distance = vertical + horizontal * .12;
      if (distance < best || distance === best && Number(tile.dataset.image) < Number(closest.dataset.image)) {
        closest = tile;
        best = distance;
      }
    }
    setActive(closest);
  });
}

function chooseFilter(value) {
  filter = value;
  for (const tile of tiles) {
    tile.hidden = !(value === 'all' || (value === 'favourites' ? tile.hasAttribute('data-favourite') : tile.dataset.hex === value));
  }
  visible = tiles.filter(tile => !tile.hidden);
  get('result-count').textContent = visible.length + (value.startsWith('#') ? ' images · ' + value : ' images');
  for (const button of get('filters').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String((button.dataset.filter ?? button.dataset.colour) === value));
  }
}

function jump(tile, changeHash = true) {
  if (!tile) return;
  if (tile.hidden) chooseFilter('all');
  if (changeHash && location.hash !== '#' + tile.id) history.pushState(null, '', '#' + tile.id);
  tile.scrollIntoView({ block: 'start', behavior: 'instant' });
  setActive(tile);
  pinned = true;
  snapScroll = window.scrollY;
}

function followFragment() {
  const match = /^#image-(\d+)$/.exec(location.hash);
  if (match) jump(byNumber.get(Number(match[1])), false);
}

document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#image-"]');
  if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const target = get(link.hash.slice(1));
  if (!target) return;
  event.preventDefault();
  jump(target);
});

function loadDetail(tile) {
  const group = tile.dataset.group;
  if (!batches.has(group)) {
    batches.set(group, fetch('details/' + group + '.json').then(response => {
      if (!response.ok) throw new Error('Could not load image details');
      return response.json();
    }).catch(error => {
      batches.delete(group);
      throw error;
    }));
  }
  return batches.get(group).then(batch => batch[tile.dataset.image]);
}

function elapsed(seconds) {
  const whole = Math.floor(seconds);
  return [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60].map(formatTime).join(':');
}

function formatTime(value) {
  return String(value).padStart(2, '0');
}

function metadata(detail) {
  return [
    detail.style,
    detail.width + '×' + detail.height + ' · Seed ' + detail.seed,
    'Render ' + detail.generation_seconds.toFixed(2) + ' s · Saved ' + detail.image_elapsed_seconds.toFixed(2) + ' s',
    'T+' + elapsed(detail.sequence_elapsed_seconds) + ' · ' + detail.finished_at,
    detail.clip_content_tokens + ' CLIP / ' + detail.qwen_prompt_tokens + ' Qwen tokens',
  ];
}

function dataLines(lines) {
  return lines.flatMap((line, index) => index ? [document.createElement('br'), line] : [line]);
}

const filmstrip = [-1, 0, 1].map(offset => {
  const button = document.createElement('button');
  button.type = 'button';
  const img = document.createElement('img');
  img.width = img.height = 44;
  img.alt = '';
  img.fetchPriority = 'low';
  button.append(img);
  button.addEventListener('click', () => { if (offset) move(offset); });
  get('filmstrip').append(button);
  return { button, img, offset };
});

function neighbour(offset) {
  return visible[(current + offset + visible.length) % visible.length];
}

function renderFilmstrip() {
  for (const { button, img, offset } of filmstrip) {
    const tile = neighbour(offset);
    button.hidden = offset !== 0 && visible.length < 2;
    button.setAttribute('aria-label', 'Image ' + format(tile.dataset.image));
    button.setAttribute('aria-current', String(offset === 0));
    img.src = picture(tile).href;
  }
}

function setMode(mode) {
  transition?.skipTransition();
  stage.dataset.mode = mode;
  const scale = mode === 'retina' ? window.devicePixelRatio || 1 : 1;
  stage.style.setProperty('--display-px', (mainImage.width / scale) + 'px');
  for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
}

function showCurrent(animate) {
  const tile = visible[current];
  const version = ++selectionVersion;
  const image = artwork(tile);
  const cachedFrame = filmstrip.some(frame => frame.img.src === picture(tile).href && frame.img.complete && frame.img.naturalWidth);
  const updateImage = () => {
    if (version !== selectionVersion) return;
    mainImage.src = picture(tile).href;
    mainImage.alt = image.alt;
    stage.scrollTo(0, 0);
  };
  transition?.skipTransition();
  transition = null;
  if (animate && motion.matches && typeof stage.startViewTransition === 'function' &&
      ((image.complete && image.naturalWidth) || cachedFrame)) {
    transition = stage.startViewTransition(updateImage);
    transition.ready.catch(() => {});
  } else {
    updateImage();
  }
  palette(viewer, tile.dataset.hex);
  get('viewer-hex').textContent = tile.dataset.hex;
  get('permalink').href = '#' + tile.id;
  get('viewer-title').textContent = format(tile.dataset.image) + ' · ' + tile.querySelector('.place').textContent;
  get('counter').textContent = (current + 1) + ' / ' + visible.length;
  get('viewer-prompt').textContent = 'Loading prompt…';
  get('viewer-meta').textContent = '';
  get('copy-status').textContent = '';
  get('copy-hex').textContent = 'Copy hex';
  viewerInfo.scrollTo(0, 0);
  renderFilmstrip();
  loadDetail(tile).then(detail => {
    if (version !== selectionVersion) return;
    get('viewer-prompt').textContent = detail.prompt;
    get('viewer-meta').replaceChildren(...dataLines(metadata(detail)));
  }).catch(() => {
    if (version === selectionVersion) get('viewer-prompt').textContent = 'Prompt unavailable. Reopen this image to retry.';
  });
}

function move(offset) {
  if (visible.length < 2) return;
  current = (current + offset + visible.length) % visible.length;
  showCurrent(true);
}

grid.addEventListener('click', event => {
  const link = event.target.closest('.picture');
  if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
      typeof viewer.showModal !== 'function') return;
  event.preventDefault();
  current = visible.indexOf(link.closest('.tile'));
  if (current < 0) return;
  navButtons.forEach(button => { button.disabled = visible.length < 2; });
  showCurrent(false);
  viewer.showModal();
});

grid.addEventListener('toggle', async event => {
  if (!event.target.classList.contains('tile-details') || !event.target.open) return;
  const slot = event.target.querySelector('.tile-detail');
  if (slot.dataset.loaded) return;
  slot.textContent = 'Loading prompt…';
  try {
    const detail = await loadDetail(event.target.closest('.tile'));
    const prompt = document.createElement('p');
    prompt.textContent = detail.prompt;
    const meta = document.createElement('p');
    meta.className = 'viewer-meta';
    meta.append(...dataLines(metadata(detail)));
    slot.replaceChildren(prompt, meta);
    slot.dataset.loaded = 'true';
  } catch {
    slot.textContent = 'Prompt unavailable. Close and reopen the details to retry.';
  }
}, true);

get('filters').addEventListener('click', event => {
  const button = event.target.closest('button');
  const selected = button?.dataset.filter ?? button?.dataset.colour;
  if (!selected) return;
  chooseFilter(selected === filter && button.dataset.colour ? 'all' : selected);
  get('colour-index').open = false;
  if (button.dataset.colour) get('colour-index').querySelector('summary').focus({ preventScroll: true });
  jump(visible[0]);
});
get('jump').addEventListener('submit', event => {
  event.preventDefault();
  const tile = byNumber.get(get('image-number').valueAsNumber);
  if (!tile) return;
  jump(tile);
  picture(tile).focus({ preventScroll: true });
});

const score = get('score');
const context = score.getContext('2d');
if (context) {
  tiles.forEach((tile, index) => {
    context.fillStyle = tile.dataset.hex;
    context.fillRect(index % score.width, Math.floor(index / score.width), 1, 1);
  });
  score.addEventListener('click', event => {
    const bounds = score.getBoundingClientRect();
    const x = Math.max(0, Math.min(score.width - 1, Math.floor((event.clientX - bounds.left) / bounds.width * score.width)));
    const y = Math.max(0, Math.min(score.height - 1, Math.floor((event.clientY - bounds.top) / bounds.height * score.height)));
    jump(byNumber.get(y * score.width + x + 1));
  });
  score.closest('.run-map').hidden = false;
}
get('scrub').addEventListener('input', event => {
  scrubbed = true;
  scorePosition(event.target.valueAsNumber);
});
get('scrub').addEventListener('change', event => {
  scrubbed = false;
  jump(byNumber.get(event.target.valueAsNumber));
});

get('previous').addEventListener('click', () => move(-1));
get('next').addEventListener('click', () => move(1));
for (const button of modes) button.addEventListener('click', () => setMode(button.dataset.mode));
get('permalink').addEventListener('click', event => {
  event.preventDefault();
  viewer.close();
  jump(visible[current]);
});
viewer.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (stage.contains(event.target) && stage.scrollWidth > stage.clientWidth) return;
  const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
  if (!delta || visible.length < 2) return;
  event.preventDefault();
  move(delta);
});
viewer.addEventListener('close', scheduleActive);
if (navigator.clipboard?.writeText) {
  get('copy-hex').hidden = false;
  get('copy-hex').addEventListener('click', async () => {
    const version = selectionVersion;
    const value = get('viewer-hex').textContent;
    try {
      await navigator.clipboard.writeText(value);
      if (version !== selectionVersion) return;
      get('copy-hex').textContent = 'Copied';
      get('copy-status').textContent = 'Copied ' + value;
    } catch {
      if (version !== selectionVersion) return;
      get('copy-status').textContent = 'Copy unavailable. Select the displayed hex code.';
    }
  });
}

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) onScreen.add(entry.target);
      else onScreen.delete(entry.target);
    }
    scheduleActive();
  });
  tiles.forEach(tile => observer.observe(tile));
  window.addEventListener('scroll', scheduleActive, { passive: true });
}
if ('ResizeObserver' in window) {
  new ResizeObserver(() => {
    root.style.setProperty('--toolbar-height', toolbar.offsetHeight + 8 + 'px');
  }).observe(toolbar);
}
window.addEventListener('resize', () => {
  if (stage.dataset.mode === 'retina') setMode('retina');
  scheduleActive();
});
window.addEventListener('hashchange', followFragment);
document.addEventListener('focusin', event => setActive(event.target.closest('.tile')));
for (const id of ['filters', 'jump', 'current']) get(id).hidden = false;
root.setAttribute('data-enhanced', '');
setActive(tiles[0]);
followFragment();
