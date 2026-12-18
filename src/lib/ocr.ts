// Reads printed text from a photo, entirely on this phone. The text reader
// (Tesseract) is served by the app itself from ./ocr/, is only downloaded the
// first time you scan, and is then cached for offline use. The photo is never
// uploaded or stored.

export type OcrStage = 'preparing' | 'reading';

const MAX_SIDE = 1600;

/** Shrinks the photo and boosts contrast, which helps on dim gym labels. */
async function prepare(file: Blob, invert = false): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let lo = 255, hi = 0;
  const g = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const v = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    g[p] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const range = Math.max(1, hi - lo);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let v = ((g[p] - lo) * 255) / range;
    if (invert) v = 255 - v;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

const letters = (t: string) => (t.match(/[a-z]{3,}/gi) ?? []).join('').length;

/** Keeps the first copy of each line, so the same words aren't shown twice. */
function dedupeLines(t: string): string {
  const seen = new Set<string>();
  return t.split('\n').map((l) => l.trim()).filter((l) => {
    const k = l.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).join('\n');
}

export async function readText(file: Blob, onStage?: (s: OcrStage, progress?: number) => void): Promise<string> {
  onStage?.('preparing');
  const { createWorker } = await import('tesseract.js');
  const base = new URL('ocr/', document.baseURI).href;
  const worker = await createWorker('eng', 1, {
    workerPath: base + 'worker.min.js',
    corePath: base,
    langPath: base,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onStage?.('reading', m.progress);
    },
  });
  try {
    onStage?.('reading', 0);
    // Two reading modes: normal page layout, then sparse text, which suits
    // signs and plates better. Matching uses everything that was read.
    const page = await prepare(file);
    const texts: string[] = [];
    for (const psm of ['3', '11']) {
      await worker.setParameters({ tessedit_pageseg_mode: psm as never });
      texts.push((await worker.recognize(page)).data.text);
    }
    if (letters(texts.join(' ')) < 6) {
      // Light text on a dark plate can read better inverted
      texts.push((await worker.recognize(await prepare(file, true))).data.text);
    }
    return dedupeLines(texts.join('\n'));
  } finally {
    await worker.terminate();
  }
}
