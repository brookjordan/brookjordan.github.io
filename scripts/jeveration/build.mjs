import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const prefix = 'window.galleryData = ';
const publicBase = 'https://assets.brook.dev/localimagegen/jeveration-compact-512/img/';
const favourites = new Set([9, 20, 36, 66, 96, 156, 160, 184, 227, 230, 234, 238, 267, 272, 276, 304, 311, 324, 326, 335, 345, 403, 408, 580, 991]);
const showcase = [991, 36, 326];
const detailSize = 50;
const escape = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);
const number = value => String(value).padStart(4, '0');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function write(file, data) {
  const temp = file + '.tmp';
  fs.writeFileSync(temp, data);
  fs.renameSync(temp, file);
}

export function buildAtlas(source, compressed, output) {
  const wrapper = fs.readFileSync(source, 'utf8').trim();
  assert.ok(wrapper.startsWith(prefix) && wrapper.endsWith(';'));
  const data = JSON.parse(wrapper.slice(prefix.length, -1));
  const compression = readJson(compressed);
  const cards = new Map(data.cards.map(card => [card.prompt_id, card]));
  const renders = [...data.images].sort((a, b) => a.sequence_index - b.sequence_index);
  assert.equal(renders.length, data.total);
  const palette = new Map();
  const groups = new Map();

  const rows = renders.map((row, index) => {
    const card = cards.get(row.prompt_id);
    const id = row.image_index;
    const prompt = data.captions[row.prompt_id];
    const file = compression[path.basename(row.path)]?.out;
    assert.equal(id, index + 1);
    assert.equal(row.sequence_index, id);
    assert.ok(card && typeof prompt === 'string' && prompt.length);
    assert.match(card.color_hex, /^#[\da-f]{6}$/i);
    assert.match(file, /^[\da-f]{10}\/\d{4}\.(avif|webp|png)$/i);
    const hex = card.color_hex.toUpperCase();
    const group = Math.floor(index / detailSize) + 1;
    const detail = groups.get(group) ?? {};
    const { path: _source, ...metadata } = row;
    detail[id] = { ...metadata, prompt, style: card.style_name };
    groups.set(group, detail);
    palette.set(hex, (palette.get(hex) ?? 0) + 1);
    return { id, hex, group, url: publicBase + file, countries: card.countries.join(', '),
      width: row.width, height: row.height, favourite: favourites.has(id) };
  });
  const image = (row, options) => '<img src="' + escape(row.url) + '" width="' + row.width + '" height="' + row.height +
    '" alt="' + escape('Image ' + number(row.id) + ' · ' + row.countries) + '" ' + options + '>';
  const tile = row => '<li class="tile" id="image-' + row.id + '" data-image="' + row.id + '" data-hex="' + row.hex +
    '" data-group="' + row.group + '"' + (row.favourite ? ' data-favourite' : '') + ' style="--tile-ink:' + row.hex + '">' +
    '<a class="picture" href="' + escape(row.url) + '">' + image(row, 'loading="lazy" decoding="async"') + '</a>' +
    '<div class="tile-caption"><span class="image-no">' + number(row.id) + '</span><span class="place">' +
    escape(row.countries) + '</span><span class="tile-colour" aria-hidden="true"></span></div>' +
    '<details class="tile-details"><summary>Prompt and render settings</summary><div class="tile-detail"></div></details></li>';
  const feature = showcase.map((id, index) => '<a class="feature feature-' + index + '" href="#image-' + id +
    '" aria-label="Go to image ' + number(id) + '">' + image(rows[id - 1], index === 0 ?
      'fetchpriority="high"' : 'loading="lazy" decoding="async"') + '<span>' + number(id) + '</span></a>').join('');
  const colours = [...palette].map(([hex, count]) => '<button type="button" class="colour" data-colour="' + hex +
    '" title="' + hex + ' · ' + count + ' images" aria-label="' + hex + ', ' + count +
    ' images" aria-pressed="false"><span style="--tile-ink:' + hex + '"></span></button>').join('');
  const marks = rows.filter(row => row.favourite).map(row => {
    const index = row.id - 1;
    return '<span class="score-dot" style="--x:' + (index % detailSize + .5) +
      ';--y:' + (Math.floor(index / detailSize) + .5) + '"></span>';
  }).join('');

  fs.mkdirSync(path.join(output, 'details'), { recursive: true });
  for (const [group, details] of groups) write(path.join(output, 'details', group + '.json'), JSON.stringify(details) + '\n');
  const template = fs.readFileSync(new URL('./index.html.tmpl', import.meta.url), 'utf8');
  const replacements = {
    FEATURES: feature, TILES: rows.map(tile).join('\n'), PALETTE: colours, MARKS: marks,
    TOTAL: String(rows.length), ROWS: String(groups.size), FAVOURITES: String(rows.filter(row => row.favourite).length),
  };
  write(path.join(output, 'index.html'), template.replace(/@@(\w+)@@/g, (_, name) => {
    assert.ok(Object.hasOwn(replacements, name), name);
    return replacements[name];
  }));
  console.log('Built ' + rows.length + ' tiles, ' + palette.size + ' colours and ' + groups.size + ' detail batches.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [source, compressed, output] = process.argv.slice(2);
  assert.ok(source && compressed && output, 'Use build.mjs SOURCE COMPRESSION OUTPUT');
  buildAtlas(source, compressed, output);
}
