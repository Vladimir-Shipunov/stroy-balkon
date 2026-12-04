#!/usr/bin/env node
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MASKS = path.join(ROOT, 'public', 'vam', 'x');
const OUTPUT = path.join(ROOT, 'public', 'vam', 'tiles');
const SOURCE = path.join(ROOT, 'scripts', 'assets', 'tiles-modern');
const SIZE = 800;
const TILE_REPEAT_X = 1.5;

const materials = [
  { id: 'white', k: 1, file: path.join(SOURCE, 'white-color.jpg') },
  { id: 'black', k: 2, file: path.join(SOURCE, 'black-color.jpg') },
];

function solveLinear(matrix, values) {
  const rows = matrix.map((row, i) => [...row, values[i]]);
  for (let col = 0; col < rows.length; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < rows.length; row += 1) {
      if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row;
    }
    if (Math.abs(rows[pivot][col]) < 1e-10) throw new Error('Degenerate floor projection');
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    const divisor = rows[col][col];
    for (let i = col; i <= rows.length; i += 1) rows[col][i] /= divisor;
    for (let row = 0; row < rows.length; row += 1) {
      if (row === col) continue;
      const factor = rows[row][col];
      for (let i = col; i <= rows.length; i += 1) rows[row][i] -= factor * rows[col][i];
    }
  }
  return rows.map((row) => row[rows.length]);
}

function homography(from, to) {
  const matrix = [];
  const values = [];
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = from[i];
    const [u, v] = to[i];
    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    values.push(u);
    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    values.push(v);
  }
  return [...solveLinear(matrix, values), 1];
}

function floorCorners(mask) {
  const spans = [];
  for (let y = 0; y < SIZE; y += 1) {
    let left = SIZE;
    let right = -1;
    let count = 0;
    for (let x = 0; x < SIZE; x += 1) {
      if (mask[(y * SIZE + x) * 4 + 3] < 32) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      count += 1;
    }
    if (count >= 24) spans.push({ y, left, right });
  }
  if (spans.length < 10) throw new Error('Could not find a floor outline in the source layer');

  const average = (items, key) => items.reduce((sum, item) => sum + item[key], 0) / items.length;
  const edgeSize = Math.min(8, Math.floor(spans.length / 2));
  const top = spans.slice(0, edgeSize);
  const bottom = spans.slice(-edgeSize);
  const topY = average(top, 'y');
  const bottomY = average(bottom, 'y');
  return [
    [average(top, 'left'), topY],
    [average(top, 'right'), topY],
    [average(bottom, 'right'), bottomY],
    [average(bottom, 'left'), bottomY],
  ];
}

function gradeMap(data, width, height, material) {
  const result = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (material.id === 'white') {
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const neutral = 94 + luminance * 0.64;
      result[i] = Math.min(255, neutral + 2);
      result[i + 1] = Math.min(255, neutral + 1);
      result[i + 2] = Math.max(0, neutral - 3);
    } else {
      result[i] = Math.min(255, r * 1.15 + 6);
      result[i + 1] = Math.min(255, g * 1.15 + 6);
      result[i + 2] = Math.min(255, b * 1.15 + 6);
    }
    result[i + 3] = 255;
  }
  return { data: result, width, height };
}

function sample(data, width, height, u, v) {
  const x = ((u % 1) + 1) % 1 * width;
  const y = ((v % 1) + 1) % 1 * height;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = (x0 + 1) % width;
  const y1 = (y0 + 1) % height;
  const fx = x - x0;
  const fy = y - y0;
  const channels = [];
  for (let c = 0; c < 3; c += 1) {
    const a = data[(y0 * width + x0) * 4 + c] * (1 - fx) + data[(y0 * width + x1) * 4 + c] * fx;
    const b = data[(y1 * width + x0) * 4 + c] * (1 - fx) + data[(y1 * width + x1) * 4 + c] * fx;
    channels.push(a * (1 - fy) + b * fy);
  }
  return channels;
}

async function loadRaw(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function generateLayer(material, map, family, layout) {
  const prefix = `stena${family}/plitka_cvet${layout}_`;
  const maskPath = path.join(MASKS, `${prefix}${material.k}.webp`);
  const mask = await loadRaw(maskPath);
  if (mask.width !== SIZE || mask.height !== SIZE) throw new Error(`Unexpected floor layer size: ${maskPath}`);

  const corners = floorCorners(mask.data);
  const project = homography(corners, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const [a, b, c, d, e, f, g, h] = project;
  const output = Buffer.alloc(SIZE * SIZE * 4);

  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const index = (y * SIZE + x) * 4;
      const alpha = mask.data[index + 3];
      if (alpha === 0) continue;
      const divisor = g * x + h * y + 1;
      if (Math.abs(divisor) < 1e-8) continue;
      const u = Math.max(0, Math.min(1, (a * x + b * y + c) / divisor));
      const v = Math.max(0, Math.min(1, (d * x + e * y + f) / divisor));
      const light = 0.94 + v * 0.1;
      const color = sample(map.data, map.width, map.height, u * TILE_REPEAT_X, v);
      for (let channel = 0; channel < 3; channel += 1) {
        output[index + channel] = Math.min(255, Math.round(color[channel] * light));
      }
      output[index + 3] = alpha;
    }
  }

  const destination = path.join(OUTPUT, `${prefix}${material.k}.webp`);
  await mkdir(path.dirname(destination), { recursive: true });
  await sharp(output, { raw: { width: SIZE, height: SIZE, channels: 4 } })
    .webp({ quality: 90, alphaQuality: 95, effort: 6 })
    .toFile(destination);
  return destination;
}

async function main() {
  const maps = new Map();
  for (const material of materials) {
    const source = await loadRaw(material.file);
    maps.set(material.id, gradeMap(source.data, source.width, source.height, material));
  }

  let generated = 0;
  for (const material of materials) {
    const map = maps.get(material.id);
    if (!map) throw new Error(`Missing processed texture: ${material.id}`);
    for (const layout of [1, 2, 3, 4, 5]) {
      for (const family of [5, 8]) {
        await generateLayer(material, map, family, layout);
        generated += 1;
      }
    }
    const swatch = path.join(OUTPUT, 'swatches', `${material.id}.webp`);
    await mkdir(path.dirname(swatch), { recursive: true });
    await sharp(map.data, { raw: { width: map.width, height: map.height, channels: 4 } })
      .extract({ left: Math.floor(map.width / 4), top: Math.floor(map.height / 4), width: Math.floor(map.width / 2), height: Math.floor(map.height / 2) })
      .resize(128, 128)
      .webp({ quality: 88, effort: 6 })
      .toFile(swatch);
  }
  console.log(`Generated ${generated} projected floor layers and ${materials.length} swatches.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
