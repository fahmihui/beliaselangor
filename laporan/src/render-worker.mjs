// Renders every page of a PDF to WebP images for the flipbook.
// Usage: node render-worker.mjs <file.pdf> <outDir>
// Runs as its own process so a large report doesn't block the web server.
// Writes p-0001.webp (1400px wide: sharp when zoomed on phones),
// t-0001.webp (240px thumbnails) and meta.json ({ pages, w, h }).
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';

const [file, out] = process.argv.slice(2);
const PAGE_W = 1400;
const THUMB_W = 240;

fs.mkdirSync(out, { recursive: true });
const data = new Uint8Array(fs.readFileSync(file));
const doc = await pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise;
let size = null;
for (let n = 1; n <= doc.numPages; n++) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: PAGE_W / base.width });
  const canvas = createCanvas(Math.round(vp.width), Math.round(vp.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
  const num = String(n).padStart(4, '0');
  fs.writeFileSync(path.join(out, `p-${num}.webp`), await canvas.encode('webp', 80));
  const th = createCanvas(THUMB_W, Math.round((canvas.height * THUMB_W) / canvas.width));
  th.getContext('2d').drawImage(canvas, 0, 0, th.width, th.height);
  fs.writeFileSync(path.join(out, `t-${num}.webp`), await th.encode('webp', 70));
  if (!size) size = { w: canvas.width, h: canvas.height };
  page.cleanup();
}
fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify({ pages: doc.numPages, ...size }));
await (doc.destroy ? doc.destroy() : doc.cleanup?.());
