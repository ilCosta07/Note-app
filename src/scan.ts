// Scanning sheets with the camera (Impostazioni → Funzioni → Scansione di fogli): a photo of a page, a photocopy or
// the board is straightened (the four corners, found by the app and movable by hand), cleaned (shadows and grey
// taken away) and becomes a page to write on. Several photos in a row become one note. All on the device.
export type Pt = [number, number];
/** Scanning is optional (on by default): when off, it leaves the + menu. */
export const getScanOn = () => { try { return localStorage.getItem('scanOn') !== '0'; } catch { return true; } };
export function setScanOn(on: boolean) { try { localStorage.setItem('scanOn', on ? '1' : '0'); } catch { /* ignore */ } }
export type ScanFilter = 'colore' | 'documento' | 'bn';

/** The picture, made smaller if huge (enough for reading and writing on it, light on memory). */
export async function loadPhoto(file: Blob, max = 2400): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c;
}

/** The sheet's four corners (top-left, top-right, bottom-right, bottom-left), in the picture's pixels.
 *  The sheet is taken as the large area lighter than its surroundings: on a small copy, the light pixels
 *  connected to the centre are found, and their extreme points are the corners. Falls back to a frame. */
export function findCorners(src: HTMLCanvasElement): Pt[] {
  const W = 200, k = W / src.width, H = Math.max(1, Math.round(src.height * k));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  // Otsu's threshold between the sheet (light) and the table (dark).
  const hist = new Array(256).fill(0); for (const v of lum) hist[v | 0]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sb = 0, wb = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) { wb += hist[t]; if (!wb) continue; const wf = W * H - wb; if (!wf) break; sb += t * hist[t]; const mb = sb / wb, mf = (sum - sb) / wf; const v = wb * wf * (mb - mf) ** 2; if (v > best) { best = v; thr = t; } }
  // Light pixels joined to the light pixel nearest the centre.
  const seen = new Uint8Array(W * H), light = (i: number) => lum[i] > thr;
  let start = -1;
  for (let r = 0; r < Math.max(W, H) && start < 0; r++) for (let dy = -r; dy <= r && start < 0; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = (W >> 1) + dx, y = (H >> 1) + dy;
    if (x >= 0 && y >= 0 && x < W && y < H && light(y * W + x)) { start = y * W + x; break; }
  }
  const frame = (): Pt[] => { const m = 0.04; return [[src.width * m, src.height * m], [src.width * (1 - m), src.height * m], [src.width * (1 - m), src.height * (1 - m)], [src.width * m, src.height * (1 - m)]]; };
  if (start < 0) return frame();
  const stack = [start]; seen[start] = 1; let count = 0;
  let tl = start, tr = start, br = start, bl = start;
  const s = (i: number) => (i % W) + ((i / W) | 0), df = (i: number) => (i % W) - ((i / W) | 0);
  while (stack.length) {
    const i = stack.pop()!; count++;
    if (s(i) < s(tl)) tl = i; if (s(i) > s(br)) br = i; if (df(i) > df(tr)) tr = i; if (df(i) < df(bl)) bl = i;
    const x = i % W, y = (i / W) | 0;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && !seen[j] && light(j)) { seen[j] = 1; stack.push(j); }
  }
  // Too small (not a sheet) or the whole picture (the sheet fills the photo): a frame is better.
  if (count < W * H * 0.15 || count > W * H * 0.97) return frame();
  return [tl, tr, br, bl].map((i) => [(i % W) / k, ((i / W) | 0) / k] as Pt);
}

