// The app's text fonts, embedded in exported PDFs (so a note looks the same once exported).
// "Standard" uses the PDF's built-in Helvetica; the others embed the same font files the app uses.
import fontkit from '@pdf-lib/fontkit';
import { StandardFonts, type PDFDocument, type PDFFont } from 'pdf-lib';
import loraR from '@fontsource/lora/files/lora-latin-400-normal.woff?url';
import loraB from '@fontsource/lora/files/lora-latin-700-normal.woff?url';
import loraI from '@fontsource/lora/files/lora-latin-400-italic.woff?url';
import loraBI from '@fontsource/lora/files/lora-latin-700-italic.woff?url';
import atkR from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-normal.woff?url';
import atkB from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-normal.woff?url';
import atkI from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-italic.woff?url';
import nunR from '@fontsource/nunito/files/nunito-latin-400-normal.woff?url';
import nunB from '@fontsource/nunito/files/nunito-latin-700-normal.woff?url';
import nunI from '@fontsource/nunito/files/nunito-latin-400-italic.woff?url';
import cavR from '@fontsource/caveat/files/caveat-latin-400-normal.woff?url';
import cavB from '@fontsource/caveat/files/caveat-latin-700-normal.woff?url';
import pfR from '@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff?url';
import pfB from '@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff?url';
import pfI from '@fontsource/playfair-display/files/playfair-display-latin-400-italic.woff?url';
import cpR from '@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff?url';
import cpB from '@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff?url';
import cpI from '@fontsource/courier-prime/files/courier-prime-latin-400-italic.woff?url';

type Files = { r: string; b?: string; i?: string; bi?: string };
const FILES: Record<string, Files> = {
  serif: { r: loraR, b: loraB, i: loraI, bi: loraBI },
  readable: { r: atkR, b: atkB, i: atkI },
  rounded: { r: nunR, b: nunB, i: nunI },
  hand: { r: cavR, b: cavB },
  elegant: { r: pfR, b: pfB, i: pfI },
  typewriter: { r: cpR, b: cpB, i: cpI },
};
const STD = { r: StandardFonts.Helvetica, b: StandardFonts.HelveticaBold, i: StandardFonts.HelveticaOblique, bi: StandardFonts.HelveticaBoldOblique };

export interface FontSet { font: PDFFont; std: boolean }

/** Picks (and embeds once per document) the font for a family and style. Falls back to Helvetica. */
export class PdfFonts {
  private cache = new Map<string, Promise<FontSet>>();
  private kit = false;
  constructor(private doc: PDFDocument) {}
  get(family: string | undefined, bold = false, italic = false): Promise<FontSet> {
    const v = bold && italic ? 'bi' : bold ? 'b' : italic ? 'i' : 'r';
    const key = `${family}|${v}`;
    if (!this.cache.has(key)) this.cache.set(key, this.load(family, v));
    return this.cache.get(key)!;
  }
  private async load(family: string | undefined, v: 'r' | 'b' | 'i' | 'bi'): Promise<FontSet> {
    const f = family ? FILES[family] : undefined;
    const url = f && (f[v] ?? (v === 'bi' ? f.b ?? f.i : undefined) ?? f.r);
    if (url) {
      try {
        if (!this.kit) { this.doc.registerFontkit(fontkit); this.kit = true; }
        const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
        return { font: await this.doc.embedFont(bytes, { subset: true }), std: false };
      } catch { /* fall back */ }
    }
    return { font: await this.doc.embedFont(STD[v]), std: true };
  }
}