/** Projective map taking the unit square to the quad (for the inverse mapping of each output pixel). */
function squareToQuad(q: Pt[]) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
  return { a: x1 - x0 + g * x1, b: x3 - x0 + h * x3, c: x0, d: y1 - y0 + g * y1, e: y3 - y0 + h * y3, f: y0, g, h };
}
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The sheet cut out and straightened, at the size its edges suggest. */
export function straighten(src: HTMLCanvasElement, q: Pt[], max = 2200): HTMLCanvasElement {
  let w = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const k = Math.min(1, max / Math.max(w, h)); w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
  const sd = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, src.width, src.height).data;
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const og = out.getContext('2d')!, od = og.createImageData(w, h), o = od.data;
  const m = squareToQuad(q), SW = src.width, SH = src.height;
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, z = m.g * u + m.h * v + 1;
      const sx = Math.min(SW - 1.001, Math.max(0, (m.a * u + m.b * v + m.c) / z - 0.5)), sy = Math.min(SH - 1.001, Math.max(0, (m.d * u + m.e * v + m.f) / z - 0.5));
      const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, p = (iy * SW + ix) * 4, oi = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const a = sd[p + ch], b = sd[p + 4 + ch], c = sd[p + SW * 4 + ch], dd = sd[p + SW * 4 + 4 + ch];
        o[oi + ch] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + dd * fx) * fy;
      }
      o[oi + 3] = 255;
    }
  }
  og.putImageData(od, 0, 0);
  return out;
}

/** Cleaning: "documento" evens out the light (the paper becomes white, shadows go) keeping colours;
 *  "bn" makes it black and white like a photocopy; "colore" leaves it as it is. A new canvas. */
export function clean(src: HTMLCanvasElement, f: ScanFilter): HTMLCanvasElement {
  const w = src.width, h = src.height;
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const og = out.getContext('2d', { willReadFrequently: true })!;
  og.drawImage(src, 0, 0);
  if (f === 'colore') return out;
  // The paper's light, estimated by a strong blur of a small copy (writing is thin, so it disappears).
  const bw = Math.max(8, Math.round(w / 24)), bh = Math.max(8, Math.round(h / 24));
  const bg = document.createElement('canvas'); bg.width = bw; bg.height = bh;
  const bgg = bg.getContext('2d', { willReadFrequently: true })!;
  bgg.filter = 'blur(2px)';
  bgg.drawImage(src, 0, 0, bw, bh);
  const big = document.createElement('canvas'); big.width = w; big.height = h;
  const bigg = big.getContext('2d', { willReadFrequently: true })!;
  bigg.imageSmoothingQuality = 'high';
  bigg.drawImage(bg, 0, 0, w, h);
  const B = bigg.getImageData(0, 0, w, h).data, im = og.getImageData(0, 0, w, h), P = im.data;
  for (let i = 0; i < P.length; i += 4) {
    if (f === 'bn') {
      const l = 0.299 * P[i] + 0.587 * P[i + 1] + 0.114 * P[i + 2], lb = Math.max(40, 0.299 * B[i] + 0.587 * B[i + 1] + 0.114 * B[i + 2]);
      const v = l / lb > 0.78 ? 255 : Math.max(0, Math.min(255, ((l / lb) - 0.35) * 300));
      P[i] = P[i + 1] = P[i + 2] = v;
    } else for (let ch = 0; ch < 3; ch++) {
      const r = P[i + ch] / Math.max(40, B[i + ch]);
      // Paper white, ink a bit darker than before.
      P[i + ch] = Math.max(0, Math.min(255, r >= 0.92 ? 255 : 255 * Math.pow(r / 0.92, 1.6)));
    }
  }
  og.putImageData(im, 0, 0);
  return out;
}

/** The scanned pages become one PDF (JPEG pages, A4 width), imported like any PDF: pages to write on. */
export async function pagesToPdf(pages: HTMLCanvasElement[]): Promise<Blob> {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  for (const c of pages) {
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.85));
    const img = await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const pw = 595.28, ph = (pw * c.height) / c.width;
    doc.addPage([pw, ph]).drawImage(img, { x: 0, y: 0, width: pw, height: ph });
  }
  return new Blob([await doc.save()], { type: 'application/pdf' });
}

/** Open the scanner (from the + menu, or the event 'open-scan'). Mounted on its own, outside the screens. */
export async function openScanner() {
  const [{ createElement }, { createRoot }, m] = await Promise.all([import('react'), import('react-dom/client'), import('./components/ScanPanel')]);
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  root.render(createElement(m.default, { onClose: () => { root.unmount(); el.remove(); } }));
}
if (typeof window !== 'undefined') addEventListener('open-scan', () => void openScanner());
